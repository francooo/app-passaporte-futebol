"use client";

import { useId, useRef, useState } from "react";
import { POST_LIMITS, REPORT_REASON_LABEL, REPORT_REASONS, type ReportReason } from "@shared/community";
import { Button } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/cn";

/** "Denunciar" abre um diálogo com os motivos; com 3 denúncias o conteúdo sai do ar até a moderação revisar. */
export function ReportButton({ targetKind, targetId, compact = false }: { targetKind: "post" | "comment"; targetId: string; compact?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<{ busy: boolean; error: string | null; done: string | null }>({ busy: false, error: null, done: null });
  const titleId = useId();
  const what = targetKind === "post" ? "publicação" : "comentário";

  async function send() {
    if (!reason) {
      setState((s) => ({ ...s, error: "Escolha o motivo." }));
      return;
    }
    setState({ busy: true, error: null, done: null });
    try {
      const res = await api<{ alreadyReported: boolean }>("/api/community/reports", {
        method: "POST",
        json: { targetKind, targetId, reason, note: note.trim() || null },
      });
      setState({ busy: false, error: null, done: res.alreadyReported ? "Você já tinha denunciado." : "Obrigado! A moderação vai analisar." });
    } catch (e) {
      setState({ busy: false, error: (e as Error).message, done: null });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-suave hover:bg-partida/50 hover:text-estadio",
          compact && "px-2",
        )}
        aria-label={`Denunciar ${what}`}
      >
        <KitIcon name="flag" size={18} />
        {!compact && "Denunciar"}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-linha bg-marfim p-0 text-tinta backdrop:bg-estadio/50"
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 id={titleId} className="titulo-display text-3xl text-estadio">
            Denunciar {what}
          </h2>
          {state.done ? (
            <p role="status" className="text-lg">
              {state.done}
            </p>
          ) : (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm text-suave">Qual o problema?</legend>
                {REPORT_REASONS.map((r) => (
                  <label
                    key={r}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-estadio",
                      reason === r ? "border-estadio bg-partida" : "border-linha bg-white",
                    )}
                  >
                    <input type="radio" name={`motivo-${targetId}`} checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-estadio" />
                    {REPORT_REASON_LABEL[r]}
                  </label>
                ))}
              </fieldset>
              <label className="flex flex-col gap-1 text-sm text-suave">
                Detalhes (opcional)
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={POST_LIMITS.reportNoteMax}
                  rows={2}
                  className="rounded-xl border border-linha bg-white p-2 text-base text-tinta outline-none focus:border-estadio"
                />
              </label>
            </>
          )}
          {state.error && (
            <p role="alert" className="text-sm text-erro">
              {state.error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secundario" onClick={() => dialogRef.current?.close()}>
              {state.done ? "Fechar" : "Cancelar"}
            </Button>
            {!state.done && (
              <Button type="button" onClick={send} disabled={state.busy}>
                {state.busy ? "Enviando…" : "Enviar denúncia"}
              </Button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
