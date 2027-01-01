import "server-only";
import type { RawEspnEvent } from "./espn-parse";

/**
 * API pública da ESPN (site.api.espn.com), sem chave. Não é oficial nem documentada: pode mudar ou sair do ar
 * sem aviso. Por isso cada chamada tem tempo-limite, e erro numa liga não derruba as outras (sync-espn.ts).
 */

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const TIMEOUT_MS = 15_000;

export class EspnError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Accept: "application/json", "User-Agent": "PassaporteEsportivo/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new EspnError(res.status, `ESPN ${res.status} em ${path}`);
  return (await res.json()) as T;
}

type Scoreboard = { events?: RawEspnEvent[]; leagues?: Array<{ logos?: Array<{ href?: string }> }> };
type Summary = { header?: { id?: string; competitions?: RawEspnEvent["competitions"] } };

export const espn = {
  /** Jogos de uma liga num mês (AAAAMM). */
  async month(slug: string, yyyymm: string) {
    const data = await get<Scoreboard>(`/${slug}/scoreboard?dates=${yyyymm}&limit=500`);
    return { events: data.events ?? [], logo: data.leagues?.[0]?.logos?.[0]?.href ?? null };
  },

  /** Um jogo (placar e status atuais), no mesmo formato dos eventos do scoreboard. */
  async event(slug: string, eventId: string): Promise<RawEspnEvent | null> {
    const data = await get<Summary>(`/${slug}/summary?event=${encodeURIComponent(eventId)}`);
    const competitions = data.header?.competitions;
    if (!competitions?.[0]?.date) return null;
    return { id: eventId, date: competitions[0].date, competitions };
  },
};
