/**
 * Regras puras da 1ª divisão (sem banco nem rede): quem é clube atual da liga, qual estádio usar e quando
 * a lista é plausível o bastante para publicar. Testes em league-rules.test.ts.
 * Imports relativos: o vitest não resolve "@/".
 */
import { isSecondaryTeam } from "../matches/link";

/** Uma declaração do Wikidata (P118 liga, P115 estádio) já sem as depreciadas. */
export type Statement = {
  value: string;
  rank: "preferred" | "normal";
  /** P580 (início), "AAAA-MM-DD" ou null. */
  start: string | null;
  /** Tem P582 (fim): já não vale. */
  ended: boolean;
};

export type RawClub = {
  qid: string;
  name: string;
  /** P31 (é um/uma). */
  types: string[];
  /** P576 (data de dissolução). */
  dissolved: boolean;
  /** P17 (país). */
  countries: string[];
  leagues: Statement[];
  venues: Statement[];
  /** P154 (logo), nome do arquivo no Commons. */
  logoFile: string | null;
};

/** Quantos clubes uma 1ª divisão costuma ter: fora disso a lista não é publicada (fica para a moderação). */
export const LEAGUE_SIZE = { min: 8, max: 40 } as const;

/**
 * Declarações que valem hoje: sem data de fim; se alguma for "preferida", só as preferidas;
 * senão, entre as que têm data de início, as mais recentes (o clube que subiu ganha uma P118 nova
 * e às vezes a antiga fica sem P582).
 */
export function currentStatements(list: Statement[]): Statement[] {
  const open = list.filter((s) => !s.ended);
  const preferred = open.filter((s) => s.rank === "preferred");
  if (preferred.length) return preferred;
  const dated = open.filter((s) => s.start);
  if (dated.length) {
    const latest = dated.reduce((max, s) => (s.start! > max ? s.start! : max), "");
    return dated.filter((s) => s.start === latest);
  }
  return open;
}

/**
 * Clube atual da liga: é clube (de futebol ou poliesportivo, como Boca e San Lorenzo), não foi dissolvido,
 * não é time feminino/de base/reserva, é do país da liga (quando o item diz o país) e a liga está entre as
 * declarações que valem hoje. Jogadores, partidas e clubes de outro país marcados por engano ficam de fora.
 */
export function isCurrentMember(club: RawClub, leagueQid: string, clubTypes: ReadonlySet<string>, countryQid?: string): boolean {
  if (club.dissolved) return false;
  if (countryQid && club.countries.length > 0 && !club.countries.includes(countryQid)) return false;
  if (!club.types.some((t) => clubTypes.has(t))) return false;
  if (isSecondaryTeam(club.name)) return false;
  return currentStatements(club.leagues).some((s) => s.value === leagueQid);
}

export type CatalogVenue = { id: string; capacity: number | null };

/**
 * Estádio do clube no catálogo: entre os P115 que valem hoje e existem no catálogo (aprovados),
 * o de maior capacidade (o Boca tem La Bombonera e dois campos menores).
 */
export function pickStadium(venues: Statement[], catalog: ReadonlyMap<string, CatalogVenue>): string | null {
  const current = currentStatements(venues)
    .map((v) => catalog.get(v.value))
    .filter((v): v is CatalogVenue => !!v);
  const pool = current.length
    ? current
    : venues
        .filter((v) => !v.ended)
        .map((v) => catalog.get(v.value))
        .filter((v): v is CatalogVenue => !!v);
  pool.sort((a, b) => (b.capacity ?? 0) - (a.capacity ?? 0));
  return pool[0]?.id ?? null;
}

export function plausibleLeagueSize(count: number) {
  return count >= LEAGUE_SIZE.min && count <= LEAGUE_SIZE.max;
}

/** Liga feminina (pelo nome ou pela classe da competição, P2094). */
const WOMEN = /\b(women|womens|feminin[oa]?|femenin[oa]?|femminile|frauen|feminine|vrouwen|kvinn|damallsvenskan|ladies)\b/i;

export function isWomensLeague(name: string, classLabels: string[] = []) {
  return [name, ...classLabels].some((t) => WOMEN.test(t.normalize("NFD").replace(/[̀-ͯ]/g, "")));
}
