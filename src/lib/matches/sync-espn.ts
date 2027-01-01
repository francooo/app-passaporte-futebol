import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { competitions, teams } from "@/db/schema";
import { brazilStadiums, brazilTeams, stadiumOf, upsertBrazilMatch, type LinkedTeam } from "./brazil-link";
import { espn } from "./espn";
import { ESPN_LEAGUES, matchTeam, monthsBetween, parseEspnEvent, type EspnGame, type EspnTeam } from "./espn-parse";
import { UPCOMING_SYNC_DAYS } from "./upcoming";

/**
 * Estaduais (Gaúcho, Paulista, Carioca, Mineiro), Série B e Copa do Brasil pela API pública da ESPN, com semanas
 * de antecedência: os próximos 30 dias aparecem no "próximo jogo" do estádio e no registro. Os últimos 3 dias
 * também são relidos, para o placar dos carimbos. 1 chamada por liga e mês (12 a 18 por dia).
 * A API-Football da véspera roda depois e completa o que faltar aqui (sem duplicar: brazil-link.ts).
 */

const PROVIDER = "espn";
const PAST_DAYS = 3;

type Pool = Awaited<ReturnType<typeof brazilTeams>>;

/**
 * Time da ESPN: a linha da própria ESPN; senão o mesmo time já cadastrado por outra fonte (pelo nome), que
 * ganha o escudo se não tiver; senão um time novo.
 */
async function teamOf(t: EspnTeam, pool: Pool, cache: Map<string, LinkedTeam>): Promise<LinkedTeam> {
  const hit = cache.get(t.id);
  if (hit) return hit;
  const [own] = await db
    .select({ id: teams.id, homeStadiumId: teams.homeStadiumId, name: teams.name })
    .from(teams)
    .where(and(eq(teams.provider, PROVIDER), eq(teams.providerId, t.id)))
    .limit(1);
  let row: LinkedTeam;
  if (own) {
    if (t.logo) await db.update(teams).set({ crestUrl: t.logo }).where(eq(teams.id, own.id));
    row = own;
  } else {
    const sameId = matchTeam(t.name, pool.filter((c) => c.provider !== PROVIDER));
    const same = sameId ? pool.find((c) => c.id === sameId) : undefined;
    if (same) {
      if (t.logo && !same.crestUrl) await db.update(teams).set({ crestUrl: t.logo }).where(and(eq(teams.id, same.id), isNull(teams.crestUrl)));
      row = { id: same.id, homeStadiumId: same.homeStadiumId, name: same.name };
    } else {
      const values = { name: t.name, crestUrl: t.logo, country: "BRA", sport: "futebol" as const, kind: "club" as const, status: "approved" as const };
      const [created] = await db
        .insert(teams)
        .values({ ...values, provider: PROVIDER, providerId: t.id })
        .onConflictDoUpdate({ target: [teams.provider, teams.providerId], set: values })
        .returning({ id: teams.id, homeStadiumId: teams.homeStadiumId, name: teams.name });
      row = created;
      pool.push({ ...created, shortName: null, provider: PROVIDER, crestUrl: t.logo });
    }
  }
  cache.set(t.id, row);
  return row;
}

async function ensureCompetition(code: string, name: string, emblemUrl: string | null) {
  const values = { name, sport: "futebol" as const, provider: PROVIDER, country: "BRA", emblemUrl, lastSyncedAt: new Date(), syncError: null };
  await db.insert(competitions).values({ code, ...values }).onConflictDoUpdate({ target: competitions.code, set: values });
}

export async function syncEspnBrazil(now = new Date()) {
  const from = new Date(now.getTime() - PAST_DAYS * 86_400_000);
  const to = new Date(now.getTime() + UPCOMING_SYNC_DAYS * 86_400_000);
  const stadiumPool = await brazilStadiums();
  const teamPool = await brazilTeams();
  const cache = new Map<string, LinkedTeam>();
  const summary: Array<{ league: string; games?: number; withStadium?: number; twins?: number; error?: string }> = [];

  for (const league of ESPN_LEAGUES) {
    try {
      const games: EspnGame[] = [];
      let logo: string | null = null;
      for (const month of monthsBetween(from, to)) {
        const r = await espn.month(league.slug, month);
        logo ??= r.logo;
        for (const e of r.events) {
          const g = parseEspnEvent(e);
          if (g && g.utcDate >= from && g.utcDate <= to) games.push(g);
        }
      }
      if (games.length === 0) {
        summary.push({ league: league.code, games: 0 });
        continue;
      }
      await ensureCompetition(league.code, league.name, logo);
      let withStadium = 0;
      let twins = 0;
      for (const g of games) {
        const home = await teamOf(g.home, teamPool, cache);
        const away = await teamOf(g.away, teamPool, cache);
        const stadiumId = await stadiumOf(g.venue, home, stadiumPool);
        if (stadiumId) withStadium++;
        const values = {
          sport: "futebol" as const,
          competitionCode: league.code,
          utcDate: g.utcDate,
          status: g.status,
          homeTeamId: home.id,
          awayTeamId: away.id,
          homeScore: g.homeScore,
          awayScore: g.awayScore,
          stadiumId,
        };
        if ((await upsertBrazilMatch(values, PROVIDER, g.id)) === "twin") twins++;
      }
      summary.push({ league: league.code, games: games.length, withStadium, twins });
    } catch (error) {
      summary.push({ league: league.code, error: (error as Error).message.slice(0, 160) });
    }
  }
  return summary;
}
