import { normalizeName, stadiumKey } from "../matches/link";

/**
 * Regras para escolher a foto de um estádio sem P18 no Wikidata (photos.ts). Funções puras, testadas em
 * photo-pick.test.ts. A licença é conferida depois no Commons (fetchPhotoCredits): aqui só se descarta o
 * que claramente não é uma foto do estádio.
 */

/** Wikipédias consultadas, nesta ordem; as demais línguas do item vêm depois, até MAX_WIKIS. */
const PREFERRED = ["enwiki", "ptwiki", "eswiki", "dewiki", "frwiki", "itwiki"];
export const MAX_WIKIS = 4;

/** Só Wikipédias ("enwiki", "zh_min_nanwiki"), sem Commons, Wikivoyage, Wikiquote etc. */
const NOT_WIKIPEDIA = new Set(["commonswiki", "specieswiki", "metawiki", "wikidatawiki", "mediawikiwiki", "sourceswiki", "outreachwiki", "incubatorwiki"]);

export function wikiHost(site: string) {
  return `${site.replace(/wiki$/, "").replace(/_/g, "-")}.wikipedia.org`;
}

export function orderArticles<T extends { site: string }>(articles: T[]): T[] {
  const wikis = articles.filter((a) => /^[a-z_]+wiki$/.test(a.site) && !NOT_WIKIPEDIA.has(a.site));
  const rank = (s: string) => {
    const i = PREFERRED.indexOf(s);
    return i === -1 ? PREFERRED.length : i;
  };
  return wikis.sort((a, b) => rank(a.site) - rank(b.site)).slice(0, MAX_WIKIS);
}

/** Mapas, plantas, logos, escudos, ingressos, diagramas: não servem como foto do estádio. */
const NOT_A_PHOTO =
  /\b(map|maps|mapa|karte|carte|plan|plano|planta|plattegrond|location|locator|lageplan|logo|logotipo|crest|escudo|badge|emblem|wappen|seating|sitzplan|diagram|layout|ticket|ingresso|kit|flag|bandeira|bandera|icon|coat of arms|render|rendering|projeto|project|model|maquete|signature)\b/;

export function isPhotoCandidate(file: string) {
  if (!/\.(jpe?g|webp)$/i.test(file)) return false; // fotos; svg/png costumam ser mapas e logos
  return !NOT_A_PHOTO.test(normalizeName(file.replace(/\.[a-z]+$/i, "")));
}

/**
 * Foto da categoria do Commons: entre as candidatas, a primeira cujo nome tem uma palavra do nome do estádio
 * ("Allianz Parque 2024.jpg"); senão a primeira candidata. Arquivos de detalhe (placa, banco, torcida) costumam
 * ter outro nome, por isso a preferência pelo nome do estádio.
 */
export function pickCategoryFile(files: string[], stadiumName: string): string | null {
  const candidates = files.filter(isPhotoCandidate);
  const words = stadiumKey(stadiumName)
    .split(" ")
    .filter((w) => w.length >= 4);
  const named = candidates.find((f) => {
    const name = new Set(normalizeName(f).split(" "));
    return words.some((w) => name.has(w));
  });
  return named ?? candidates[0] ?? null;
}
