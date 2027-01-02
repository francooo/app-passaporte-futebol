import type { Achievement, LeagueProgress } from "@shared/api-types";
import Link from "next/link";
import { KitIcon } from "@/components/ui/kit-icon";

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDay = (day: string) => shortDate.format(new Date(`${day}T12:00:00Z`)).replace(/\./g, "");

/** Grade de conquistas: desbloqueadas em destaque (com a data), bloqueadas em cinza com o progresso. */
export function AchievementGrid({ items, showLocked = true }: { items: Achievement[]; showLocked?: boolean }) {
  const list = showLocked ? items : items.filter((a) => a.unlockedAt);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {list.map((a) => {
        const unlocked = Boolean(a.unlockedAt);
        const pct = Math.round((a.progress.current / a.progress.target) * 100);
        return (
          <li
            key={a.id}
            className={`flex flex-col gap-2 rounded-2xl border p-3 ${unlocked ? "border-estadio bg-visita" : "border-dashed border-linha bg-white/60"}`}
            aria-label={`${a.title}: ${unlocked ? `conquistada em ${formatDay(a.unlockedAt!)}` : `bloqueada, ${a.progress.current} de ${a.progress.target}`}`}
          >
            <div className="flex items-center gap-2">
              <span className={`grid size-10 shrink-0 place-items-center rounded-full ${unlocked ? "bg-ingresso" : "bg-linha/60 opacity-60 grayscale"}`}>
                <KitIcon name={unlocked ? "trophy" : "lock"} size={24} />
              </span>
              <span className={`font-display text-lg font-semibold leading-tight ${unlocked ? "text-estadio" : "text-suave"}`}>{a.title}</span>
            </div>
            <p className="text-xs text-tinta">{a.description}</p>
            {unlocked ? (
              <p className="mt-auto text-xs font-semibold text-estadio">Conquistada em {formatDay(a.unlockedAt!)}</p>
            ) : (
              <div className="mt-auto flex items-center gap-2" aria-hidden>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-linha/60">
                  <span className="block h-full rounded-full bg-estadio-claro" style={{ width: `${pct}%` }} />
                </span>
                <span className="text-xs tabular-nums text-suave">
                  {a.progress.current}/{a.progress.target}
                </span>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Barras "7 de 20" por país, com link para o mapa da 1ª divisão. */
export function LeagueBars({ leagues }: { leagues: LeagueProgress[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {leagues.map((l) => (
        <li key={l.country}>
          <LeagueBar league={l} href={`/app/mapa?pais=${l.country}`} />
        </li>
      ))}
    </ul>
  );
}

export function LeagueBar({ league: l, href, compact = false }: { league: LeagueProgress; href?: string; compact?: boolean }) {
  const pct = l.total ? Math.round((l.stamped / l.total) * 100) : 0;
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          {!compact && <span className="block truncate font-display text-lg font-semibold text-estadio">{l.countryName}</span>}
          <span className="block truncate text-xs text-suave">{l.league}</span>
        </span>
        <span className="shrink-0 font-display text-lg tabular-nums text-tinta">
          {l.stamped} de {l.total}
        </span>
      </span>
      <span className="h-2.5 overflow-hidden rounded-full bg-linha/60" role="progressbar" aria-valuenow={l.stamped} aria-valuemin={0} aria-valuemax={l.total} aria-label={`${l.countryName}: ${l.stamped} de ${l.total} estádios`}>
        <span className={`block h-full rounded-full ${l.completedAt ? "bg-ingresso" : "bg-estadio-claro"}`} style={{ width: `${pct}%` }} />
      </span>
      {l.completedAt && <span className="text-xs font-semibold text-estadio">Completa em {formatDay(l.completedAt)}</span>}
    </>
  );
  return href ? (
    <Link href={href} className="flex flex-col gap-1.5 rounded-xl border border-linha bg-white p-3 transition-shadow hover:shadow-md">
      {body}
    </Link>
  ) : (
    <div className="flex flex-col gap-1.5">{body}</div>
  );
}
