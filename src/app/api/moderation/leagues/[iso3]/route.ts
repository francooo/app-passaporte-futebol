import { NextResponse } from "next/server";
import { moderationLeagueSchema } from "@shared/schemas";
import { apiError } from "@/lib/api-auth";
import { parseBody, withModerator } from "@/lib/api-route";
import { leagueDetail, moderateLeague } from "@/lib/catalog/league-moderation";

type Ctx = RouteContext<"/api/moderation/leagues/[iso3]">;

// "Sincronizar" e "escolher" consultam o Wikidata
export const maxDuration = 120;

/** GET /api/moderation/leagues/:iso3 — liga e clubes do país. */
export async function GET(request: Request, { params }: Ctx) {
  return withModerator(request, async () => {
    const detail = await leagueDetail((await params).iso3.toUpperCase());
    return detail ? NextResponse.json(detail) : apiError(404, "not_found", "País não encontrado.");
  });
}

/** POST /api/moderation/leagues/:iso3 { action: escolher | confirmar | sincronizar | excluir | incluir | restaurar | estadio } */
export async function POST(request: Request, { params }: Ctx) {
  return withModerator(request, async (user) => {
    const iso3 = (await params).iso3.toUpperCase();
    const body = await parseBody(request, moderationLeagueSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await moderateLeague(user.id, iso3, body.data));
  });
}
