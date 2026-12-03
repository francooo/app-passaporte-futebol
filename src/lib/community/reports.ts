import "server-only";
import { and, asc, count, countDistinct, eq, inArray, isNull, sql } from "drizzle-orm";
import type { ReportedItem } from "@shared/api-types";
import type { ReportReason } from "@shared/community";
import type { moderationReportSchema, reportSchema } from "@shared/schemas";
import type { z } from "zod";
import { db } from "@/db";
import { contentReports, moderationLog, postComments, postPhotos, posts, users } from "@/db/schema";
import { hitRateLimit } from "@/lib/auth-core";
import { AppError } from "@/lib/errors";
import { recountComments } from "./comments";
import { communityPhotoUrl } from "./posts";
import { canSee, excerpt, shouldAutoHide } from "./rules";

/**
 * Denúncias: uma por pessoa e conteúdo; com AUTO_HIDE_AT abertas o conteúdo sai do ar até a moderação
 * decidir. A moderação mantém (volta a aparecer) ou remove (status "removed", com histórico no moderation_log).
 */

type Viewer = { id: string; role: "user" | "moderator" | "admin" };
type ReportData = z.output<typeof reportSchema>;
type ReportAction = z.output<typeof moderationReportSchema>["action"];

async function target(kind: "post" | "comment", id: string) {
  if (kind === "post") {
    const [p] = await db.select({ authorId: posts.authorId, status: posts.status, postId: posts.id }).from(posts).where(eq(posts.id, id)).limit(1);
    return p ?? null;
  }
  const [c] = await db
    .select({ authorId: postComments.authorId, status: postComments.status, postId: postComments.postId })
    .from(postComments)
    .where(eq(postComments.id, id))
    .limit(1);
  return c ?? null;
}

const openReports = (kind: "post" | "comment", id: string) =>
  db
    .select({ n: count() })
    .from(contentReports)
    .where(and(eq(contentReports.targetKind, kind), eq(contentReports.targetId, id), isNull(contentReports.resolvedAt)));

export async function report(viewer: Viewer, input: ReportData) {
  const t = await target(input.targetKind, input.targetId);
  const isMod = viewer.role === "moderator" || viewer.role === "admin";
  if (!t || !canSee(t.status, { isAuthor: t.authorId === viewer.id, isModerator: isMod })) {
    throw new AppError(404, "Conteúdo não encontrado.");
  }
  if (t.authorId === viewer.id) throw new AppError(400, "Você não pode denunciar o que você mesmo publicou.");
  if (!(await hitRateLimit(`report:create:${viewer.id}`, 20, 24 * 60 * 60))) {
    throw new AppError(429, "Você fez muitas denúncias hoje. Tente de novo amanhã.");
  }
  const inserted = await db
    .insert(contentReports)
    .values({ targetKind: input.targetKind, targetId: input.targetId, reporterId: viewer.id, reason: input.reason, note: input.note ?? null })
    .onConflictDoNothing()
    .returning({ id: contentReports.id });
  if (!inserted.length) return { alreadyReported: true, hidden: t.status === "hidden" };

  const [{ n }] = await openReports(input.targetKind, input.targetId);
  const hide = shouldAutoHide(t.status, n);
  const table = input.targetKind === "post" ? posts : postComments;
  await db.batch([
    db
      .update(table)
      .set({ reportCount: n, ...(hide ? { status: "hidden" as const } : {}) })
      .where(eq(table.id, input.targetId)),
    ...(hide
      ? [
          db.insert(moderationLog).values({ kind: input.targetKind, targetId: input.targetId, action: "auto_hidden", actorId: null, data: { reports: n } }),
          ...(input.targetKind === "comment" ? [recountComments(t.postId, false)] : []),
        ]
      : []),
  ]);
  return { alreadyReported: false, hidden: hide || t.status === "hidden" };
}

/** Conteúdos com denúncias abertas (contagem para o atalho da moderação). */
export async function openReportCount() {
  const [row] = await db
    .select({ n: countDistinct(sql`${contentReports.targetKind} || ':' || ${contentReports.targetId}`) })
    .from(contentReports)
    .where(isNull(contentReports.resolvedAt));
  return row.n;
}

/** Fila da aba Denúncias: um item por conteúdo, do que foi denunciado primeiro para o mais recente. */
export async function reportQueue(): Promise<ReportedItem[]> {
  const rows = await db
    .select({
      targetKind: contentReports.targetKind,
      targetId: contentReports.targetId,
      reason: contentReports.reason,
      note: contentReports.note,
      createdAt: contentReports.createdAt,
    })
    .from(contentReports)
    .where(isNull(contentReports.resolvedAt))
    .orderBy(asc(contentReports.createdAt))
    .limit(500);

  const groups = new Map<string, { kind: "post" | "comment"; id: string; reasons: Map<ReportReason, number>; notes: string[]; first: Date; total: number }>();
  for (const r of rows) {
    const key = `${r.targetKind}:${r.targetId}`;
    const g = groups.get(key) ?? { kind: r.targetKind, id: r.targetId, reasons: new Map<ReportReason, number>(), notes: [], first: r.createdAt, total: 0 };
    g.reasons.set(r.reason, (g.reasons.get(r.reason) ?? 0) + 1);
    if (r.note) g.notes.push(r.note);
    g.total += 1;
    groups.set(key, g);
  }
  const list = [...groups.values()];
  const postIds = list.filter((g) => g.kind === "post").map((g) => g.id);
  const commentIds = list.filter((g) => g.kind === "comment").map((g) => g.id);

  const [postRows, commentRows, photoRows] = await Promise.all([
    postIds.length
      ? db
          .select({ id: posts.id, title: posts.title, body: posts.body, status: posts.status, authorId: users.id, authorName: users.name, authorImage: users.image })
          .from(posts)
          .leftJoin(users, eq(users.id, posts.authorId))
          .where(inArray(posts.id, postIds))
      : [],
    commentIds.length
      ? db
          .select({
            id: postComments.id,
            body: postComments.body,
            status: postComments.status,
            postId: postComments.postId,
            postTitle: posts.title,
            authorId: users.id,
            authorName: users.name,
            authorImage: users.image,
          })
          .from(postComments)
          .innerJoin(posts, eq(posts.id, postComments.postId))
          .leftJoin(users, eq(users.id, postComments.authorId))
          .where(inArray(postComments.id, commentIds))
      : [],
    postIds.length
      ? db
          .select({ id: postPhotos.id, postId: postPhotos.postId })
          .from(postPhotos)
          .where(inArray(postPhotos.postId, postIds))
          .orderBy(asc(postPhotos.position))
      : [],
  ]);
  const postsById = new Map(postRows.map((p) => [p.id, p]));
  const commentsById = new Map(commentRows.map((c) => [c.id, c]));

  const items: ReportedItem[] = [];
  for (const g of list) {
    const base = {
      kind: g.kind,
      id: g.id,
      reasons: [...g.reasons].map(([reason, n]) => ({ reason, count: n })).sort((a, b) => b.count - a.count),
      notes: g.notes,
      reportCount: g.total,
      firstReportAt: g.first.toISOString(),
    };
    const author = (a: { authorId: string | null; authorName: string | null; authorImage: string | null }) =>
      a.authorId ? { id: a.authorId, name: a.authorName, image: a.authorImage } : null;
    if (g.kind === "post") {
      const p = postsById.get(g.id);
      if (!p) continue;
      const thumbUrls = photoRows
        .filter((ph) => ph.postId === p.id)
        .slice(0, 4)
        .map((ph) => communityPhotoUrl(ph.id, true));
      items.push({ ...base, postId: p.id, title: p.title, excerpt: excerpt(p.body, 400), thumbUrls, author: author(p), status: p.status });
    } else {
      const c = commentsById.get(g.id);
      if (!c) continue;
      items.push({ ...base, postId: c.postId, title: `Comentário em “${c.postTitle}”`, excerpt: excerpt(c.body, 400), thumbUrls: [], author: author(c), status: c.status });
    }
  }
  return items;
}

/** Decisão da moderação sobre um conteúdo denunciado (fecha todas as denúncias abertas dele). */
export async function resolveReport(actorId: string, kind: "post" | "comment", id: string, action: ReportAction) {
  const t = await target(kind, id);
  if (!t) throw new AppError(404, "Conteúdo não encontrado (o autor pode ter excluído).");
  const [{ n }] = await openReports(kind, id);
  const now = new Date();
  const status = action === "keep" ? ("visible" as const) : ("removed" as const);
  const table = kind === "post" ? posts : postComments;
  await db.batch([
    db
      .update(contentReports)
      .set({ resolvedAt: now, resolvedBy: actorId, resolution: action === "keep" ? "kept" : "removed" })
      .where(and(eq(contentReports.targetKind, kind), eq(contentReports.targetId, id), isNull(contentReports.resolvedAt))),
    db.update(table).set({ status, reportCount: 0 }).where(eq(table.id, id)),
    db.insert(moderationLog).values({ kind, targetId: id, action: action === "keep" ? "kept" : "removed", actorId, data: { reports: n } }),
    ...(kind === "comment" ? [recountComments(t.postId, false)] : []),
  ]);
  return { status };
}
