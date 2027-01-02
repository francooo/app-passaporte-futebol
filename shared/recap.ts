/** Retrospectiva: regras compartilhadas entre o web e o app. */

/** Ano da retrospectiva em destaque na home: em dezembro, o ano corrente; em janeiro, o anterior; fora disso, nenhum. */
export function recapWindowYear(now: Date, timeZone = "America/Sao_Paulo"): number | null {
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric" }).formatToParts(now);
    y = Number(parts.find((p) => p.type === "year")?.value ?? y);
    m = Number(parts.find((p) => p.type === "month")?.value ?? m);
  } catch {
    // Sem suporte a fuso no Intl (alguns motores JS): vale a data local do aparelho
  }
  if (m === 12) return y;
  if (m === 1) return y - 1;
  return null;
}
