import { AUTO_HIDE_AT, type ContentStatus } from "../../../shared/community";

/**
 * Regras puras da Comunidade (sem banco): visibilidade, ocultação por denúncias,
 * cursor do feed, relevância e título de um carimbo compartilhado. Testes em rules.test.ts.
 */

/** visible: todos · hidden/removed: só o autor e a moderação. */
export function canSee(status: ContentStatus, viewer: { isAuthor: boolean; isModerator: boolean }) {
  return status === "visible" || viewer.isAuthor || viewer.isModerator;
}

/** A partir de AUTO_HIDE_AT denúncias abertas, o conteúdo visível sai do ar até a moderação revisar. */
export function shouldAutoHide(status: ContentStatus, openReports: number) {
  return status === "visible" && openReports >= AUTO_HIDE_AT;
}

/** "Em alta": comentário vale o dobro da curtida. */
export function hotScore(likeCount: number, commentCount: number) {
  return likeCount + 2 * commentCount;
}

export type FeedCursor = { kind: "recent"; createdAt: Date; id: string } | { kind: "hot"; offset: number };

/** Cursor opaco do feed: "r.<ms>.<id>" (Recentes) ou "h.<offset>" (Em alta). */
export function encodeCursor(cursor: FeedCursor): string {
  return cursor.kind === "recent" ? `r.${cursor.createdAt.getTime()}.${cursor.id}` : `h.${cursor.offset}`;
}

/** Cursor inválido ou de outra ordem vira null (volta para a primeira página). */
export function decodeCursor(raw: string | null | undefined, order: "recent" | "hot"): FeedCursor | null {
  if (!raw) return null;
  if (order === "hot") {
    const m = /^h\.(\d{1,6})$/.exec(raw);
    return m ? { kind: "hot", offset: Number(m[1]) } : null;
  }
  const m = /^r\.(\d{1,15})\.([\w-]{1,64})$/.exec(raw);
  if (!m) return null;
  const createdAt = new Date(Number(m[1]));
  return Number.isNaN(createdAt.getTime()) ? null : { kind: "recent", createdAt, id: m[2] };
}

/** Primeiros ~max caracteres do texto, cortando no fim de uma palavra. */
export function excerpt(body: string | null, max = 280): string | null {
  if (!body) return null;
  const text = body.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

type ShareVisit = {
  kind: "visit" | "match";
  stadiumName: string;
  home: string | null;
  away: string | null;
  homeScore: number | null;
  awayScore: number | null;
};

/** Título sugerido ao compartilhar um carimbo: "Grêmio 2 × 1 Internacional · Arena do Grêmio" ou "Visita ao Beira-Rio". */
export function shareTitle(v: ShareVisit, maxLength = 120): string {
  let title: string;
  if (v.kind === "match" && v.home && v.away) {
    const score = v.homeScore != null && v.awayScore != null ? ` ${v.homeScore} × ${v.awayScore} ` : " × ";
    title = `${v.home}${score}${v.away} · ${v.stadiumName}`;
  } else {
    title = `Visita ao ${v.stadiumName}`;
  }
  return title.length > maxLength ? `${title.slice(0, maxLength - 1).trimEnd()}…` : title;
}
