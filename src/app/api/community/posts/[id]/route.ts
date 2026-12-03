import { NextResponse } from "next/server";
import type { PostDetail } from "@shared/api-types";
import { postEditSchema } from "@shared/schemas";
import { parseBody, withUser } from "@/lib/api-route";
import { deletePost, getPost, updatePost } from "@/lib/community/posts";

type Ctx = RouteContext<"/api/community/posts/[id]">;

/** GET — publicação com todas as fotos e a primeira página de comentários. */
export async function GET(request: Request, { params }: Ctx) {
  return withUser(request, async (user) =>
    NextResponse.json<PostDetail>(await getPost(user, (await params).id), { headers: { "Cache-Control": "private, no-store" } }),
  );
}

/** PATCH { kind?, title?, body?, sport?, stadiumId? } — só o autor. */
export async function PATCH(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => {
    const body = await parseBody(request, postEditSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await updatePost(user, (await params).id, body.data));
  });
}

/** DELETE — só o autor; apaga fotos, comentários e curtidas junto. */
export async function DELETE(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => {
    await deletePost(user, (await params).id);
    return new Response(null, { status: 204 });
  });
}
