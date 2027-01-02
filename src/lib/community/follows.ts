import "server-only";
import { and, count, desc, eq, lt, or, sql } from "drizzle-orm";
import type { FollowPage, PostAuthor } from "@shared/api-types";
import { db } from "@/db";
import { follows, users } from "@/db/schema";
import { hitRateLimit } from "@/lib/auth-core";
import { AppError } from "@/lib/errors";
import type { Viewer } from "./posts";

/**
 * Seguir na Comunidade: livre, sem aprovação. Seguir não abre o passaporte de perfil privado;
 * a aba "Seguindo" do feed mostra só publicações visíveis de quem a pessoa segue.
 */

export async function follow(viewer: Viewer, userId: string) {
  if (userId === viewer.id) throw new AppError(400, "Você não pode seguir a si mesmo.");
  if (!(await hitRateLimit(`follow:${viewer.id}`, 200, 60 * 60))) {
    throw new AppError(429, "Muitas ações em pouco tempo. Tente de novo mais tarde.");
  }
  const [target] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!target) throw new AppError(404, "Pessoa não encontrada.");
  // Data em milissegundos (como em createPost), para o cursor da lista ser exato
  await db.insert(follows).values({ followerId: viewer.id, followeeId: userId, createdAt: new Date() }).onConflictDoNothing();
}

export async function unfollow(viewer: Viewer, userId: string) {
  await db.delete(follows).where(and(eq(follows.followerId, viewer.id), eq(follows.followeeId, userId)));
}

/** Seguidores, seguindo e se quem vê segue a pessoa. */
export async function followInfo(viewerId: string, userId: string) {
  const [[followers], [following], [mine]] = await Promise.all([
    db.select({ n: count() }).from(follows).where(eq(follows.followeeId, userId)),
    db.select({ n: count() }).from(follows).where(eq(follows.followerId, userId)),
    db
      .select({ n: count() })
      .from(follows)
      .where(and(eq(follows.followerId, viewerId), eq(follows.followeeId, userId))),
  ]);
  return { followers: Number(followers.n), following: Number(following.n), viewerFollows: Number(mine.n) > 0 };
}

const PAGE = 30;

/** Lista de seguidores ou de quem a pessoa segue, do mais recente para o mais antigo. */
export async function listFollows(userId: string, which: "followers" | "following", cursor: string | null): Promise<FollowPage> {
  const mineCol = which === "followers" ? follows.followeeId : follows.followerId;
  const otherCol = which === "followers" ? follows.followerId : follows.followeeId;
  const c = decodeCursor(cursor);
  const rows = await db
    .select({ id: users.id, name: users.name, image: users.image, createdAt: follows.createdAt })
    .from(follows)
    .innerJoin(users, eq(users.id, otherCol))
    .where(and(eq(mineCol, userId), c ? or(lt(follows.createdAt, c.at), and(eq(follows.createdAt, c.at), lt(users.id, c.id))) : undefined))
    .orderBy(desc(follows.createdAt), desc(users.id))
    .limit(PAGE + 1);
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  return {
    items: page.map((r): PostAuthor => ({ id: r.id, name: r.name, image: r.image })),
    nextCursor: rows.length > PAGE && last ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString("base64url") : null,
  };
}

function decodeCursor(cursor: string | null) {
  if (!cursor) return null;
  const [at, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const date = new Date(at);
  return id && !Number.isNaN(date.getTime()) ? { at: date, id } : null;
}

/** Subconsulta dos ids seguidos (filtro da aba "Seguindo" do feed). */
export const followedIds = (viewerId: string) => sql`(select ${follows.followeeId} from ${follows} where ${follows.followerId} = ${viewerId})`;
