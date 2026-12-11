/**
 * 1ª divisão por país (mapa do país).
 *   npm run leagues:sync -- ARG BRA   (países específicos)
 *   npm run leagues:sync -- --all     (todos os países; imprime o relatório de cobertura)
 */
import { db } from "@/db";
import { countries } from "@/db/schema";
import { syncLeague, type LeagueSyncResult } from "@/lib/catalog/leagues";

const PAUSE_MS = 1500; // gentileza com o serviço público do Wikidata
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const args = process.argv.slice(2);

async function main() {
  const targets = args.includes("--all")
    ? (await db.select({ iso3: countries.iso3 }).from(countries).orderBy(countries.iso3)).map((c) => c.iso3)
    : args.filter((a) => /^[A-Z]{3}$/.test(a));
  if (targets.length === 0) throw new Error("Informe países (ex.: ARG BRA) ou --all.");

  const results: LeagueSyncResult[] = [];
  const failures: string[] = [];
  for (const [i, iso3] of targets.entries()) {
    try {
      const r = await syncLeague(iso3);
      results.push(r);
      console.log(`[${i + 1}/${targets.length}] ${iso3}: ${r.status}${r.league ? ` · ${r.league} (${r.source}) · ${r.clubs} clubes, ${r.withStadium} com estádio` : ""}${r.message ? ` · ${r.message}` : ""}`);
    } catch (error) {
      failures.push(iso3);
      console.error(`[${i + 1}/${targets.length}] ${iso3}: ERRO ${(error as Error).message.slice(0, 160)}`);
    }
    await sleep(PAUSE_MS);
  }

  const published = results.filter((r) => r.status === "publicada");
  const clubs = published.reduce((n, r) => n + r.clubs, 0);
  const withStadium = published.reduce((n, r) => n + r.withStadium, 0);
  console.log(`\nCobertura: ${published.length} países com 1ª divisão publicada · ${clubs} clubes · ${withStadium} com estádio no catálogo`);
  console.log(`Para a moderação: ${results.filter((r) => r.status === "mantida").length} com lista fora do esperado · ${results.filter((r) => r.status === "sem-liga").length} sem liga · falhas: ${failures.length ? failures.join(", ") : "nenhuma"}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
