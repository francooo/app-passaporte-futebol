import { describe, expect, it } from "vitest";
import { projectCountry } from "./country-geo";

describe("projectCountry", () => {
  it("Argentina: Buenos Aires e Ushuaia dentro; Terra do Fogo entra", () => {
    const p = projectCountry("ARG", [[-58.38, -34.6]])!;
    expect(p.outline.length).toBeGreaterThan(100);
    const ba = p.project(-58.38, -34.6)!;
    expect(ba).not.toBeNull();
    const [, , w, h] = p.viewBox.split(" ").map(Number);
    expect(ba.x).toBeGreaterThan(0);
    expect(ba.x).toBeLessThan(w);
    expect(ba.y).toBeLessThan(h);
    expect(h).toBeGreaterThan(w); // país "em pé"
    expect(p.project(-68.3, -54.8)).not.toBeNull(); // Ushuaia (Terra do Fogo)
  });

  it("França: Paris e Córsega dentro; Reunião e Guiana de fora", () => {
    const p = projectCountry("FRA", [[2.35, 48.86], [9.0, 42.2], [55.5, -21.1], [-52.3, 4.9]])!;
    expect(p.project(2.35, 48.86)).not.toBeNull();
    expect(p.project(9.0, 42.2)).not.toBeNull();
    expect(p.project(55.5, -21.1)).toBeNull();
    expect(p.project(-52.3, 4.9)).toBeNull();
  });

  it("vizinhos preenchem a janela: Chile e Uruguai em volta da Argentina, França não", () => {
    const p = projectCountry("ARG", [[-58.38, -34.6]])!;
    expect(p.neighborIsos).toEqual(expect.arrayContaining(["CHL", "URY", "BOL", "PRY"]));
    expect(p.neighborIsos).not.toContain("ARG");
    expect(p.neighborIsos).not.toContain("FRA");
    expect(p.neighbors.length).toBeGreaterThan(1000);
    // País largo (Rússia): vizinhos acima/abaixo também aparecem
    expect(projectCountry("RUS", [[37.6, 55.75]])!.neighborIsos).toEqual(expect.arrayContaining(["KAZ", "MNG", "FIN"]));
  });

  it("país desconhecido devolve null", () => {
    expect(projectCountry("ZZZ", [])).toBeNull();
  });
});
