import "server-only";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { competitions, teams } from "@/db/schema";
import { apiFootball, type AfFixture } from "./api-football";
import { afStatusToFd, competitionName, isExtraBrazilianFixture } from "./api-football-parse";
import { freePlanDays } from "./api-sports-parse";
import { brazilStadiums, brazilTeams, stadiumOf, upsertBrazilMatch, type LinkedTeam } from "./brazil-link";
import { espnCodeForName, matchTeam } from "./espn-parse";

/**
 * Jogos brasileiros que a football-data não cobre (estaduais, Série B, Copa do Brasil…), pela API-Football.
 * O plano gratuito só aceita datas de ontem a amanhã (decisão do usuário, 2026-12-28): roda depois da ESPN
 * (sync-espn.ts), completa os jogos e estaduais que ela não traz e atualiza os que ela já trouxe, sem duplicar
 * (brazil-link.ts). 3 requisições por dia (uma por data), dentro da cota diária.
 * Status no vocabulário da football-data (afStatusToFd): os próximos jogos e o placar dos carimbos funcionam igual.
 */

const PROVIDER = "api-football";

type Pool = Awaited<ReturnType<typeof brazilTeams>>;

/**
 * Time da API-Football: a linha da própria API (ou o time que já guarda o id dela); senão o mesmo time já
 * cadastrado por outra fonte (pelo nome), que passa a guardar o id; senão um time novo.
 */
async function upsertTeam(t: AfFixture["teams"]["home"], pool: Pool, cache: Map<number, LinkedTeam>): Promise<LinkedTeam> {
  const hit = cache.get(t.id);
  if (hit) return hit;
  const id = String(t.id);
  const [known] = await db
    .select({ id: teams.id, homeStadiumId: teams.homeStadiumId, name: teams.name, provider: teams.provider })
    .from(teams)
    .where(or(and(eq(teams.provider, PROVIDER), eq(teams.providerId, id)), and(eq(teams.apiFootballId, id), eq(teams.country, "BRA"))))
    .limit(1);
  let row: LinkedTeam;
  if (known) {
    if (known.provider === PROVIDER) await db.update(teams).set({ name: t.name, crestUrl: t.logo ?? null }).where(eq(teams.id, known.id));
    row = { id: known.id, homeStadiumId: known.homeStadiumId, name: known.name };
  } else {
    const sameId = matchTeam(t.name, pool.filter((c) => c.provider !== PROVIDER));
    const same = sameId ? pool.find((c) => c.id === sameId) : undefined;
    if (same) {
      await db.update(teams).set({ apiFootballId: id }).where(and(eq(teams.id, same.id), isNull(teams.apiFootballId)));
      row = { id: same.id, homeStadiumId: same.homeStadiumId, name: same.name };
    } else {
      const values = { name: t.name, crestUrl: t.logo ?? null, country: "BRA", sport: "futebol" as const, kind: "club" as const, status: "approved" as const };
      const [created] = await db
        .insert(teams)
        .values({ ...values, provider: PROVIDER, providerId: id })
        .onConflictDoUpdate({ target: [teams.provider, teams.providerId], set: values })
        .returning({ id: teams.id, homeStadiumId: teams.homeStadiumId, name: teams.name });
      row = created;
    }
  }
  cache.set(t.id, row);
  return row;
}

/**
 * Competição do jogo. Se a ESPN tem a mesma (Gaúcho, Paulista, Série B…), o jogo entra nela e o filtro não
 * mostra a competição duas vezes; a linha da ESPN não é alterada.
 */
async function ensureCompetition(f: AfFixture, seen: Set<string>) {
  const name = competitionName(f.league.name);
  const espnCode = espnCodeForName(name);
  const code = espnCode ?? `af-${f.league.id}`;
  if (seen.has(code)) return code;
  const values = { name, sport: "futebol" as const, provider: espnCode ? "espn" : PROVIDER, country: "BRA", emblemUrl: f.league.logo ?? null, lastSyncedAt: new Date(), syncError: null };
  const insert = db.insert(competitions).values({ code, ...values });
  await (espnCode ? insert.onConflictDoNothing() : insert.onConflictDoUpdate({ target: competitions.code, set: values }));
  seen.add(code);
  return code;
}

export async function syncApiFootballBrazil(now = new Date()) {
  const stadiumPool = await brazilStadiums();
  const teamPool = await brazilTeams();
  const cache = new Map<number, LinkedTeam>();
  const seen = new Set<string>();
  const summary: Array<{ day: string; games?: number; withStadium?: number; twins?: number; error?: string }> = [];
  for (const day of freePlanDays(now)) {
    try {
      const list = (await apiFootball.dayFixtures(day)).filter(isExtraBrazilianFixture);
      let withStadium = 0;
      let twins = 0;
      for (const f of list) {
        const code = await ensureCompetition(f, seen);
        const home = await upsertTeam(f.teams.home, teamPool, cache);
        const away = await upsertTeam(f.teams.away, teamPool, cache);
        const stadiumId = await stadiumOf(f.fixture.venue?.name ?? null, home, stadiumPool);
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
        if ((await upsertBrazilMatch(values, PROVIDER, String(f.fixture.id))) === "twin") twins++;
      }
      summary.push({ day, games: list.length, withStadium, twins });
    } catch (error) {
      summary.push({ day, error: (error as Error).message.slice(0, 160) });
    }
  }
  return summary;
}
