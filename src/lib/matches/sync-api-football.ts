import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { competitions, matches, stadiums, teams } from "@/db/schema";
import { apiFootball, type AfFixture } from "./api-football";
import { afStatusToFd, catalogVenueName, competitionName, isExtraBrazilianFixture } from "./api-football-parse";
import { findVenue, freePlanDays } from "./api-sports-parse";
import { findTeamStadium, type CatalogStadium } from "./link";

/**
 * Jogos brasileiros que a football-data não cobre (estaduais, Série B, Copa do Brasil…), pela API-Football.
 * O plano gratuito só aceita datas de ontem a amanhã: o jogo aparece no "próximo jogo" do estádio na véspera
 * (decisão do usuário, 2026-12-28). 3 requisições por dia (uma por data), dentro da cota diária.
 * Status no vocabulário da football-data (afStatusToFd): os próximos jogos e o placar dos carimbos funcionam igual.
 */

const PROVIDER = "api-football";

type Linked = { id: string; homeStadiumId: string | null; name: string };

async function brazilStadiums(): Promise<CatalogStadium[]> {
  const rows = await db
    .select({ id: stadiums.id, name: stadiums.name, country: stadiums.country, capacity: stadiums.capacity, clubs: stadiums.clubs })
    .from(stadiums)
    .where(and(eq(stadiums.status, "approved"), eq(stadiums.country, "BRA"), sql`'futebol' = any(${stadiums.sports})`));
  return rows.map((r) => ({ ...r, clubs: r.clubs ?? [] }));
}

async function upsertTeam(t: AfFixture["teams"]["home"], cache: Map<number, Linked>): Promise<Linked> {
  const hit = cache.get(t.id);
  if (hit) return hit;
  const values = { name: t.name, crestUrl: t.logo ?? null, country: "BRA", sport: "futebol" as const, kind: "club" as const, status: "approved" as const };
  const [row] = await db
    .insert(teams)
    .values({ ...values, provider: PROVIDER, providerId: String(t.id) })
    .onConflictDoUpdate({ target: [teams.provider, teams.providerId], set: values })
    .returning({ id: teams.id, homeStadiumId: teams.homeStadiumId, name: teams.name });
  cache.set(t.id, row);
  return row;
}

/**
 * Estádio do jogo: pelo nome informado pela API (com os apelidos conhecidos); senão o estádio já conhecido do
 * mandante; senão pelo nome do time. O estádio achado pelo nome fica gravado no time (próximos jogos sem local).
 */
async function stadiumOf(f: AfFixture, home: Linked, pool: CatalogStadium[]) {
  const venue = catalogVenueName(f.fixture.venue?.name ?? null);
  const fromVenue = findVenue(venue, pool);
  if (fromVenue && !home.homeStadiumId) {
    await db.update(teams).set({ homeStadiumId: fromVenue }).where(and(eq(teams.id, home.id), isNull(teams.homeStadiumId)));
    home.homeStadiumId = fromVenue;
  }
  return fromVenue ?? home.homeStadiumId ?? findTeamStadium({ name: home.name, shortName: null, venue, country: "BRA" }, pool);
}

async function ensureCompetition(f: AfFixture, seen: Set<string>) {
  const code = `af-${f.league.id}`;
  if (seen.has(code)) return code;
  const values = { name: competitionName(f.league.name), sport: "futebol" as const, provider: PROVIDER, country: "BRA", emblemUrl: f.league.logo ?? null, lastSyncedAt: new Date(), syncError: null };
  await db.insert(competitions).values({ code, ...values }).onConflictDoUpdate({ target: competitions.code, set: values });
  seen.add(code);
  return code;
}

export async function syncApiFootballBrazil(now = new Date()) {
  const pool = await brazilStadiums();
  const cache = new Map<number, Linked>();
  const seen = new Set<string>();
  const summary: Array<{ day: string; games?: number; withStadium?: number; error?: string }> = [];
  for (const day of freePlanDays(now)) {
    try {
      const list = (await apiFootball.dayFixtures(day)).filter(isExtraBrazilianFixture);
      let withStadium = 0;
      for (const f of list) {
        const code = await ensureCompetition(f, seen);
        const home = await upsertTeam(f.teams.home, cache);
        const away = await upsertTeam(f.teams.away, cache);
        const stadiumId = await stadiumOf(f, home, pool);
        if (stadiumId) withStadium++;
        const values = {
          sport: "futebol" as const,
          competitionCode: code,
          utcDate: new Date(f.fixture.date),
          status: afStatusToFd(f.fixture.status.short),
          homeTeamId: home.id,
          awayTeamId: away.id,
          homeScore: f.goals.home,
          awayScore: f.goals.away,
          stadiumId,
        };
        await db
          .insert(matches)
          .values({ ...values, provider: PROVIDER, providerId: String(f.fixture.id) })
          .onConflictDoUpdate({ target: [matches.provider, matches.providerId], set: values });
      }
      summary.push({ day, games: list.length, withStadium });
    } catch (error) {
      summary.push({ day, error: (error as Error).message.slice(0, 160) });
    }
  }
  return summary;
}
