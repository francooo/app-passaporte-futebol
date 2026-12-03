"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReportedItem } from "@shared/api-types";
import { REPORT_REASON_LABEL } from "@shared/community";
import { Button } from "@/components/ui/button";
import { api, formatDay } from "@/lib/client-api";

/** Conteúdo denunciado na comunidade: manter (volta a aparecer) ou remover (com confirmação). */
export function ReportCard({ item, onDone }: { item: ReportedItem; onDone: (msg: string) => void }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; error: string | null; confirming: boolean }>({ busy: false, error: null, confirming: false });
  const what = item.kind === "post" ? "Publicação" : "Comentário";

  async function decide(action: "keep" | "remove") {
    setState({ busy: true, error: null, confirming: false });
    try {
      await api(`/api/moderation/reports/${item.kind}/${item.id}`, { method: "POST", json: { action } });
      onDone(action === "keep" ? `${what} mantida: voltou a aparecer para todos.` : `${what} removida da comunidade.`);
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: (e as Error).message, confirming: false });
    }
  }

  return (
    <article className="papel flex h-full flex-col gap-3 rounded-2xl border border-linha p-4 lg:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rotulo-display rounded-full bg-partida px-3 py-1 text-xs text-estadio">{what}</span>
        <span className="rotulo-display rounded-full bg-white px-3 py-1 text-xs text-erro">
          {item.reportCount} {item.reportCount === 1 ? "denúncia" : "denúncias"}
        </span>
        {item.status === "hidden" && <span className="text-xs font-semibold text-erro">fora do ar até você decidir</span>}
      </div>
      <h3 className="titulo-display text-2xl leading-tight text-estadio">{item.title}</h3>
      {item.excerpt && <p className="whitespace-pre-line text-tinta">{item.excerpt}</p>}
      {item.thumbUrls.length > 0 && (
        <ul className="flex gap-2">
          {item.thumbUrls.map((url) => (
            <li key={url}>
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura da publicação (moderador acessa mesmo oculta) */}
              <img src={url} alt="" className="size-16 rounded-lg object-cover" />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-suave">
        Por {item.author?.name ?? "conta apagada"} · primeira denúncia em {formatDay(item.firstReportAt.slice(0, 10))}
      </p>
      <ul className="flex flex-wrap gap-2">
        {item.reasons.map((r) => (
          <li key={r.reason} className="rounded-full border border-estadio/20 bg-white px-3 py-1 text-sm text-estadio">
            {REPORT_REASON_LABEL[r.reason]} · {r.count}
          </li>
        ))}
      </ul>
      {item.notes.length > 0 && (
        <ul className="flex flex-col gap-1 border-l-4 border-linha pl-3 text-sm text-tinta">
          {item.notes.map((n, i) => (
            <li key={i}>“{n}”</li>
          ))}
        </ul>
      )}
      <Link href={`/app/comunidade/${item.postId}`} className="w-fit text-sm font-semibold text-estadio underline underline-offset-4">
        Abrir a publicação
      </Link>

      <div className="mt-auto flex flex-col gap-2">
        {state.error && (
          <p role="alert" className="text-sm text-erro">
            {state.error}
          </p>
        )}
        {state.confirming ? (
          <div className="flex flex-col gap-2 rounded-xl border border-erro/40 bg-white p-3">
            <p className="text-sm text-tinta">Remover? Some para todos; o autor ainda vê, com o aviso “removida pela moderação”.</p>
            <div className="flex gap-2">
              <Button type="button" variant="secundario" onClick={() => setState((s) => ({ ...s, confirming: false }))} disabled={state.busy}>
                Voltar
              </Button>
              <Button type="button" onClick={() => decide("remove")} disabled={state.busy} className="bg-erro text-white shadow-none hover:bg-erro/90">
                Remover
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => decide("keep")} disabled={state.busy}>
              Manter
            </Button>
            <Button type="button" variant="secundario" onClick={() => setState((s) => ({ ...s, confirming: true }))} disabled={state.busy}>
              Remover…
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}
