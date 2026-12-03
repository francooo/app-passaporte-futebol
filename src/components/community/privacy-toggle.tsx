"use client";

import Link from "next/link";
import { useState } from "react";
import type { MeProfile } from "@shared/api-types";
import { KitIcon } from "@/components/ui/kit-icon";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/cn";

/** "Perfil privado": o perfil público da Comunidade deixa de mostrar o resumo do passaporte. Salva ao tocar. */
export function PrivacyToggle({ userId, initial }: { userId: string; initial: boolean }) {
  const [isPrivate, setIsPrivate] = useState(initial);
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  async function toggle() {
    const next = !isPrivate;
    setIsPrivate(next);
    setState({ busy: true, error: null });
    try {
      const saved = await api<MeProfile>("/api/me", { method: "PATCH", json: { isPrivate: next } });
      setIsPrivate(saved.isPrivate);
      setState({ busy: false, error: null });
    } catch (e) {
      setIsPrivate(!next);
      setState({ busy: false, error: (e as Error).message });
    }
  }

  return (
    <div className="flex items-start gap-4 rounded-2xl border border-linha bg-white p-5">
      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-partida">
        <KitIcon name="lock" size={26} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="titulo-display text-xl text-estadio">Perfil privado</h3>
            <p className="text-sm text-suave">
              {isPrivate
                ? "Na Comunidade, os outros veem só seu nome, sua foto e suas publicações."
                : "Na Comunidade, os outros veem também o resumo do seu passaporte: países, locais e carimbos."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isPrivate}
            aria-label="Perfil privado"
            onClick={toggle}
            disabled={state.busy}
            className={cn(
              "relative mt-1 h-8 w-14 shrink-0 rounded-full border-2 border-estadio transition-colors disabled:opacity-60",
              isPrivate ? "bg-estadio" : "bg-white",
            )}
          >
            <span
              className={cn("absolute top-0.5 size-6 rounded-full transition-all", isPrivate ? "left-6 bg-ingresso" : "left-0.5 bg-estadio")}
              aria-hidden
            />
          </button>
        </div>
        <Link href={`/app/comunidade/pessoa/${userId}`} className="w-fit text-sm font-semibold text-estadio underline underline-offset-4">
          Ver meu perfil público
        </Link>
        {state.error && (
          <p role="alert" className="text-sm text-erro">
            {state.error}
          </p>
        )}
      </div>
    </div>
  );
}
