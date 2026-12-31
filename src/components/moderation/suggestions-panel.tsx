"use client";

import { useEffect, useState } from "react";
import type { CatalogSuggestionRow, SuggestionField } from "@shared/api-types";
import { Button } from "@/components/ui/button";
import { api, ApiFailure } from "@/lib/client-api";
import { cn } from "@/lib/cn";

const FIELD_LABEL: Record<SuggestionField, string> = {
  photo: "Foto",
  crest: "Escudo",
  capacity: "Capacidade",
  openedOn: "Inauguração",
  address: "Endereço",
  website: "Site",
};
const ORIGIN_LABEL: Record<string, string> = { "commons-categoria": "categoria do Commons", firecrawl: "Firecrawl (web)" };

type Decision = { approved: number; rejected: number; skipped: Array<{ id: string; reason: string }> };

function errorText(error: unknown) {
  return error instanceof ApiFailure ? (Object.values(error.fields).flat()[0] ?? error.message) : "Não foi possível carregar.";
}

/** Foto sem licença livre não pode ser aprovada (fica só como referência). */
const blocked = (s: CatalogSuggestionRow) => s.field === "photo" && !s.licensed;

/** Aba "Sugestões": valores propostos para o catálogo (Firecrawl, Commons). Nada vai para o app sem aprovação. */
export function SuggestionsPanel({ onDone }: { onDone: (msg: string) => void }) {
  const [rows, setRows] = useState<CatalogSuggestionRow[] | null>(null);
  const [field, setField] = useState<SuggestionField | "todos">("todos");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    api<CatalogSuggestionRow[]>("/api/moderation/suggestions").then(
      (data) => active && setRows(data),
      (e) => active && setError(errorText(e)),
    );
    return () => {
      active = false;
    };
  }, [version]);

  if (error) return <p className="text-erro">{error}</p>;
  if (!rows) return <div className="h-64 animate-pulse rounded-2xl bg-white/60" aria-busy />;

  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.field]: (acc[r.field] ?? 0) + 1 }), {});
  const shown = rows.filter((r) => field === "todos" || r.field === field);
  const selectable = shown.filter((r) => !blocked(r));

  async function decide(action: "aprovar" | "rejeitar", ids: string[]) {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const r = await api<Decision>("/api/moderation/suggestions", { method: "POST", json: { action, ids } });
      const parts = [r.approved && `${r.approved} aprovada(s)`, r.rejected && `${r.rejected} rejeitada(s)`, r.skipped.length && `${r.skipped.length} não aplicada(s): ${r.skipped[0].reason}`].filter(Boolean);
      onDone(parts.join(" · ") || "Nada mudou.");
      setSelected(new Set());
      setVersion((v) => v + 1);
    } catch (e) {
      onDone(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (rows.length === 0) return <p className="rounded-2xl bg-white px-5 py-8 text-center text-suave">Nenhuma sugestão pendente para o catálogo.</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-tinta">
        Valores encontrados fora do Wikidata, com o link da fonte. Só entram no catálogo depois de aprovados. Foto sem licença livre fica apenas como referência.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por campo">
        {(["todos", ...(Object.keys(FIELD_LABEL) as SuggestionField[]).filter((f) => counts[f])] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={field === f}
            onClick={() => setField(f)}
            className={cn("min-h-10 rounded-full border px-4 text-sm font-semibold text-estadio", field === f ? "border-ingresso bg-ingresso" : "border-estadio/30 bg-white")}
          >
            {f === "todos" ? "Todos" : FIELD_LABEL[f]} <span className="tabular-nums">({f === "todos" ? rows.length : counts[f]})</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 items-center gap-2 text-sm text-tinta">
          <input
            type="checkbox"
            className="size-5 accent-estadio"
            checked={selectable.length > 0 && selectable.every((r) => selected.has(r.id))}
            onChange={(e) => setSelected(e.target.checked ? new Set(selectable.map((r) => r.id)) : new Set())}
          />
          Selecionar todas desta lista
        </label>
        <Button type="button" disabled={busy || selected.size === 0} onClick={() => decide("aprovar", [...selected])}>
          Aprovar selecionadas ({selected.size})
        </Button>
        <Button type="button" variant="secundario" disabled={busy || selected.size === 0} onClick={() => decide("rejeitar", [...selected])}>
          Rejeitar selecionadas
        </Button>
      </div>
      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.map((s) => (
          <li key={s.id} className="flex flex-col gap-3 rounded-2xl border border-linha bg-white p-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                aria-label={`Selecionar ${FIELD_LABEL[s.field]} de ${s.targetName}`}
                className="mt-1 size-5 accent-estadio"
                disabled={blocked(s)}
                checked={selected.has(s.id)}
                onChange={() => toggle(s.id)}
              />
              <div className="min-w-0">
                <p className="font-semibold text-estadio">
                  {FIELD_LABEL[s.field]} · {s.targetName} <span className="font-normal text-suave">({s.country})</span>
                </p>
                <p className="text-sm text-suave">
                  {s.targetKind === "club" ? "Clube da 1ª divisão" : "Estádio"} · {ORIGIN_LABEL[s.origin] ?? s.origin}
                </p>
              </div>
            </div>
            <Compare s={s} />
            <p className="text-sm text-tinta">
              {s.licensed ? (
                <>Licença: {s.license ?? "livre"}{s.author && ` · ${s.author}`}</>
              ) : s.field === "photo" ? (
                <span className="font-semibold text-erro">Sem licença livre conferida: não pode ser publicada.</span>
              ) : s.field === "crest" ? (
                "Escudo de site de terceiros: ao aprovar, uma cópia fica guardada no nosso banco."
              ) : null}
              {s.sourceUrl && (
                <>
                  {" "}
                  ·{" "}
                  <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                    fonte
                  </a>
                </>
              )}
            </p>
            <div className="flex gap-2">
              <Button type="button" disabled={busy || blocked(s)} onClick={() => decide("aprovar", [s.id])}>
                Aprovar
              </Button>
              <Button type="button" variant="secundario" disabled={busy} onClick={() => decide("rejeitar", [s.id])}>
                Rejeitar
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Compare({ s }: { s: CatalogSuggestionRow }) {
  const isImage = s.field === "photo" || s.field === "crest";
  const box = s.field === "crest" ? "size-20 object-contain" : "h-28 w-40 object-cover";
  const cell = (label: string, value: string | null) => (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-suave">{label}</span>
      {value == null ? (
        <span className="text-suave">—</span>
      ) : isImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagens de várias origens, só para conferência
        <img src={value} alt="" className={cn("rounded-lg border border-linha bg-papel", box)} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className="break-words text-tinta">{value}</span>
      )}
    </div>
  );
  return (
    <div className="grid grid-cols-2 gap-3">
      {cell("Atual", s.current)}
      {cell("Sugerido", s.value)}
    </div>
  );
}
