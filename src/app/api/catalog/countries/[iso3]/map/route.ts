import { NextResponse } from "next/server";
import type { CountryMap } from "@shared/api-types";
import { countryMapData } from "@/lib/catalog/country-map";

/** Mapa do país: contorno, pinos da 1ª divisão (miniatura + zoom) e os demais estádios de futebol. */
export async function GET(_request: Request, ctx: RouteContext<"/api/catalog/countries/[iso3]/map">) {
  const { iso3 } = await ctx.params;
  const data = /^[A-Z]{3}$/.test(iso3) ? await countryMapData(iso3) : null;
  if (!data) return NextResponse.json({ error: "País não encontrado" }, { status: 404 });
  return NextResponse.json<CountryMap>(data, {
    headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
