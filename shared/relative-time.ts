/** "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias"; depois de 7 dias, a data ("12 nov" ou "12 nov 2025"). */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const seconds = Math.round((now.getTime() - then.getTime()) / 1000);
  if (seconds < 60) return "agora";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} dias`;
  const sameYear = then.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
    .format(then)
    .replace(/\./g, "")
    .replace(/ de /g, " ");
}
