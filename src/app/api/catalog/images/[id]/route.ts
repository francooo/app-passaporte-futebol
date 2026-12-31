import { eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogImages } from "@/db/schema";

/** GET /api/catalog/images/:id — cópia de escudo aprovado pela moderação (pública, imutável). */
export async function GET(_request: Request, { params }: RouteContext<"/api/catalog/images/[id]">) {
  const { id } = await params;
  const [row] = await db.select({ data: catalogImages.data, mime: catalogImages.mime }).from(catalogImages).where(eq(catalogImages.id, id)).limit(1);
  if (!row) return new Response("Não encontrada.", { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
