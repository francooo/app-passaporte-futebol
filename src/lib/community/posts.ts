import "server-only";
import { and, asc, count, desc, eq, inArray, max, sql, type SQL } from "drizzle-orm";
import sharp from "sharp";
import type { PostDetail, PostKind, PostPage, PostPhoto, PostSummary, Sport } from "@shared/api-types";
import { POST_LIMITS } from "@shared/community";
import type { postEditSchema, postSchema } from "@shared/schemas";
import type { z } from "zod";
import { db } from "@/db";
import { contentReports, postComments, postLikes, postPhotos, posts, stadiums, users, visitPhotos, visits } from "@/db/schema";
import { hitRateLimit } from "@/lib/auth-core";
import { AppError } from "@/lib/errors";
import { followedIds } from "./follows";
import { processPhoto } from "@/lib/photo-processing";
import { listComments } from "./comments";
import { canSee, decodeCursor, encodeCursor, excerpt } from "./rules";

/**
 * Publicações da Comunidade: feed, detalhe, criar/editar/excluir, curtidas e fotos.
 * Usado por /api/community/* (web e app) e pelos Server Components do web.
 */

export type Viewer = { id: string; role: "user" | "moderator" | "admin" };
export const isModeratorRole = (role: Viewer["role"]) => role === "moderator" || role === "admin";

const DAY = 24 * 60 * 60;
const SUMMARY_PHOTOS = 4;

export const communityPhotoUrl = (id: string, thumb = false) => `/api/community/photos/${id}${thumb ? "?tamanho=thumb" : ""}`;

const toPhoto = (p: { id: string; width: number | null; height: number | null }): PostPhoto => ({
  id: p.id,
  thumbUrl: communityPhotoUrl(p.id, true),
  url: communityPhotoUrl(p.id),
  width: p.width,
  height: p.height,
});

/** Colunas do resumo (autor, local, curtida de quem vê, total de fotos). */
const summaryColumns = (viewerId: string) => ({
  id: posts.id,
  kind: posts.kind,
  title: posts.title,
  body: posts.body,
  sport: posts.sport,
  status: posts.status,
  visitId: posts.visitId,
  likeCount: posts.likeCount,
  commentCount: posts.commentCount,
  createdAt: posts.createdAt,
  editedAt: posts.editedAt,
  authorId: posts.authorId,
  authorName: users.name,
  authorImage: users.image,
  stadiumId: stadiums.id,
  stadiumName: stadiums.name,
  stadiumCity: stadiums.city,
  stadiumCountry: stadiums.country,
  likedByMe: sql<boolean>`exists(select 1 from ${postLikes} l where l.post_id = ${posts.id} and l.user_id = ${viewerId})`,
  photoCount: sql<number>`(select count(*)::int from ${postPhotos} p where p.post_id = ${posts.id})`,
});

type SummaryRow = {
  id: string;
  kind: PostKind;
  title: string;
  body: string | null;
  sport: Sport | null;
  status: PostSummary["status"];
  visitId: string | null;
  likeCount: number;
  commentCount: number;
  createdAt: Date;
  editedAt: Date | null;
  authorId: string;
  authorName: string | null;
  authorImage: string | null;
  stadiumId: string | null;
  stadiumName: string | null;
  stadiumCity: string | null;
  stadiumCountry: string | null;
  likedByMe: boolean;
  photoCount: number;
};

const baseQuery = (viewerId: string) =>
  db
    .select(summaryColumns(viewerId))
    .from(posts)
    .innerJoin(users, eq(users.id, posts.authorId))
    .leftJoin(stadiums, eq(stadiums.id, posts.stadiumId));

function toSummary(r: SummaryRow, photos: PostPhoto[], viewer: Viewer): PostSummary {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    excerpt: excerpt(r.body),
    sport: r.sport,
    stadium: r.stadiumId && r.stadiumName ? { id: r.stadiumId, name: r.stadiumName, city: r.stadiumCity || null, country: r.stadiumCountry ?? "" } : null,
    author: { id: r.authorId, name: r.authorName, image: r.authorImage },
    photos,
    photoCount: Number(r.photoCount),
    likeCount: r.likeCount,
    commentCount: r.commentCount,
    likedByMe: Boolean(r.likedByMe),
    status: r.status,
    fromVisit: r.visitId != null,
    createdAt: r.createdAt.toISOString(),
    editedAt: r.editedAt?.toISOString() ?? null,
    mine: r.authorId === viewer.id,
  };
}

/** Fotos das publicações (todas ou as primeiras de cada), na ordem de envio. */
async function photosFor(postIds: string[], perPost = Infinity) {
  const byPost = new Map<string, PostPhoto[]>();
  if (!postIds.length) return byPost;
  const rows = await db
    .select({ id: postPhotos.id, postId: postPhotos.postId, width: postPhotos.width, height: postPhotos.height })
    .from(postPhotos)
    .where(inArray(postPhotos.postId, postIds))
    .orderBy(asc(postPhotos.position));
  for (const r of rows) {
    const list = byPost.get(r.postId) ?? [];
    if (list.length < perPost) list.push(toPhoto(r));
    byPost.set(r.postId, list);
  }
  return byPost;
}

export type FeedFilters = {
  kind?: PostKind | null;
  sport?: Sport | null;
  stadiumId?: string | null;
  authorId?: string | null;
  /** Aba "Seguindo": só quem a pessoa segue. */
  following?: boolean;
  order?: "recent" | "hot";
  cursor?: string | null;
  limit?: number;
};

const HOT_WINDOW_DAYS = 14;

/** Feed: só publicações visíveis (o autor vê também as próprias ocultas/removidas no perfil dele). */
export async function listPosts(viewer: Viewer, filters: FeedFilters = {}): Promise<PostPage> {
  const order = filters.order ?? "recent";
  const limit = Math.min(filters.limit ?? POST_LIMITS.pageSize, 50);
  const cursor = decodeCursor(filters.cursor, order);

  const where: SQL[] = [];
  where.push(filters.authorId && filters.authorId === viewer.id ? eq(posts.authorId, viewer.id) : eq(posts.status, "visible"));
  if (filters.authorId && filters.authorId !== viewer.id) where.push(eq(posts.authorId, filters.authorId));
  if (filters.kind) where.push(eq(posts.kind, filters.kind));
  if (filters.sport) where.push(eq(posts.sport, filters.sport));
  if (filters.stadiumId) where.push(eq(posts.stadiumId, filters.stadiumId));
  if (filters.following) where.push(sql`${posts.authorId} in ${followedIds(viewer.id)}`);

  let rows: SummaryRow[];
  let nextCursor: string | null = null;
  if (order === "hot") {
    const offset = cursor?.kind === "hot" ? cursor.offset : 0;
    where.push(sql`${posts.createdAt} > now() - make_interval(days => ${HOT_WINDOW_DAYS})`);
    rows = await baseQuery(viewer.id)
      .where(and(...where))
      .orderBy(desc(sql`${posts.likeCount} + 2 * ${posts.commentCount}`), desc(posts.createdAt), desc(posts.id))
      .limit(limit + 1)
      .offset(offset);
    if (rows.length > limit) nextCursor = encodeCursor({ kind: "hot", offset: offset + limit });
  } else {
    if (cursor?.kind === "recent") {
      // created_at é gravado em milissegundos (createPost), então a comparação com o cursor é exata
      where.push(sql`(${posts.createdAt}, ${posts.id}) < (${cursor.createdAt.toISOString()}::timestamp, ${cursor.id})`);
    }
    rows = await baseQuery(viewer.id)
      .where(and(...where))
      .orderBy(desc(posts.createdAt), desc(posts.id))
      .limit(limit + 1);
    if (rows.length > limit) {
      const last = rows[limit - 1];
      nextCursor = encodeCursor({ kind: "recent", createdAt: last.createdAt, id: last.id });
    }
  }
  const page = rows.slice(0, limit);
  const photos = await photosFor(
    page.map((r) => r.id),
    SUMMARY_PHOTOS,
  );
  return { items: page.map((r) => toSummary(r, photos.get(r.id) ?? [], viewer)), nextCursor };
}

/** Publicação que quem vê pode abrir (visível, ou dele, ou moderador); senão 404. */
async function seeablePost(viewer: Viewer, id: string) {
  const [row] = await baseQuery(viewer.id).where(eq(posts.id, id)).limit(1);
  if (!row || !canSee(row.status, { isAuthor: row.authorId === viewer.id, isModerator: isModeratorRole(viewer.role) })) {
    throw new AppError(404, "Publicação não encontrada.");
  }
  return row;
}

export async function getPost(viewer: Viewer, id: string): Promise<PostDetail> {
  const row = await seeablePost(viewer, id);
  const [photos, comments] = await Promise.all([photosFor([id]), listComments(viewer, id)]);
  const all = photos.get(id) ?? [];
  return {
    ...toSummary(row, all, viewer),
    body: row.body,
    photos: all,
    comments,
    visitId: row.authorId === viewer.id ? row.visitId : null,
  };
}

/** Local da publicação: só do catálogo aprovado (cadastros em análise são privados do autor). */
async function checkStadium(stadiumId: string | null | undefined) {
  if (!stadiumId) return null;
  const [s] = await db
    .select({ id: stadiums.id, sports: stadiums.sports })
    .from(stadiums)
    .where(and(eq(stadiums.id, stadiumId), eq(stadiums.status, "approved")))
    .limit(1);
  if (!s) throw new AppError(400, "Escolha um local do catálogo.", "stadiumId");
  return s;
}

type PostData = z.output<typeof postSchema>;
type PostEdit = z.output<typeof postEditSchema>;

export async function createPost(viewer: Viewer, input: PostData) {
  const stadium = await checkStadium(input.stadiumId);
  if (input.visitId) {
    const [own] = await db
      .select({ id: visits.id })
      .from(visits)
      .where(and(eq(visits.id, input.visitId), eq(visits.userId, viewer.id)))
      .limit(1);
    if (!own) throw new AppError(404, "Carimbo não encontrado.", "visitId");
  }
  if (!(await hitRateLimit(`post:create:${viewer.id}`, 10, DAY))) {
    throw new AppError(429, "Você chegou ao limite de 10 publicações por dia. Tente de novo amanhã.");
  }
  // Esporte: o escolhido, ou o único esporte do local
  const sport = input.sport ?? (stadium?.sports.length === 1 ? stadium.sports[0] : null);
  // Milissegundos (Date do JS) para o cursor do feed comparar exato
  const now = new Date();
  const [row] = await db
    .insert(posts)
    .values({
      authorId: viewer.id,
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
      sport,
      stadiumId: stadium?.id ?? null,
      visitId: input.visitId ?? null,
      createdAt: now,
      lastActivityAt: now,
    })
    .returning({ id: posts.id });
  return { id: row.id };
}

/** Publicação do autor (para editar, excluir, mandar fotos); a de outra pessoa responde 404. */
async function ownPost(viewer: Viewer, id: string) {
  const [row] = await db
    .select({ id: posts.id, status: posts.status, visitId: posts.visitId })
    .from(posts)
    .where(and(eq(posts.id, id), eq(posts.authorId, viewer.id)))
    .limit(1);
  if (!row) throw new AppError(404, "Publicação não encontrada.");
  return row;
}

export async function updatePost(viewer: Viewer, id: string, input: PostEdit) {
  const post = await ownPost(viewer, id);
  if (post.status === "removed") throw new AppError(403, "Publicação removida pela moderação não pode ser editada.");
  const changes: Partial<typeof posts.$inferInsert> = { editedAt: new Date() };
  if (input.kind !== undefined) changes.kind = input.kind;
  if (input.title !== undefined) changes.title = input.title;
  if (input.body !== undefined) changes.body = input.body ?? null;
  if (input.sport !== undefined) changes.sport = input.sport ?? null;
  if (input.stadiumId !== undefined) changes.stadiumId = (await checkStadium(input.stadiumId))?.id ?? null;
  await db.update(posts).set(changes).where(eq(posts.id, id));
  return { id };
}

/** Exclusão pelo autor: some de vez (fotos, comentários, curtidas e denúncias junto). */
export async function deletePost(viewer: Viewer, id: string) {
  await ownPost(viewer, id);
  const commentIds = db.select({ id: postComments.id }).from(postComments).where(eq(postComments.postId, id));
  await db.batch([
    db.delete(contentReports).where(and(eq(contentReports.targetKind, "comment"), inArray(contentReports.targetId, commentIds))),
    db.delete(contentReports).where(and(eq(contentReports.targetKind, "post"), eq(contentReports.targetId, id))),
    db.delete(posts).where(eq(posts.id, id)),
  ]);
}

/** Curtir/descurtir (idempotente); o contador é recontado na mesma transação. */
export async function setLike(viewer: Viewer, id: string, liked: boolean) {
  const post = await seeablePost(viewer, id);
  if (post.status !== "visible") throw new AppError(403, "Esta publicação está em análise.");
  if (!(await hitRateLimit(`post:like:${viewer.id}`, 300, 60 * 60))) {
    throw new AppError(429, "Muitas curtidas em pouco tempo. Espere um pouco.");
  }
  const recount = db
    .update(posts)
    .set({ likeCount: sql`(select count(*)::int from ${postLikes} l where l.post_id = ${id})` })
    .where(eq(posts.id, id))
    .returning({ likeCount: posts.likeCount });
  const [, counted] = await db.batch([
    liked
      ? db.insert(postLikes).values({ postId: id, userId: viewer.id }).onConflictDoNothing()
      : db.delete(postLikes).where(and(eq(postLikes.postId, id), eq(postLikes.userId, viewer.id))),
    recount,
  ]);
  return { likeCount: counted[0]?.likeCount ?? 0, likedByMe: liked };
}

// ── Fotos ────────────────────────────────────────────────────────────────────

async function photoSlots(postId: string) {
  const [stats] = await db
    .select({ total: count(), last: max(postPhotos.position) })
    .from(postPhotos)
    .where(eq(postPhotos.postId, postId));
  return { free: POST_LIMITS.maxPhotos - stats.total, next: (stats.last ?? -1) + 1 };
}

export async function addPostPhoto(viewer: Viewer, postId: string, file: File): Promise<PostPhoto> {
  const post = await ownPost(viewer, postId);
  if (post.status === "removed") throw new AppError(403, "Publicação removida pela moderação.");
  const slots = await photoSlots(postId);
  if (slots.free <= 0) throw new AppError(400, `Cada publicação aceita até ${POST_LIMITS.maxPhotos} fotos.`);
  const photo = await processPhoto(file);
  const [row] = await db
    .insert(postPhotos)
    .values({ postId, ...photo, position: slots.next })
    .returning({ id: postPhotos.id, width: postPhotos.width, height: postPhotos.height });
  return toPhoto(row);
}

/** "Compartilhar carimbo": copia fotos de um carimbo do próprio autor para a publicação. */
export async function copyVisitPhotos(viewer: Viewer, postId: string, photoIds: string[]): Promise<PostPhoto[]> {
  await ownPost(viewer, postId);
  const slots = await photoSlots(postId);
  if (slots.free <= 0) throw new AppError(400, `Cada publicação aceita até ${POST_LIMITS.maxPhotos} fotos.`);
  const source = await db
    .select({ data: visitPhotos.data, thumb: visitPhotos.thumb, mime: visitPhotos.mime, bytes: visitPhotos.bytes })
    .from(visitPhotos)
    .innerJoin(visits, eq(visits.id, visitPhotos.visitId))
    .where(and(inArray(visitPhotos.id, photoIds), eq(visits.userId, viewer.id)))
    .orderBy(asc(visitPhotos.position))
    .limit(slots.free);
  if (!source.length) throw new AppError(404, "Fotos do carimbo não encontradas.");
  const values = await Promise.all(
    source.map(async (p, i) => {
      const meta = await sharp(p.data)
        .metadata()
        .catch(() => null);
      return { postId, ...p, width: meta?.width ?? null, height: meta?.height ?? null, position: slots.next + i };
    }),
  );
  const rows = await db.insert(postPhotos).values(values).returning({ id: postPhotos.id, width: postPhotos.width, height: postPhotos.height });
  return rows.map(toPhoto);
}

export async function deletePostPhoto(viewer: Viewer, photoId: string) {
  const mine = db.select({ id: posts.id }).from(posts).where(eq(posts.authorId, viewer.id));
  const [row] = await db
    .delete(postPhotos)
    .where(and(eq(postPhotos.id, photoId), inArray(postPhotos.postId, mine)))
    .returning({ id: postPhotos.id });
  if (!row) throw new AppError(404, "Foto não encontrada.");
}

/** Bytes da foto pública (só de publicação visível; a rota responde com cache público). */
export async function getPublicPhoto(photoId: string, size: "thumb" | "full") {
  const [row] = await db
    .select({ data: size === "thumb" ? postPhotos.thumb : postPhotos.data, mime: postPhotos.mime })
    .from(postPhotos)
    .innerJoin(posts, eq(posts.id, postPhotos.postId))
    .where(and(eq(postPhotos.id, photoId), eq(posts.status, "visible")))
    .limit(1);
  return row ?? null;
}

/** Bytes da foto para o autor ou moderador (publicação oculta ou removida; cache privado). */
export async function getPrivatePhoto(viewer: Viewer, photoId: string, size: "thumb" | "full") {
  const [row] = await db
    .select({ data: size === "thumb" ? postPhotos.thumb : postPhotos.data, mime: postPhotos.mime, authorId: posts.authorId })
    .from(postPhotos)
    .innerJoin(posts, eq(posts.id, postPhotos.postId))
    .where(eq(postPhotos.id, photoId))
    .limit(1);
  if (!row || (row.authorId !== viewer.id && !isModeratorRole(viewer.role))) return null;
  return row;
}

/** Últimas publicações sobre um local (bloco "Comunidade" na página do local). */
export async function latestForStadium(viewer: Viewer, stadiumId: string, limit = 3) {
  return listPosts(viewer, { stadiumId, limit });
}

/** Publicações de uma pessoa (perfil público): só as visíveis, ou todas quando é o próprio perfil. */
export async function postCountFor(userId: string, includeHidden: boolean) {
  const [row] = await db
    .select({ n: count() })
    .from(posts)
    .where(includeHidden ? eq(posts.authorId, userId) : and(eq(posts.authorId, userId), eq(posts.status, "visible")));
  return row.n;
}
