/**
 * Fotos dos estádios sem P18 no Wikidata, pela Wikipédia e pela categoria do Commons (photos.ts).
 *   npm run photos:sync               (até 300 estádios; 1ª divisão primeiro, depois os maiores)
 *   npm run photos:sync -- 5000       (limite de estádios)
 *   npm run photos:sync -- 50 BRA ARG (países específicos)
 */
import { fillStadiumPhotos } from "@/lib/catalog/photos";

const args = process.argv.slice(2);
const limit = Number(args.find((a) => /^\d+$/.test(a)) ?? 300);
const countries = args.filter((a) => /^[A-Z]{3}$/.test(a));

async function main() {
  const r = await fillStadiumPhotos({ limit, countries });
  console.log(`${r.checked} estádios revistos · ${r.fromWikipedia} fotos da Wikipédia · ${r.fromCategory} sugestões da categoria do Commons (moderação) · ${r.failures} falhas`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
