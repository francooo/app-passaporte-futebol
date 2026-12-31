import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { competitions, countries, countryLeagues, leagueClubs, matches, stadiums, teams } from "@/db/schema";
import { AF_FREE_SEASON, apiFootball, apiFootballEnabled } from "@/lib/matches/api-football";
import { footballData } from "@/lib/matches/football-data";
import { clubTokens, findTeamStadium, normalizeName, type CatalogStadium } from "@/lib/matches/link";
import { fetchPhotoCredits } from "./commons";
import { isCurrentMember, isLowerTierName, isWomensLeague, pickStadium, plausibleLeagueSize, rankLeaguesByStadiums, REJECTED_DISCOVERY, LEAGUE_SIZE, type CatalogVenue } from "./league-rules";
import { fetchLeagueClubs, fetchLeaguesOfStadiumClubs, fetchTopLeagues, footballClubTypes, namedLeagues } from "./wikidata";

/**
 * 1Âª divisÃ£o de cada paÃ­s. Ordem das fontes:
 *   1) football-data (8 ligas com a lista oficial da temporada);
 *   2) liga escolhida pela moderaÃ§Ã£o;
 *   3) liga "nÃ­vel 1" do Wikidata;
 *   4) sem nÃ­vel 1 utilizÃ¡vel: a liga atual dos clubes donos dos maiores estÃ¡dios do paÃ­s (Wikidata);
 *   5) sem nada no Wikidata: a liga principal na API-Football, temporada 2024 (a mais recente do plano
 *      gratuito). Consultada uma vez por paÃ­s (competitionCode "af:<id>" ou "af:nenhuma"): a temporada Ã© fixa.
 * A lista sÃ³ Ã© publicada se tiver de 8 a 40 clubes; senÃ£o a anterior continua e a moderaÃ§Ã£o Ã© avisada.
 */

/** Ligas principais cobertas pela football-data (plano gratuito), pelo paÃ­s do catÃ¡logo. */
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

/** EstÃ¡dio mais usado pelo time como mandante nas partidas importadas. */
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

  // Escudo: o do time da football-data (Libertadores etc.) quando o nome bate; senÃ£o o logo livre do Commons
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

export const AF_SOURCE = `api-football-${AF_FREE_SEASON}`;

/**
 * Liga principal do paÃ­s na API-Football (2 requisiÃ§Ãµes): entre as ligas do paÃ­s na temporada liberada,
 * descarta femininas, divisÃµes de baixo e copas; fica a de menor id (as ligas principais foram cadastradas
 * primeiro). Os estÃ¡dios vÃªm pelo nome informado pela API, cruzado com o catÃ¡logo.
 */
async function fromApiFootball(iso3: string, iso2: string, catalog: CatalogStadium[]) {
  const leagues = (await apiFootball.leaguesOf(iso2))
    .filter((l) => l.league.type === "League" && !isWomensLeague(l.league.name) && !isLowerTierName(l.league.name))
    .sort((a, b) => a.league.id - b.league.id);
  const top = leagues[0];
  if (!top) return null;
  const teamsOf = (await apiFootball.teamsOf(top.league.id)).filter((t) => !t.team.national);
  const clubs: SyncedClub[] = teamsOf.map((t) => ({
    clubKey: `af:${t.team.id}`,
    name: t.team.name,
    shortName: null,
    teamId: null,
    crest: t.team.logo ? { url: t.team.logo, author: null, license: null, pageUrl: null } : null,
    stadiumId: findTeamStadium({ name: t.team.name, shortName: null, venue: t.venue?.name ?? null, country: iso3 }, catalog),
  }));
  return { id: top.league.id, name: top.league.name, clubs };
}

/**
 * 1Âª divisÃ£o pela liga dos donos dos maiores estÃ¡dios do paÃ­s (para paÃ­ses sem liga "nÃ­vel 1" no Wikidata):
 * as ligas sÃ£o ordenadas pela capacidade somada dos estÃ¡dios dos seus clubes, e fica a primeira com uma
 * lista de clubes plausÃ­vel.
 */
async function leagueOfBiggestStadiums(
  iso3: string,
  countryQid: string | null,
  catalog: { byQid: Map<string, CatalogVenue>; list: CatalogStadium[] },
): Promise<{ qid: string; name: string; clubs: SyncedClub[] } | null> {
  const biggest = [...catalog.byQid.entries()]
    .sort((a, b) => (b[1].capacity ?? 0) - (a[1].capacity ?? 0))
    .slice(0, 25)
    .map(([qid]) => qid);
  const links = await fetchLeaguesOfStadiumClubs(biggest);
  const capacity = new Map(biggest.map((q) => [q, catalog.byQid.get(q)?.capacity ?? null]));
  const ranked = rankLeaguesByStadiums(links, capacity).slice(0, 6);
  const named = new Map((await namedLeagues(ranked.map((r) => r.league))).map((l) => [l.qid, l.name]));
  for (const r of ranked) {
    const name = named.get(r.league);
    if (!name || isLowerTierName(name) || REJECTED_DISCOVERY[iso3]?.some((q) => q === "*" || q === r.league)) continue; // feminina, futsal, divisÃ£o de baixo, copa, erro conhecido
    const clubs = await fromWikidata(iso3, countryQid, r.league, catalog);
    if (plausibleLeagueSize(clubs.length)) return { qid: r.league, name, clubs };
  }
  return null;
}

/** Atualiza a 1Âª divisÃ£o de um paÃ­s (fonte, clubes, estÃ¡dios e escudos). */
export async function syncLeague(iso3: string): Promise<LeagueSyncResult> {
  const [country] = await db.select({ wikidataId: countries.wikidataId, iso2: countries.iso2 }).from(countries).where(eq(countries.iso3, iso3)).limit(1);
  if (!country) throw new Error(`PaÃ­s ${iso3} nÃ£o estÃ¡ no catÃ¡logo.`);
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
      // Mais de uma liga "nÃ­vel 1" (ex.: masculina com outro item): fica a que tem mais clubes atuais
      let best: { qid: string; name: string; clubs: SyncedClub[] } | null = null;
      if (candidates.length > 3) candidates = candidates.slice(0, 3);
      for (const c of candidates) {
        const list = await fromWikidata(iso3, country.wikidataId, c.qid, catalog);
        if (!best || list.length > best.clubs.length) best = { ...c, clubs: list };
      }
      let source = chosen ? "moderacao" : "wikidata-nivel1";
      // Sem nÃ­vel 1 (ou com lista fora do esperado): descobre a liga pelos maiores estÃ¡dios do paÃ­s
      if (!chosen && (!best || !plausibleLeagueSize(best.clubs.length))) {
        const found = await leagueOfBiggestStadiums(iso3, country.wikidataId, catalog);
        if (found) {
          best = found;
          source = "wikidata-estadios";
        }
      }
      if (best) {
        league = { qid: best.qid, name: best.name, source, code: null };
        clubs = best.clubs;
      } else if (!chosen && !current?.competitionCode?.startsWith("af:") && apiFootballEnabled() && country.iso2) {
        const af = await fromApiFootball(iso3, country.iso2, catalog.list);
        if (af) {
          league = { qid: null, name: af.name, source: AF_SOURCE, code: `af:${af.id}` };
          clubs = af.clubs;
        } else await upsertLeague(iso3, { competitionCode: "af:nenhuma" });
      } else if (current?.source === AF_SOURCE && current.publishedAt) {
        // Lista da API-Football (temporada fixa): continua a publicada
        return { iso3, status: "publicada", league: current.name, source: AF_SOURCE, clubs: current.clubCount ?? 0, withStadium: 0 };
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
    const message = `${clubs.length} clubes encontrados em "${league.name}" (esperado de ${LEAGUE_SIZE.min} a ${LEAGUE_SIZE.max}): lista nÃ£o publicada.`;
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
            // Sem escudo nesta fonte: mantém o que já havia (ex.: logo da API-Football, crests.ts)
            ...(c.crest
              ? { crestUrl: c.crest.url, crestAuthor: c.crest.author, crestLicense: c.crest.license, crestPageUrl: c.crest.pageUrl }
              : {}),
            // EstÃ¡dio corrigido pela moderaÃ§Ã£o nÃ£o Ã© trocado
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

/** PrÃ³ximos paÃ­ses a atualizar a liga: nunca sincronizados primeiro, depois os mais antigos. */
export async function leaguesDueForSync(limit: number) {
  const rows = await db
    .select({ iso3: countries.iso3 })
    .from(countries)
    .leftJoin(countryLeagues, eq(countryLeagues.country, countries.iso3))
    .orderBy(sql`${countryLeagues.lastSyncedAt} asc nulls first`, asc(countries.iso3))
    .limit(limit);
  return rows.map((r) => r.iso3);
}
