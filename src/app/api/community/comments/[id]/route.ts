import { withUser } from "@/lib/api-route";
import { deleteComment } from "@/lib/community/comments";

/** DELETE — só o autor do comentário. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/community/comments/[id]">) {
  return withUser(request, async (user) => {
    await deleteComment(user, (await params).id);
    return new Response(null, { status: 204 });
  });
}
