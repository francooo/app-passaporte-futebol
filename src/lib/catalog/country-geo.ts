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
let allFeatures: Feature<MultiPolygon | Polygon>[] = [];

function shapeOf(iso3: string): Feature<MultiPolygon> | null {
  if (!byIso) {
    const all = feature(topo, topo.objects.countries) as unknown as { features: Feature<MultiPolygon | Polygon>[] };
    allFeatures = all.features;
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
  /** Países em volta (mesma projeção, recortados), para preencher a janela quando ela é maior que o país. */
  neighbors: string;
  /** Códigos dos países desenhados em `neighbors` (para testes e diagnóstico; não vai para a API). */
  neighborIsos: string[];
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
    ...neighborsOf(iso3, projection.scale(), projection.translate(), height),
    project: (lng, lat) => {
      const p = projection([lng, lat]);
      if (!p) return null;
      const [x, y] = p;
      if (x < fx0 - slack || x > fx1 + slack || y < fy0 - slack || y > fy1 + slack) return null;
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    },
  };
}

/**
 * Janela do mapa: de 0,6 (celular em pé) a 2 (tela larga) de largura por altura. No enquadramento inicial
 * o país fica inteiro e centralizado ("contain"); a folga em volta mostra os vizinhos até a borda da janela.
 */
const VIEW_ASPECT = { min: 0.7, max: 2 };

function neighborsOf(iso3: string, scale: number, translate: [number, number], height: number) {
  const mx = Math.max(PADDING, (height * VIEW_ASPECT.max - MAP_WIDTH) / 2) + PADDING;
  const my = Math.max(PADDING, (MAP_WIDTH / VIEW_ASPECT.min - height) / 2) + PADDING;
  const projection = geoMercator()
    .scale(scale)
    .translate(translate)
    .clipExtent([
      [-mx, -my],
      [MAP_WIDTH + mx, height + my],
    ]);
  const path = geoPath(projection).digits(0);
  const drawn = allFeatures
    .filter((f) => String(f.id) !== iso3)
    .map((f) => ({ iso: String(f.id), d: thinPath(path(f) ?? "", 3) }))
    .filter((n) => n.d);
  return { neighbors: drawn.map((n) => n.d).join(""), neighborIsos: drawn.map((n) => n.iso) };
}

/**
 * Simplifica um path "M x,y L x,y … Z" (saída do d3 com digits(0)): descarta pontos a menos de `min`
 * unidades do último mantido e anéis pequenos demais (ilhotas com menos de 3 pontos ou caixa menor que 2×`min`). Os vizinhos são só contexto: perder
 * detalhe da costa não importa, e o JSON da API fica bem menor.
 */
export function thinPath(d: string, min: number): string {
  const out: string[] = [];
  for (const ring of d.split("M").filter(Boolean)) {
    const pts = ring
      .replace(/Z$/, "")
      .split("L")
      .map((xy) => xy.split(",").map(Number) as [number, number]);
    const kept: [number, number][] = [];
    for (const p of pts) {
      const last = kept[kept.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= min) kept.push(p);
    }
    const xs = kept.map((p) => p[0]);
    const ys = kept.map((p) => p[1]);
    const big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) >= min * 2;
    if (kept.length >= 3 && big) out.push(`M${kept.map((p) => p.join(",")).join("L")}Z`);
  }
  return out.join("");
}
