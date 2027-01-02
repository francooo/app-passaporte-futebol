import type { Achievement, LeagueProgress, Sport } from "@shared/api-types";

/**
 * Conquistas do torcedor, calculadas a partir dos carimbos (nada é gravado: mudar uma regra vale para todos).
 * A data de cada conquista é a do carimbo que cruzou a meta. Funções puras; testes em achievements.test.ts.
 */

export type AchievementVisit = {
  /** Dia do carimbo (AAAA-MM-DD); sem data, vale o dia em que foi registrado. */
  day: string;
  sport: Sport;
  stadiumId: string;
  country: string;
  capacity: number | null;
  /** Palpite com o placar exato. */
  exactPrediction: boolean;
};

type Rule = {
  id: string;
  title: string;
  description: string;
  target: number;
  /** Dia em que a meta foi batida (ou null) e o progresso atual, com os carimbos em ordem cronológica. */
  evaluate: (visits: AchievementVisit[], leagues: LeagueProgress[]) => { unlockedAt: string | null; current: number };
};

/** Dia do n-ésimo item (1 = primeiro) ou null. */
const nth = (days: string[], n: number) => (days.length >= n ? days[n - 1] : null);

/** Dias em que cada valor distinto apareceu pela primeira vez, em ordem. */
function firstSeen(visits: AchievementVisit[], key: (v: AchievementVisit) => string) {
  const seen = new Set<string>();
  const days: string[] = [];
  for (const v of visits) {
    const k = key(v);
    if (seen.has(k)) continue;
    seen.add(k);
    days.push(v.day);
  }
  return days;
}

const stamps = (target: number, id: string, title: string): Rule => ({
  id,
  title,
  description: target === 1 ? "Registre o primeiro carimbo" : `Registre ${target} carimbos`,
  target,
  evaluate: (v) => ({ unlockedAt: nth(v.map((x) => x.day), target), current: v.length }),
});

const countries = (target: number, id: string, title: string): Rule => ({
  id,
  title,
  description: `Carimbe estádios em ${target} países`,
  target,
  evaluate: (v) => {
    const days = firstSeen(v, (x) => x.country);
    return { unlockedAt: nth(days, target), current: days.length };
  },
});

const sports = (target: number, id: string, title: string): Rule => ({
  id,
  title,
  description: `Carimbe partidas ou visitas em ${target} esportes`,
  target,
  evaluate: (v) => {
    const days = firstSeen(v, (x) => x.sport);
    return { unlockedAt: nth(days, target), current: days.length };
  },
});

const exact = (target: number, id: string, title: string): Rule => ({
  id,
  title,
  description: target === 1 ? "Acerte o placar exato num palpite" : `Acerte o placar exato em ${target} palpites`,
  target,
  evaluate: (v) => {
    const days = v.filter((x) => x.exactPrediction).map((x) => x.day);
    return { unlockedAt: nth(days, target), current: days.length };
  },
});

/** Capacidade mínima do "Gigante". */
export const GIANT_CAPACITY = 60_000;

/** Catálogo, na ordem em que aparece nas telas. Para uma nova conquista, basta acrescentar aqui. */
export const ACHIEVEMENT_RULES: Rule[] = [
  stamps(1, "estreia", "Estreia"),
  stamps(10, "frequentador", "Frequentador"),
  stamps(50, "fanatico", "Fanático"),
  stamps(100, "lenda", "Lenda"),
  countries(3, "viajante", "Viajante"),
  countries(10, "cidadao-do-mundo", "Cidadão do mundo"),
  {
    id: "gigante",
    title: "Gigante",
    description: `Carimbe um estádio com ${GIANT_CAPACITY.toLocaleString("pt-BR")} lugares ou mais`,
    target: 1,
    evaluate: (v) => {
      const day = v.find((x) => (x.capacity ?? 0) >= GIANT_CAPACITY)?.day ?? null;
      return { unlockedAt: day, current: day ? 1 : 0 };
    },
  },
  sports(2, "multiesporte", "Multiesporte"),
  sports(4, "polivalente", "Polivalente"),
  exact(1, "na-mosca", "Na mosca"),
  exact(5, "vidente", "Vidente"),
  {
    id: "dono-da-liga",
    title: "Dono da liga",
    description: "Carimbe todos os estádios da 1ª divisão de um país",
    target: 1,
    evaluate: (_v, leagues) => {
      const done = leagues.filter((l) => l.total > 0 && l.stamped >= l.total && l.completedAt).map((l) => l.completedAt!);
      done.sort();
      return { unlockedAt: done[0] ?? null, current: done.length ? 1 : 0 };
    },
  },
];

/** Carimbos em ordem cronológica (o dia decide; empate mantém a ordem recebida). */
export function chronological(visits: AchievementVisit[]) {
  return visits.map((v, i) => ({ v, i })).sort((a, b) => a.v.day.localeCompare(b.v.day) || a.i - b.i).map((x) => x.v);
}

export function computeAchievements(visits: AchievementVisit[], leagues: LeagueProgress[] = []): Achievement[] {
  const ordered = chronological(visits);
  return ACHIEVEMENT_RULES.map((rule) => {
    const { unlockedAt, current } = rule.evaluate(ordered, leagues);
    return {
      id: rule.id,
      title: rule.title,
      description: rule.description,
      unlockedAt,
      progress: { current: Math.min(current, rule.target), target: rule.target },
    };
  });
}

/**
 * Progresso na 1ª divisão de um país: estádios da liga e o dia do primeiro carimbo em cada um.
 * Completa quando todos têm carimbo; a data é a do último estádio que faltava.
 */
export function leagueProgressFor(leagueStadiumIds: string[], firstStampDay: Map<string, string>) {
  const unique = [...new Set(leagueStadiumIds)];
  const days = unique.map((id) => firstStampDay.get(id)).filter((d): d is string => Boolean(d));
  const complete = unique.length > 0 && days.length === unique.length;
  return { total: unique.length, stamped: days.length, completedAt: complete ? [...days].sort().at(-1)! : null };
}

/** Ligas para mostrar: as de maior progresso (em %, depois em estádios) e sempre o país de casa, se houver. */
export function pickLeagues(all: LeagueProgress[], homeCountry: string | null, limit = 5) {
  const started = all.filter((l) => l.total > 0 && (l.stamped > 0 || l.country === homeCountry));
  started.sort((a, b) => b.stamped / b.total - a.stamped / a.total || b.stamped - a.stamped || a.countryName.localeCompare(b.countryName, "pt-BR"));
  const top = started.slice(0, limit);
  const home = homeCountry ? all.find((l) => l.country === homeCountry && l.total > 0) : undefined;
  if (home && !top.some((l) => l.country === home.country)) top.push(home);
  return top;
}
