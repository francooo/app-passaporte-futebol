import "server-only";
import type { z } from "zod";
import { fieldErrors } from "@shared/schemas";
import { apiError, readJson, requireUser, type RequestUser, unauthorized } from "@/lib/api-auth";
import { AppError } from "@/lib/errors";

const ERROR_KIND = { 403: "unauthorized", 404: "not_found", 409: "conflict", 413: "too_large", 429: "rate_limited" } as const;

/**
 * Rota autenticada (Bearer do app ou sessão do web) com erros de domínio
 * convertidos no formato ApiError usado pelos dois clientes.
 */
export async function withUser(request: Request, handler: (user: RequestUser) => Promise<Response>) {
  const user = await requireUser(request);
  if (!user) return unauthorized();
  try {
    return await handler(user);
  } catch (error) {
    if (error instanceof AppError) {
      const kind = ERROR_KIND[error.status as keyof typeof ERROR_KIND] ?? "validation";
      return apiError(error.status, kind, error.message, error.field ? { [error.field]: [error.message] } : undefined);
    }
    throw error;
  }
}

/** Rota só de moderadores (papel "moderator" ou "admin"); os demais recebem 403. */
export async function withModerator(request: Request, handler: (user: RequestUser) => Promise<Response>) {
  return withUser(request, async (user) =>
    user.role === "moderator" || user.role === "admin" ? handler(user) : apiError(403, "unauthorized", "Apenas moderadores."),
  );
}

/** Corpo JSON validado pelo schema compartilhado, ou a resposta 400 com erros por campo. */
export async function parseBody<S extends z.ZodType>(
  request: Request,
  schema: S,
): Promise<{ ok: true; data: z.output<S> } | { ok: false; error: Response }> {
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) {
    return { ok: false, error: apiError(400, "validation", "Confira os campos.", fieldErrors(parsed.error)) };
  }
  return { ok: true, data: parsed.data as z.output<S> };
}
