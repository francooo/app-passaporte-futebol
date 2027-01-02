import { NextResponse } from "next/server";
import type { VisitedSummary } from "@shared/api-types";
import { withUser } from "@/lib/api-route";
import { visitedSummary } from "@/lib/catalog/country-map";

/** Países e estádios carimbados pelo usuário (mapa-múndi e pinos do mapa do país). */
export async function GET(request: Request) {
  return withUser(request, async (user) =>
    NextResponse.json<VisitedSummary>(await visitedSummary(user.id), { headers: { "Cache-Control": "private, no-store" } }),
  );
}
