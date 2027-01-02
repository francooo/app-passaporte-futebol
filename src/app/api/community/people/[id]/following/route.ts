import { NextResponse } from "next/server";
import type { FollowPage } from "@shared/api-types";
import { withUser } from "@/lib/api-route";
import { listFollows } from "@/lib/community/follows";

/** GET ?cursor — quem a pessoa segue. */
export async function GET(request: Request, { params }: RouteContext<"/api/community/people/[id]/following">) {
  return withUser(request, async () =>
    NextResponse.json<FollowPage>(await listFollows((await params).id, "following", new URL(request.url).searchParams.get("cursor")), {
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
}
