import { describe, expect, it } from "vitest";
import { centerOn, clampCamera, clusterPins, MAX_ZOOM, zoomAround, zoomToSeparate } from "../../../shared/map-camera";

describe("clusterPins", () => {
  it("junta pinos sobrepostos e mantém os distantes", () => {
    const pins = [
      { id: "boca", x: 749.4, y: 720.9 },
      { id: "river", x: 745.4, y: 715.7 },
      { id: "racing", x: 749.2, y: 722.8 },
      { id: "kempes", x: 470.5, y: 536.2 },
    ];
    const clusters = clusterPins(pins, 20);
    expect(clusters).toHaveLength(2);
    const ba = clusters.find((c) => c.items.length === 3)!;
    expect(ba.items.map((p) => p.id).sort()).toEqual(["boca", "racing", "river"]);
    expect(ba.x).toBeCloseTo((749.4 + 745.4 + 749.2) / 3, 5);
    // Com mais zoom (distância menor no mapa), separam
    expect(clusterPins(pins, 1)).toHaveLength(4);
  });

  it("agrupa pelo centro da bolha até estabilizar", () => {
    const pins = [0, 8, 16, 24].map((x) => ({ x, y: 0 }));
    expect(clusterPins(pins, 10).map((c) => c.x)).toEqual([4, 20]);
  });
});

describe("câmera", () => {
  it("centraliza o ponto respeitando os limites", () => {
    const c = centerOn({ x: 500, y: 500 }, 4, 1000, 1000);
    expect(c).toEqual({ k: 4, tx: 500 - 2000, ty: 500 - 2000 });
    // Ponto no canto: não deixa ver o vazio
    expect(centerOn({ x: 0, y: 0 }, 4, 1000, 1000)).toEqual({ k: 4, tx: 0, ty: 0 });
  });

  it("zoom em volta do cursor mantém o ponto sob o cursor", () => {
    const c = zoomAround({ k: 1, tx: 0, ty: 0 }, 2, 300, 400, 1000, 1000);
    expect((300 - c.tx) / c.k).toBeCloseTo(300);
    expect((400 - c.ty) / c.k).toBeCloseTo(400);
  });

  it("limita o zoom", () => {
    expect(clampCamera({ k: 999, tx: 0, ty: 0 }, 100, 100).k).toBe(MAX_ZOOM);
    expect(clampCamera({ k: 0.2, tx: 50, ty: 50 }, 100, 100)).toEqual({ k: 1, tx: 0, ty: 0 });
  });

  it("zoom para separar: calcula ou desiste (estádios vizinhos)", () => {
    expect(zoomToSeparate([{ x: 0, y: 0 }, { x: 10, y: 0 }], 30, 1)).toBeCloseTo(3.45);
    expect(zoomToSeparate([{ x: 0, y: 0 }, { x: 0.1, y: 0 }], 30, 1)).toBeNull();
  });
});
