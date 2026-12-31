import { isWomensLeague, type RawClub, type Statement as LeagueStatement } from "./league-rules";
import type { CapacityStatement, PlaceNode, VenueClassInfo } from "./rules";

const SPARQL = "https://query.wikidata.org/sparql";
const API = "https://www.wikidata.org/w/api.php";
/** O Wikidata exige um User-Agent identificável (https://meta.wikimedia.org/wiki/User-Agent_policy). */
export const USER_AGENT = "PassaporteEsportivo/0.1 (https://app-passaporte-futebol.vercel.app; catalogo de estadios)";
const LANGS = ["pt", "en", "es", "fr", "de", "it", "mul"];
const BATCH = 50;

type Binding = Record<string, { value: string } | undefined>;

async function withRetry(doFetch: () => Promise<Response>, what: string, attempt = 1): Promise<Response> {
  const res = await doFetch();
  // 429 (limite) e 5xx (sobrecarga do serviço público): tenta de novo com espera crescente.
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    const wait = Number(res.headers.get("retry-after")) * 1000 || attempt * 5000;
    await new Promise((r) => setTimeout(r, wait));
    return withRetry(doFetch, what, attempt + 1);
  }
  if (!res.ok) {
    const body = (await res.text()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 160);
    throw new Error(`${what} respondeu ${res.status}: ${body}`);
  }
  return res;
}

async function sparql(query: string): Promise<Binding[]> {
  const res = await withRetry(
    () =>
      fetch(SPARQL, {
        method: "POST",
        headers: {
          Accept: "application/sparql-results+json",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
        },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(65_000),
      }),
    "Wikidata (SPARQL)",
  );
  return ((await res.json()) as { results: { bindings: Binding[] } }).results.bindings;
}

const qid = (uri: string | undefined) => uri?.split("/").pop() ?? "";
const values = (ids: string[]) => ids.map((id) => `wd:${id}`).join(" ");

// ── Entidades (API wbgetentities: rápida e sem o timeout do SPARQL) ───────────

type Snak = { datavalue?: { value: unknown } };
type Claim = { mainsnak: Snak; rank: "preferred" | "normal" | "deprecated"; qualifiers?: Record<string, Snak[]> };
type Entity = { id: string; labels?: Record<string, { value: string }>; claims?: Record<string, Claim[]> };

/** Erros internos transitórios do Wikidata (ex.: DBConnectionError) vêm com HTTP 200: tenta de novo. */
async function entitiesBatch(params: URLSearchParams, attempt = 1): Promise<Record<string, Entity & { missing?: string }>> {
  const res = await withRetry(
    () => fetch(`${API}?${params}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) }),
    "Wikidata (API)",
  );
  const json = (await res.json()) as {
    entities?: Record<string, Entity & { missing?: string }>;
    error?: { code: string; info?: string };
  };
  if (json.error) {
    if (json.error.code.startsWith("internal_api_error") && attempt < 3) {
      await new Promise((r) => setTimeout(r, attempt * 5000));
      return entitiesBatch(params, attempt + 1);
    }
    // A API responde 200 com { error } em alguns casos: falhar alto em vez de devolver lista vazia.
    throw new Error(`Wikidata (API): ${json.error.code} ${json.error.info ?? ""}`.trim());
  }
  return json.entities ?? {};
}

async function fetchEntities(ids: string[], props: string): Promise<Map<string, Entity>> {
  const result = new Map<string, Entity>();
  const unique = [...new Set(ids)].filter((id) => /^Q\d+$/.test(id));
  for (let i = 0; i < unique.length; i += BATCH) {
    const params = new URLSearchParams({
      action: "wbgetentities",
      format: "json",
      ids: unique.slice(i, i + BATCH).join("|"),
      props,
      languages: LANGS.join("|"),
      languagefallback: "1",
    });
    for (const [id, entity] of Object.entries(await entitiesBatch(params))) {
      if (!("missing" in entity)) result.set(id, entity);
    }
  }
  return result;
}

function label(entity: Entity | undefined): string | null {
  if (!entity?.labels) return null;
  for (const lang of LANGS) {
    const value = entity.labels[lang]?.value;
    if (value) return value;
  }
  return Object.values(entity.labels)[0]?.value ?? null;
}

const claims = (e: Entity, prop: string) => (e.claims?.[prop] ?? []).filter((c) => c.rank !== "deprecated");
const firstValue = <T>(e: Entity, prop: string) => claims(e, prop)[0]?.mainsnak.datavalue?.value as T | undefined;
const itemIds = (e: Entity, prop: string) =>
  claims(e, prop)
    .map((c) => (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((id): id is string => !!id);

/** "+1950-06-16T00:00:00Z" (com precisão de ano às vezes "+1950-00-00…") → "1950-06-16" / "1950-01-01". */
function wikidataDate(time: string | undefined): string | null {
  const m = time?.match(/^[+]?(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return `${m[1]}-${m[2] === "00" ? "01" : m[2]}-${m[3] === "00" ? "01" : m[3]}`;
}

// ── Classes (calculadas uma vez por execução) ─────────────────────────────────

type Classes = {
  football: string[];
  generic: string[];
  /** Arenas, ginásios e complexos poliesportivos (vôlei, basquete, futsal). */
  indoor: string[];
  gym: Set<string>;
  /** Casas de show (algumas são "arena" no Wikidata): ficam de fora, salvo se também forem ginásio/estádio. */
  shows: Set<string>;
  municipality: Set<string>;
  state: Set<string>;
};
let classesCache: Classes | null = null;

const subclassesOf = async (...roots: string[]) =>
  (await sparql(`SELECT DISTINCT ?t WHERE { VALUES ?root { ${values(roots)} } ?t wdt:P279* ?root . }`))
    .map((r) => qid(r.t?.value))
    .filter((id) => /^Q\d+$/.test(id));

async function classes(): Promise<Classes> {
  if (classesCache) return classesCache;
  const football = await subclassesOf("Q1154710"); // estádio de futebol
  // estádio + estádio multiuso (Q1049757 não fica abaixo de "estádio" no Wikidata: Stadium of Light, Hill Dickinson…);
  // os genéricos só entram com esporte = futebol (P641)
  const generic = (await subclassesOf("Q483110", "Q1049757")).filter((id) => !football.includes(id));
  const stadiumTypes = new Set([...football, ...generic]);
  // arena / ginásio / complexo poliesportivo (sem os tipos de estádio, que já entram acima)
  // "Arena multiúso" fica abaixo de "ginásio" no Wikidata: ginásio de verdade é o que não é também arena
  const arenaTypes = new Set(await subclassesOf("Q641226", "Q7579839"));
  const gym = new Set((await subclassesOf("Q14092")).filter((id) => !arenaTypes.has(id)));
  const indoor = [...new Set([...arenaTypes, ...gym])].filter((id) => !stadiumTypes.has(id));
  const shows = new Set(await subclassesOf("Q18674739")); // casa de shows
  // município / cidade / vila / cidade grande; 1º nível administrativo (estados, províncias…)
  const municipality = new Set(await subclassesOf("Q15284", "Q515", "Q3957", "Q1549591"));
  const state = new Set(await subclassesOf("Q10864048"));
  classesCache = { football, generic, indoor, gym, shows, municipality, state };
  return classesCache;
}

// ── Países e índice mundial de estádios ───────────────────────────────────────

export type WikidataCountry = { iso3: string; iso2: string | null; name: string; wikidataId: string };

/** Países atuais com código ISO 3166-1 alfa-3 (o mesmo dos ids do mapa). */
/**
 * Quando dois itens têm o mesmo ISO3 (ex.: "Reino dos Países Baixos" Q29999 e "Países Baixos" Q55),
 * fica o país em si: é ele que os estádios e as ligas usam em P17.
 */
const PREFERRED_COUNTRY: Record<string, string> = { NLD: "Q55", DNK: "Q35", NZL: "Q664" };

export async function fetchCountries(): Promise<WikidataCountry[]> {
  const rows = await sparql(`
    SELECT ?c ?iso3 (SAMPLE(?i2) AS ?iso2) ?cLabel WHERE {
      ?c wdt:P298 ?iso3 ; wdt:P31/wdt:P279* wd:Q6256 .
      OPTIONAL { ?c wdt:P297 ?i2 . }
      FILTER NOT EXISTS { ?c wdt:P576 [] . }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "${LANGS.join(",")}". }
    } GROUP BY ?c ?iso3 ?cLabel`);
  const byIso = new Map<string, WikidataCountry>();
  for (const r of rows) {
    const iso3 = r.iso3?.value;
    if (!iso3 || !/^[A-Z]{3}$/.test(iso3)) continue;
    if (byIso.has(iso3) && PREFERRED_COUNTRY[iso3] !== qid(r.c?.value)) continue;
    byIso.set(iso3, { iso3, iso2: r.iso2?.value ?? null, name: r.cLabel?.value ?? iso3, wikidataId: qid(r.c?.value) });
  }
  return [...byIso.values()];
}

let indexCache: Map<string, string[]> | null = null;
let indoorIndexCache: Map<string, string[]> | null = null;

const byCountry = (rows: Binding[]) => {
  const index = new Map<string, string[]>();
  for (const r of rows) {
    const country = qid(r.country?.value);
    const list = index.get(country) ?? [];
    list.push(qid(r.s?.value));
    index.set(country, list);
  }
  return index;
};

/** Arenas e ginásios do mundo, por país (mesma estratégia do índice de estádios). */
async function indoorIndex(): Promise<Map<string, string[]>> {
  if (indoorIndexCache) return indoorIndexCache;
  const { indoor } = await classes();
  const rows = await sparql(`
    SELECT DISTINCT ?s ?country WHERE {
      hint:Query hint:optimizer "None" .
      VALUES ?type { ${values(indoor)} } ?s wdt:P31 ?type .
      ?s wdt:P17 ?country .
      FILTER NOT EXISTS { ?s wdt:P576 [] . }
    }`);
  indoorIndexCache = byCountry(rows);
  return indoorIndexCache;
}

/**
 * Todos os estádios de futebol do mundo (ou estádios com esporte = futebol), por país, numa consulta só (~6 s).
 * A ordem forçada (tipos → itens → país) evita varrer tudo que está ligado a um país, que dava timeout.
 */
async function stadiumIndex(): Promise<Map<string, string[]>> {
  if (indexCache) return indexCache;
  const { football, generic } = await classes();
  const rows = await sparql(`
    SELECT DISTINCT ?s ?country WHERE {
      hint:Query hint:optimizer "None" .
      { VALUES ?type { ${values(football)} } ?s wdt:P31 ?type . }
      UNION
      { VALUES ?type { ${values(generic)} } ?s wdt:P31 ?type . ?s wdt:P641 wd:Q2736 . }
      ?s wdt:P17 ?country .
      FILTER NOT EXISTS { ?s wdt:P576 [] . }
    }`);
  indexCache = byCountry(rows);
  return indexCache;
}

// ── Estádios de um país ───────────────────────────────────────────────────────

export type RawStadium = {
  wikidataId: string;
  name: string;
  lat: number | null;
  lng: number | null;
  imageFile: string | null;
  openedOn: string | null;
  website: string | null;
  locationIds: string[];
  capacities: CapacityStatement[];
  clubs: string[];
  /** Onde o item apareceu (estádio de futebol, arena/ginásio) e seus tipos (P31), para escolher os esportes. */
  venue: VenueClassInfo;
};

const MAX_PLACE_DEPTH = 6;

export async function fetchCountryStadiums(countryQid: string): Promise<{ stadiums: RawStadium[]; places: Map<string, PlaceNode> }> {
  const footballIds = new Set((await stadiumIndex()).get(countryQid) ?? []);
  const indoorIds = new Set((await indoorIndex()).get(countryQid) ?? []);
  const ids = [...new Set([...footballIds, ...indoorIds])];
  if (ids.length === 0) return { stadiums: [], places: new Map() };
  const cls = await classes();

  const entities = await fetchEntities(ids, "labels|claims");
  const stadiums: RawStadium[] = [];
  for (const e of entities.values()) {
    const name = label(e);
    if (!name) continue;
    const types = itemIds(e, "P31");
    const venue: VenueClassInfo = {
      football: footballIds.has(e.id),
      indoor: indoorIds.has(e.id),
      gym: types.some((t) => cls.gym.has(t)),
      onlyShows: types.length > 0 && types.every((t) => cls.shows.has(t) || !cls.indoor.includes(t)) && types.some((t) => cls.shows.has(t)),
      showVenue: types.some((t) => cls.shows.has(t)),
      footballSport: itemIds(e, "P641").includes("Q2736"),
      sportIds: itemIds(e, "P641"),
    };
    const coord = firstValue<{ latitude: number; longitude: number }>(e, "P625");
    stadiums.push({
      wikidataId: e.id,
      name,
      lat: coord?.latitude ?? null,
      lng: coord?.longitude ?? null,
      imageFile: firstValue<string>(e, "P18") ?? null,
      openedOn: wikidataDate(firstValue<{ time: string }>(e, "P1619")?.time),
      website: firstValue<string>(e, "P856") ?? null,
      locationIds: itemIds(e, "P131"),
      capacities: (e.claims?.P1083 ?? []).map((c) => ({
        value: Number((c.mainsnak.datavalue?.value as { amount?: string } | undefined)?.amount),
        rank: c.rank,
        date: (c.qualifiers?.P585?.[0]?.datavalue?.value as { time?: string } | undefined)?.time ?? null,
      })),
      clubs: itemIds(e, "P466"),
      venue,
    });
  }

  // Nomes dos clubes mandantes
  // Nomes e esportes (P641) dos clubes mandantes: o esporte do time diz o esporte da arena
  const clubEntities = await fetchEntities(stadiums.flatMap((s) => s.clubs), "labels|claims");
  for (const s of stadiums) {
    const entities = s.clubs.map((id) => clubEntities.get(id)).filter((e): e is Entity => !!e);
    s.venue.clubSportIds = [...new Set(entities.flatMap((e) => itemIds(e, "P641")))];
    s.clubs = [...new Set(entities.map((e) => label(e)).filter((n): n is string => !!n))];
  }

  // Hierarquia de locais (P131), nível a nível, até achar município e estado
  const places = new Map<string, PlaceNode>();
  let frontier = [...new Set(stadiums.flatMap((s) => s.locationIds))];
  for (let depth = 0; depth < MAX_PLACE_DEPTH && frontier.length > 0; depth++) {
    const level = await fetchEntities(frontier, "labels|claims");
    const next: string[] = [];
    for (const e of level.values()) {
      const types = itemIds(e, "P31");
      const node: PlaceNode = {
        id: e.id,
        label: label(e) ?? e.id,
        parentIds: itemIds(e, "P131"),
        isMunicipality: types.some((t) => cls.municipality.has(t)),
        isState: types.some((t) => cls.state.has(t)),
      };
      places.set(e.id, node);
      // Só sobe enquanto ainda falta achar o estado nesse ramo
      if (!node.isState) next.push(...node.parentIds.filter((p) => !places.has(p)));
    }
    frontier = [...new Set(next)];
  }

  return { stadiums, places };
}

// ── 1ª divisão: ligas e clubes ────────────────────────────────────────────────

const FOOTBALL_LEAGUE = "Q15991303"; // liga de futebol
const FOOTBALL_CLUB = "Q476028"; // clube de futebol
const SPORTS_CLUB = "Q847017"; // clube poliesportivo (Boca, San Lorenzo, Belgrano… só têm esta classe)
let clubTypesCache: Set<string> | null = null;

/** Classes de "clube de futebol" (com subclasses), calculadas uma vez por execução. */
export async function footballClubTypes(): Promise<Set<string>> {
  clubTypesCache ??= new Set([...(await subclassesOf(FOOTBALL_CLUB)), SPORTS_CLUB]);
  return clubTypesCache;
}

/** Declarações P118/P115 que não foram depreciadas, com início (P580) e se já terminaram (P582). */
function statements(e: Entity, prop: string): LeagueStatement[] {
  return claims(e, prop)
    .map((c) => {
      const value = (c.mainsnak.datavalue?.value as { id?: string } | undefined)?.id;
      if (!value) return null;
      const start = (c.qualifiers?.P580?.[0]?.datavalue?.value as { time?: string } | undefined)?.time;
      return {
        value,
        rank: c.rank === "preferred" ? ("preferred" as const) : ("normal" as const),
        start: wikidataDate(start),
        ended: (c.qualifiers?.P582 ?? []).length > 0,
      };
    })
    .filter((s): s is LeagueStatement => !!s);
}

export type WikidataLeague = { qid: string; name: string };

/** Ligas masculinas de futebol marcadas como nível 1 (P3983 = 1) no país. */
export async function fetchTopLeagues(countryQid: string): Promise<WikidataLeague[]> {
  const rows = await sparql(`
    SELECT DISTINCT ?l WHERE {
      ?l wdt:P17 wd:${countryQid} ; wdt:P3983 ?lvl .
      FILTER(?lvl = 1)
      ?l wdt:P31/wdt:P279* wd:${FOOTBALL_LEAGUE} .
      FILTER NOT EXISTS { ?l wdt:P576 [] . }
    }`);
  return leaguesFrom(rows.map((r) => qid(r.l?.value)));
}

/**
 * Ligas atuais (P118 sem data de fim) dos clubes que mandam jogos nos estádios dados (P115 do clube).
 * Serve para achar a 1ª divisão quando o Wikidata não marca o nível da liga: é onde jogam os donos dos
 * maiores estádios do país (ver rankLeaguesByStadiums).
 */
export async function fetchLeaguesOfStadiumClubs(stadiumQids: string[]): Promise<Array<{ stadium: string; league: string }>> {
  const result: Array<{ stadium: string; league: string }> = [];
  // Em lotes pequenos: estádios grandes dos EUA (futebol americano) estouram o tempo do SPARQL em lote único
  for (let i = 0; i < stadiumQids.length; i += 8) result.push(...(await leaguesOfStadiumBatch(stadiumQids.slice(i, i + 8))));
  return result;
}

async function leaguesOfStadiumBatch(stadiumQids: string[]): Promise<Array<{ stadium: string; league: string }>> {
  const rows = await sparql(`
    SELECT DISTINCT ?st ?l WHERE {
      VALUES ?st { ${stadiumQids.map((q) => `wd:${q}`).join(" ")} }
      ?c wdt:P115 ?st ; p:P118 ?s . ?s ps:P118 ?l .
      FILTER NOT EXISTS { ?s pq:P582 [] . }
      FILTER NOT EXISTS { ?s wikibase:rank wikibase:DeprecatedRank . }
      ?l wdt:P31/wdt:P279* wd:${FOOTBALL_LEAGUE} .
    }`);
  return rows.map((r) => ({ stadium: qid(r.st?.value), league: qid(r.l?.value) })).filter((r) => r.stadium && r.league);
}

/** Rótulo das ligas, sem as femininas e as de futsal/areia. */
export function namedLeagues(ids: string[]): Promise<WikidataLeague[]> {
  return leaguesFrom(ids);
}

/** Rótulo das ligas e descarte das femininas e de futsal/areia (pelo nome ou pela classe P2094). */
async function leaguesFrom(ids: string[]): Promise<WikidataLeague[]> {
  const entities = await fetchEntities(ids, "labels|claims");
  const classIds = [...entities.values()].flatMap((e) => itemIds(e, "P2094"));
  const classes = await fetchEntities(classIds, "labels");
  const result: WikidataLeague[] = [];
  for (const e of entities.values()) {
    const name = label(e);
    if (!name || /futsal|futebol de salão|beach|areia|praia|sala\b/i.test(name)) continue;
    const classLabels = itemIds(e, "P2094").map((id) => label(classes.get(id)) ?? "");
    if (isWomensLeague(name, classLabels)) continue;
    result.push({ qid: e.id, name });
  }
  return result;
}

/**
 * Sugestões para a moderação quando o país não tem liga nível 1 no Wikidata: ligas de futebol do país
 * com quantos itens apontam para elas hoje (P118 sem data de fim), da maior para a menor.
 */
export async function fetchLeagueSuggestions(countryQid: string, limit = 8): Promise<Array<WikidataLeague & { members: number }>> {
  const rows = await sparql(`
    SELECT ?l (COUNT(DISTINCT ?c) AS ?n) WHERE {
      ?l wdt:P17 wd:${countryQid} ; wdt:P31/wdt:P279* wd:${FOOTBALL_LEAGUE} .
      FILTER NOT EXISTS { ?l wdt:P576 [] . }
      ?c p:P118 ?s . ?s ps:P118 ?l .
      FILTER NOT EXISTS { ?s pq:P582 [] . }
    } GROUP BY ?l ORDER BY DESC(?n) LIMIT ${limit * 2}`);
  const counts = new Map(rows.map((r) => [qid(r.l?.value), Number(r.n?.value ?? 0)]));
  const leagues = await leaguesFrom([...counts.keys()]);
  return leagues
    .map((l) => ({ ...l, members: counts.get(l.qid) ?? 0 }))
    .sort((a, b) => b.members - a.members)
    .slice(0, limit);
}

/** Itens com P118 = liga (sem data de fim): clubes, mas também jogadores e partidas (league-rules filtra). */
export async function fetchLeagueClubs(leagueQid: string): Promise<RawClub[]> {
  const rows = await sparql(`
    SELECT DISTINCT ?c WHERE {
      ?c p:P118 ?s . ?s ps:P118 wd:${leagueQid} .
      FILTER NOT EXISTS { ?s pq:P582 [] . }
      FILTER NOT EXISTS { ?s wikibase:rank wikibase:DeprecatedRank . }
    }`);
  const entities = await fetchEntities(
    rows.map((r) => qid(r.c?.value)),
    "labels|claims",
  );
  return [...entities.values()].map((e) => ({
    qid: e.id,
    name: label(e) ?? e.id,
    types: itemIds(e, "P31"),
    dissolved: claims(e, "P576").length > 0,
    countries: itemIds(e, "P17"),
    leagues: statements(e, "P118"),
    venues: statements(e, "P115"),
    logoFile: firstValue<string>(e, "P154") ?? null,
  }));
}

// ── Links para fotos (artigos da Wikipédia e categoria do Commons) ───────────

export type MediaLinks = { qid: string; commonsCategory: string | null; articles: Array<{ site: string; title: string }> };

/** Categoria do Commons (P373) e artigos da Wikipédia (sitelinks) de cada item. */
export async function fetchMediaLinks(qids: string[]): Promise<MediaLinks[]> {
  const result: MediaLinks[] = [];
  const unique = [...new Set(qids)].filter((id) => /^Q\d+$/.test(id));
  for (let i = 0; i < unique.length; i += BATCH) {
    const params = new URLSearchParams({ action: "wbgetentities", format: "json", ids: unique.slice(i, i + BATCH).join("|"), props: "claims|sitelinks" });
    for (const [id, entity] of Object.entries(await entitiesBatch(params))) {
      if ("missing" in entity) continue;
      const links = (entity as Entity & { sitelinks?: Record<string, { site: string; title: string }> }).sitelinks ?? {};
      result.push({
        qid: id,
        commonsCategory: firstValue<string>(entity, "P373") ?? null,
        articles: Object.values(links).map((l) => ({ site: l.site, title: l.title })),
      });
    }
  }
  return result;
}
