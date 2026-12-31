/**
 * Escudos que faltam nos clubes da 1ª divisão, pelo logo dos times na API-Football (crests.ts).
 *   npm run crests:sync              (até 60 requisições; a cota diária é dividida com os jogos)
 *   npm run crests:sync -- 30 BOL    (limite de requisições e países específicos)
 */
import { fillCrestsFromApiFootball } from "@/lib/catalog/crests";

const args = process.argv.slice(2);
const maxCalls = Number(args.find((a) => /^\d+$/.test(a)) ?? 60);
const only = args.filter((a) => /^[A-Z]{3}$/.test(a));

async function main() {
  const results = await fillCrestsFromApiFootball({ maxCalls, only });
  for (const r of results) {
    console.log(`${r.iso3}: ${r.filled}/${r.missing} escudos · ${r.leagues.join(" + ") || "sem liga na API"}${r.error ? ` · ERRO ${r.error}` : ""}`);
  }
  const filled = results.reduce((n, r) => n + r.filled, 0);
  const missing = results.reduce((n, r) => n + r.missing, 0);
  console.log(`\n${results.length} países · ${filled} de ${missing} escudos preenchidos`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
