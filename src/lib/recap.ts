import type { Achievement, TeamRef, YearRecap } from "@shared/api-types";
import { computeStats, type StatOptions, type StatVisit } from "./stats";

/**
 * Retrospectiva do ano ("Seu ano no estádio"): os números do ano, os destaques e as conquistas desbloqueadas
 * nele. Reaproveita computeStats com os carimbos do ano. Funções puras; testes em recap.test.ts.
 */

export type RecapVisit = StatVisit & {
  /** Dia do carimbo (AAAA-MM-DD); sem data, vale o dia em que foi registrado. */
  day: string;
  /** Palpite com resultado: "exact" | "winner" | "miss"; null sem palpite ou sem resultado. */
  prediction: "exact" | "winner" | "miss" | null;
};

const label = (v: RecapVisit) => (v.home && v.away ? `${v.home.name} x ${v.away.name}` : null);

const moment = (v: RecapVisit) => ({
  day: v.day,
  stadium: { id: v.stadium.id, name: v.stadium.name, city: v.stadium.city },
  match: label(v),
  score: v.homeScore != null && v.awayScore != null ? `${v.homeScore} x ${v.awayScore}` : null,
});

/** Ano da retrospectiva em destaque na home: em dezembro, o ano corrente; em janeiro, o anterior; fora disso, nenhum. */
export function recapWindowYear(now: Date, timeZone = "America/Sao_Paulo"): number | null {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).format(now).split("-").map(Number);
  if (m === 12) return y;
  if (m === 1) return y - 1;
  return null;
}

/** Anos com carimbo, do mais recente para o mais antigo (histórico de retrospectivas). */
export function recapYears(visits: Pick<RecapVisit, "day">[]) {
  return [...new Set(visits.map((v) => Number(v.day.slice(0, 4))))].sort((a, b) => b - a);
}

export function computeRecap(all: RecapVisit[], year: number, achievements: Achievement[], options: StatOptions): YearRecap | null {
  const prefix = `${year}-`;
  const inYear = all.filter((v) => v.day.startsWith(prefix)).sort((a, b) => a.day.localeCompare(b.day));
  if (inYear.length === 0) return null;

  const stats = computeStats(inYear, options);

  // Países carimbados pela primeira vez neste ano
  const before = new Set(all.filter((v) => v.day < prefix).map((v) => v.stadium.country));
  const newCountries = [...new Set(inYear.map((v) => v.stadium.country))].filter((c) => !before.has(c));

  // Estádio mais carimbado no ano (empate: o primeiro visitado)
  const counts = new Map<string, { v: RecapVisit; count: number }>();
  for (const v of inYear) {
    const e = counts.get(v.stadium.id) ?? { v, count: 0 };
    e.count += 1;
    counts.set(v.stadium.id, e);
  }
  const top = [...counts.values()].sort((a, b) => b.count - a.count)[0];

  const months = Array.from({ length: 12 }, () => 0);
  for (const v of inYear) months[Number(v.day.slice(5, 7)) - 1] += 1;

  const judged = inYear.filter((v) => v.prediction);
  const teams = new Map<string, { team: TeamRef; count: number }>();
  for (const v of inYear) {
    for (const t of [v.home, v.away]) {
      if (!t?.id) continue;
      const e = teams.get(t.id) ?? { team: t, count: 0 };
      e.count += 1;
      teams.set(t.id, e);
    }
  }
  const mostSeen = [...teams.values()].sort((a, b) => b.count - a.count)[0];

  return {
    year,
    stamps: inYear.length,
    matches: stats.matches,
    visits: stats.visits,
    stadiums: stats.stadiums,
    countries: stats.countries,
    km: stats.km,
    newCountries,
    months,
    bySport: stats.bySport,
    team: stats.team,
    mostSeenTeam: mostSeen ? { team: mostSeen.team, count: mostSeen.count } : null,
    topStadium: top ? { id: top.v.stadium.id, name: top.v.stadium.name, city: top.v.stadium.city, count: top.count } : null,
    biggestStadium: stats.biggestStadiums[0] ?? null,
    first: moment(inYear[0]),
    last: moment(inYear[inYear.length - 1]),
    predictions: { judged: judged.length, exact: judged.filter((v) => v.prediction === "exact").length, winner: judged.filter((v) => v.prediction === "winner").length },
    achievements: achievements.filter((a) => a.unlockedAt?.startsWith(prefix)),
  };
}
