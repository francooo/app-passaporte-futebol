import { NextResponse } from "next/server";
import { fillCrestsFromApiFootball } from "@/lib/catalog/crests";
import { apiFootballEnabled } from "@/lib/matches/api-football";

// Requisições espaçadas de 6,5 s (limite por minuto da API-Football): 30 cabem em ~200 s.
export const maxDuration = 300;

/** A cota diária (90) é dividida com os jogos do cron matches-sync, que roda depois. */
const MAX_CALLS = 30;

/**
 * Job diário (vercel.json): preenche escudos que faltam nos clubes da 1ª divisão com o logo da API-Football.
 * A Vercel chama com "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!apiFootballEnabled()) return NextResponse.json({ crests: [], skipped: "API_FOOTBALL_KEY ausente" });

  const started = Date.now();
  const results = await fillCrestsFromApiFootball({ maxCalls: MAX_CALLS });
  return NextResponse.json({
    crests: results.map((r) => ({ iso3: r.iso3, filled: r.filled, missing: r.missing, error: r.error })),
    seconds: Math.round((Date.now() - started) / 1000),
  });
}
