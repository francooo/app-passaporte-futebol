import { NextResponse } from "next/server";
import { moderationSuggestionSchema } from "@shared/schemas";
import { parseBody, withModerator } from "@/lib/api-route";
import { decideSuggestions, pendingSuggestions } from "@/lib/catalog/suggestions";

// Aprovar escudo baixa e converte a imagem
export const maxDuration = 120;

/** GET /api/moderation/suggestions — sugestões pendentes para o catálogo (foto, escudo, capacidade…). */
export async function GET(request: Request) {
  return withModerator(request, async () => NextResponse.json(await pendingSuggestions()));
}

/** POST /api/moderation/suggestions { action: aprovar | rejeitar, ids } */
export async function POST(request: Request) {
  return withModerator(request, async (user) => {
    const body = await parseBody(request, moderationSuggestionSchema);
    if (!body.ok) return body.error;
    return NextResponse.json(await decideSuggestions(user.id, body.data));
  });
}
