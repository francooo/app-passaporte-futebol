"use client";

import { useEffect, useState } from "react";
import type { LeagueClubRow, LeagueDetail, LeagueOverviewRow, LeagueSuggestion } from "@shared/api-types";
import { Button } from "@/components/ui/button";
import { api, ApiFailure } from "@/lib/client-api";
import { cn } from "@/lib/cn";

const STATE_LABEL: Record<LeagueOverviewRow["state"], string> = {
  alerta: "Com alerta",
  "sem-liga": "Sem liga",
  auto: "Automática",
  confirmada: "Confirmada",
};
const STATE_CLASS: Record<LeagueOverviewRow["state"], string> = {
  alerta: "bg-erro text-white",
  "sem-liga": "bg-partida text-estadio",
  auto: "bg-white text-estadio border border-estadio/30",
  confirmada: "bg-visita text-estadio",
};
const SOURCE_LABEL: Record<string, string> = { "football-data": "football-data.org", "wikidata-nivel1": "Wikidata (nível 1)", "wikidata-estadios": "Wikidata (liga dos maiores estádios)", "api-football-2024": "API-Football (temporada 2024)", moderacao: "escolhida pela moderação" };
const input =
  "min-h-11 w-full rounded-xl border border-linha bg-white px-3 text-tinta outline-none placeholder:text-suave focus:border-estadio focus:ring-2 focus:ring-estadio/30";

function errorText(error: unknown) {
  return error instanceof ApiFailure ? (Object.values(error.fields).flat()[0] ?? error.message) : "Não foi possível carregar.";
}

/** Aba "Ligas": a 1ª divisão de cada país (escolher liga, excluir/incluir clube, corrigir estádio, confirmar). */
export function LeaguesPanel({ onDone }: { onDone: (msg: string) => void }) {
  const [rows, setRows] = useState<LeagueOverviewRow[] | null>(null);
  const [filter, setFilter] = useState<LeagueOverviewRow["state"] | "todos">("todos");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api<LeagueOverviewRow[]>("/api/moderation/leagues").then(
      (data) => active && setRows(data),
      (e) => active && setError(errorText(e)),
    );
    return () => {
      active = false;
    };
  }, [version]);

  if (error) return <p className="text-erro">{error}</p>;
  if (!rows) return <div className="h-64 animate-pulse rounded-2xl bg-white/60" aria-busy />;

  const counts = rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.state]: (acc[r.state] ?? 0) + 1 }), {});
  const shown = rows.filter((r) => (filter === "todos" || r.state === filter) && (!query || r.name.toLowerCase().includes(query.toLowerCase())));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar países">
        {(["todos", "alerta", "sem-liga", "auto", "confirmada"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn("min-h-10 rounded-full border px-4 text-sm font-semibold text-estadio", filter === f ? "border-ingresso bg-ingresso" : "border-estadio/30 bg-white")}
          >
            {f === "todos" ? "Todos" : STATE_LABEL[f]} <span className="tabular-nums">({f === "todos" ? rows.length : (counts[f] ?? 0)})</span>
          </button>
        ))}
      </div>
      <input className={input} placeholder="Buscar país" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar país" />
      <ul className="flex flex-col gap-2">
        {shown.map((r) => (
          <li key={r.iso3} className="rounded-2xl border border-linha bg-white">
            <button type="button" aria-expanded={open === r.iso3} onClick={() => setOpen(open === r.iso3 ? null : r.iso3)} className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left">
              <span className="font-semibold text-estadio">{r.name}</span>
              <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", STATE_CLASS[r.state])}>{STATE_LABEL[r.state]}</span>
              <span className="text-sm text-suave">
                {r.league ? `${r.league} · ${r.clubCount} clubes` : "nenhuma liga"}
                {r.withoutStadium > 0 && ` · ${r.withoutStadium} sem estádio`}
              </span>
            </button>
            {open === r.iso3 && (
              <LeagueEditor
                iso3={r.iso3}
                onChanged={(msg) => {
                  onDone(msg);
                  setVersion((v) => v + 1);
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LeagueEditor({ iso3, onChanged }: { iso3: string; onChanged: (msg: string) => void }) {
  const [detail, setDetail] = useState<LeagueDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<LeagueSuggestion[] | null>(null);
  const path = `/api/moderation/leagues/${iso3}`;

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api<LeagueDetail>(path).then(
      (data) => active && setDetail(data),
      (e) => active && setError(errorText(e)),
    );
    return () => {
      active = false;
    };
  }, [path, version]);

  async function send(json: Record<string, unknown>, success: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ warning: string | null }>(path, { method: "POST", json });
      onChanged(r.warning ? `${success} ${r.warning}` : success);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function suggest() {
    setBusy(true);
    try {
      setSuggestions(await api<LeagueSuggestion[]>(`${path}/sugestoes`));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!detail) return <div className="border-t border-linha p-4 text-sm text-suave">{error ?? "Carregando…"}</div>;
  const league = detail.league;

  return (
    <div className="flex flex-col gap-4 border-t border-linha p-4">
      {league?.syncError && <p className="rounded-xl bg-erro/10 px-3 py-2 text-sm text-erro">{league.syncError}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-suave">
          Liga: <strong className="text-estadio">{league?.name ?? "nenhuma"}</strong>
          {league?.source && ` · fonte: ${SOURCE_LABEL[league.source] ?? league.source}`}
        </span>
        {league?.qid && (
          <a href={`https://www.wikidata.org/wiki/${league.qid}`} target="_blank" rel="noopener noreferrer" className="text-estadio underline underline-offset-2">
            {league.qid}
          </a>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {league?.publishedAt && league.status !== "confirmada" && (
          <Button type="button" disabled={busy} onClick={() => send({ action: "confirmar" }, "Lista confirmada.")}>
            Confirmar lista
          </Button>
        )}
        <Button type="button" variant="secundario" disabled={busy} onClick={() => send({ action: "sincronizar" }, "Liga sincronizada.")}>
          Sincronizar agora
        </Button>
        {!detail.fixedSource && (
          <Button type="button" variant="secundario" disabled={busy} onClick={suggest}>
            {league ? "Trocar liga" : "Escolher liga"}
          </Button>
        )}
      </div>

      {suggestions && (
        <div className="flex flex-col gap-2 rounded-xl bg-papel p-3">
          <p className="text-sm text-suave">Ligas do país no Wikidata (mais clubes atuais primeiro). Ao escolher, os clubes vêm sozinhos.</p>
          {suggestions.length ? (
            <ul className="flex flex-col gap-1">
              {suggestions.map((s) => (
                <li key={s.qid} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm">
                    <strong className="text-estadio">{s.name}</strong> · {s.members} clubes ·{" "}
                    <a href={`https://www.wikidata.org/wiki/${s.qid}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      {s.qid}
                    </a>
                  </span>
                  <Button type="button" variant="secundario" disabled={busy} onClick={() => send({ action: "escolher", leagueQid: s.qid, name: s.name }, `Liga escolhida: ${s.name}.`)}>
                    Escolher
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-suave">Nenhuma liga masculina deste país está registrada no Wikidata.</p>
          )}
        </div>
      )}

      {error && <p className="text-sm text-erro">{error}</p>}

      {detail.clubs.length > 0 && (
        <ul className="flex flex-col divide-y divide-linha">
          {detail.clubs.map((c) => (
            <ClubRow key={c.id} club={c} busy={busy} send={send} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ClubRow({ club, busy, send }: { club: LeagueClubRow; busy: boolean; send: (json: Record<string, unknown>, msg: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Array<{ id: string; name: string; city?: string | null }>>([]);

  useEffect(() => {
    if (!editing || q.trim().length < 2) return;
    const t = setTimeout(async () => {
      try {
        setResults(await api(`/api/moderation/targets?${new URLSearchParams({ tipo: "local", q })}`));
      } catch {
        setResults([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, editing]);

  return (
    <li className={cn("flex flex-col gap-2 py-2", !club.current && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold text-estadio">{club.name}</span>
        {club.override === "excluir" && <span className="rounded-full bg-erro px-2 text-xs font-semibold text-white">excluído</span>}
        {club.override === "incluir" && <span className="rounded-full bg-visita px-2 text-xs font-semibold text-estadio">incluído à mão</span>}
        {!club.inLatest && club.override !== "incluir" && <span className="rounded-full bg-partida px-2 text-xs text-estadio">fora da última lista</span>}
        {club.wikidataUrl && (
          <a href={club.wikidataUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-suave underline underline-offset-2">
            Wikidata
          </a>
        )}
      </div>
      <p className="text-sm text-suave">
        Estádio: {club.stadium ? `${club.stadium.name}${club.stadium.city ? ` (${club.stadium.city})` : ""}` : "não encontrado no catálogo"}
        {club.stadiumLocked && " · corrigido pela moderação"}
      </p>
      <div className="flex flex-wrap gap-2">
        {club.override ? (
          <button type="button" disabled={busy} onClick={() => send({ action: "restaurar", clubId: club.id }, `${club.name}: volta a seguir a fonte.`)} className="min-h-10 rounded-full border border-estadio/30 px-3 text-sm font-semibold text-estadio">
            Desfazer correção
          </button>
        ) : club.current ? (
          <button type="button" disabled={busy} onClick={() => send({ action: "excluir", clubId: club.id }, `${club.name} excluído da 1ª divisão.`)} className="min-h-10 rounded-full border border-erro px-3 text-sm font-semibold text-erro">
            Excluir da 1ª divisão
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => send({ action: "incluir", clubId: club.id }, `${club.name} incluído na 1ª divisão.`)} className="min-h-10 rounded-full border border-estadio px-3 text-sm font-semibold text-estadio">
            Incluir na 1ª divisão
          </button>
        )}
        <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className="min-h-10 rounded-full border border-estadio/30 px-3 text-sm font-semibold text-estadio">
          Corrigir estádio
        </button>
      </div>
      {editing && (
        <div className="flex flex-col gap-2 rounded-xl bg-papel p-3">
          <input className={input} placeholder="Buscar estádio do catálogo" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Estádio do ${club.name}`} autoFocus />
          <ul className="flex flex-col gap-1">
            {(q.trim().length >= 2 ? results : []).slice(0, 8).map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await send({ action: "estadio", clubId: club.id, stadiumId: s.id }, `${club.name}: estádio corrigido para ${s.name}.`);
                    setEditing(false);
                  }}
                  className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-partida"
                >
                  <strong className="text-estadio">{s.name}</strong>
                  {s.city && <span className="text-suave"> · {s.city}</span>}
                </button>
              </li>
            ))}
          </ul>
          {club.stadium && (
            <button type="button" disabled={busy} onClick={() => send({ action: "estadio", clubId: club.id, stadiumId: null }, `${club.name}: sem estádio no mapa.`)} className="self-start text-sm text-erro underline underline-offset-2">
              Remover estádio (o clube fica sem pino)
            </button>
          )}
        </div>
      )}
    </li>
  );
}
