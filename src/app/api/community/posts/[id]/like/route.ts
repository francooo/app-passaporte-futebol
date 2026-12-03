import { NextResponse } from "next/server";
import { withUser } from "@/lib/api-route";
import { setLike } from "@/lib/community/posts";

type Ctx = RouteContext<"/api/community/posts/[id]/like">;

/** PUT — curtir (idempotente) → { likeCount, likedByMe }. */
export async function PUT(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => NextResponse.json(await setLike(user, (await params).id, true)));
}

/** DELETE — descurtir. */
export async function DELETE(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => NextResponse.json(await setLike(user, (await params).id, false)));
}
