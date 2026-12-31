import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { leagueClubs, stadiums } from "@/db/schema";
import { fetchPhotoCredits, type PhotoCredit } from "./commons";
import { isPhotoCandidate, orderArticles, pickCategoryFile, wikiHost } from "./photo-pick";
import { fetchMediaLinks, USER_AGENT } from "./wikidata";

/**
 * Fotos dos estádios sem P18 no Wikidata, sempre do Wikimedia Commons e com licença livre conferida
 * (fetchPhotoCredits), como as do P18:
 *   1) a imagem principal do artigo do estádio na Wikipédia (en, pt, es, de, fr, it, depois outras línguas),
 *      quando o arquivo está no Commons (imagens locais "fair use" da Wikipédia ficam de fora);
 *   2) senão, um arquivo da categoria do estádio no Commons (P373), guardado só como sugestão para a
 *      moderação: a categoria mistura jogadores, protestos e outros esportes.
 * Estádios da 1ª divisão primeiro, depois os maiores. Cada estádio é revisto no máximo a cada RECHECK_DAYS.
 */

const RECHECK_DAYS = 90;
const CHUNK = 50;
const PAUSE_MS = 300; // gentileza com as APIs públicas do Wikimedia
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type PhotoFillResult = { checked: number; fromWikipedia: number; fromCategory: number; failures: number };

type Target = { id: string; name: string; qid: string };

async function stadiumsWithoutPhoto(limit: number, iso3?: string[]): Promise<Target[]> {
  const cutoff = new Date(Date.now() - RECHECK_DAYS * 86_400_000);
  const inLeague = sql<boolean>`exists (select 1 from ${leagueClubs} where ${leagueClubs.stadiumId} = ${stadiums.id})`;
  const rows = await db
    .select({ id: stadiums.id, name: stadiums.name, qid: stadiums.wikidataId })
    .from(stadiums)
    .where(
      and(
        eq(stadiums.status, "approved"),
        isNull(stadiums.photoUrl),
        isNotNull(stadiums.wikidataId),
        or(isNull(stadiums.photoCheckedAt), lt(stadiums.photoCheckedAt, cutoff)),
        iso3?.length ? inArray(stadiums.country, iso3) : undefined,
      ),
    )
    .orderBy(desc(inLeague), sql`${stadiums.capacity} desc nulls last`, asc(stadiums.id))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, name: r.name, qid: r.qid! }));
}

async function wikiGet(host: string, params: Record<string, string>) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${host} respondeu ${res.status}`);
  return res.json();
}

/** Imagem principal de cada artigo (título pedido → arquivo), numa Wikipédia, em lotes de 50. */
async function pageImages(host: string, titles: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  for (let i = 0; i < titles.length; i += CHUNK) {
    const batch = titles.slice(i, i + CHUNK);
    const json = (await wikiGet(host, { action: "query", prop: "pageimages", piprop: "name", redirects: "1", titles: batch.join("|") })) as {
      query?: {
        normalized?: Array<{ from: string; to: string }>;
        redirects?: Array<{ from: string; to: string }>;
        pages?: Array<{ title: string; pageimage?: string }>;
      };
    };
    // Volta do título final ao pedido (normalização e redirecionamento)
    const back = new Map<string, string>();
    for (const n of json.query?.normalized ?? []) back.set(n.to, n.from);
    for (const r of json.query?.redirects ?? []) back.set(r.to, back.get(r.from) ?? r.from);
    for (const p of json.query?.pages ?? []) {
      if (p.pageimage) result.set(back.get(p.title) ?? p.title, p.pageimage.replace(/_/g, " "));
    }
    await sleep(PAUSE_MS);
  }
  return result;
}

async function categoryFiles(category: string): Promise<string[]> {
  const json = (await wikiGet("commons.wikimedia.org", {
    action: "query",
    list: "categorymembers",
    cmtype: "file",
    cmlimit: "40",
    cmtitle: `Category:${category}`,
  })) as { query?: { categorymembers?: Array<{ title: string }> } };
  return (json.query?.categorymembers ?? []).map((m) => m.title.replace(/^File:/, ""));
}

async function savePhoto(id: string, photo: PhotoCredit, source: string) {
  await db
    .update(stadiums)
    .set({
      photoUrl: photo.url,
      photoAuthor: photo.author,
      photoLicense: photo.license,
      photoLicenseUrl: photo.licenseUrl,
      photoPageUrl: photo.pageUrl,
      photoSource: source,
      photoCheckedAt: new Date(),
    })
    .where(and(eq(stadiums.id, id), isNull(stadiums.photoUrl)));
}

/** Foto candidata guardada para a moderação aprovar (photoSource "sugestao-categoria", sem photoUrl). */
async function saveSuggestion(id: string, photo: PhotoCredit) {
  await db
    .update(stadiums)
    .set({
      photoAuthor: photo.author,
      photoLicense: photo.license,
      photoLicenseUrl: photo.licenseUrl,
      photoPageUrl: photo.pageUrl,
      photoSource: SUGGESTION,
      photoCheckedAt: new Date(),
    })
    .where(and(eq(stadiums.id, id), isNull(stadiums.photoUrl)));
}

export const SUGGESTION = "sugestao-categoria";

export async function fillStadiumPhotos(opts: { limit: number; deadline?: number; countries?: string[] }): Promise<PhotoFillResult> {
  const result: PhotoFillResult = { checked: 0, fromWikipedia: 0, fromCategory: 0, failures: 0 };
  const targets = await stadiumsWithoutPhoto(opts.limit, opts.countries);

  for (let i = 0; i < targets.length; i += CHUNK) {
    if (opts.deadline && Date.now() > opts.deadline) break;
    const chunk = targets.slice(i, i + CHUNK);
    try {
      const links = new Map((await fetchMediaLinks(chunk.map((t) => t.qid))).map((l) => [l.qid, l]));

      // 1) Imagem principal dos artigos, agrupando os pedidos por Wikipédia
      const bySite = new Map<string, string[]>();
      const articlesOf = new Map<string, Array<{ site: string; title: string }>>();
      for (const t of chunk) {
        const articles = orderArticles(links.get(t.qid)?.articles ?? []);
        articlesOf.set(t.id, articles);
        for (const a of articles) bySite.set(a.site, [...(bySite.get(a.site) ?? []), a.title]);
      }
      const images = new Map<string, Map<string, string>>();
      for (const [site, titles] of bySite) {
        try {
          images.set(site, await pageImages(wikiHost(site), titles));
        } catch {
          // Uma Wikipédia fora do ar não impede as outras
        }
      }
      const fromArticles = new Map<string, string[]>();
      for (const t of chunk) {
        const files = (articlesOf.get(t.id) ?? []).map((a) => images.get(a.site)?.get(a.title)).filter((f): f is string => !!f && isPhotoCandidate(f));
        fromArticles.set(t.id, [...new Set(files)]);
      }
      const credits = await fetchPhotoCredits([...fromArticles.values()].flat());

      const missing: Target[] = [];
      for (const t of chunk) {
        const photo = (fromArticles.get(t.id) ?? []).map((f) => credits.get(f)).find((c) => c);
        if (photo) {
          await savePhoto(t.id, photo, "wikipedia");
          result.fromWikipedia++;
        } else missing.push(t);
      }

      // 2) Categoria do Commons (1 requisição por estádio)
      const picked = new Map<string, string>();
      for (const t of missing) {
        const category = links.get(t.qid)?.commonsCategory;
        if (!category) continue;
        try {
          const file = pickCategoryFile(await categoryFiles(category), t.name);
          if (file) picked.set(t.id, file);
        } catch {
          result.failures++;
        }
        await sleep(PAUSE_MS);
      }
      // A categoria mistura de tudo (jogadores, protestos, outros esportes): vira só sugestão para a moderação,
      // sem aparecer no app (photoUrl continua vazio)
      const categoryCredits = await fetchPhotoCredits([...picked.values()]);
      for (const [id, file] of picked) {
        const photo = categoryCredits.get(file);
        if (photo) {
          await saveSuggestion(id, photo);
          result.fromCategory++;
        }
      }

      // Os que continuam sem foto: revistos só depois de RECHECK_DAYS
      await db
        .update(stadiums)
        .set({ photoCheckedAt: new Date() })
        .where(and(inArray(stadiums.id, chunk.map((t) => t.id)), isNull(stadiums.photoUrl)));
      result.checked += chunk.length;
    } catch {
      result.failures++;
    }
  }
  return result;
}
