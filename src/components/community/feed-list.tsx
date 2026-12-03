"use client";

import { useState } from "react";
import type { PostPage } from "@shared/api-types";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client-api";
import { PostCard } from "./post-card";

/** Lista do feed com "Carregar mais" (o servidor manda a primeira página; as próximas vêm da API). */
export function FeedList({ initial, query, showStadium = true }: { initial: PostPage; query: string; showStadium?: boolean }) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });

  async function more() {
    if (!cursor) return;
    setState({ loading: true, error: null });
    try {
      const params = new URLSearchParams(query);
      params.set("cursor", cursor);
      const page = await api<PostPage>(`/api/community/posts?${params}`);
      // Evita repetir algum item que já estava na tela
      setItems((list) => [...list, ...page.items.filter((p) => !list.some((x) => x.id === p.id))]);
      setCursor(page.nextCursor);
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: (e as Error).message });
    }
  }

  return (
    <>
      <ul className="flex flex-col gap-4">
        {items.map((post) => (
          <li key={post.id}>
            <PostCard post={post} showStadium={showStadium} />
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="flex flex-col items-center gap-2">
        {state.error && <p className="text-sm text-erro">{state.error}</p>}
        {cursor && (
          <Button type="button" variant="secundario" onClick={more} disabled={state.loading} className="w-full sm:w-auto sm:min-w-64">
            {state.loading ? "Carregando…" : "Carregar mais"}
          </Button>
        )}
      </div>
    </>
  );
}
