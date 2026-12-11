import "server-only";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import type { LeagueClubRow, LeagueDetail, LeagueOverviewRow, LeagueSuggestion } from "@shared/api-types";
import { db } from "@/db";
import { countries, countryLeagues, leagueClubs, moderationLog, stadiums } from "@/db/schema";
import { FOOTBALL_DATA_TOP, syncLeague, type LeagueSyncResult } from "./leagues";
import { fetchLeagueSuggestions } from "./wikidata";

/** Ordem da fila: alerta primeiro, depois sem liga, automática e confirmada. */
const ORDER: Record<LeagueOverviewRow["state"], number> = { alerta: 0, "sem-liga": 1, auto: 2, confirmada: 3 };

/** Países com estádios no catálogo e a situação da 1ª divisão de cada um. */
export async function leagueOverview(): Promise<LeagueOverviewRow[]> {
  const missing = db
    .select({ country: leagueClubs.country, n: sql<number>`count(*)::int`.as("n") })
    .from(leagueClubs)
    .innerJoin(countryLeagues, eq(countryLeagues.country, leagueClubs.country))
    .where(and(eq(leagueClubs.lastSeenAt, countryLeagues.publishedAt), sql`${leagueClubs.stadiumId} is null`, sql`${leagueClubs.override} is distinct from 'excluir'`))
    .groupBy(leagueClubs.country)
    .as("missing");
  const rows = await db
    .select({
      iso3: countries.iso3,
      name: countries.namePt,
      status: countryLeagues.status,
      league: countryLeagues.name,
      source: countryLeagues.source,
      clubCount: countryLeagues.clubCount,
      syncError: countryLeagues.syncError,
      lastSyncedAt: countryLeagues.lastSyncedAt,
      withoutStadium: missing.n,
    })
    .from(countries)
    .leftJoin(countryLeagues, eq(countryLeagues.country, countries.iso3))
    .leftJoin(missing, eq(missing.country, countries.iso3))
    .where(gt(countries.stadiumCount, 0))
    .orderBy(asc(countries.namePt));
  return rows
    .map((r): LeagueOverviewRow => {
      const status = r.status ?? "sem-liga";
      return {
        iso3: r.iso3,
        name: r.name,
        state: r.syncError ? "alerta" : status === "confirmada" ? "confirmada" : status === "auto" ? "auto" : "sem-liga",
        league: r.league,
        source: r.source,
        clubCount: r.clubCount ?? 0,
        withoutStadium: r.withoutStadium ?? 0,
        syncError: r.syncError,
        lastSyncedAt: r.lastSyncedAt?.toISOString() ?? null,
      };
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name, "pt-BR"));
}

/** Liga do país com todos os clubes já vistos (atuais, antigos e excluídos) para a moderação corrigir. */
export async function leagueDetail(iso3: string): Promise<LeagueDetail | null> {
  const [country] = await db.select({ iso3: countries.iso3, name: countries.namePt }).from(countries).where(eq(countries.iso3, iso3));
  if (!country) return null;
  const [league] = await db.select().from(countryLeagues).where(eq(countryLeagues.country, iso3));
  const rows = await db
    .select({
      id: leagueClubs.id,
      name: leagueClubs.name,
      crestUrl: leagueClubs.crestUrl,
      clubKey: leagueClubs.clubKey,
      lastSeenAt: leagueClubs.lastSeenAt,
      override: leagueClubs.override,
      stadiumLocked: leagueClubs.stadiumLocked,
      stadiumId: stadiums.id,
      stadiumName: stadiums.name,
      stadiumCity: stadiums.city,
    })
    .from(leagueClubs)
    .leftJoin(stadiums, eq(stadiums.id, leagueClubs.stadiumId))
    .where(eq(leagueClubs.country, iso3))
    .orderBy(asc(leagueClubs.name));
  const published = league?.publishedAt?.getTime() ?? null;
  const clubs: LeagueClubRow[] = rows.map((r) => {
    const inLatest = published != null && r.lastSeenAt?.getTime() === published;
    return {
      id: r.id,
      name: r.name,
      crestUrl: r.crestUrl,
      wikidataUrl: /^Q\d+$/.test(r.clubKey) ? `https://www.wikidata.org/wiki/${r.clubKey}` : null,
      inLatest,
      current: r.override !== "excluir" && (inLatest || r.override === "incluir"),
      override: r.override === "incluir" || r.override === "excluir" ? r.override : null,
      stadium: r.stadiumId ? { id: r.stadiumId, name: r.stadiumName!, city: r.stadiumCity || null } : null,
      stadiumLocked: r.stadiumLocked,
    };
  });
  clubs.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name, "pt-BR"));
  return {
    country,
    league: league
      ? {
          name: league.name,
          qid: league.leagueQid,
          source: league.source,
          status: league.status,
          syncError: league.syncError,
          publishedAt: league.publishedAt?.toISOString() ?? null,
        }
      : null,
    fixedSource: !!FOOTBALL_DATA_TOP[iso3],
    clubs,
  };
}

/** Ligas masculinas do país no Wikidata, da com mais clubes atuais para a com menos. */
export async function leagueSuggestions(iso3: string): Promise<LeagueSuggestion[]> {
  const [country] = await db.select({ qid: countries.wikidataId }).from(countries).where(eq(countries.iso3, iso3));
  if (!country?.qid) return [];
  const list = await fetchLeagueSuggestions(country.qid);
  return list.map((l) => ({ qid: l.qid, name: l.name, members: l.members }));
}

export type LeagueAction =
  | { action: "escolher"; leagueQid: string; name: string }
  | { action: "confirmar" }
  | { action: "sincronizar" }
  | { action: "excluir" | "incluir" | "restaurar"; clubId: string }
  | { action: "estadio"; clubId: string; stadiumId: string | null };

/** Ações da moderação sobre a liga de um país; todas ficam no moderation_log. */
export async function moderateLeague(actorId: string, iso3: string, input: LeagueAction): Promise<{ warning: string | null }> {
  const log = (action: string, data: Record<string, unknown>) =>
    db.insert(moderationLog).values({ kind: "league", targetId: iso3, action, actorId, data });
  const describe = (r: LeagueSyncResult) =>
    r.status === "publicada" ? null : r.status === "mantida" ? (r.message ?? "Lista não publicada.") : "Nenhuma liga encontrada para este país.";

  switch (input.action) {
    case "escolher": {
      if (FOOTBALL_DATA_TOP[iso3]) return { warning: "Este país usa a liga da football-data; a escolha não se aplica." };
      await db
        .insert(countryLeagues)
        .values({ country: iso3, leagueQid: input.leagueQid, name: input.name, source: "moderacao", status: "auto" })
        .onConflictDoUpdate({ target: countryLeagues.country, set: { leagueQid: input.leagueQid, name: input.name, source: "moderacao" } });
      await log("league-chosen", { leagueQid: input.leagueQid, name: input.name });
      return { warning: describe(await syncLeague(iso3)) };
    }
    case "sincronizar":
      await log("league-synced", {});
      return { warning: describe(await syncLeague(iso3)) };
    case "confirmar": {
      const [row] = await db.update(countryLeagues).set({ status: "confirmada" }).where(and(eq(countryLeagues.country, iso3), sql`${countryLeagues.publishedAt} is not null`)).returning({ name: countryLeagues.name });
      if (!row) return { warning: "Não há lista publicada para confirmar." };
      await log("league-confirmed", { name: row.name });
      return { warning: null };
    }
    case "excluir":
    case "incluir":
    case "restaurar": {
      const override = input.action === "restaurar" ? null : input.action;
      const [row] = await db
        .update(leagueClubs)
        .set({ override })
        .where(and(eq(leagueClubs.id, input.clubId), eq(leagueClubs.country, iso3)))
        .returning({ name: leagueClubs.name });
      if (!row) return { warning: "Clube não encontrado." };
      await log(`club-${input.action}`, { clubId: input.clubId, name: row.name });
      return { warning: null };
    }
    case "estadio": {
      if (input.stadiumId) {
        const [s] = await db.select({ id: stadiums.id }).from(stadiums).where(and(eq(stadiums.id, input.stadiumId), eq(stadiums.status, "approved")));
        if (!s) return { warning: "Estádio não encontrado no catálogo." };
      }
      // Travado: a sincronização diária não troca mais o estádio deste clube
      const [row] = await db
        .update(leagueClubs)
        .set({ stadiumId: input.stadiumId, stadiumLocked: true })
        .where(and(eq(leagueClubs.id, input.clubId), eq(leagueClubs.country, iso3)))
        .returning({ name: leagueClubs.name });
      if (!row) return { warning: "Clube não encontrado." };
      await log("club-stadium", { clubId: input.clubId, name: row.name, stadiumId: input.stadiumId });
      return { warning: null };
    }
  }
}
