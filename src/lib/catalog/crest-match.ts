import type { AfLeague } from "../matches/api-football";
import { clubTokens, normalizeName, stadiumKey } from "../matches/link";
import { isLowerTierName, isWomensLeague } from "./league-rules";

/**
 * Casa clubes da 1ª divisão (Wikidata, sem escudo) com os times de uma liga da API-Football, para usar o
 * logo da API. Funções puras, testadas em crest-match.test.ts.
 *
 * Regras, em ordem, e só quando o par é único dos dois lados (na dúvida, fica sem escudo):
 *   1) nome igual (sem acentos/pontuação);
 *   2) as mesmas palavras que identificam o clube ("Caracas FC" × "Caracas Fútbol Club");
 *   3) as palavras que identificam o clube ("Flamengo", "Always Ready") de um nome estão todas no outro;
 *   4) mesmo estádio (nome do estádio da API igual ao do estádio do clube no catálogo).
 */

export type CrestClub = { id: string; name: string; shortName: string | null; stadiumName: string | null };
export type CrestCandidate = { name: string; logo: string | null; venueName: string | null };

/** "Futebol" já é genérico em link.ts; aqui também as outras línguas ("Caracas Fútbol Club" × "Caracas FC"). */
const FOOTBALL_WORDS = new Set(["futbol", "fussball", "voetbal", "fotbal", "fotball", "fodbold", "fotboll", "jalkapallo", "nogomet", "pilkarski", "labdarugo", "club", "klub", "kulubu", "sports", "spor"]);

function tokens(name: string) {
  return clubTokens(name).filter((t) => !FOOTBALL_WORDS.has(t));
}

function subsetTokens(a: string[], b: string[]) {
  if (a.length === 0) return false;
  const set = new Set(b);
  return a.every((t) => set.has(t));
}

function tokensMatch(club: CrestClub, team: CrestCandidate) {
  const teamTokens = tokens(team.name);
  return [club.name, club.shortName].some((n) => {
    if (!n) return false;
    const clubTokensList = tokens(n);
    return subsetTokens(teamTokens, clubTokensList) || subsetTokens(clubTokensList, teamTokens);
  });
}

function sameTokens(club: CrestClub, team: CrestCandidate) {
  const teamTokens = [...new Set(tokens(team.name))].sort().join(" ");
  return teamTokens.length > 0 && [club.name, club.shortName].some((n) => n && [...new Set(tokens(n))].sort().join(" ") === teamTokens);
}

function venueMatch(club: CrestClub, team: CrestCandidate) {
  if (!club.stadiumName || !team.venueName) return false;
  const key = stadiumKey(club.stadiumName);
  return key.length > 0 && key === stadiumKey(team.venueName);
}

function exactMatch(club: CrestClub, team: CrestCandidate) {
  const t = normalizeName(team.name);
  return [club.name, club.shortName].some((n) => n && normalizeName(n) === t);
}

/** Clube (id) → logo da API-Football. */
export function matchCrests(clubs: CrestClub[], teams: CrestCandidate[]): Map<string, string> {
  const result = new Map<string, string>();
  let openClubs = clubs.slice();
  let openTeams = teams.filter((t) => t.logo);

  for (const rule of [exactMatch, sameTokens, tokensMatch, venueMatch]) {
    const pairs: Array<[CrestClub, CrestCandidate]> = [];
    for (const club of openClubs) {
      const hits = openTeams.filter((t) => rule(club, t));
      if (hits.length !== 1) continue;
      // O time também precisa casar com um só clube
      if (openClubs.filter((c) => rule(c, hits[0])).length !== 1) continue;
      pairs.push([club, hits[0]]);
    }
    for (const [club, team] of pairs) result.set(club.id, team.logo!);
    const usedClubs = new Set(pairs.map(([c]) => c.id));
    const usedTeams = new Set(pairs.map(([, t]) => t));
    openClubs = openClubs.filter((c) => !usedClubs.has(c.id));
    openTeams = openTeams.filter((t) => !usedTeams.has(t));
  }
  return result;
}

/** Ligas de base e de reservas (o time é outro, com outro escudo às vezes). */
const YOUTH_LEAGUE = /\b(u ?\d{2}|sub ?\d{2}|youth|reserves?|juvenil|primavera|academy)\b/i;

/** 1ª liga do país na API-Football (mesma regra de leagues.ts) e a seguinte, pelo id (as principais vêm antes). */
export function leaguesForCountry(all: AfLeague[], iso2: string) {
  const own = all
    .filter((l) => l.country.code?.toUpperCase() === iso2.toUpperCase() && !isWomensLeague(l.league.name) && !YOUTH_LEAGUE.test(l.league.name))
    .sort((a, b) => a.league.id - b.league.id);
  const top = own.find((l) => !isLowerTierName(l.league.name));
  if (!top) return [];
  const next = own.find((l) => l !== top);
  return next ? [top, next] : [top];
}
