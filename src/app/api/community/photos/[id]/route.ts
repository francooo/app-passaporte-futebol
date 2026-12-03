import { apiError, requireUser } from "@/lib/api-auth";
import { withUser } from "@/lib/api-route";
import { deletePostPhoto, getPrivatePhoto, getPublicPhoto } from "@/lib/community/posts";

type Ctx = RouteContext<"/api/community/photos/[id]">;

/**
 * GET /api/community/photos/[id]?tamanho=thumb — foto de publicação visível, sem login e com cache público
 * (1 dia: depois de uma remoção pela moderação, a cópia em cache expira logo). Publicação oculta/removida:
 * só o autor e a moderação, sem cache.
 */
export async function GET(request: Request, { params }: Ctx) {
  const { id } = await params;
  const size = new URL(request.url).searchParams.get("tamanho") === "thumb" ? "thumb" : "full";
  const photo = await getPublicPhoto(id, size);
  if (photo) {
    return new Response(new Uint8Array(photo.data), {
      headers: { "Content-Type": photo.mime, "Cache-Control": "public, max-age=86400, s-maxage=86400" },
    });
  }
  const user = await requireUser(request);
  const own = user ? await getPrivatePhoto(user, id, size) : null;
  if (!own) return apiError(404, "not_found", "Foto não encontrada.");
  return new Response(new Uint8Array(own.data), { headers: { "Content-Type": own.mime, "Cache-Control": "private, no-store" } });
}

/** DELETE — só o autor da publicação. */
export async function DELETE(request: Request, { params }: Ctx) {
  return withUser(request, async (user) => {
    await deletePostPhoto(user, (await params).id);
    return new Response(null, { status: 204 });
  });
}
