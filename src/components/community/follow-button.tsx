"use client";

import { useState } from "react";
import { api } from "@/lib/client-api";

type Info = { followers: number; following: number; viewerFollows: boolean };

const number = new Intl.NumberFormat("pt-BR");

/** Botão Seguir/Seguindo com os contadores (resposta imediata; volta se a API recusar). */
export function FollowButton({ userId, initial, me }: { userId: string; initial: Info; me: boolean }) {
  const [info, setInfo] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (busy) return;
    const previous = info;
    const next = !info.viewerFollows;
    setInfo({ ...info, viewerFollows: next, followers: Math.max(0, info.followers + (next ? 1 : -1)) });
    setBusy(true);
    setError(null);
    try {
      setInfo(await api<Info>(`/api/community/people/${userId}/follow`, { method: next ? "POST" : "DELETE" }));
    } catch (e) {
      setInfo(previous);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-sm text-tinta">
        <strong className="font-display text-lg text-estadio">{number.format(info.followers)}</strong> {info.followers === 1 ? "seguidor" : "seguidores"} ·{" "}
        <strong className="font-display text-lg text-estadio">{number.format(info.following)}</strong> seguindo
      </p>
      {!me && (
        <button
          type="button"
          onClick={toggle}
          aria-pressed={info.viewerFollows}
          disabled={busy}
          className={
            info.viewerFollows
              ? "inline-flex min-h-11 items-center rounded-xl border-2 border-estadio bg-visita px-4 font-display text-lg font-semibold text-estadio hover:bg-white disabled:opacity-60"
              : "inline-flex min-h-11 items-center rounded-xl bg-ingresso px-4 font-display text-lg font-semibold text-estadio shadow-[0_2px_0_var(--color-ingresso-escuro)] hover:bg-ingresso-escuro disabled:opacity-60"
          }
        >
          {info.viewerFollows ? "Seguindo" : "Seguir"}
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm text-erro">
          {error}
        </span>
      )}
    </div>
  );
}
