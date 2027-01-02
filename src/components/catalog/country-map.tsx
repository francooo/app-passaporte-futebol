"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { CountryMap as CountryMapData, FirstDivisionPin, UpcomingMatch } from "@shared/api-types";
import {
  centerOn,
  clampCamera,
  clusterPins,
  easeOutCubic,
  FOCUS_ZOOM,
  homeCamera,
  IDENTITY,
  lerpCamera,
  MAX_ZOOM,
  zoomAround,
  zoomIntoCluster,
  type Camera,
  type Cluster,
} from "@shared/map-camera";
import { PhotoCreditLine } from "@/components/catalog/stadium-bits";
import { UpcomingMatches } from "@/components/visits/upcoming-matches";
import { KitIcon } from "@/components/ui/kit-icon";
import { cn } from "@/lib/cn";

/** Raio do pino da 1ª divisão na tela (px): alvo de toque de 48 px. */
const PIN_RADIUS = 24;
const FLY_MS = 650;
const number = new Intl.NumberFormat("pt-BR");

type MapApi = { fly: (id: string) => void; back: () => void };

type Ctx = {
  data: CountryMapData;
  upcoming: Record<string, UpcomingMatch[]>;
  stamped: Set<string>;
  selected: FirstDivisionPin | null;
  select: (id: string) => void;
  close: () => void;
  apiRef: React.RefObject<MapApi | null>;
};

const CountryMapContext = createContext<Ctx | null>(null);

function useCountryMap() {
  const ctx = useContext(CountryMapContext);
  if (!ctx) throw new Error("CountryMapProvider ausente");
  return ctx;
}

/** Estado compartilhado entre o mapa e a lista da 1ª divisão (tocar num clube da lista faz o mesmo voo). */
export function CountryMapProvider({
  data,
  upcoming,
  stamped,
  children,
}: {
  data: CountryMapData;
  upcoming: Record<string, UpcomingMatch[]>;
  stamped: string[];
  children: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const apiRef = useRef<MapApi | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const stampedSet = useMemo(() => new Set(stamped), [stamped]);
  const selected = data.firstDivision.find((p) => p.stadium.id === selectedId) ?? null;

  const select = useCallback((id: string) => {
    if (document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement)
      opener.current = document.activeElement as HTMLElement;
    setSelectedId(id);
    apiRef.current?.fly(id);
  }, []);

  const close = useCallback(() => {
    setSelectedId(null);
    apiRef.current?.back();
    // Devolve o foco a quem abriu o card (pino ou item da lista)
    requestAnimationFrame(() => opener.current?.focus?.());
  }, []);

  return (
    <CountryMapContext.Provider value={{ data, upcoming, stamped: stampedSet, selected, select, close, apiRef }}>
      {children}
      {selected && <StadiumCard pin={selected} />}
    </CountryMapContext.Provider>
  );
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Mapa vetorial do país: arrastar, pinça, roda do mouse e duplo clique.
 * Estádios da 1ª divisão = pino com miniatura (zoom + card); demais estádios = ponto simples.
 */
export function CountryMap() {
  const { data, select, selected, apiRef, stamped } = useCountryMap();
  const [, , W, H] = data.viewBox.split(" ").map(Number);
  const box = useRef<HTMLDivElement>(null);
  const [cam, setCamState] = useState<Camera>(IDENTITY);
  const camRef = useRef<Camera>(IDENTITY);
  // Tamanho da caixa (px). A caixa ocupa o quadro todo; o país (W × H) fica inteiro e centralizado nela.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const pxPerUnit = size ? Math.min(size.w / W, size.h / H) : 0.6; // px por unidade do mapa
  // Janela visível em unidades do mapa (pode ser maior que o país: os vizinhos preenchem a sobra)
  const VW = size ? size.w / pxPerUnit : W;
  const VH = size ? size.h / pxPerUnit : H;
  const [chooser, setChooser] = useState<Cluster<FirstDivisionPin> | null>(null);
  const [other, setOther] = useState<CountryMapData["others"][number] | null>(null);
  const frame = useRef(0);
  const before = useRef<Camera | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);

  const setCam = useCallback((c: Camera) => {
    camRef.current = c;
    setCamState(c);
  }, []);

  const animateTo = useCallback(
    (target: Camera, ms = FLY_MS) => {
      cancelAnimationFrame(frame.current);
      const from = camRef.current;
      const duration = prefersReducedMotion() ? 0 : ms;
      const start = performance.now();
      const step = (now: number) => {
        const t = duration ? Math.min(1, (now - start) / duration) : 1;
        setCam(lerpCamera(from, target, easeOutCubic(t), VW, VH));
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [setCam, VW, VH],
  );

  // Escala tela/mapa: o tamanho do pino é fixo em px, qualquer que seja o zoom
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
      // Nova janela: recentraliza/limita a câmera atual (no zoom 1, o país volta ao centro)
      const s = Math.min(w / W, h / H);
      setCam(clampCamera(camRef.current, w / s, h / s, W, H));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [W, H, setCam]);

  // Voo até o estádio (chamado pelo provider: pino ou lista)
  useEffect(() => {
    apiRef.current = {
      fly: (id) => {
        const pin = data.firstDivision.find((p) => p.stadium.id === id);
        if (!pin) return;
        if (!before.current) before.current = camRef.current;
        setChooser(null);
        setOther(null);
        // Pino no terço superior: o card ocupa a parte de baixo no celular
        const k = Math.max(camRef.current.k, FOCUS_ZOOM);
        const target = centerOn(pin, k, VW, VH, W, H);
        const lift = clampCamera({ ...target, ty: target.ty + (VH * 0.5 - VH * 0.32) * (window.innerWidth < 1024 ? -1 : 0) }, VW, VH, W, H);
        animateTo(lift);
        if (window.innerWidth < 1024) box.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      },
      back: () => {
        if (before.current) animateTo(before.current);
        before.current = null;
      },
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, animateTo, data.firstDivision, W, H, VW, VH]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Roda do mouse: zoom em volta do cursor (listener não passivo para não rolar a página)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(frame.current);
      const rect = el.getBoundingClientRect();
      const s = rect.width / VW;
      setCam(zoomAround(camRef.current, Math.exp(-e.deltaY * 0.0022), (e.clientX - rect.left) / s, (e.clientY - rect.top) / s, VW, VH, W, H));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [W, H, VW, VH, setCam]);

  const toMap = (clientX: number, clientY: number) => {
    const rect = box.current!.getBoundingClientRect();
    const s = rect.width / VW;
    return { x: (clientX - rect.left) / s, y: (clientY - rect.top) / s };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    cancelAnimationFrame(frame.current);
    if (pointers.current.size === 0) dragged.current = false;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const start = { x: e.clientX, y: e.clientY };

    const onMove = (ev: PointerEvent) => {
      const prev = pointers.current.get(ev.pointerId);
      if (!prev) return;
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 6) dragged.current = true;
      const list = [...pointers.current.entries()];
      if (list.length >= 2) {
        // Pinça: zoom pela razão das distâncias, em volta do ponto médio, mais o arrasto do ponto médio
        const [a, b] = list.map(([id, p]) => (id === ev.pointerId ? { x: ev.clientX, y: ev.clientY } : p));
        const [pa, pb] = list.map(([, p]) => p);
        const factor = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y));
        const mid = toMap((a.x + b.x) / 2, (a.y + b.y) / 2);
        const prevMid = toMap((pa.x + pb.x) / 2, (pa.y + pb.y) / 2);
        const zoomed = zoomAround(camRef.current, factor, prevMid.x, prevMid.y, VW, VH, W, H);
        setCam(clampCamera({ ...zoomed, tx: zoomed.tx + mid.x - prevMid.x, ty: zoomed.ty + mid.y - prevMid.y }, VW, VH, W, H));
      } else {
        const now = toMap(ev.clientX, ev.clientY);
        const was = toMap(prev.x, prev.y);
        const c = camRef.current;
        setCam(clampCamera({ ...c, tx: c.tx + now.x - was.x, ty: c.ty + now.y - was.y }, VW, VH, W, H));
      }
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      pointers.current.delete(ev.pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const zoomBy = (factor: number) => animateTo(zoomAround(camRef.current, factor, VW / 2, VH / 2, VW, VH, W, H), 300);

  // Pinos que se sobrepõem na escala atual viram bolhas; o estádio aberto nunca entra em bolha
  const pinUnits = PIN_RADIUS / pxPerUnit; // raio do pino em unidades do viewBox (fixo na tela)
  const clusters = useMemo(
    () =>
      clusterPins(
        data.firstDivision.filter((p) => p.stadium.id !== selected?.stadium.id),
        (pinUnits * 2) / cam.k,
      ),
    [data.firstDivision, selected, pinUnits, cam.k],
  );
  const screen = (p: { x: number; y: number }) => ({ x: p.x * cam.k + cam.tx, y: p.y * cam.k + cam.ty });

  const openCluster = (c: Cluster<FirstDivisionPin>) => {
    if (dragged.current) return;
    setOther(null);
    const zoom = zoomIntoCluster(c.items, pinUnits * 2, cam.k, VW, VH);
    if (!zoom) setChooser(c);
    else animateTo(centerOn(zoom.center, zoom.k, VW, VH, W, H));
  };

  const activate = (e: ReactKeyboardEvent, action: () => void) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      action();
    }
  };

  const otherR = 4 / pxPerUnit;

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={box}
        className="relative h-[62vh] min-h-[420px] w-full touch-none select-none overflow-hidden rounded-xl bg-[#d7e4ea] motion-safe:animate-[mapa-entrada_.6s_ease-out_both] lg:h-[min(72vh,720px)]"
        onPointerDown={onPointerDown}
        onDoubleClick={(e) => {
          const p = toMap(e.clientX, e.clientY);
          animateTo(zoomAround(camRef.current, 2, p.x, p.y, VW, VH, W, H), 300);
        }}
        onClick={() => {
          if (dragged.current) return;
          setChooser(null);
          setOther(null);
        }}
      >
        <svg viewBox={`0 0 ${VW} ${VH}`} className="block size-full cursor-grab active:cursor-grabbing" role="group" aria-label={`Mapa de ${data.country.name}`}>
          <defs>
            <clipPath id="mapa-pino-clip" clipPathUnits="objectBoundingBox">
              <circle cx="0.5" cy="0.5" r="0.5" />
            </clipPath>
          </defs>
          <g transform={`translate(${cam.tx} ${cam.ty}) scale(${cam.k})`}>
            <path d={data.neighbors} fill="#f1eee3" stroke="#b9c6be" strokeWidth={0.75} vectorEffect="non-scaling-stroke" aria-hidden />
            <path d={data.outline} className="fill-estadio stroke-ingresso" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </g>

          {/* Outras divisões: ponto simples, sem miniatura e sem zoom */}
          {data.others.map((o) => {
            const p = screen(o);
            if (p.x < -10 || p.y < -10 || p.x > VW + 10 || p.y > VH + 10) return null;
            return (
              <g
                key={o.id}
                transform={`translate(${p.x} ${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${o.name} (outras divisões)`}
                className="cursor-pointer outline-none [&:focus-visible>circle:last-child]:stroke-ingresso"
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragged.current) return;
                  setChooser(null);
                  setOther(o);
                }}
                onKeyDown={(e) => activate(e, () => setOther(o))}
              >
                <circle r={otherR * 3} fill="transparent" />
                <circle r={otherR} className="fill-marfim stroke-estadio" strokeWidth={otherR * 0.35} />
              </g>
            );
          })}

          {clusters.map((c, i) => {
            const p = screen(c);
            if (p.x < -pinUnits * 2 || p.y < -pinUnits * 2 || p.x > VW + pinUnits * 2 || p.y > VH + pinUnits * 2) return null;
            if (c.items.length === 1)
              return (
                <Pin
                  key={c.items[0].stadium.id}
                  pin={c.items[0]}
                  x={p.x}
                  y={p.y}
                  r={pinUnits}
                  index={i}
                  stamped={stamped.has(c.items[0].stadium.id)}
                  onOpen={() => !dragged.current && select(c.items[0].stadium.id)}
                />
              );
            const names = c.items.map((it) => it.clubs.map((cl) => cl.shortName ?? cl.name).join(" / ")).join(", ");
            return (
              <g
                key={c.items.map((it) => it.stadium.id).join("-")}
                transform={`translate(${p.x} ${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${c.items.length} estádios da 1ª divisão: ${names}. Toque para aproximar.`}
                className="group cursor-pointer outline-none"
                onClick={(e) => {
                  e.stopPropagation();
                  openCluster(c);
                }}
                onKeyDown={(e) => activate(e, () => openCluster(c))}
              >
                <g className="[transform-box:fill-box] [transform-origin:center] motion-safe:animate-[mapa-pino_.35s_ease-out_both]">
                  <circle r={pinUnits * 1.05} className="fill-ingresso stroke-estadio group-hover:fill-ingresso-escuro group-focus-visible:fill-ingresso-escuro" strokeWidth={pinUnits * 0.12} />
                  <text textAnchor="middle" dominantBaseline="central" className="fill-estadio font-display font-bold" fontSize={pinUnits * 0.85}>
                    {c.items.length}
                  </text>
                </g>
              </g>
            );
          })}

          {selected &&
            (() => {
              const p = screen(selected);
              return <Pin pin={selected} x={p.x} y={p.y} r={pinUnits * 1.25} index={0} stamped={stamped.has(selected.stadium.id)} onOpen={() => {}} active />;
            })()}
        </svg>

        <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-lg border-2 border-estadio bg-marfim shadow" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomBy(2)} disabled={cam.k >= MAX_ZOOM} aria-label="Aproximar" className="grid size-10 place-items-center font-display text-2xl font-bold text-estadio hover:bg-partida disabled:opacity-40">
            +
          </button>
          <button type="button" onClick={() => zoomBy(0.5)} disabled={cam.k <= 1} aria-label="Afastar" className="grid size-10 place-items-center border-t border-estadio/30 font-display text-2xl font-bold text-estadio hover:bg-partida disabled:opacity-40">
            −
          </button>
          <button type="button" onClick={() => animateTo(homeCamera(VW, VH, W, H))} disabled={cam.k <= 1} aria-label="Ver o país inteiro" className="grid size-10 place-items-center border-t border-estadio/30 text-estadio hover:bg-partida disabled:opacity-40">
            <KitIcon name="globe" size={20} />
          </button>
        </div>

        {chooser && (
          <Popover at={screen(chooser)} pxPerUnit={pxPerUnit} onClose={() => setChooser(null)}>
            <p className="rotulo-display mb-1 text-xs text-suave">{chooser.items.length} estádios aqui</p>
            <ul className="flex max-h-56 flex-col gap-1 overflow-auto">
              {chooser.items.map((it) => (
                <li key={it.stadium.id}>
                  <button type="button" onClick={() => select(it.stadium.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-partida">
                    <Crest url={it.clubs[0]?.crestUrl ?? null} name={it.clubs[0]?.name ?? ""} size={24} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-estadio">{it.clubs.map((c) => c.shortName ?? c.name).join(" / ")}</span>
                      <span className="block truncate text-xs text-suave">{it.stadium.name}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Popover>
        )}

        {other && (
          <Popover at={screen(other)} pxPerUnit={pxPerUnit} onClose={() => setOther(null)}>
            <p className="text-sm font-semibold text-estadio">{other.name}</p>
            <p className="text-xs text-suave">Outras divisões</p>
            <Link href={`/app/estadios/${other.id}`} className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-estadio underline underline-offset-4">
              Ver estádio <KitIcon name="arrow-right" size={16} />
            </Link>
          </Popover>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-suave">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-3.5 rounded-full border-2 border-ingresso bg-estadio-claro" /> 1ª divisão: toque para ver o estádio
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block size-2 rounded-full border border-estadio bg-marfim" /> Outros estádios
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="grid size-3.5 place-items-center rounded-full border border-estadio bg-visita text-[0.55rem] font-bold text-estadio">✓</span> Você já carimbou
        </span>
      </p>
    </div>
  );
}

/** Pino da 1ª divisão: miniatura redonda do estádio com o escudo no canto; nome no hover/foco. */
function Pin({
  pin,
  x,
  y,
  r,
  index,
  onOpen,
  active,
  stamped,
}: {
  pin: FirstDivisionPin;
  x: number;
  y: number;
  r: number;
  index: number;
  onOpen: () => void;
  active?: boolean;
  /** O usuário já tem carimbo neste estádio: selo verde com ✓ no canto. */
  stamped?: boolean;
}) {
  const club = pin.clubs[0];
  const clubs = pin.clubs.map((c) => c.shortName ?? c.name).join(" / ");
  const initials = (club?.shortName ?? club?.name ?? "?").replace(/^(Club|Clube|C\.?A\.?|FC|SC)\s+/i, "").slice(0, 3).toUpperCase();
  const crestR = r * 0.42;
  return (
    <g
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={active ? -1 : 0}
      aria-label={`${clubs}, ${pin.stadium.name}${stamped ? " (você já carimbou)" : ""}`}
      className="group cursor-pointer outline-none"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <g
        className="[transform-box:fill-box] [transform-origin:center] motion-safe:animate-[mapa-pino_.4s_cubic-bezier(.34,1.56,.64,1)_both]"
        style={{ animationDelay: `${Math.min(index, 20) * 25}ms` }}
      >
        {active && <circle r={r * 1.6} className="fill-ingresso/30 motion-safe:animate-ping" />}
        <circle r={r + r * 0.16} className={cn("stroke-estadio", active ? "fill-white" : "fill-ingresso group-hover:fill-white group-focus-visible:fill-white")} strokeWidth={r * 0.06} />
        {pin.stadium.thumbUrl ? (
          <image href={pin.stadium.thumbUrl} x={-r} y={-r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" clipPath="url(#mapa-pino-clip)" />
        ) : (
          <>
            <circle r={r} className="fill-estadio-claro" />
            <text textAnchor="middle" dominantBaseline="central" className="fill-ingresso font-display font-bold" fontSize={r * 0.62}>
              {initials}
            </text>
          </>
        )}
        {club?.crestUrl && (
          <g transform={`translate(${r * 0.72} ${r * 0.72})`}>
            <circle r={crestR} className="fill-white stroke-estadio" strokeWidth={r * 0.05} />
            <image href={club.crestUrl} x={-crestR * 0.72} y={-crestR * 0.72} width={crestR * 1.44} height={crestR * 1.44} preserveAspectRatio="xMidYMid meet" />
          </g>
        )}
        {stamped && (
          <g transform={`translate(${-r * 0.72} ${-r * 0.72})`} aria-hidden>
            <circle r={crestR} className="fill-visita stroke-estadio" strokeWidth={r * 0.06} />
            <path
              d={`M ${-crestR * 0.45} 0 L ${-crestR * 0.1} ${crestR * 0.38} L ${crestR * 0.5} ${-crestR * 0.35}`}
              className="fill-none stroke-estadio"
              strokeWidth={r * 0.11}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        <g className={cn("pointer-events-none transition-opacity", active ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100")}>
          <text y={r * 1.75} textAnchor="middle" className="fill-estadio stroke-marfim font-display font-semibold [paint-order:stroke]" strokeWidth={r * 0.18} fontSize={r * 0.55}>
            {clubs}
          </text>
        </g>
      </g>
    </g>
  );
}

function Popover({ at, pxPerUnit, onClose, children }: { at: { x: number; y: number }; pxPerUnit: number; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button, a")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const left = at.x * pxPerUnit;
  const top = at.y * pxPerUnit;
  return (
    <div
      ref={ref}
      className="absolute z-10 w-60 rounded-xl border-2 border-estadio bg-marfim p-3 shadow-lg motion-safe:animate-[mapa-surge_.2s_ease-out_both]"
      style={{ left: `clamp(8px, ${left - 120}px, calc(100% - 248px))`, top: `clamp(8px, ${top + 16}px, calc(100% - 140px))` }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

function Crest({ url, name, size }: { url: string | null; name: string; size: number }) {
  if (!url)
    return (
      <span className="grid shrink-0 place-items-center rounded-full bg-estadio-claro font-display text-[0.6rem] font-bold text-ingresso" style={{ width: size, height: size }} aria-hidden>
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element -- escudos externos (football-data/Commons), tamanho fixo
  return <img src={url} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

/** Card "explodido": foto entra encolhendo, escudo com mola, dados em sequência. Esc, Voltar ou tocar fora fecham. */
function StadiumCard({ pin }: { pin: FirstDivisionPin }) {
  const { close, upcoming, stamped } = useCountryMap();
  const closeRef = useRef<HTMLButtonElement>(null);
  const s = pin.stadium;
  const matches = upcoming[s.id] ?? [];

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    // Botão Voltar do celular/navegador fecha o card em vez de sair da página
    history.pushState({ mapaCard: s.id }, "");
    const onPop = () => close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      if ((history.state as { mapaCard?: string } | null)?.mapaCard === s.id) history.back();
    };
  }, [close, s.id]);

  const step = (i: number) => ({ animationDelay: `${180 + i * 70}ms` });
  const surge = "motion-safe:animate-[mapa-surge_.4s_ease-out_both]";

  return (
    <>
      <div className="fixed inset-0 z-40 bg-estadio/35 motion-safe:animate-[mapa-fundo_.3s_ease-out_both]" onClick={close} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mapa-card-titulo"
        className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-3xl border-4 border-b-0 border-ingresso bg-marfim shadow-2xl motion-safe:animate-[mapa-card_.45s_cubic-bezier(.2,.9,.3,1.1)_both] lg:inset-y-6 lg:left-auto lg:right-6 lg:my-auto lg:h-fit lg:w-[420px] lg:rounded-ticket lg:border-b-4"
      >
        <div className="relative">
          <div className="relative h-48 overflow-hidden rounded-t-[1.1rem] bg-partida lg:h-56">
            {s.photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- foto do Commons com crédito logo abaixo
              <img src={s.photo.url} alt={`Foto do ${s.name}`} className="size-full object-cover motion-safe:animate-[mapa-foto_.7s_ease-out_both]" />
            ) : (
              <span className="grid size-full place-items-center text-estadio">
                <KitIcon name="stadium" size={64} />
              </span>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={close}
            aria-label="Fechar"
            className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border-2 border-estadio bg-marfim font-display text-xl font-bold text-estadio shadow hover:bg-partida"
          >
            ×
          </button>
          <div className="absolute -bottom-7 left-5 flex gap-2">
            {pin.clubs.map((c, i) => (
              <span
                key={c.name}
                className="grid size-16 place-items-center rounded-full border-4 border-ingresso bg-white shadow-lg motion-safe:animate-[mapa-mola_.6s_ease-out_both]"
                style={{ animationDelay: `${120 + i * 80}ms` }}
                title={c.name}
              >
                <Crest url={c.crestUrl} name={c.shortName ?? c.name} size={40} />
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 px-5 pb-5 pt-10">
          {s.photo && <PhotoCreditLine photo={s.photo} className={cn("-mt-1", surge)} />}
          <div className={surge} style={step(0)}>
            <p className="rotulo-display text-xs text-suave">1ª divisão · {pin.clubs.map((c) => c.name).join(" · ")}</p>
            <h2 id="mapa-card-titulo" className="titulo-display text-3xl text-estadio">
              {s.name}
            </h2>
            {s.city && <p className="text-suave">{s.city}</p>}
          </div>

          <dl className="grid grid-cols-2 gap-2">
            <div className={cn("rounded-xl bg-white p-3", surge)} style={step(1)}>
              <dt className="rotulo-display text-xs text-suave">Capacidade</dt>
              <dd className="font-display text-2xl font-bold text-estadio">{s.capacity != null ? number.format(s.capacity) : "não informada"}</dd>
            </div>
            <div className={cn("rounded-xl bg-white p-3", surge)} style={step(2)}>
              <dt className="rotulo-display text-xs text-suave">Inauguração</dt>
              <dd className="font-display text-2xl font-bold text-estadio">{s.openedYear ?? "não informada"}</dd>
            </div>
          </dl>

          {stamped.has(s.id) && (
            <p className={cn("inline-flex items-center gap-2 self-start rounded-full bg-visita px-3 py-1 text-sm font-semibold text-estadio", surge)} style={step(3)}>
              <KitIcon name="stamp-visita" size={18} /> Você já carimbou este estádio
            </p>
          )}

          {matches.length > 0 && (
            <div className={cn("rounded-xl border border-linha bg-white px-4 py-2", surge)} style={step(4)}>
              <UpcomingMatches matches={matches} />
            </div>
          )}

          <div className={cn("flex flex-col gap-2 sm:flex-row", surge)} style={step(5)}>
            <Link href={`/app/estadios/${s.id}`} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-estadio bg-ingresso px-4 font-display text-lg font-semibold text-estadio hover:bg-ingresso-escuro">
              Ver estádio
            </Link>
            <Link href={`/app/registrar?estadio=${s.id}`} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-estadio bg-white px-4 font-display text-lg font-semibold text-estadio hover:bg-partida">
              <KitIcon name="camera-ai" size={22} /> Registrar visita
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

/** Lista lateral da 1ª divisão: tocar num clube faz o mesmo voo do pino. */
export function FirstDivisionList() {
  const { data, select, selected, stamped } = useCountryMap();
  const [onlyStamped, setOnlyStamped] = useState(false);
  const all = data.firstDivision.flatMap((pin) => pin.clubs.map((club) => ({ club, pin })));
  all.sort((a, b) => a.club.name.localeCompare(b.club.name, "pt-BR"));
  const rows = onlyStamped ? all.filter((r) => stamped.has(r.pin.stadium.id)) : all;
  const stampedCount = data.firstDivision.filter((p) => stamped.has(p.stadium.id)).length;
  if (!data.league)
    return (
      <p className="rounded-xl border border-dashed border-linha p-4 text-sm text-suave">
        A 1ª divisão de {data.country.name} ainda não está definida no catálogo. Os estádios aparecem no mapa como pontos.
      </p>
    );
  return (
    <section aria-labelledby="primeira-divisao" className="flex flex-col gap-2">
      <h2 id="primeira-divisao" className="titulo-display text-2xl text-estadio">
        1ª divisão
      </h2>
      <p className="-mt-1 text-sm text-suave">
        {data.league.name} · {data.league.clubCount} clubes
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-estadio">
          Você carimbou {stampedCount} de {data.firstDivision.length} {data.firstDivision.length === 1 ? "estádio" : "estádios"}
        </p>
        <button
          type="button"
          onClick={() => setOnlyStamped((v) => !v)}
          aria-pressed={onlyStamped}
          disabled={stampedCount === 0 && !onlyStamped}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-estadio/30 px-3 text-sm font-semibold text-estadio hover:bg-partida/50 disabled:opacity-40 aria-pressed:border-estadio aria-pressed:bg-visita"
        >
          <KitIcon name="stamp-visita" size={18} /> Só visitados
        </button>
      </div>
      {data.firstDivision.length > 0 && (
        <span
          className="h-2 overflow-hidden rounded-full bg-linha/60"
          role="progressbar"
          aria-label="Estádios da 1ª divisão carimbados"
          aria-valuenow={stampedCount}
          aria-valuemin={0}
          aria-valuemax={data.firstDivision.length}
        >
          <span
            className={`block h-full rounded-full ${stampedCount >= data.firstDivision.length ? "bg-ingresso" : "bg-estadio-claro"}`}
            style={{ width: `${Math.round((stampedCount / data.firstDivision.length) * 100)}%` }}
          />
        </span>
      )}
      <ul className="flex max-h-[26rem] flex-col gap-1 overflow-y-auto rounded-xl border border-linha bg-white p-1">
        {rows.map(({ club, pin }) => (
          <li key={`${club.name}-${pin.stadium.id}`}>
            <button
              type="button"
              onClick={() => select(pin.stadium.id)}
              aria-current={selected?.stadium.id === pin.stadium.id ? "true" : undefined}
              className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 text-left hover:bg-partida aria-[current]:bg-partida"
            >
              <Crest url={club.crestUrl} name={club.shortName ?? club.name} size={28} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-estadio">{club.name}</span>
                <span className="block truncate text-xs text-suave">{pin.stadium.name}</span>
              </span>
              {stamped.has(pin.stadium.id) && (
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-estadio bg-visita text-xs font-bold text-estadio" aria-label="Você já carimbou" title="Você já carimbou">
                  ✓
                </span>
              )}
            </button>
          </li>
        ))}
        {!onlyStamped && data.clubsWithoutPin.map((club) => (
          <li key={`sem-${club.name}`} className="flex min-h-12 items-center gap-3 px-2 opacity-70">
            <Crest url={club.crestUrl} name={club.shortName ?? club.name} size={28} />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-estadio">{club.name}</span>
              <span className="block truncate text-xs text-suave">Estádio fora do mapa ou não catalogado</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-suave">{leagueSourceNote(data.league.source)}</p>
    </section>
  );
}

/** Origem da lista da 1ª divisão, com o aviso da temporada quando ela vem da API-Football (temporada fixa). */
function leagueSourceNote(source: string) {
  if (source.startsWith("api-football-")) {
    const season = source.slice("api-football-".length);
    return `Fonte: API-Football, lista da temporada ${season}. Pode não refletir acessos e rebaixamentos mais recentes; a moderação corrige.`;
  }
  const name = source === "football-data" ? "football-data.org" : source === "moderacao" ? "Wikidata, revisado pela moderação" : "Wikidata";
  return `Fonte: ${name}. Acessos e rebaixamentos entram na atualização diária.`;
}
