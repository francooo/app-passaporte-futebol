import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { competitions, countries, countryLeagues, leagueClubs, matches, stadiums, teams } from "@/db/schema";
import { footballData } from "@/lib/matches/football-data";
import { clubTokens, findTeamStadium, normalizeName, type CatalogStadium } from "@/lib/matches/link";
import { fetchPhotoCredits } from "./commons";
import { isCurrentMember, pickStadium, plausibleLeagueSize, LEAGUE_SIZE, type CatalogVenue } from "./league-rules";
import { fetchLeagueClubs, fetchTopLeagues, footballClubTypes } from "./wikidata";

/**
 * 1ª divisão de cada país. Ordem das fontes:
 *   1) football-data (8 ligas com a lista oficial da temporada);
 *   2) liga escolhida pela moderação;
 *   3) liga "nível 1" do Wikidata.
 * A lista só é publicada se tiver de 8 a 40 clubes; senão a anterior continua e a moderação é avisada.
 */

/** Ligas principais cobertas pela football-data (plano gratuito), pelo país do catálogo. */
export const FOOTBALL_DATA_TOP: Record<string, string> = {
  BRA: "BSA",
  GBR: "PL",
  ESP: "PD",
  ITA: "SA",
  DEU: "BL1",
  FRA: "FL1",
  PRT: "PPL",
  NLD: "DED",
};

type SyncedClub = {
  clubKey: string;
  name: string;
  shortName: string | null;
  teamId: string | null;
  crest: { url: string; author: string | null; license: string | null; pageUrl: string | null } | null;
  stadiumId: string | null;
};

export type LeagueSyncResult = {
  iso3: string;
  status: "publicada" | "mantida" | "sem-liga";
  league: string | null;
  source: string | null;
  clubs: number;
  withStadium: number;
  message?: string;
};

async function catalogFor(iso3: string) {
  const rows = await db
    .select({ id: stadiums.id, name: stadiums.name, capacity: stadiums.capacity, clubs: stadiums.clubs, wikidataId: stadiums.wikidataId })
    .from(stadiums)
    .where(and(eq(stadiums.country, iso3), eq(stadiums.status, "approved"), sql`'futebol' = any(${stadiums.sports})`));
  const byQid = new Map<string, CatalogVenue>();
  for (const r of rows) if (r.wikidataId) byQid.set(r.wikidataId, { id: r.id, capacity: r.capacity });
  const list: CatalogStadium[] = rows.map((r) => ({ id: r.id, name: r.name, country: iso3, capacity: r.capacity, clubs: r.clubs ?? [] }));
  return { byQid, list };
}

/** Estádio mais usado pelo time como mandante nas partidas importadas. */
async function homeStadiumOf(teamId: string) {
  const [row] = await db
    .select({ stadiumId: matches.stadiumId, n: sql<number>`count(*)::int` })
    .from(matches)
    .where(and(eq(matches.homeTeamId, teamId), isNotNull(matches.stadiumId)))
    .groupBy(matches.stadiumId)
    .orderBy(desc(sql`count(*)`))
    .limit(1);
  return row?.stadiumId ?? null;
}

async function fromFootballData(iso3: string, code: string, catalog: CatalogStadium[]): Promise<SyncedClub[]> {
  const list = await footballData.teams(code);
  const result: SyncedClub[] = [];
  for (const t of list) {
    const [team] = await db
      .select({ id: teams.id, crestUrl: teams.crestUrl })
      .from(teams)
      .where(and(eq(teams.provider, "football-data"), eq(teams.providerId, String(t.id))))
      .limit(1);
    const stadiumId =
      (team ? await homeStadiumOf(team.id) : null) ??
      findTeamStadium({ name: t.name, shortName: t.shortName, venue: t.venue ?? null, country: iso3 }, catalog);
    const crestUrl = team?.crestUrl ?? t.crest;
    result.push({
      clubKey: `fd:${t.id}`,
      name: t.name,
      shortName: t.shortName,
      teamId: team?.id ?? null,
      crest: crestUrl ? { url: crestUrl, author: null, license: null, pageUrl: null } : null,
      stadiumId,
    });
  }
  return result;
}

async function fromWikidata(iso3: string, countryQid: string | null, leagueQid: string, catalog: { byQid: Map<string, CatalogVenue>; list: CatalogStadium[] }): Promise<SyncedClub[]> {
  const [raw, types] = await Promise.all([fetchLeagueClubs(leagueQid), footballClubTypes()]);
  const members = raw.filter((c) => isCurrentMember(c, leagueQid, types, countryQid ?? undefined));

  // Escudo: o do time da football-data (Libertadores etc.) quando o nome bate; senão o logo livre do Commons
  const known = await db
    .select({ id: teams.id, name: teams.name, shortName: teams.shortName, crestUrl: teams.crestUrl })
    .from(teams)
    .where(and(eq(teams.country, iso3), eq(teams.sport, "futebol"), eq(teams.kind, "club"), eq(teams.provider, "football-data")));
  const sameClub = (a: string, b: string) => {
    if (normalizeName(a) === normalizeName(b)) return true;
    const ta = clubTokens(a);
    const tb = new Set(clubTokens(b));
    return ta.length > 0 && ta.length === tb.size && ta.every((t) => tb.has(t));
  };
  const logos = await fetchPhotoCredits(members.map((c) => c.logoFile).filter((f): f is string => !!f));

  return members.map((c) => {
    const team = known.find((t) => sameClub(c.name, t.name) || (t.shortName ? sameClub(c.name, t.shortName) : false));
    const logo = c.logoFile ? logos.get(c.logoFile) : undefined;
    return {
      clubKey: c.qid,
      name: c.name,
      shortName: team?.shortName ?? null,
      teamId: team?.id ?? null,
      crest: team?.crestUrl
        ? { url: team.crestUrl, author: null, license: null, pageUrl: null }
        : logo
          ? { url: logo.url, author: logo.author, license: logo.license, pageUrl: logo.pageUrl }
          : null,
      stadiumId:
        pickStadium(c.venues, catalog.byQid) ?? findTeamStadium({ name: c.name, shortName: null, venue: null, country: iso3 }, catalog.list),
    };
  });
}

/** Atualiza a 1ª divisão de um país (fonte, clubes, estádios e escudos). */
export async function syncLeague(iso3: string): Promise<LeagueSyncResult> {
  const [country] = await db.select({ wikidataId: countries.wikidataId }).from(countries).where(eq(countries.iso3, iso3)).limit(1);
  if (!country) throw new Error(`País ${iso3} não está no catálogo.`);
  const [current] = await db.select().from(countryLeagues).where(eq(countryLeagues.country, iso3)).limit(1);
  const now = new Date();
  const catalog = await catalogFor(iso3);

  let league: { qid: string | null; name: string; source: string; code: string | null } | null = null;
  let clubs: SyncedClub[] = [];
  try {
    const code = FOOTBALL_DATA_TOP[iso3];
    if (code) {
      const [comp] = await db.select({ name: competitions.name }).from(competitions).where(eq(competitions.code, code)).limit(1);
      league = { qid: null, name: comp?.name ?? code, source: "football-data", code };
      clubs = await fromFootballData(iso3, code, catalog.list);
    } else {
      const chosen = current?.source === "moderacao" && current.leagueQid ? { qid: current.leagueQid, name: current.name ?? current.leagueQid } : null;
      let candidates = chosen ? [chosen] : country.wikidataId ? await fetchTopLeagues(country.wikidataId) : [];
      // Mais de uma liga "nível 1" (ex.: masculina com outro item): fica a que tem mais clubes atuais
      let best: { qid: string; name: string; clubs: SyncedClub[] } | null = null;
      if (candidates.length > 3) candidates = candidates.slice(0, 3);
      for (const c of candidates) {
        const list = await fromWikidata(iso3, country.wikidataId, c.qid, catalog);
        if (!best || list.length > best.clubs.length) best = { ...c, clubs: list };
      }
      if (best) {
        league = { qid: best.qid, name: best.name, source: chosen ? "moderacao" : "wikidata-nivel1", code: null };
        clubs = best.clubs;
      }
    }
  } catch (error) {
    const message = (error as Error).message.slice(0, 300);
    await upsertLeague(iso3, { lastSyncedAt: now, syncError: message });
    throw error;
  }

  if (!league) {
    await upsertLeague(iso3, { status: current?.publishedAt ? current.status : "sem-liga", lastSyncedAt: now, syncError: null });
    return { iso3, status: "sem-liga", league: null, source: null, clubs: 0, withStadium: 0 };
  }

  // Um clube por chave (o mesmo item pode aparecer duas vezes)
  clubs = [...new Map(clubs.map((c) => [c.clubKey, c])).values()];
  const withStadium = clubs.filter((c) => c.stadiumId).length;
  if (!plausibleLeagueSize(clubs.length)) {
    const message = `${clubs.length} clubes encontrados em "${league.name}" (esperado de ${LEAGUE_SIZE.min} a ${LEAGUE_SIZE.max}): lista não publicada.`;
    await upsertLeague(iso3, { lastSyncedAt: now, syncError: message });
    return { iso3, status: "mantida", league: league.name, source: league.source, clubs: clubs.length, withStadium, message };
  }

  await db.batch(
    clubs.map((c) =>
      db
        .insert(leagueClubs)
        .values({
          country: iso3,
          clubKey: c.clubKey,
          teamId: c.teamId,
          name: c.name,
          shortName: c.shortName,
          crestUrl: c.crest?.url ?? null,
          crestAuthor: c.crest?.author ?? null,
          crestLicense: c.crest?.license ?? null,
          crestPageUrl: c.crest?.pageUrl ?? null,
          stadiumId: c.stadiumId,
          firstSeenAt: now,
          lastSeenAt: now,
        })
        .onConflictDoUpdate({
          target: [leagueClubs.country, leagueClubs.clubKey],
          set: {
            teamId: c.teamId,
            name: c.name,
            shortName: c.shortName,
            crestUrl: c.crest?.url ?? null,
            crestAuthor: c.crest?.author ?? null,
            crestLicense: c.crest?.license ?? null,
            crestPageUrl: c.crest?.pageUrl ?? null,
            // Estádio corrigido pela moderação não é trocado
            stadiumId: sql`case when ${leagueClubs.stadiumLocked} then ${leagueClubs.stadiumId} else ${c.stadiumId} end`,
            lastSeenAt: now,
          },
        }),
    ) as unknown as Parameters<typeof db.batch>[0],
  );
  const sameLeague = current?.leagueQid === league.qid && current?.competitionCode === league.code;
  await upsertLeague(iso3, {
    leagueQid: league.qid,
    name: league.name,
    source: league.source,
    competitionCode: league.code,
    status: current?.status === "confirmada" && sameLeague ? "confirmada" : "auto",
    clubCount: clubs.length,
    publishedAt: now,
    lastSyncedAt: now,
    syncError: null,
  });
  return { iso3, status: "publicada", league: league.name, source: league.source, clubs: clubs.length, withStadium };
}

async function upsertLeague(iso3: string, values: Partial<typeof countryLeagues.$inferInsert>) {
  await db
    .insert(countryLeagues)
    .values({ country: iso3, ...values })
    .onConflictDoUpdate({ target: countryLeagues.country, set: values });
}

/** Próximos países a atualizar a liga: nunca sincronizados primeiro, depois os mais antigos. */
export async function leaguesDueForSync(limit: number) {
  const rows = await db
    .select({ iso3: countries.iso3 })
    .from(countries)
    .leftJoin(countryLeagues, eq(countryLeagues.country, countries.iso3))
    .orderBy(sql`${countryLeagues.lastSyncedAt} asc nulls first`, asc(countries.iso3))
    .limit(limit);
  return rows.map((r) => r.iso3);
}
