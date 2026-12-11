import { NextResponse } from "next/server";
import { withModerator } from "@/lib/api-route";
import { leagueSuggestions } from "@/lib/catalog/league-moderation";

type Ctx = RouteContext<"/api/moderation/leagues/[iso3]/sugestoes">;

export const maxDuration = 60;

/** GET /api/moderation/leagues/:iso3/sugestoes — ligas masculinas do país no Wikidata. */
export async function GET(request: Request, { params }: Ctx) {
  return withModerator(request, async () => NextResponse.json(await leagueSuggestions((await params).iso3.toUpperCase())));
}
