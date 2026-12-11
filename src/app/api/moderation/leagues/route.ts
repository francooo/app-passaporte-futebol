import { NextResponse } from "next/server";
import { withModerator } from "@/lib/api-route";
import { leagueOverview } from "@/lib/catalog/league-moderation";

/** GET /api/moderation/leagues — países com estádios e a situação da 1ª divisão. */
export async function GET(request: Request) {
  return withModerator(request, async () => NextResponse.json(await leagueOverview()));
}
