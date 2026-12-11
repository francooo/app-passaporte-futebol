import { describe, expect, it } from "vitest";
import { centerOn, clampCamera, homeCamera, lerpCamera, clusterPins, MAX_ZOOM, zoomAround, zoomIntoCluster } from "../../../shared/map-camera";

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

  it("voo: começa e termina exatos e mantém o centro em linha reta", () => {
    const a = { k: 1, tx: 0, ty: 0 };
    const b = centerOn({ x: 800, y: 200 }, 8, 1000, 1000);
    expect(lerpCamera(a, b, 0, 1000, 1000)).toEqual(a);
    const end = lerpCamera(a, b, 1, 1000, 1000);
    expect(end.k).toBeCloseTo(8);
    expect(end.tx).toBeCloseTo(b.tx);
    expect(end.ty).toBeCloseTo(b.ty);
    const mid = lerpCamera(a, b, 0.5, 1000, 1000);
    expect((500 - mid.tx) / mid.k).toBeCloseTo(650); // centro a meio caminho de 500 → 800
  });

  it("limita o zoom", () => {
    expect(clampCamera({ k: 999, tx: 0, ty: 0 }, 100, 100).k).toBe(MAX_ZOOM);
    expect(clampCamera({ k: 0.2, tx: 50, ty: 50 }, 100, 100)).toEqual({ k: 1, tx: 0, ty: 0 });
  });

  it("zoom na bolha: separa, enquadra a bolha inteira ou desiste no máximo", () => {
    // Dois pinos a 10 unidades, pino de 30: precisa de 3,45×
    const z = zoomIntoCluster([{ x: 0, y: 0 }, { x: 10, y: 0 }], 30, 1, 1000, 1000)!;
    expect(z.k).toBeCloseTo(3.45);
    expect(z.center).toEqual({ x: 5, y: 0 });
    // Par colado (Córdoba) + um estádio 100 unidades abaixo (Río Cuarto): o zoom para onde os três cabem
    const fit = zoomIntoCluster([{ x: 470, y: 536 }, { x: 471, y: 537 }, { x: 465, y: 634 }], 30, 1, 1000, 1000)!;
    expect(fit.k).toBeLessThan(10);
    expect(fit.center.y).toBeCloseTo(585);
    // Muito juntos: vai ao máximo; já no máximo, desiste (a interface lista os estádios)
    expect(zoomIntoCluster([{ x: 0, y: 0 }, { x: 0.1, y: 0 }], 30, 1, 1000, 1000)!.k).toBe(MAX_ZOOM);
    expect(zoomIntoCluster([{ x: 0, y: 0 }, { x: 0.1, y: 0 }], 30, MAX_ZOOM, 1000, 1000)).toBeNull();
  });

  it("janela maior que o mapa: centraliza no eixo que sobra e trava no que não cabe", () => {
    // País alto (1000 × 2400) numa janela larga (2500 × 1000 em unidades do mapa, após o "contain")
    expect(homeCamera(2500, 2400, 1000, 2400)).toEqual({ k: 1, tx: 750, ty: 0 });
    // Arrastar no zoom 1 não tira o país do centro
    expect(clampCamera({ k: 1, tx: 0, ty: -300 }, 2500, 2400, 1000, 2400)).toEqual({ k: 1, tx: 750, ty: 0 });
    // Com zoom 4 o país (4000 de largura) passa da janela: volta a valer o limite das bordas
    expect(clampCamera({ k: 4, tx: 100, ty: 0 }, 2500, 2400, 1000, 2400).tx).toBe(0);
    expect(clampCamera({ k: 4, tx: -9999, ty: 0 }, 2500, 2400, 1000, 2400).tx).toBe(2500 - 4000);
    // País largo numa janela estreita: centraliza na vertical
    expect(homeCamera(1000, 1600, 1000, 600)).toEqual({ k: 1, tx: 0, ty: 500 });
    // centerOn respeita o tamanho do mapa
    expect(centerOn({ x: 500, y: 1200 }, 6, 2500, 2400, 1000, 2400)).toEqual({ k: 6, tx: 1250 - 3000, ty: 1200 - 7200 });
  });
});
