/**
 * Câmera e agrupamento do mapa do país (site e app usam a mesma matemática).
 * Coordenadas do mapa: unidades do viewBox. Câmera: tela = ponto × k + t.
 */

export type Camera = { k: number; tx: number; ty: number };
export type Point = { x: number; y: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 24;
/** Zoom do "voo" até um estádio da 1ª divisão. */
export const FOCUS_ZOOM = 6;

export const IDENTITY: Camera = { k: 1, tx: 0, ty: 0 };

/** Mantém o mapa preenchendo a área visível (sem arrastar para o vazio). */
export function clampCamera(c: Camera, width: number, height: number): Camera {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k));
  const clamp = (t: number, size: number) => Math.min(0, Math.max(size - size * k, t));
  return { k, tx: clamp(c.tx, width), ty: clamp(c.ty, height) };
}

/** Zoom mantendo fixo o ponto da tela (cx, cy): roda do mouse, pinça, duplo toque. */
export function zoomAround(c: Camera, factor: number, cx: number, cy: number, width: number, height: number): Camera {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k * factor));
  const ratio = k / c.k;
  return clampCamera({ k, tx: cx - (cx - c.tx) * ratio, ty: cy - (cy - c.ty) * ratio }, width, height);
}

/** Câmera que põe o ponto no centro da área visível com zoom k. */
export function centerOn(p: Point, k: number, width: number, height: number): Camera {
  return clampCamera({ k, tx: width / 2 - p.x * k, ty: height / 2 - p.y * k }, width, height);
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function lerpCamera(a: Camera, b: Camera, t: number): Camera {
  // Zoom interpolado em escala logarítmica: o voo parece uniforme
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t);
  return { k, tx: a.tx + (b.tx - a.tx) * t, ty: a.ty + (b.ty - a.ty) * t };
}

export type Cluster<T> = Point & { items: T[] };

/**
 * Agrupa pinos que se sobrepõem: dois pinos a menos de `minDistance` (unidades do mapa) viram uma bolha "+N".
 * Guloso e estável (mesma entrada → mesma saída), suficiente para dezenas de pinos.
 */
export function clusterPins<T extends Point>(pins: T[], minDistance: number): Cluster<T>[] {
  let clusters: Cluster<T>[] = pins.map((p) => ({ x: p.x, y: p.y, items: [p] }));
  let merged = true;
  while (merged) {
    merged = false;
    const next: Cluster<T>[] = [];
    for (const c of clusters) {
      const near = next.find((n) => Math.hypot(n.x - c.x, n.y - c.y) < minDistance);
      if (!near) {
        next.push({ ...c, items: [...c.items] });
        continue;
      }
      const total = near.items.length + c.items.length;
      near.x = (near.x * near.items.length + c.x * c.items.length) / total;
      near.y = (near.y * near.items.length + c.y * c.items.length) / total;
      near.items.push(...c.items);
      merged = true;
    }
    clusters = next;
  }
  return clusters;
}

/** Caixa que envolve os pontos (para dar zoom até separar uma bolha). */
export function boundsOf(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * Zoom ao tocar numa bolha: o suficiente para os pinos se separarem (distância mínima entre eles
 * passa do diâmetro do pino, em unidades do viewBox), limitado a MAX_ZOOM. Devolve null quando nem no zoom máximo separa:
 * aí a interface mostra a lista dos estádios da bolha.
 */
export function zoomToSeparate(points: Point[], pinDiameter: number, current: number): number | null {
  let nearest = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      nearest = Math.min(nearest, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
  if (!Number.isFinite(nearest)) return current;
  const needed = (pinDiameter * 1.15) / Math.max(nearest, 1e-6);
  if (needed > MAX_ZOOM) return null;
  return Math.max(current * 1.5, needed);
}
