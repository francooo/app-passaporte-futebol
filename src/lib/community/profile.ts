import "server-only";
import { count, countDistinct, desc, eq } from "drizzle-orm";
import type { PublicProfile } from "@shared/api-types";
import { db } from "@/db";
import { stadiums, teams, users, visits } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { achievementsForUser } from "@/lib/visits";
import { followInfo } from "./follows";
import { postCountFor, type Viewer } from "./posts";

/**
 * Perfil público da Comunidade: nome, foto, bio e publicações sempre; o resumo do passaporte
 * (países, locais, carimbos por esporte, time do coração) só quando o perfil não é privado.
 */
export async function publicProfile(viewer: Viewer, userId: string): Promise<PublicProfile> {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      image: users.image,
      bio: users.bio,
      isPrivate: users.isPrivate,
      createdAt: users.createdAt,
      team: { id: teams.id, name: teams.name, crestUrl: teams.crestUrl },
    })
    .from(users)
    .leftJoin(teams, eq(teams.id, users.favoriteTeamId))
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw new AppError(404, "Pessoa não encontrada.");

  const me = user.id === viewer.id;
  const showPassport = !user.isPrivate || me;
  const [postCount, totals, bySport, achievements, follow] = await Promise.all([
    postCountFor(user.id, me),
    showPassport
      ? db
          .select({ stamps: count(), stadiums: countDistinct(visits.stadiumId), countries: countDistinct(stadiums.country) })
          .from(visits)
          .innerJoin(stadiums, eq(stadiums.id, visits.stadiumId))
          .where(eq(visits.userId, user.id))
      : null,
    showPassport
      ? db
          .select({ sport: visits.sport, stamps: count() })
          .from(visits)
          .where(eq(visits.userId, user.id))
          .groupBy(visits.sport)
          .orderBy(desc(count()))
      : null,
    showPassport ? achievementsForUser(user.id) : null,
    followInfo(viewer.id, user.id),
  ]);

  return {
    id: user.id,
    name: user.name,
    image: user.image,
    bio: user.bio,
    memberSince: user.createdAt.toISOString(),
    postCount,
    isPrivate: user.isPrivate,
    passport:
      showPassport && totals
        ? {
            countries: totals[0]?.countries ?? 0,
            stadiums: totals[0]?.stadiums ?? 0,
            stamps: totals[0]?.stamps ?? 0,
            bySport: bySport ?? [],
            favoriteTeam: user.team?.id ? { id: user.team.id, name: user.team.name, crestUrl: user.team.crestUrl } : null,
            achievements: (achievements ?? []).filter((a) => a.unlockedAt),
          }
        : null,
    me,
    ...follow,
  };
}
