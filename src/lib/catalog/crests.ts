import { and, desc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { countries, countryLeagues, leagueClubs, stadiums } from "@/db/schema";
import { ApiFootballError, apiFootball, apiFootballCallsLeft } from "@/lib/matches/api-football";
import { leaguesForCountry, matchCrests, type CrestClub } from "./crest-match";

/**
 * Escudos que faltam nos clubes da 1ª divisão (ligas vindas do Wikidata, cujo logo livre no Commons é raro):
 * usa o logo dos times da mesma liga na API-Football (temporada 2024 do plano gratuito).
 * Custo: 1 requisição para a lista de ligas do mundo + 1 ou 2 por país (1ª liga e, se sobrar muito clube
 * sem escudo, a seguinte, para os que subiram). Cada país é revisto no máximo a cada RECHECK_DAYS.
 */

const RECHECK_DAYS = 30;
/** Sobrando pelo menos este número de clubes sem escudo, tenta também a 2ª liga do país. */
const SECOND_LEAGUE_MIN = 3;
/** Requisições deixadas para os jogos (véspera do Brasil e resultados), que dividem a cota diária. */
const RESERVE_FOR_MATCHES = 25;

export type CrestFillResult = { iso3: string; missing: number; filled: number; leagues: string[]; error?: string };

/** Países com clubes atuais sem escudo e não revistos há RECHECK_DAYS, dos que têm mais faltas para os que têm menos. */
async function countriesMissingCrests(ignoreRecheck: boolean) {
  const cutoff = new Date(Date.now() - RECHECK_DAYS * 86_400_000);
  return db
    .select({ iso3: countryLeagues.country, iso2: countries.iso2, missing: sql<number>`count(*)::int` })
    .from(countryLeagues)
    .innerJoin(countries, eq(countries.iso3, countryLeagues.country))
    .innerJoin(leagueClubs, eq(leagueClubs.country, countryLeagues.country))
    .where(
      and(
        isNotNull(countryLeagues.publishedAt),
        ignoreRecheck ? undefined : or(isNull(countryLeagues.crestsCheckedAt), lt(countryLeagues.crestsCheckedAt, cutoff)),
        isNull(leagueClubs.crestUrl),
        currentClub(),
      ),
    )
    .groupBy(countryLeagues.country, countries.iso2)
    .orderBy(desc(sql`count(*)`));
}

function currentClub() {
  return and(
    sql`${leagueClubs.override} is distinct from 'excluir'`,
    or(eq(leagueClubs.lastSeenAt, countryLeagues.publishedAt), eq(leagueClubs.override, "incluir")),
  );
}

export async function fillCrestsFromApiFootball(opts: { maxCalls: number; only?: string[] }): Promise<CrestFillResult[]> {
  let calls = 0;
  const results: CrestFillResult[] = [];
  const maxCalls = Math.min(opts.maxCalls, (await apiFootballCallsLeft()) - RESERVE_FOR_MATCHES);
  // Países pedidos pelo nome são buscados de novo mesmo se revistos há pouco
  let due = await countriesMissingCrests(Boolean(opts.only?.length));
  if (opts.only?.length) due = due.filter((c) => opts.only!.includes(c.iso3));
  if (due.length === 0 || maxCalls < 2) return results;

  calls++;
  const all = await apiFootball.allLeagues();

  for (const country of due) {
    if (calls >= maxCalls) break;
    const result: CrestFillResult = { iso3: country.iso3, missing: country.missing, filled: 0, leagues: [] };
    results.push(result);
    try {
      const open = await clubsWithoutCrest(country.iso3);
      for (const league of country.iso2 ? leaguesForCountry(all, country.iso2) : []) {
        const isSecond = result.leagues.length > 0;
        if (isSecond && open.length < SECOND_LEAGUE_MIN) break;
        if (calls >= maxCalls) break;
        calls++;
        const teams = (await apiFootball.teamsOf(league.league.id)).filter((t) => !t.team.national);
        result.leagues.push(`${league.league.id} ${league.league.name}`);
        const found = matchCrests(
          open,
          teams.map((t) => ({ name: t.team.name, logo: t.team.logo, venueName: t.venue?.name ?? null })),
        );
        if (found.size) {
          await db.batch(
            [...found].map(([id, logo]) =>
              db
                .update(leagueClubs)
                .set({ crestUrl: logo, crestAuthor: null, crestLicense: null, crestPageUrl: null })
                .where(and(eq(leagueClubs.id, id), isNull(leagueClubs.crestUrl))),
            ) as unknown as Parameters<typeof db.batch>[0],
          );
          result.filled += found.size;
          open.splice(0, open.length, ...open.filter((c) => !found.has(c.id)));
        }
      }
      await db.update(countryLeagues).set({ crestsCheckedAt: new Date() }).where(eq(countryLeagues.country, country.iso3));
    } catch (error) {
      result.error = (error as Error).message.slice(0, 160);
      // Cota da API acabou: para aqui; o país é tentado de novo na próxima execução
      if (error instanceof ApiFootballError && error.status === 429) break;
    }
  }
  return results;
}

async function clubsWithoutCrest(iso3: string): Promise<CrestClub[]> {
  return db
    .select({ id: leagueClubs.id, name: leagueClubs.name, shortName: leagueClubs.shortName, stadiumName: stadiums.name })
    .from(leagueClubs)
    .innerJoin(countryLeagues, eq(countryLeagues.country, leagueClubs.country))
    .leftJoin(stadiums, eq(stadiums.id, leagueClubs.stadiumId))
    .where(and(eq(leagueClubs.country, iso3), isNull(leagueClubs.crestUrl), currentClub()));
}
