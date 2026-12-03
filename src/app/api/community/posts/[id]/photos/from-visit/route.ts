import { NextResponse } from "next/server";
import type { PostPhoto } from "@shared/api-types";
import { visitPhotosSchema } from "@shared/schemas";
import { parseBody, withUser } from "@/lib/api-route";
import { copyVisitPhotos } from "@/lib/community/posts";

/** POST { photoIds } — copia fotos de um carimbo do próprio autor ("Compartilhar na comunidade"). */
export async function POST(request: Request, { params }: RouteContext<"/api/community/posts/[id]/photos/from-visit">) {
  return withUser(request, async (user) => {
    const body = await parseBody(request, visitPhotosSchema);
    if (!body.ok) return body.error;
    return NextResponse.json<PostPhoto[]>(await copyVisitPhotos(user, (await params).id, body.data.photoIds), { status: 201 });
  });
}
