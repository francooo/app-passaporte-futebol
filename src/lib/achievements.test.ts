import { describe, expect, it } from "vitest";
import type { LeagueProgress } from "@shared/api-types";
import { computeAchievements, leagueProgressFor, pickLeagues, type AchievementVisit } from "./achievements";

const visit = (day: string, over: Partial<AchievementVisit> = {}): AchievementVisit => ({
  day,
  sport: "futebol",
  stadiumId: "s1",
  country: "BRA",
  capacity: 20_000,
  exactPrediction: false,
  ...over,
});

const byId = (list: ReturnType<typeof computeAchievements>) => Object.fromEntries(list.map((a) => [a.id, a]));

describe("computeAchievements", () => {
  it("sem carimbos: tudo bloqueado, progresso zero", () => {
    const a = computeAchievements([]);
    expect(a).toHaveLength(12);
    expect(a.every((x) => x.unlockedAt === null && x.progress.current === 0)).toBe(true);
  });

  it("estreia e contagem de carimbos usam a ordem cronológica, não a de registro", () => {
    const a = byId(computeAchievements([visit("2026-05-10"), visit("2025-03-01"), visit("2026-01-02")]));
    expect(a.estreia.unlockedAt).toBe("2025-03-01");
    expect(a.frequentador).toMatchObject({ unlockedAt: null, progress: { current: 3, target: 10 } });
  });

  it("10 carimbos: data do décimo; progresso não passa da meta", () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-02-${String(i + 1).padStart(2, "0")}`);
    const a = byId(computeAchievements(days.map((d) => visit(d))));
    expect(a.frequentador).toMatchObject({ unlockedAt: "2026-02-10", progress: { current: 10, target: 10 } });
  });

  it("países, esportes, gigante e palpites", () => {
    const a = byId(
      computeAchievements([
        visit("2026-01-01", { country: "BRA" }),
        visit("2026-02-01", { country: "ARG", sport: "volei" }),
        visit("2026-03-01", { country: "ARG", capacity: 78_000, exactPrediction: true }),
        visit("2026-04-01", { country: "URU", sport: "basquete" }),
        visit("2026-05-01", { country: "BRA", sport: "futsal" }),
      ]),
    );
    expect(a.viajante.unlockedAt).toBe("2026-04-01");
    expect(a.gigante.unlockedAt).toBe("2026-03-01");
    expect(a.multiesporte.unlockedAt).toBe("2026-02-01");
    expect(a.polivalente.unlockedAt).toBe("2026-05-01");
    expect(a["na-mosca"].unlockedAt).toBe("2026-03-01");
    expect(a.vidente.progress).toEqual({ current: 1, target: 5 });
  });

  it("dono da liga: a primeira liga completa", () => {
    const leagues: LeagueProgress[] = [
      { country: "URU", countryName: "Uruguai", league: "Primera", total: 2, stamped: 2, completedAt: "2026-06-01" },
      { country: "BRA", countryName: "Brasil", league: "Série A", total: 20, stamped: 7, completedAt: null },
    ];
    expect(byId(computeAchievements([visit("2026-01-01")], leagues))["dono-da-liga"].unlockedAt).toBe("2026-06-01");
  });
});

describe("leagueProgressFor", () => {
  it("conta estádios distintos; completa no dia do último que faltava", () => {
    const first = new Map([
      ["a", "2026-03-01"],
      ["b", "2025-01-01"],
    ]);
    expect(leagueProgressFor(["a", "b", "b", "c"], first)).toEqual({ total: 3, stamped: 2, completedAt: null });
    expect(leagueProgressFor(["a", "b"], first)).toEqual({ total: 2, stamped: 2, completedAt: "2026-03-01" });
    expect(leagueProgressFor([], first)).toEqual({ total: 0, stamped: 0, completedAt: null });
  });
});

describe("pickLeagues", () => {
  const l = (country: string, stamped: number, total: number): LeagueProgress => ({ country, countryName: country, league: "L", total, stamped, completedAt: null });

  it("maior progresso primeiro; o país de casa entra mesmo sem carimbo", () => {
    const all = [l("BRA", 0, 20), l("ARG", 2, 28), l("URU", 3, 16), l("CHI", 0, 16)];
    expect(pickLeagues(all, "BRA").map((x) => x.country)).toEqual(["URU", "ARG", "BRA"]);
    expect(pickLeagues(all, null).map((x) => x.country)).toEqual(["URU", "ARG"]);
  });

  it("limite de ligas, com a de casa além do limite", () => {
    const all = [l("A", 5, 10), l("B", 4, 10), l("BRA", 1, 20)];
    expect(pickLeagues(all, "BRA", 2).map((x) => x.country)).toEqual(["A", "B", "BRA"]);
  });
});
