import type { CommentPage, PostComment, PostDetail, PostPage, PostPhoto, PublicProfile, ReportedItem } from "@shared/api-types";
import type { CommentInput, ModerationReportInput, PostEditInput, PostInput, ReportInput } from "@shared/schemas";
import { api, API_URL } from "./api";
import { sendPhoto, type PickedPhoto } from "./visits";

export type FeedQuery = { aba?: string; tipo?: string; esporte?: string; local?: string; autor?: string; ordem?: string; cursor?: string };

/** Comunidade: mesmas rotas /api/community/* do web, com o token Bearer. */
export function communityApi(token: string | null) {
  const enc = encodeURIComponent;
  return {
    feed: (query: FeedQuery = {}, signal?: AbortSignal) =>
      api<PostPage>(`/api/community/posts?${new URLSearchParams(Object.entries(query).filter(([, v]) => v) as [string, string][])}`, { token, signal }),
    get: (id: string) => api<PostDetail>(`/api/community/posts/${enc(id)}`, { token }),
    create: (input: PostInput) => api<{ id: string }>("/api/community/posts", { method: "POST", body: input, token }),
    update: (id: string, input: PostEditInput) => api<{ id: string }>(`/api/community/posts/${enc(id)}`, { method: "PATCH", body: input, token }),
    remove: (id: string) => api<null>(`/api/community/posts/${enc(id)}`, { method: "DELETE", token }),
    addPhoto: (id: string, photo: PickedPhoto) => sendPhoto<PostPhoto>(`/api/community/posts/${enc(id)}/photos`, photo, token),
    copyVisitPhotos: (id: string, photoIds: string[]) =>
      api<PostPhoto[]>(`/api/community/posts/${enc(id)}/photos/from-visit`, { method: "POST", body: { photoIds }, token }),
    removePhoto: (photoId: string) => api<null>(`/api/community/photos/${enc(photoId)}`, { method: "DELETE", token }),
    like: (id: string, liked: boolean) =>
      api<{ likeCount: number; likedByMe: boolean }>(`/api/community/posts/${enc(id)}/like`, { method: liked ? "PUT" : "DELETE", token }),
    comments: (id: string, cursor: string) => api<CommentPage>(`/api/community/posts/${enc(id)}/comments?cursor=${enc(cursor)}`, { token }),
    comment: (id: string, input: CommentInput) => api<PostComment>(`/api/community/posts/${enc(id)}/comments`, { method: "POST", body: input, token }),
    removeComment: (commentId: string) => api<null>(`/api/community/comments/${enc(commentId)}`, { method: "DELETE", token }),
    report: (input: ReportInput) => api<{ alreadyReported: boolean; hidden: boolean }>("/api/community/reports", { method: "POST", body: input, token }),
    person: (id: string) => api<PublicProfile>(`/api/community/people/${enc(id)}`, { token }),
    /** Seguir é livre; devolve os números atualizados. */
    follow: (id: string, follow: boolean) =>
      api<{ followers: number; following: number; viewerFollows: boolean }>(`/api/community/people/${enc(id)}/follow`, { method: follow ? "POST" : "DELETE", token }),
    /** Moderação (aba Denúncias). */
    resolveReport: (item: Pick<ReportedItem, "kind" | "id">, input: ModerationReportInput) =>
      api<{ status: string }>(`/api/moderation/reports/${item.kind}/${enc(item.id)}`, { method: "POST", body: input, token }),
  };
}

/**
 * Foto da comunidade. Publicação visível: rota pública, sem token (aproveita o cache da Vercel).
 * Em análise ou removida: o token vai junto para o autor e a moderação conseguirem ver.
 */
export function communityPhoto(path: string, token: string | null, needsAuth = false) {
  return { uri: `${API_URL}${path}`, headers: needsAuth && token ? { Authorization: `Bearer ${token}` } : undefined };
}
