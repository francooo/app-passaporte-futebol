import { NextResponse } from "next/server";
import { withUser } from "@/lib/api-route";
import { follow, followInfo, unfollow } from "@/lib/community/follows";

/** POST — seguir a pessoa (livre, sem aprovação). Devolve os números atualizados. */
export async function POST(request: Request, { params }: RouteContext<"/api/community/people/[id]/follow">) {
  return withUser(request, async (user) => {
    const { id } = await params;
    await follow(user, id);
    return NextResponse.json(await followInfo(user.id, id));
  });
}

/** DELETE — deixar de seguir. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/community/people/[id]/follow">) {
  return withUser(request, async (user) => {
    const { id } = await params;
    await unfollow(user, id);
    return NextResponse.json(await followInfo(user.id, id));
  });
}
