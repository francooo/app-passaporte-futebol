import { describe, expect, it } from "vitest";
import type { Achievement } from "@shared/api-types";
import { computeRecap, recapWindowYear, recapYears, type RecapVisit } from "./recap";

const stadium = (id: string, country = "BRA", capacity: number | null = 40_000) => ({
  id,
  name: `Estádio ${id}`,
  city: "Cidade",
  country,
  lat: null,
  lng: null,
  capacity,
  thumbUrl: null,
});

const gre = { id: "gre", name: "Grêmio", crestUrl: null };
const int = { id: "int", name: "Internacional", crestUrl: null };

const v = (day: string, over: Partial<RecapVisit> = {}): RecapVisit => ({
  kind: "match",
  sport: "futebol",
  date: day,
  day,
  stadium: stadium("a"),
  home: gre,
  away: int,
  homeScore: 2,
  awayScore: 1,
  prediction: null,
  ...over,
});

const ach = (id: string, unlockedAt: string | null): Achievement => ({ id, title: id, description: "", unlockedAt, progress: { current: 1, target: 1 } });

describe("computeRecap", () => {
  const visits = [
    v("2025-11-02", { stadium: stadium("a", "BRA") }),
    v("2026-03-08", { stadium: stadium("b", "ARG", 57_000), prediction: "exact" }),
    v("2026-01-15", { stadium: stadium("a", "BRA"), prediction: "miss" }),
    v("2026-03-20", { stadium: stadium("a", "BRA"), kind: "visit", home: null, away: null, homeScore: null, awayScore: null }),
    v("2026-12-30", { stadium: stadium("c", "URU", 60_000) }),
  ];

  it("números e destaques do ano, em ordem cronológica", () => {
    const r = computeRecap(visits, 2026, [ach("estreia", "2025-11-02"), ach("viajante", "2026-12-30")], { home: null, teamId: null })!;
    expect(r.stamps).toBe(4);
    expect(r.matches).toBe(3);
    expect(r.visits).toBe(1);
    expect(r.stadiums).toBe(3);
    expect(r.countries).toBe(3);
    expect(r.newCountries).toEqual(["ARG", "URU"]);
    expect(r.months).toEqual([1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(r.topStadium).toMatchObject({ id: "a", count: 2 });
    expect(r.biggestStadium?.id).toBe("c");
    expect(r.first).toMatchObject({ day: "2026-01-15", match: "Grêmio x Internacional", score: "2 x 1" });
    expect(r.last.day).toBe("2026-12-30");
    expect(r.predictions).toEqual({ judged: 2, exact: 1, winner: 0 });
    expect(r.achievements.map((a) => a.id)).toEqual(["viajante"]);
    expect(r.mostSeenTeam).toMatchObject({ team: { id: "gre" }, count: 3 });
  });

  it("ano sem carimbos: null", () => {
    expect(computeRecap(visits, 2024, [], { home: null, teamId: null })).toBeNull();
  });
});

describe("recapYears", () => {
  it("anos com carimbo, do mais recente", () => {
    expect(recapYears([{ day: "2025-01-01" }, { day: "2026-05-05" }, { day: "2025-09-09" }])).toEqual([2026, 2025]);
  });
});

describe("recapWindowYear", () => {
  it("mostra o ano corrente em dezembro e o anterior em janeiro", () => {
    expect(recapWindowYear(new Date("2026-12-05T12:00:00Z"))).toBe(2026);
    expect(recapWindowYear(new Date("2027-01-02T12:00:00Z"))).toBe(2026);
    expect(recapWindowYear(new Date("2027-01-31T12:00:00Z"))).toBe(2026);
  });
  it("fora da janela não mostra nada (no fuso de Brasília)", () => {
    expect(recapWindowYear(new Date("2027-02-01T12:00:00Z"))).toBeNull();
    expect(recapWindowYear(new Date("2026-11-30T12:00:00Z"))).toBeNull();
    // 01/02 às 01h UTC ainda é 31/01 em Brasília
    expect(recapWindowYear(new Date("2027-02-01T01:00:00Z"))).toBe(2026);
  });
});
