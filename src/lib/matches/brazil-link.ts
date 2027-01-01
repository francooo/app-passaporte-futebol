import "server-only";
import { and, between, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { matches, stadiums, teams } from "@/db/schema";
import { catalogVenueName } from "./api-football-parse";
import { findVenue } from "./api-sports-parse";
import type { TeamCandidate } from "./espn-parse";
import { findTeamStadium, type CatalogStadium } from "./link";

/**
 * Peças comuns às duas fontes de jogos brasileiros fora da football-data: ESPN (semanas antes) e API-Football
 * (véspera). O mesmo time e o mesmo jogo não podem aparecer duas vezes: os times são reaproveitados pelo nome
 * (matchTeam) e o jogo que já veio da outra fonte é atualizado em vez de duplicado (upsertBrazilMatch).
 */

export const BRAZIL_PROVIDERS = ["espn", "api-football"] as const;
export type BrazilProvider = (typeof BRAZIL_PROVIDERS)[number];

export type LinkedTeam = { id: string; homeStadiumId: string | null; name: string };

export async function brazilStadiums(): Promise<CatalogStadium[]> {
  const rows = await db
    .select({ id: stadiums.id, name: stadiums.name, country: stadiums.country, capacity: stadiums.capacity, clubs: stadiums.clubs })
    .from(stadiums)
    .where(and(eq(stadiums.status, "approved"), eq(stadiums.country, "BRA"), sql`'futebol' = any(${stadiums.sports})`));
  return rows.map((r) => ({ ...r, clubs: r.clubs ?? [] }));
}

/** Times de futebol do Brasil já cadastrados por uma fonte (candidatos para reaproveitar pelo nome). */
export async function brazilTeams(): Promise<Array<TeamCandidate & LinkedTeam & { provider: string | null; crestUrl: string | null }>> {
  return db
    .select({ id: teams.id, name: teams.name, shortName: teams.shortName, homeStadiumId: teams.homeStadiumId, provider: teams.provider, crestUrl: teams.crestUrl })
    .from(teams)
    .where(and(eq(teams.country, "BRA"), eq(teams.sport, "futebol"), eq(teams.status, "approved"), inArray(teams.provider, ["football-data", ...BRAZIL_PROVIDERS])));
}

/**
 * Estádio do jogo: pelo nome informado pela fonte (com os apelidos conhecidos); senão o estádio já conhecido do
 * mandante; senão pelo nome do time. O estádio achado pelo nome fica gravado no time (próximos jogos sem local).
 */
export async function stadiumOf(venueName: string | null, home: LinkedTeam, pool: CatalogStadium[]) {
  const venue = catalogVenueName(venueName);
  const fromVenue = findVenue(venue, pool);
  if (fromVenue && !home.homeStadiumId) {
    await db.update(teams).set({ homeStadiumId: fromVenue }).where(and(eq(teams.id, home.id), isNull(teams.homeStadiumId)));
    home.homeStadiumId = fromVenue;
  }
  return fromVenue ?? home.homeStadiumId ?? findTeamStadium({ name: home.name, shortName: null, venue, country: "BRA" }, pool);
}

export type MatchValues = {
  sport: "futebol";
  competitionCode: string;
  utcDate: Date;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number | null;
  awayScore: number | null;
  stadiumId: string | null;
};

/** Mesmo confronto (mesmos times) a até 3 dias: é o mesmo jogo, mesmo que uma fonte esteja com o horário antigo. */
const SAME_TEAMS_MS = 3 * 24 * 60 * 60 * 1000;
/** Mesmo estádio a até 3 h: é o mesmo jogo, mesmo que os times não tenham sido reconhecidos como iguais. */
const SAME_VENUE_MS = 3 * 60 * 60 * 1000;

/**
 * Grava o jogo: 1) a linha da própria fonte, se já existe; 2) senão, o mesmo jogo vindo da outra fonte
 * (atualiza horário, status e placar, sem trocar times nem competição); 3) senão, um jogo novo.
 * Devolve "own" | "twin" | "new".
 */
export async function upsertBrazilMatch(values: MatchValues, provider: BrazilProvider, providerId: string) {
  const [own] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(and(eq(matches.provider, provider), eq(matches.providerId, providerId)))
    .limit(1);
  if (own) {
    await db.update(matches).set(values).where(eq(matches.id, own.id));
    return "own" as const;
  }

  const t = values.utcDate.getTime();
  const near = (ms: number) => between(matches.utcDate, new Date(t - ms), new Date(t + ms));
  const [twin] = await db
    .select({ id: matches.id, stadiumId: matches.stadiumId })
    .from(matches)
    .where(
      and(
        ne(matches.provider, provider),
        inArray(matches.provider, [...BRAZIL_PROVIDERS]),
        eq(matches.sport, "futebol"),
        or(
          and(eq(matches.homeTeamId, values.homeTeamId), eq(matches.awayTeamId, values.awayTeamId), near(SAME_TEAMS_MS)),
          values.stadiumId ? and(eq(matches.stadiumId, values.stadiumId), near(SAME_VENUE_MS)) : undefined,
        ),
      ),
    )
    .limit(1);
  if (twin) {
    await db
      .update(matches)
      .set({
        utcDate: values.utcDate,
        status: values.status,
        homeScore: values.homeScore,
        awayScore: values.awayScore,
        stadiumId: twin.stadiumId ?? values.stadiumId,
      })
      .where(eq(matches.id, twin.id));
    return "twin" as const;
  }

  await db.insert(matches).values({ ...values, provider, providerId });
  return "new" as const;
}
