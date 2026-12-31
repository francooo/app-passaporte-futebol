import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import type { CatalogSuggestionRow, SuggestionField } from "@shared/api-types";
import type { moderationSuggestionSchema } from "@shared/schemas";
import type { z } from "zod";
import { db } from "@/db";
import { catalogImages, catalogSuggestions, leagueClubs, moderationLog, stadiums } from "@/db/schema";

/**
 * Sugestões para o catálogo (foto, escudo, capacidade, inauguração, endereço, site), vindas do Firecrawl ou da
 * categoria do Commons. Só entram no catálogo quando a moderação aprova; a sincronização do Wikidata não
 * apaga o valor aprovado (sync.ts). Foto sem licença livre conferida não pode ser aprovada; escudo aprovado
 * de site de terceiros é copiado para catalog_images.
 */

export type NewSuggestion = {
  targetKind: "stadium" | "club";
  targetId: string;
  field: SuggestionField;
  value: string;
  author?: string | null;
  license?: string | null;
  licenseUrl?: string | null;
  licensed?: boolean;
  sourceUrl?: string | null;
  origin: string;
};

const MAX_IMAGE_BYTES = 3_000_000;

/** Grava sugestões novas; a mesma (item, campo, valor) já sugerida, aprovada ou rejeitada não volta. */
export async function addSuggestions(rows: NewSuggestion[]) {
  if (rows.length === 0) return 0;
  const inserted = await db
    .insert(catalogSuggestions)
    .values(rows.map((r) => ({ ...r, licensed: r.licensed ?? false })))
    .onConflictDoNothing()
    .returning({ id: catalogSuggestions.id });
  return inserted.length;
}

export async function pendingSuggestions(limit = 300): Promise<CatalogSuggestionRow[]> {
  const rows = await db.select().from(catalogSuggestions).where(eq(catalogSuggestions.status, "pendente")).orderBy(desc(catalogSuggestions.createdAt)).limit(limit);
  const stadiumIds = rows.filter((r) => r.targetKind === "stadium").map((r) => r.targetId);
  const clubIds = rows.filter((r) => r.targetKind === "club").map((r) => r.targetId);
  const [stadiumRows, clubRows] = await Promise.all([
    stadiumIds.length
      ? db
          .select({
            id: stadiums.id,
            name: stadiums.name,
            country: stadiums.country,
            photoUrl: stadiums.photoUrl,
            capacity: stadiums.capacity,
            capacityOverride: stadiums.capacityOverride,
            openedOn: stadiums.openedOn,
            address: stadiums.address,
            website: stadiums.website,
          })
          .from(stadiums)
          .where(inArray(stadiums.id, stadiumIds))
      : [],
    clubIds.length
      ? db.select({ id: leagueClubs.id, name: leagueClubs.name, country: leagueClubs.country, crestUrl: leagueClubs.crestUrl }).from(leagueClubs).where(inArray(leagueClubs.id, clubIds))
      : [],
  ]);
  const stadiumById = new Map(stadiumRows.map((s) => [s.id, s]));
  const clubById = new Map(clubRows.map((c) => [c.id, c]));

  return rows.flatMap((r): CatalogSuggestionRow[] => {
    const field = r.field as SuggestionField;
    let target: { name: string; country: string; current: string | null } | null = null;
    if (r.targetKind === "stadium") {
      const s = stadiumById.get(r.targetId);
      if (s) {
        const current: Record<string, string | null> = {
          photo: s.photoUrl,
          capacity: (s.capacityOverride ?? s.capacity)?.toString() ?? null,
          openedOn: s.openedOn ? s.openedOn.toISOString().slice(0, 10) : null,
          address: s.address,
          website: s.website,
        };
        target = { name: s.name, country: s.country, current: current[field] ?? null };
      }
    } else {
      const c = clubById.get(r.targetId);
      if (c) target = { name: c.name, country: c.country, current: c.crestUrl };
    }
    if (!target) return []; // item apagado depois da sugestão
    return [
      {
        id: r.id,
        targetKind: r.targetKind as "stadium" | "club",
        targetId: r.targetId,
        targetName: target.name,
        country: target.country,
        field,
        value: r.value,
        current: target.current,
        author: r.author,
        license: r.license,
        licensed: r.licensed,
        sourceUrl: r.sourceUrl,
        origin: r.origin,
        createdAt: r.createdAt.toISOString(),
      },
    ];
  });
}

/** Origem pública do site, para as URLs absolutas das imagens copiadas (o app também as carrega). */
function siteOrigin() {
  if (process.env.AUTH_URL) return process.env.AUTH_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "https://app-passaporte-futebol.vercel.app";
}

/** Baixa o escudo e guarda uma cópia (WebP até 256 px, com transparência) em catalog_images. */
async function copyImage(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": "PassaporteEsportivo/0.1 (catalogo de estadios)" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`a imagem respondeu ${res.status}`);
  const input = Buffer.from(await res.arrayBuffer());
  if (input.length > MAX_IMAGE_BYTES) throw new Error("imagem grande demais");
  const data = await sharp(input, { limitInputPixels: 30_000_000 })
    .resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();
  const [row] = await db.insert(catalogImages).values({ data, mime: "image/webp", sourceUrl: url }).returning({ id: catalogImages.id });
  return `${siteOrigin()}/api/catalog/images/${row.id}`;
}

function parseOpenedOn(value: string) {
  const m = value.match(/^(\d{4})(?:-(\d{2})-(\d{2}))?$/);
  if (!m) return null;
  return new Date(`${m[1]}-${m[2] ?? "01"}-${m[3] ?? "01"}T00:00:00Z`);
}

type SuggestionRecord = typeof catalogSuggestions.$inferSelect;

/** Aplica uma sugestão aprovada no catálogo. Devolve o motivo quando não dá para aplicar. */
async function apply(s: SuggestionRecord): Promise<string | null> {
  const field = s.field as SuggestionField;
  // Foto só com licença livre. Escudo identifica o clube (como os logos da API-Football): é aprovado e copiado
  if (field === "photo" && !s.licensed) return "foto sem licença livre conferida";

  if (s.targetKind === "club") {
    if (field !== "crest") return "campo não se aplica a clube";
    const url = s.licensed && s.value.includes("wikimedia.org") ? s.value : await copyImage(s.value);
    await db
      .update(leagueClubs)
      .set({ crestUrl: url, crestAuthor: s.author, crestLicense: s.license, crestPageUrl: s.sourceUrl })
      .where(eq(leagueClubs.id, s.targetId));
    return null;
  }

  const where = eq(stadiums.id, s.targetId);
  switch (field) {
    case "photo":
      await db
        .update(stadiums)
        .set({ photoUrl: s.value, photoAuthor: s.author, photoLicense: s.license, photoLicenseUrl: s.licenseUrl, photoPageUrl: s.sourceUrl, photoSource: "moderacao" })
        .where(where);
      return null;
    case "capacity": {
      const n = Number(s.value.replace(/\D/g, ""));
      if (!Number.isFinite(n) || n < 100 || n > 250_000) return "capacidade fora do esperado";
      await db.update(stadiums).set({ capacityOverride: n }).where(where);
      return null;
    }
    case "openedOn": {
      const date = parseOpenedOn(s.value);
      if (!date) return "data em formato inesperado";
      await db.update(stadiums).set({ openedOn: date }).where(where);
      return null;
    }
    case "address":
      await db.update(stadiums).set({ address: s.value, addressSource: "moderacao" }).where(where);
      return null;
    case "website":
      if (!/^https?:\/\//.test(s.value)) return "site sem http(s)";
      await db.update(stadiums).set({ website: s.value }).where(where);
      return null;
    default:
      return "campo não se aplica a estádio";
  }
}

export async function decideSuggestions(
  actorId: string,
  input: z.output<typeof moderationSuggestionSchema>,
): Promise<{ approved: number; rejected: number; skipped: Array<{ id: string; reason: string }> }> {
  const rows = await db
    .select()
    .from(catalogSuggestions)
    .where(and(inArray(catalogSuggestions.id, input.ids), eq(catalogSuggestions.status, "pendente")));
  const result = { approved: 0, rejected: 0, skipped: [] as Array<{ id: string; reason: string }> };
  const now = new Date();

  for (const s of rows) {
    if (input.action === "aprovar") {
      let reason: string | null;
      try {
        reason = await apply(s);
      } catch (error) {
        reason = (error as Error).message.slice(0, 120);
      }
      if (reason) {
        result.skipped.push({ id: s.id, reason });
        continue;
      }
    }
    const status = input.action === "aprovar" ? "aprovada" : "rejeitada";
    await db.update(catalogSuggestions).set({ status, decidedBy: actorId, decidedAt: now }).where(eq(catalogSuggestions.id, s.id));
    await db.insert(moderationLog).values({
      kind: "catalog-suggestion",
      targetId: s.id,
      action: status,
      actorId,
      data: { targetKind: s.targetKind, targetId: s.targetId, field: s.field, value: s.value, sourceUrl: s.sourceUrl },
    });
    if (status === "aprovada") result.approved++;
    else result.rejected++;
  }
  return result;
}
