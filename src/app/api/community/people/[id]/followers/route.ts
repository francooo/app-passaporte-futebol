import { NextResponse } from "next/server";
import type { FollowPage } from "@shared/api-types";
import { withUser } from "@/lib/api-route";
import { listFollows } from "@/lib/community/follows";

/** GET ?cursor — quem segue a pessoa. */
export async function GET(request: Request, { params }: RouteContext<"/api/community/people/[id]/followers">) {
  return withUser(request, async () =>
    NextResponse.json<FollowPage>(await listFollows((await params).id, "followers", new URL(request.url).searchParams.get("cursor")), {
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
}
