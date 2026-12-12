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

/**
 * Ordena ligas pelo peso dos estádios dos seus clubes: soma da capacidade dos estádios (cada estádio conta
 * uma vez por liga). A 1ª divisão é a liga dos donos dos maiores estádios; divisões de baixo, ligas
 * amadoras e regionais ficam atrás mesmo quando o Wikidata lista mais clubes nelas.
 */
export function rankLeaguesByStadiums(
  links: ReadonlyArray<{ stadium: string; league: string }>,
  capacityOf: ReadonlyMap<string, number | null>,
): Array<{ league: string; score: number; stadiums: number }> {
  const byLeague = new Map<string, Set<string>>();
  for (const { stadium, league } of links) {
    if (!byLeague.has(league)) byLeague.set(league, new Set());
    byLeague.get(league)!.add(stadium);
  }
  return [...byLeague.entries()]
    .map(([league, set]) => ({
      league,
      stadiums: set.size,
      score: [...set].reduce((sum, st) => sum + (capacityOf.get(st) ?? 0), 0),
    }))
    .sort((a, b) => b.score - a.score || b.stadiums - a.stadiums || a.league.localeCompare(b.league));
}

/**
 * Nome de divisão de baixo, copa ou liga amadora/regional/de base: na descoberta pelos maiores estádios,
 * essas ligas nunca viram "1ª divisão" (melhor o país ficar sem zoom do que mostrar a divisão errada).
 */
const LOWER_TIER =
  /\b(segund[ao]|second|terc[ei]r[ao]|tercera|third|cuart[ao]|quart[ao]|fourth|2nd|3rd|two|three|ii|iii|b|c|2|3|4|intermedia|amateur|amador[ao]?|aficionad[oa]s?|regional|provincial|state|estadual|copa|cup|taça|coupe|pokal|kupa|trophy|reserv[ae]s?|youth|juvenil|sub-?\d+|u-?\d+|promotion|promoción|ascenso|next pro|development|expansion|arena|indoor)\b/i;

export function isLowerTierName(name: string) {
  return LOWER_TIER.test(name.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
}

/**
 * Ligas que a descoberta pelos maiores estádios escolheu errado (conferido em 2026-12-11): 2ª divisão com
 * nome de "First Division", liga regional ou liga de outro país. O país cai no próximo passo (API-Football).
 * "*" = não usar a descoberta no país (só ligas regionais no Wikidata).
 */
export const REJECTED_DISCOVERY: Readonly<Record<string, readonly string[]>> = {
  GIN: ["Q585371"], // liga da RD Congo
  IRQ: ["Q108265766"], // Iraqi First Division League (2ª divisão; a 1ª é a Stars League)
  NAM: ["Q1964263"], // Namibia First Division (2ª divisão)
  NZL: ["*"], // Northern, Central… (só ligas regionais; a nacional não tem clubes atuais no Wikidata)
};
