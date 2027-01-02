import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Link da imagem da retrospectiva: "<userId>.<ano>.<assinatura>". A assinatura (HMAC com o AUTH_SECRET)
 * impede montar o link de outra pessoa ou de outro ano; quem recebe o link vê só a imagem.
 */

function signature(userId: string, year: number) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET ausente");
  return createHmac("sha256", secret).update(`recap:${userId}:${year}`).digest("base64url").slice(0, 22);
}

export function recapToken(userId: string, year: number) {
  return `${userId}.${year}.${signature(userId, year)}`;
}

export function parseRecapToken(token: string): { userId: string; year: number } | null {
  const m = /^([0-9a-f-]{36})\.(\d{4})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const [, userId, y, sig] = m;
  const year = Number(y);
  const expected = Buffer.from(signature(userId, year));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? { userId, year } : null;
}

export const recapImagePath = (userId: string, year: number) => `/api/recap/${recapToken(userId, year)}.png`;
