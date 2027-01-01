/**
 * Estaduais (Gaúcho, Paulista, Carioca, Mineiro), Série B e Copa do Brasil pela API pública da ESPN (sync-espn.ts):
 * últimos 3 dias e próximos 30. O cron diário (matches-sync) já faz isto; o script serve para rodar na hora.
 *   npm run espn:sync
 */
import { syncEspnBrazil } from "@/lib/matches/sync-espn";

async function main() {
  for (const r of await syncEspnBrazil()) {
    console.log(r.error ? `${r.league}: erro ${r.error}` : `${r.league}: ${r.games} jogos · ${r.withStadium ?? 0} com estádio · ${r.twins ?? 0} já vindos da API-Football`);
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
