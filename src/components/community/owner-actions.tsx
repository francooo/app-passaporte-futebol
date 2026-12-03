"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { KitIcon } from "@/components/ui/kit-icon";
import { api } from "@/lib/client-api";

/** Editar e excluir (só o autor). Excluir apaga de vez: fotos, comentários e curtidas. */
export function OwnerActions({ postId, canEdit }: { postId: string; canEdit: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });

  async function remove() {
    if (!window.confirm("Excluir esta publicação? As fotos e os comentários somem junto. Não dá para desfazer.")) return;
    setState({ busy: true, error: null });
    try {
      await api(`/api/community/posts/${postId}`, { method: "DELETE" });
      router.replace("/app/comunidade");
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: (e as Error).message });
    }
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      {canEdit && (
        <Link
          href={`/app/comunidade/${postId}/editar`}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-estadio/30 bg-white px-4 font-semibold text-estadio hover:bg-partida/50"
        >
          Editar
        </Link>
      )}
      <button
        type="button"
        onClick={remove}
        disabled={state.busy}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-erro/30 bg-white px-4 font-semibold text-erro hover:bg-erro/5 disabled:opacity-60"
      >
        <KitIcon name="trash" size={18} />
        {state.busy ? "Excluindo…" : "Excluir"}
      </button>
      {state.error && (
        <span role="alert" className="text-sm text-erro">
          {state.error}
        </span>
      )}
    </span>
  );
}
