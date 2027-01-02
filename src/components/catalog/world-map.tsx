import { WORLD_MAP_COUNTRIES, WORLD_MAP_VIEWBOX } from "@shared/world-map-data";
import type { Sport } from "@shared/sports";
import { cn } from "@/lib/cn";

type Props = {
  selected: string;
  /** ISO3 → nome em português, só dos países com estádios no catálogo. */
  available: Map<string, string>;
  /** Esporte do filtro do mapa: os links dos países o mantêm. */
  sport?: Sport;
  /** ISO3 → carimbos do usuário no país (países visitados). */
  visited?: Map<string, number>;
  className?: string;
};

/**
 * Mapa-múndi clicável renderizado no servidor: cada país com estádios é um link (funciona sem JavaScript).
 * Amarelo = selecionado; amarelo-claro = visitado (tem carimbo); verde-estádio = tem estádios;
 * verde-claro = sem estádios no catálogo.
 */
export function WorldMap({ selected, available, sport, visited, className }: Props) {
  const suffix = sport && sport !== "futebol" ? `&esporte=${sport}` : "";
  return (
    <svg viewBox={WORLD_MAP_VIEWBOX} className={cn("h-auto w-full", className)} role="group" aria-label="Mapa-múndi: escolha um país">
      {WORLD_MAP_COUNTRIES.map((c, i) => {
        const name = available.get(c.iso3);
        const isSelected = c.iso3 === selected;
        const stamps = visited?.get(c.iso3) ?? 0;
        const path = (
          <path
            d={c.d}
            className={cn(
              "stroke-marfim stroke-[0.5] transition-colors",
              isSelected
                ? "fill-ingresso stroke-estadio"
                : stamps
                  ? "fill-partida stroke-estadio hover:fill-ingresso"
                  : name
                    ? "fill-estadio hover:fill-estadio-claro"
                    : "fill-[#A9BFB5]",
            )}
          />
        );
        if (!name) return <g key={`${c.iso3}-${i}`} aria-hidden>{path}</g>;
        const label = `${name}${stamps ? ` · visitado (${stamps} ${stamps === 1 ? "carimbo" : "carimbos"})` : ""}`;
        return (
          <a
            key={`${c.iso3}-${i}`}
            href={`/app/mapa?pais=${c.iso3}${suffix}`}
            aria-label={`${label}${isSelected ? " (selecionado)" : ""}`}
            aria-current={isSelected ? "true" : undefined}
            className="outline-none focus-visible:[&>path]:fill-ingresso-escuro"
          >
            <title>{label}</title>
            {path}
          </a>
        );
      })}
    </svg>
  );
}
