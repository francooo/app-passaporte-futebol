import { NextResponse } from "next/server";
import { moderationReportSchema } from "@shared/schemas";
import { apiError } from "@/lib/api-auth";
import { parseBody, withModerator } from "@/lib/api-route";
import { resolveReport } from "@/lib/community/reports";

/** POST /api/moderation/reports/:kind/:id { action: "keep" | "remove" } — kind = post | comment. */
export async function POST(request: Request, { params }: RouteContext<"/api/moderation/reports/[kind]/[id]">) {
  return withModerator(request, async (user) => {
    const { kind, id } = await params;
    if (kind !== "post" && kind !== "comment") return apiError(404, "not_found", "Tipo de conteúdo inválido.");
    const body = await parseBody(request, moderationReportSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await resolveReport(user.id, kind, id, body.data.action));
  });
}
