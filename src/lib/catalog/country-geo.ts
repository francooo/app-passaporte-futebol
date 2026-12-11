/**
 * Contorno do país e posição dos estádios no mapa do país (Natural Earth 50m, data/countries-50m.json).
 * Só no servidor: o site e o app recebem o desenho pronto (path SVG + x,y num viewBox).
 * Imports relativos: testado em country-geo.test.ts (o vitest não resolve "@/").
 */
import { geoArea, geoBounds, geoContains, geoMercator, geoPath } from "d3-geo";
import type { Feature, MultiPolygon, Polygon, Position } from "geojson";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import shapes from "../../../data/countries-50m.json";

/** Largura fixa do viewBox; a altura acompanha o formato do país. */
export const MAP_WIDTH = 1000;
const PADDING = 28;

const topo = shapes as unknown as Topology<{ countries: GeometryCollection }>;
let byIso: Map<string, Feature<MultiPolygon>> | null = null;

function shapeOf(iso3: string): Feature<MultiPolygon> | null {
  if (!byIso) {
    const all = feature(topo, topo.objects.countries) as unknown as { features: Feature<MultiPolygon | Polygon>[] };
    byIso = new Map(
      all.features.map((f) => [
        String(f.id),
        {
          ...f,
          geometry: f.geometry.type === "Polygon" ? { type: "MultiPolygon", coordinates: [f.geometry.coordinates] } : f.geometry,
        } as Feature<MultiPolygon>,
      ]),
    );
  }
  return byIso.get(iso3) ?? null;
}

const polygon = (coordinates: Position[][]): Feature<Polygon> => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates } });

/**
 * Território principal: o maior polígono, mais as ilhas/partes que têm estádio e ficam perto dele
 * (Córsega entra; Guiana Francesa e Reunião não). Assim o enquadramento não fica minúsculo.
 */
export function mainTerritory(shape: Feature<MultiPolygon>, points: Array<[number, number]>): Feature<MultiPolygon> {
  const parts = shape.geometry.coordinates.map((c) => ({ coords: c, feature: polygon(c), area: geoArea(polygon(c)) }));
  parts.sort((a, b) => b.area - a.area);
  const main = parts[0];
  const [[west, south], [east, north]] = geoBounds(main.feature);
  const reach = Math.max(east - west, north - south, 2);
  const near = (p: (typeof parts)[number]) => {
    const [[w, s], [e, n]] = geoBounds(p.feature);
    const dx = Math.max(0, w - east, west - e);
    const dy = Math.max(0, s - north, south - n);
    return Math.hypot(dx, dy) <= reach;
  };
  const keep = parts.filter(
    (p, i) => i === 0 || (near(p) && (p.area > main.area * 0.005 || points.some((pt) => geoContains(p.feature, pt)))),
  );
  return { ...shape, geometry: { type: "MultiPolygon", coordinates: keep.map((p) => p.coords) } };
}

export type CountryProjection = {
  viewBox: string;
  outline: string;
  /** Posição no viewBox, ou null quando o ponto fica fora do território principal enquadrado. */
  project: (lng: number, lat: number) => { x: number; y: number } | null;
};

export function projectCountry(iso3: string, points: Array<[number, number]>): CountryProjection | null {
  const shape = shapeOf(iso3);
  if (!shape) return null;
  const framed = mainTerritory(shape, points);
  const projection = geoMercator().fitWidth(MAP_WIDTH - PADDING * 2, framed);
  const path = geoPath(projection).digits(1);
  const [[x0, y0], [, y1]] = path.bounds(framed);
  // Encaixa o desenho com margem; países muito "deitados" ganham altura mínima
  const height = Math.max(Math.round(y1 - y0 + PADDING * 2), Math.round(MAP_WIDTH * 0.45));
  const [tx, ty] = projection.translate();
  projection.translate([tx - x0 + PADDING, ty - y0 + (height - (y1 - y0)) / 2]);
  const outline = path(framed) ?? "";
  const [[fx0, fy0], [fx1, fy1]] = path.bounds(framed);
  const slack = 12;
  return {
    viewBox: `0 0 ${MAP_WIDTH} ${height}`,
    outline,
    project: (lng, lat) => {
      const p = projection([lng, lat]);
      if (!p) return null;
      const [x, y] = p;
      if (x < fx0 - slack || x > fx1 + slack || y < fy0 - slack || y > fy1 + slack) return null;
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    },
  };
}
