import { NextResponse } from "next/server";
import { fillCrestsFromApiFootball } from "@/lib/catalog/crests";
import { fillStadiumPhotos } from "@/lib/catalog/photos";
import { apiFootballEnabled } from "@/lib/matches/api-football";

// Requisições espaçadas de 6,5 s (limite por minuto da API-Football): 25 levam ~165 s.
export const maxDuration = 300;

/** Fotos primeiro (Wikimedia, sem cota): até 100 estádios (lotes de 50; um lote leva até ~60 s). */
const PHOTO_LIMIT = 100;
const PHOTO_BUDGET_MS = 45_000;
/** A cota diária (90) é dividida com os jogos do cron matches-sync, que roda depois. */
const MAX_CALLS = 25;

/**
 * Job diário (vercel.json): fotos que faltam nos estádios (Wikipédia/Commons) e escudos que faltam nos clubes da 1ª divisão com o logo da API-Football.
 * A Vercel chama com "Authorization: Bearer $CRON_SECRET".
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  let photos: unknown;
  try {
    photos = await fillStadiumPhotos({ limit: PHOTO_LIMIT, deadline: started + PHOTO_BUDGET_MS });
  } catch (error) {
    photos = { error: (error as Error).message.slice(0, 160) };
  }
  if (!apiFootballEnabled()) return NextResponse.json({ photos, crests: [], skipped: "API_FOOTBALL_KEY ausente" });

  const results = await fillCrestsFromApiFootball({ maxCalls: MAX_CALLS });
  return NextResponse.json({
    photos,
    crests: results.map((r) => ({ iso3: r.iso3, filled: r.filled, missing: r.missing, error: r.error })),
    seconds: Math.round((Date.now() - started) / 1000),
  });
}
