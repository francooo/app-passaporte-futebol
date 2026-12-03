"use client";

import { useId, useState, type FormEvent } from "react";
import type { CommentPage, PostComment } from "@shared/api-types";
import { POST_LIMITS } from "@shared/community";
import { Button } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { api } from "@/lib/client-api";
import { PostByline, StatusNotice } from "./community-bits";
import { ReportButton } from "./report-button";

/** Comentários (um nível): lista, "carregar mais", comentar, excluir o próprio e denunciar os outros. */
export function Comments({ postId, initial, canComment }: { postId: string; initial: CommentPage; canComment: boolean }) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [total, setTotal] = useState(initial.total);
  const [body, setBody] = useState("");
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const fieldId = useId();

  async function send(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) {
      setState({ busy: false, error: "Escreva o comentário." });
      return;
    }
    setState({ busy: true, error: null });
    try {
      const comment = await api<PostComment>(`/api/community/posts/${postId}/comments`, { method: "POST", json: { body: text } });
      // Com mais páginas por carregar, o novo comentário aparece quando a lista chegar ao fim
      if (!cursor) setItems((list) => [...list, comment]);
      setTotal((n) => n + 1);
      setBody("");
      setState({ busy: false, error: null });
    } catch (error) {
      setState({ busy: false, error: (error as Error).message });
    }
  }

  async function more() {
    if (!cursor) return;
    try {
      const page = await api<CommentPage>(`/api/community/posts/${postId}/comments?cursor=${encodeURIComponent(cursor)}`);
      setItems((list) => [...list, ...page.items.filter((c) => !list.some((x) => x.id === c.id))]);
      setCursor(page.nextCursor);
    } catch (error) {
      setState({ busy: false, error: (error as Error).message });
    }
  }

  async function remove(comment: PostComment) {
    if (!window.confirm("Excluir este comentário?")) return;
    try {
      await api(`/api/community/comments/${comment.id}`, { method: "DELETE" });
      setItems((list) => list.filter((c) => c.id !== comment.id));
      if (comment.status === "visible") setTotal((n) => Math.max(0, n - 1));
    } catch (error) {
      setState({ busy: false, error: (error as Error).message });
    }
  }

  return (
    <section aria-labelledby="comentarios-titulo" className="flex flex-col gap-4">
      <h2 id="comentarios-titulo" className="titulo-display text-3xl text-estadio">
        Comentários <span className="text-2xl text-suave">({total})</span>
      </h2>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {items.map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-2xl border border-linha bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <PostByline author={c.author} createdAt={c.createdAt} editedAt={c.editedAt} />
                {c.mine ? (
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    aria-label="Excluir comentário"
                    className="grid min-h-11 min-w-11 place-items-center rounded-full hover:bg-partida/50"
                  >
                    <KitIcon name="trash" size={20} />
                  </button>
                ) : (
                  <ReportButton targetKind="comment" targetId={c.id} compact />
                )}
              </div>
              {c.status !== "visible" && <StatusNotice status={c.status} what="comentário" />}
              <p className="whitespace-pre-line break-words text-tinta">{c.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-suave">Ninguém comentou ainda.</p>
      )}

      {cursor && (
        <Button type="button" variant="texto" onClick={more} className="self-start">
          Ver mais comentários
        </Button>
      )}

      {canComment ? (
        <form onSubmit={send} className="flex flex-col gap-2">
          <label htmlFor={fieldId} className="font-display text-xl font-semibold text-estadio">
            Seu comentário
          </label>
          <textarea
            id={fieldId}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={POST_LIMITS.commentMax}
            rows={3}
            placeholder="Responda, agradeça ou complemente a dica…"
            className="rounded-xl border border-linha bg-white p-3 text-tinta outline-none placeholder:text-suave focus:border-estadio focus:ring-2 focus:ring-estadio/30"
          />
          <div aria-live="polite">{state.error && <p className="text-sm text-erro">{state.error}</p>}</div>
          <Button type="submit" disabled={state.busy} className="self-end" icon={<KitIcon name="send" size={22} />}>
            {state.busy ? "Enviando…" : "Comentar"}
          </Button>
        </form>
      ) : (
        <p className="rounded-xl bg-white/70 p-3 text-sm text-suave">Comentários fechados enquanto a publicação está em análise.</p>
      )}
    </section>
  );
}
