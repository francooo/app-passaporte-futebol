import { POST_KINDS, type PostKind } from "@shared/community";
import { parseSport } from "@shared/sports";
import type { FeedFilters } from "./posts";

/**
 * Filtros do feed na URL (mesmos nomes no web e na API):
 * ?aba=seguindo&tipo=dica&esporte=volei&local=<id>&autor=<id>&ordem=em-alta&cursor=…
 */
export function parseFeedParams(params: URLSearchParams | Record<string, string | string[] | undefined>): FeedFilters {
  const get = (key: string) => {
    const v = params instanceof URLSearchParams ? params.get(key) : params[key];
    return (Array.isArray(v) ? v[0] : v) || null;
  };
  const tipo = get("tipo");
  return {
    kind: tipo && (POST_KINDS as readonly string[]).includes(tipo) ? (tipo as PostKind) : null,
    sport: parseSport(get("esporte")),
    stadiumId: get("local"),
    authorId: get("autor"),
    following: get("aba") === "seguindo",
    order: get("ordem") === "em-alta" ? "hot" : "recent",
    cursor: get("cursor"),
  };
}
