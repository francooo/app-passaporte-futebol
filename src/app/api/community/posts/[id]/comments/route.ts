import { NextResponse } from "next/server";
import type { CommentPage, PostComment } from "@shared/api-types";
import { commentSchema } from "@shared/schemas";
import { parseBody, withUser } from "@/lib/api-route";
import { addComment, listComments } from "@/lib/community/comments";

type Ctx = RouteContext<"/api/community/posts/[id]/comments">;

/** GET ?cursor — próxima página de comentários (do mais antigo para o mais novo). */
export async function GET(request: Request, { params }: Ctx) {
  return withUser(request, async (user) =>
    NextResponse.json<CommentPage>(await listComments(user, (await params).id, new URL(request.url).searchParams.get("cursor")), {
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
}

/** POST { body } → o comentário criado. */
export async function POST(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => {
    const body = await parseBody(request, commentSchema);
    if (!body.ok) return body.error;
    return NextResponse.json<PostComment>(await addComment(user, (await params).id, body.data.body), { status: 201 });
  });
}
