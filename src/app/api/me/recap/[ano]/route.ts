import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-auth";
import { withUser } from "@/lib/api-route";
import { recapImagePath } from "@/lib/recap-share";
import { recapForUser } from "@/lib/visits";

/** GET /api/me/recap/[ano] — retrospectiva do ano e o link da imagem para compartilhar. */
export async function GET(request: Request, { params }: RouteContext<"/api/me/recap/[ano]">) {
  return withUser(request, async (user) => {
    const { ano } = await params;
    if (!/^\d{4}$/.test(ano)) return apiError(404, "not_found", "Ano inválido.");
    const year = Number(ano);
    const recap = await recapForUser(user.id, year);
    if (!recap) return apiError(404, "not_found", `Nenhum carimbo em ${year}.`);
    const imageUrl = new URL(recapImagePath(user.id, year), request.url).toString();
    return NextResponse.json({ recap, imageUrl }, { headers: { "Cache-Control": "private, no-store" } });
  });
}
