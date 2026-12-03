import { NextResponse } from "next/server";
import type { PostPage } from "@shared/api-types";
import { postSchema } from "@shared/schemas";
import { parseBody, withUser } from "@/lib/api-route";
import { parseFeedParams } from "@/lib/community/params";
import { createPost, listPosts } from "@/lib/community/posts";

/** GET /api/community/posts?tipo&esporte&local&autor&ordem=em-alta&cursor — feed da Comunidade. */
export async function GET(request: Request) {
  return withUser(request, async (user) =>
    NextResponse.json<PostPage>(await listPosts(user, parseFeedParams(new URL(request.url).searchParams)), {
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
}

/** POST { kind, title, body?, sport?, stadiumId?, visitId? } → { id }. As fotos vão depois, uma por requisição. */
export async function POST(request: Request) {
  return withUser(request, async (user) => {
    const body = await parseBody(request, postSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await createPost(user, body.data), { status: 201 });
  });
}
