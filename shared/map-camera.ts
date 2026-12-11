/**
 * Câmera e agrupamento do mapa do país (site e app usam a mesma matemática).
 * Coordenadas do mapa: unidades do viewBox. Câmera: tela = ponto × k + t.
 */

export type Camera = { k: number; tx: number; ty: number };
export type Point = { x: number; y: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 40;
/** Zoom do "voo" até um estádio da 1ª divisão. */
export const FOCUS_ZOOM = 6;

export const IDENTITY: Camera = { k: 1, tx: 0, ty: 0 };

/**
 * Limita a câmera. `width`/`height` = janela visível; `contentW`/`contentH` = tamanho do mapa (padrão: igual à janela).
 * Em cada eixo: se o mapa com zoom cabe na janela, fica centralizado; senão, não deixa arrastar para o vazio.
 * Worklet: o app chama na UI thread durante os gestos.
 */
export function clampCamera(c: Camera, width: number, height: number, contentW = width, contentH = height): Camera {
  "worklet";
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k));
  const clamp = (t: number, view: number, content: number) => {
    const size = content * k;
    if (size <= view) return (view - size) / 2;
    return Math.min(0, Math.max(view - size, t));
  };
  return { k, tx: clamp(c.tx, width, contentW), ty: clamp(c.ty, height, contentH) };
}

/** Enquadramento inicial: zoom 1, mapa centralizado na janela. */
export function homeCamera(width: number, height: number, contentW = width, contentH = height): Camera {
  "worklet";
  return clampCamera(IDENTITY, width, height, contentW, contentH);
}

/** Zoom mantendo fixo o ponto da tela (cx, cy): roda do mouse, pinça, duplo toque. */
export function zoomAround(
  c: Camera,
  factor: number,
  cx: number,
  cy: number,
  width: number,
  height: number,
  contentW = width,
  contentH = height,
): Camera {
  "worklet";
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k * factor));
  const ratio = k / c.k;
  return clampCamera({ k, tx: cx - (cx - c.tx) * ratio, ty: cy - (cy - c.ty) * ratio }, width, height, contentW, contentH);
}

/** Câmera que põe o ponto no centro da área visível com zoom k. */
export function centerOn(p: Point, k: number, width: number, height: number, contentW = width, contentH = height): Camera {
  "worklet";
  return clampCamera({ k, tx: width / 2 - p.x * k, ty: height / 2 - p.y * k }, width, height, contentW, contentH);
}

export const easeOutCubic = (t: number) => {
  "worklet";
  return 1 - Math.pow(1 - t, 3);
};

/**
 * Passo do voo: zoom em escala logarítmica e o centro da vista em linha reta (no mapa),
 * para o estádio de destino não escapar da tela no meio do caminho. Worklet: o app roda na UI thread.
 */
export function lerpCamera(a: Camera, b: Camera, t: number, width: number, height: number): Camera {
  "worklet";
  const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * t);
  const ax = (width / 2 - a.tx) / a.k;
  const ay = (height / 2 - a.ty) / a.k;
  const bx = (width / 2 - b.tx) / b.k;
  const by = (height / 2 - b.ty) / b.k;
  const cx = ax + (bx - ax) * t;
  const cy = ay + (by - ay) * t;
  return { k, tx: width / 2 - cx * k, ty: height / 2 - cy * k };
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
 * Zoom ao tocar numa bolha: aproxima até os pinos se separarem (distância mínima entre eles passa do
 * diâmetro do pino, em unidades do viewBox), sem deixar estádios da bolha fora da tela e sem passar de
 * MAX_ZOOM. Centraliza no meio da caixa dos estádios. Devolve null quando não dá para aproximar mais:
 * aí a interface mostra a lista dos estádios da bolha.
 */
export function zoomIntoCluster(
  points: Point[],
  pinDiameter: number,
  current: number,
  width: number,
  height: number,
): { k: number; center: Point } | null {
  let nearest = Infinity;
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      nearest = Math.min(nearest, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y));
  const needed = Number.isFinite(nearest) ? (pinDiameter * 1.15) / Math.max(nearest, 1e-6) : current;
  const b = boundsOf(points);
  // Caixa da bolha + margem de um pino de cada lado cabendo na área visível
  // (o pino tem tamanho fixo na tela: a margem não escala com o zoom)
  const fitAxis = (span: number, size: number) => (span > 0 ? Math.max(1, size - pinDiameter * 2) / span : Infinity);
  const fit = Math.min(fitAxis(b.x1 - b.x0, width), fitAxis(b.y1 - b.y0, height));
  const k = Math.min(MAX_ZOOM, fit, Math.max(current * 1.5, needed));
  return k > current * 1.05 ? { k, center: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } } : null;
}
