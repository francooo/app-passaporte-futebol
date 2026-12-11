import { NextResponse } from "next/server";
import { leaguesDueForSync, syncLeague } from "@/lib/catalog/leagues";
import { countriesDueForSync, syncCountry, syncCountryList } from "@/lib/catalog/sync";

// Wikidata é lento: dá tempo para alguns países por execução.
export const maxDuration = 300;

const BUDGET_MS = 200_000;
const MAX_COUNTRIES = 15;
/** Depois dos estádios, a 1ª divisão dos países sincronizados há mais tempo (até 270 s no total). */
const LEAGUE_BUDGET_MS = 270_000;
const MAX_LEAGUES = 12;

/**
 * Job diário (vercel.json): atualiza os países sincronizados há mais tempo.
 * A Vercel chama com "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  // Uma vez por semana (domingo), atualiza também a lista de países.
  if (new Date().getUTCDay() === 0) await syncCountryList();

  const done: Array<{ iso3: string; imported?: number; error?: string }> = [];
  for (const { iso3 } of await countriesDueForSync(MAX_COUNTRIES)) {
    if (Date.now() - started > BUDGET_MS) break;
    try {
      const r = await syncCountry(iso3);
      done.push({ iso3, imported: r.imported });
    } catch (error) {
      done.push({ iso3, error: (error as Error).message.slice(0, 160) });
    }
  }
  const leagues: Array<{ iso3: string; status?: string; clubs?: number; error?: string }> = [];
  for (const iso3 of await leaguesDueForSync(MAX_LEAGUES)) {
    if (Date.now() - started > LEAGUE_BUDGET_MS) break;
    try {
      const r = await syncLeague(iso3);
      leagues.push({ iso3, status: r.status, clubs: r.clubs });
    } catch (error) {
      leagues.push({ iso3, error: (error as Error).message.slice(0, 160) });
    }
  }
  return NextResponse.json({ done, leagues, seconds: Math.round((Date.now() - started) / 1000) });
}
