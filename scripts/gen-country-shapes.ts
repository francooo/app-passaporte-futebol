/**
 * Gera data/countries-50m.json (TopoJSON simplificado) a partir do Natural Earth 50m (domínio público):
 *   npm run gen:country-shapes -- caminho/ne_50m_admin_0_countries.geojson
 * Fonte: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson
 * Cada país usa o mesmo ISO3 do catálogo (countries.iso3). Usado só no servidor (mapa do país).
 */
import fs from "node:fs";
import path from "node:path";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { quantize } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, quantile, simplify } from "topojson-simplify";

type Props = { ISO_A3: string; ISO_A3_EH: string; ADM0_A3: string; NAME: string };

/** Códigos do Natural Earth que diferem do catálogo (Wikidata). */
const ALIAS: Record<string, string> = { KOS: "XKS" };

const input = process.argv[2];
if (!input) throw new Error("Informe o caminho do ne_50m_admin_0_countries.geojson");
const source = JSON.parse(fs.readFileSync(input, "utf8")) as FeatureCollection<Polygon | MultiPolygon, Props>;

/** ISO_A3; quando vem -99 (França, Noruega), o ISO_A3_EH só se for do próprio país (não de quem o administra). */
function codeOf(p: Props) {
  const code = p.ISO_A3 !== "-99" ? p.ISO_A3 : p.ISO_A3_EH !== "-99" && p.ISO_A3_EH === p.ADM0_A3 ? p.ISO_A3_EH : p.ADM0_A3;
  return ALIAS[code] ?? code;
}

// Um país pode vir em mais de um recorte: junta tudo num MultiPolygon
const byCode = new Map<string, number[][][][]>();
for (const f of source.features) {
  const code = codeOf(f.properties);
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  byCode.set(code, [...(byCode.get(code) ?? []), ...polys]);
}
const features: Feature<MultiPolygon>[] = [...byCode].map(([code, coordinates]) => ({
  type: "Feature",
  id: code,
  properties: {},
  geometry: { type: "MultiPolygon", coordinates },
}));

const collection: FeatureCollection = { type: "FeatureCollection", features };
const topo = presimplify(topology({ countries: collection }) as unknown as Parameters<typeof presimplify>[0]);
// Mantém ~35% dos pontos com mais área: contornos nítidos no zoom, arquivo ~500 KB
// Quantização (inteiros com deltas) depois de simplificar: o arquivo cai para uma fração
const simplified = quantize(simplify(topo, quantile(topo, 0.65)), 1e5);
const out = path.join(process.cwd(), "data", "countries-50m.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(simplified));
console.log(`${features.length} países → ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
