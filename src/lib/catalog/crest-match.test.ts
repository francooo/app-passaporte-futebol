import { describe, expect, it } from "vitest";
import { leaguesForCountry, matchCrests, type CrestCandidate, type CrestClub } from "./crest-match";

const club = (id: string, name: string, stadiumName: string | null = null): CrestClub => ({ id, name, shortName: null, stadiumName });
const team = (name: string, venueName: string | null = null): CrestCandidate => ({ name, logo: `logo:${name}`, venueName });

describe("matchCrests", () => {
  it("casa pelo nome igual e pelas palavras que identificam o clube", () => {
    const m = matchCrests(
      [club("a", "Club Bolívar"), club("b", "Club Always Ready"), club("c", "Club Atlético Nacional Potosí")],
      [team("Bolivar"), team("Always Ready"), team("Nacional Potosi")],
    );
    expect(m.get("a")).toBe("logo:Bolivar");
    expect(m.get("b")).toBe("logo:Always Ready");
    expect(m.get("c")).toBe("logo:Nacional Potosi");
  });

  it("palavras iguais vencem a ambiguidade do subconjunto", () => {
    const m = matchCrests([club("a", "Caracas Fútbol Club"), club("b", "Estudiantes de Caracas Sport Club")], [team("Caracas FC")]);
    expect(m.get("a")).toBe("logo:Caracas FC");
    expect(m.has("b")).toBe(false);
  });

  it("na dúvida não casa (duas opções para o mesmo clube)", () => {
    const m = matchCrests([club("a", "Club Nacional")], [team("Nacional Potosi"), team("Nacional Asuncion")]);
    expect(m.size).toBe(0);
  });

  it("não usa o mesmo time para dois clubes", () => {
    const m = matchCrests([club("a", "Deportivo Táchira"), club("b", "Táchira FC")], [team("Deportivo Tachira")]);
    // "Deportivo Táchira" é nome igual (regra 1) e ganha; o outro fica sem
    expect(m.get("a")).toBe("logo:Deportivo Tachira");
    expect(m.has("b")).toBe(false);
  });

  it("casa pelo estádio quando o nome não ajuda", () => {
    const m = matchCrests(
      [club("a", "Club Social y Deportivo Municipal", "Estadio Hernando Siles")],
      [team("The Strongest", "Estadio Rafael Mendoza"), team("Muni", "Hernando Siles")],
    );
    expect(m.get("a")).toBe("logo:Muni");
  });

  it("estádio dividido por dois times não decide", () => {
    const m = matchCrests([club("a", "Associazione Uno", "San Siro")], [team("Inter", "San Siro"), team("Milan", "San Siro")]);
    expect(m.size).toBe(0);
  });

  it("ignora times sem logo", () => {
    const m = matchCrests([club("a", "Bolívar")], [{ name: "Bolivar", logo: null, venueName: null }]);
    expect(m.size).toBe(0);
  });
});

const league = (id: number, name: string, code = "NI") => ({ league: { id, name, type: "League" }, country: { name: "X", code } });

describe("leaguesForCountry", () => {
  it("pega a 1ª liga e a seguinte, sem base, feminina ou de outro país", () => {
    const r = leaguesForCountry(
      [league(565, "Liga Primera U20"), league(396, "Primera Division"), league(900, "Liga Femenina"), league(397, "Segunda Division"), league(1, "Primera", "CR")],
      "NI",
    );
    expect(r.map((l) => l.league.id)).toEqual([396, 397]);
  });
});
