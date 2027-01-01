/**
 * Jogos brasileiros da API-Football (plano gratuito: só ontem, hoje e amanhã por data).
 * Funções puras, testadas em api-football-parse.test.ts.
 */

/**
 * Ligas brasileiras que já vêm da football-data (temporada inteira, com antecedência): ficam de fora para
 * não duplicar o jogo. 71 = Série A, 13 = Libertadores.
 */
export const COVERED_BY_FOOTBALL_DATA = new Set([71, 13]);

/** Jogo do Brasil que só a API-Football traz (estaduais, Série B, Copa do Brasil…). */
export function isExtraBrazilianFixture(f: { league: { id: number; country: string | null } }) {
  return f.league.country === "Brazil" && !COVERED_BY_FOOTBALL_DATA.has(f.league.id);
}

/**
 * Status da API-Football no vocabulário da football-data, que o resto do app usa
 * (próximos jogos: SCHEDULED/TIMED; placar dos carimbos: FINISHED/AWARDED).
 */
export function afStatusToFd(short: string): string {
  switch (short) {
    case "TBD":
    case "NS":
      return "SCHEDULED";
    case "1H":
    case "2H":
    case "ET":
    case "BT":
    case "P":
    case "LIVE":
      return "IN_PLAY";
    case "HT":
    case "INT":
      return "PAUSED";
    case "FT":
    case "AET":
    case "PEN":
      return "FINISHED";
    case "AWD":
    case "WO":
      return "AWARDED";
    case "PST":
      return "POSTPONED";
    case "SUSP":
      return "SUSPENDED";
    case "CANC":
    case "ABD":
      return "CANCELLED";
    default:
      return "SCHEDULED";
  }
}

/** "Gaúcho - 1" → "Campeonato Gaúcho"; "Paulista - A1" → "Campeonato Paulista"; os demais como vêm. */
export function competitionName(name: string) {
  const state = name.match(/^(.+?) - A?1$/);
  return state ? `Campeonato ${state[1]}` : name;
}

/**
 * Nome informado pela API-Football ou pela ESPN → nome do estádio no catálogo (Wikidata), quando nenhum dos
 * nomes do Wikidata bate. Conferido em 2026-12-28.
 */
const VENUE_ALIASES: Record<string, string> = {
  "estadio francisco novelletto neto": "Estádio Passo d'Areia", // São José (Porto Alegre)
  // Nomes da ESPN (conferidos em 2027-01-01)
  "montanha dos vinhedos": "Estádio Parque Esportivo Montanha dos Vinhedos", // Bento Gonçalves
  alfredao: "Estádio Alfredo de Castilho", // Noroeste (Bauru)
  "estadio augustinho pires de lima": "Estádio Augustinho Lima", // Sobradinho (DF)
};

const aliasKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Nome do estádio a procurar no catálogo: o do catálogo quando há um apelido conhecido, senão o informado. */
export function catalogVenueName(venue: string | null): string | null {
  if (!venue) return null;
  return VENUE_ALIASES[aliasKey(venue)] ?? venue;
}
