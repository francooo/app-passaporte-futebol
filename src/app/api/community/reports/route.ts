import { NextResponse } from "next/server";
import { reportSchema } from "@shared/schemas";
import { parseBody, withUser } from "@/lib/api-route";
import { report } from "@/lib/community/reports";

/** POST { targetKind: "post" | "comment", targetId, reason, note? } → { alreadyReported, hidden }. */
export async function POST(request: Request) {
  return withUser(request, async (user) => {
    const body = await parseBody(request, reportSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await report(user, body.data), { status: 201 });
  });
}
