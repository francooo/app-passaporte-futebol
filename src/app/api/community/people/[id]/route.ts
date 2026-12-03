import { NextResponse } from "next/server";
import type { PublicProfile } from "@shared/api-types";
import { withUser } from "@/lib/api-route";
import { publicProfile } from "@/lib/community/profile";

/** GET — perfil público (o resumo do passaporte some quando o perfil é privado). */
export async function GET(request: Request, { params }: RouteContext<"/api/community/people/[id]">) {
  return withUser(request, async (user) =>
    NextResponse.json<PublicProfile>(await publicProfile(user, (await params).id), { headers: { "Cache-Control": "private, no-store" } }),
  );
}
