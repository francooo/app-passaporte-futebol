/**
 * Jogos brasileiros da API pública (não oficial) da ESPN: estaduais, Série B e Copa do Brasil com semanas de
 * antecedência. Funções puras, testadas em espn-parse.test.ts.
 */

import { clubTokens, normalizeName } from "./link";

/** Ligas importadas. A Série A fica de fora: vem da football-data (temporada inteira, com resultados). */
export const ESPN_LEAGUES = [
  { slug: "bra.camp.gaucho", code: "espn-gaucho", name: "Campeonato Gaúcho" },
  { slug: "bra.camp.paulista", code: "espn-paulista", name: "Campeonato Paulista" },
  { slug: "bra.camp.carioca", code: "espn-carioca", name: "Campeonato Carioca" },
  { slug: "bra.camp.mineiro", code: "espn-mineiro", name: "Campeonato Mineiro" },
  { slug: "bra.2", code: "espn-serie-b", name: "Série B" },
  { slug: "bra.copa_do_brazil", code: "espn-copa-do-brasil", name: "Copa do Brasil" },
] as const;

export type EspnLeague = (typeof ESPN_LEAGUES)[number];

/** Liga da ESPN de uma competição importada (para reler um jogo). */
export function espnSlugOf(competitionCode: string) {
  return ESPN_LEAGUES.find((l) => l.code === competitionCode)?.slug ?? null;
}

/** Competição da ESPN com o mesmo nome (a API-Football da véspera grava os jogos nela, sem duplicar o filtro). */
export function espnCodeForName(name: string): string | null {
  const key = normalizeName(name);
  return ESPN_LEAGUES.find((l) => normalizeName(l.name) === key)?.code ?? null;
}

export type RawEspnEvent = {
  id: string;
  date: string;
  competitions: Array<{
    date?: string;
    timeValid?: boolean;
    venue?: { fullName?: string | null; address?: { city?: string | null } | null } | null;
    status: { type: { name: string; state: string; completed?: boolean } };
    competitors: Array<{
      homeAway: "home" | "away";
      score?: string | null;
      team: { id: string; displayName: string; logo?: string | null };
    }>;
  }>;
};

export type EspnTeam = { id: string; name: string; logo: string | null };
export type EspnGame = {
  id: string;
  utcDate: Date;
  status: string;
  venue: string | null;
  home: EspnTeam;
  away: EspnTeam;
  homeScore: number | null;
  awayScore: number | null;
};

const STATUS: Record<string, string> = {
  STATUS_SCHEDULED: "TIMED",
  STATUS_FIRST_HALF: "IN_PLAY",
  STATUS_SECOND_HALF: "IN_PLAY",
  STATUS_IN_PROGRESS: "IN_PLAY",
  STATUS_OVERTIME: "IN_PLAY",
  STATUS_EXTRA_TIME: "IN_PLAY",
  STATUS_SHOOTOUT: "IN_PLAY",
  STATUS_HALFTIME: "PAUSED",
  STATUS_END_OF_REGULATION: "PAUSED",
  STATUS_FULL_TIME: "FINISHED",
  STATUS_FINAL: "FINISHED",
  STATUS_FINAL_AET: "FINISHED",
  STATUS_FINAL_PEN: "FINISHED",
  STATUS_POSTPONED: "POSTPONED",
  STATUS_CANCELED: "CANCELLED",
  STATUS_ABANDONED: "CANCELLED",
  STATUS_FORFEIT: "AWARDED",
  STATUS_SUSPENDED: "SUSPENDED",
  STATUS_DELAYED: "SUSPENDED",
};

/** Status da ESPN no vocabulário da football-data, que o resto do app usa. */
export function espnStatusToFd(type: { name: string; state: string; completed?: boolean }, timeValid = true): string {
  const mapped = STATUS[type.name];
  if (mapped === "TIMED" && !timeValid) return "SCHEDULED";
  if (mapped) return mapped;
  if (type.state === "pre") return "SCHEDULED";
  if (type.state === "in") return "IN_PLAY";
  return type.completed ? "FINISHED" : "SCHEDULED";
}

const score = (value: string | null | undefined) => {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Evento da ESPN → jogo. Null quando falta um dos times. O placar só vale depois do início (antes a ESPN manda "0"). */
export function parseEspnEvent(e: RawEspnEvent): EspnGame | null {
  const c = e.competitions[0];
  if (!c) return null;
  const home = c.competitors.find((x) => x.homeAway === "home");
  const away = c.competitors.find((x) => x.homeAway === "away");
  if (!home || !away) return null;
  const started = c.status.type.state !== "pre";
  const team = (x: typeof home): EspnTeam => ({ id: x.team.id, name: x.team.displayName.trim(), logo: x.team.logo || null });
  return {
    id: e.id,
    utcDate: new Date(e.date),
    status: espnStatusToFd(c.status.type, c.timeValid ?? true),
    venue: c.venue?.fullName?.trim() || null,
    home: team(home),
    away: team(away),
    homeScore: started ? score(home.score) : null,
    awayScore: started ? score(away.score) : null,
  };
}

/** Meses (AAAAMM) que cobrem a janela: a ESPN aceita um dia ou um mês em ?dates=, não um intervalo. */
export function monthsBetween(from: Date, to: Date): string[] {
  const out: string[] = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (d <= to) {
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

// ── Mesmo time em fontes diferentes ─────────────────────────────────────────

/** Sufixo de estado no nome ("Botafogo-SP", "São José-RS", "Portuguesa RJ"). */
const STATE_SUFFIX = /[\s-](AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/;

export function stateSuffix(name: string) {
  return name.trim().match(STATE_SUFFIX)?.[1] ?? null;
}

const withoutSuffix = (name: string) => name.trim().replace(STATE_SUFFIX, "");

/**
 * Nomes que nenhuma regra liga (nome normalizado → nome do time já cadastrado). Conferido em 2027-01-01
 * com os nomes da ESPN e da football-data.
 */
const TEAM_ALIASES: Record<string, string> = {
  "atletico mg": "ca mineiro",
  "athletico pr": "ca paranaense",
  "red bull bragantino": "rb bragantino",
};

export type TeamCandidate = { id: string; name: string; shortName: string | null };

function uniqueId(hits: TeamCandidate[]): string | null | undefined {
  const ids = [...new Set(hits.map((h) => h.id))];
  if (ids.length === 1) return ids[0];
  return ids.length > 1 ? null : undefined; // null: ambíguo (para); undefined: nenhum (próxima regra)
}

/**
 * Time já cadastrado (de outra fonte) com o mesmo nome. Regras, em ordem; a primeira com resultado decide,
 * e só vale um time único (na dúvida, nenhum):
 *   1) nome ou nome curto igual, sem acentos/pontuação (ou um apelido conhecido);
 *   2) as mesmas palavras que identificam o clube ("Vasco da Gama" × "CR Vasco da Gama"), só para nomes sem estado;
 *   3) nome sem o estado do time cadastrado ("Sao Jose" × "São José-RS").
 * Um nome com estado ("Botafogo-SP") só liga pelo nome completo: nunca ao "Botafogo" do Rio.
 */
export function matchTeam(name: string, candidates: TeamCandidate[]): string | null {
  const key = normalizeName(name);
  const alias = TEAM_ALIASES[key];
  const names = (c: TeamCandidate) => [c.name, c.shortName].filter((n): n is string => Boolean(n)).map(normalizeName);

  const exact = uniqueId(candidates.filter((c) => names(c).some((n) => n === key || n === alias)));
  if (exact !== undefined) return exact;

  if (!stateSuffix(name)) {
    const sorted = (n: string) => [...new Set(clubTokens(n))].sort().join(" ");
    const tokens = sorted(name);
    if (tokens) {
      const same = uniqueId(candidates.filter((c) => !stateSuffix(c.name) && [c.name, c.shortName].some((n) => n && sorted(n) === tokens)));
      if (same !== undefined) return same;
    }
    const stripped = uniqueId(candidates.filter((c) => stateSuffix(c.name) && normalizeName(withoutSuffix(c.name)) === key));
    if (stripped !== undefined) return stripped;
  }
  return null;
}
