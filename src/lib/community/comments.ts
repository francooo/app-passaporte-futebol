import "server-only";
import { and, asc, eq, or, sql, type SQL } from "drizzle-orm";
import type { CommentPage, PostComment } from "@shared/api-types";
import { POST_LIMITS } from "@shared/community";
import { db } from "@/db";
import { contentReports, postComments, posts, users } from "@/db/schema";
import { hitRateLimit } from "@/lib/auth-core";
import { AppError } from "@/lib/errors";
import { canSee, decodeCursor, encodeCursor } from "./rules";

/** Comentários (um nível) das publicações. Contador recontado na mesma transação. */

type Viewer = { id: string; role: "user" | "moderator" | "admin" };
const isMod = (v: Viewer) => v.role === "moderator" || v.role === "admin";

async function postFor(viewer: Viewer, postId: string) {
  const [post] = await db
    .select({ id: posts.id, status: posts.status, authorId: posts.authorId, commentCount: posts.commentCount })
    .from(posts)
    .where(eq(posts.id, postId))
    .limit(1);
  if (!post || !canSee(post.status, { isAuthor: post.authorId === viewer.id, isModerator: isMod(viewer) })) {
    throw new AppError(404, "Publicação não encontrada.");
  }
  return post;
}

const recountComments = (postId: string, touch: boolean) =>
  db
    .update(posts)
    .set({
      commentCount: sql`(select count(*)::int from ${postComments} c where c.post_id = ${postId} and c.status = 'visible')`,
      ...(touch ? { lastActivityAt: new Date() } : {}),
    })
    .where(eq(posts.id, postId));

/** Do mais antigo para o mais novo; comentários ocultos só para o autor e a moderação. */
export async function listComments(viewer: Viewer, postId: string, rawCursor?: string | null): Promise<CommentPage> {
  const post = await postFor(viewer, postId);
  const limit = POST_LIMITS.commentPageSize;
  const where: SQL[] = [eq(postComments.postId, postId)];
  if (!isMod(viewer)) where.push(or(eq(postComments.status, "visible"), eq(postComments.authorId, viewer.id))!);
  const cursor = decodeCursor(rawCursor, "recent");
  if (cursor?.kind === "recent") {
    where.push(sql`(${postComments.createdAt}, ${postComments.id}) > (${cursor.createdAt.toISOString()}::timestamp, ${cursor.id})`);
  }
  const rows = await db
    .select({
      id: postComments.id,
      body: postComments.body,
      status: postComments.status,
      createdAt: postComments.createdAt,
      editedAt: postComments.editedAt,
      authorId: postComments.authorId,
      authorName: users.name,
      authorImage: users.image,
    })
    .from(postComments)
    .innerJoin(users, eq(users.id, postComments.authorId))
    .where(and(...where))
    .orderBy(asc(postComments.createdAt), asc(postComments.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((r) => toComment(r, viewer)),
    nextCursor: rows.length > limit && last ? encodeCursor({ kind: "recent", createdAt: last.createdAt, id: last.id }) : null,
    total: post.commentCount,
  };
}

function toComment(
  r: { id: string; body: string; status: PostComment["status"]; createdAt: Date; editedAt: Date | null; authorId: string; authorName: string | null; authorImage: string | null },
  viewer: Viewer,
): PostComment {
  return {
    id: r.id,
    body: r.body,
    author: { id: r.authorId, name: r.authorName, image: r.authorImage },
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    editedAt: r.editedAt?.toISOString() ?? null,
    mine: r.authorId === viewer.id,
  };
}

export async function addComment(viewer: Viewer, postId: string, body: string): Promise<PostComment> {
  const post = await postFor(viewer, postId);
  if (post.status !== "visible") throw new AppError(403, "Esta publicação está em análise e não aceita comentários.");
  if (!(await hitRateLimit(`comment:create:${viewer.id}`, 60, 24 * 60 * 60))) {
    throw new AppError(429, "Você chegou ao limite de comentários de hoje. Tente de novo amanhã.");
  }
  // Milissegundos (Date do JS) para o cursor comparar exato
  const now = new Date();
  const [inserted] = await db.batch([
    db.insert(postComments).values({ postId, authorId: viewer.id, body, createdAt: now }).returning({ id: postComments.id }),
    recountComments(postId, true),
  ]);
  const [author] = await db.select({ name: users.name, image: users.image }).from(users).where(eq(users.id, viewer.id)).limit(1);
  return toComment(
    { id: inserted[0].id, body, status: "visible", createdAt: now, editedAt: null, authorId: viewer.id, authorName: author?.name ?? null, authorImage: author?.image ?? null },
    viewer,
  );
}

/** Exclusão pelo autor do comentário (some de vez, com as denúncias dele). */
export async function deleteComment(viewer: Viewer, commentId: string) {
  const [row] = await db
    .select({ postId: postComments.postId })
    .from(postComments)
    .where(and(eq(postComments.id, commentId), eq(postComments.authorId, viewer.id)))
    .limit(1);
  if (!row) throw new AppError(404, "Comentário não encontrado.");
  await db.batch([
    db.delete(contentReports).where(and(eq(contentReports.targetKind, "comment"), eq(contentReports.targetId, commentId))),
    db.delete(postComments).where(eq(postComments.id, commentId)),
    recountComments(row.postId, false),
  ]);
}

export { recountComments };
