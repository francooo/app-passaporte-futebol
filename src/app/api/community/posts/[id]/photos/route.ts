import { NextResponse } from "next/server";
import type { PostPhoto } from "@shared/api-types";
import { apiError } from "@/lib/api-auth";
import { withUser } from "@/lib/api-route";
import { addPostPhoto } from "@/lib/community/posts";

/** POST multipart (campo "foto"): uma foto por requisição, já reduzida pelo cliente. */
export async function POST(request: Request, { params }: RouteContext<"/api/community/posts/[id]/photos">) {
  return withUser(request, async (user) => {
    const form = await request.formData().catch(() => null);
    const file = form?.get("foto");
    if (!(file instanceof File)) return apiError(400, "validation", "Envie a foto no campo 'foto'.");
    return NextResponse.json<PostPhoto>(await addPostPhoto(user, (await params).id, file), { status: 201 });
  });
}
