"use client";

import { useState } from "react";
import { KitIcon } from "@/components/ui/kit-icon";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/cn";

/** Curtir/descurtir com resposta imediata (volta ao estado anterior se a API recusar). */
export function LikeButton({
  postId,
  initialLiked,
  initialCount,
  disabled,
  size = "md",
}: {
  postId: string;
  initialLiked: boolean;
  initialCount: number;
  disabled?: boolean;
  size?: "md" | "lg";
}) {
  const [state, setState] = useState({ liked: initialLiked, count: initialCount });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (busy || disabled) return;
    const previous = state;
    const liked = !state.liked;
    setState({ liked, count: Math.max(0, state.count + (liked ? 1 : -1)) });
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ likeCount: number; likedByMe: boolean }>(`/api/community/posts/${postId}/like`, { method: liked ? "PUT" : "DELETE" });
      setState({ liked: res.likedByMe, count: res.likeCount });
    } catch (e) {
      setState(previous);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-pressed={state.liked}
        aria-label={`${state.liked ? "Descurtir" : "Curtir"} · ${state.count} ${state.count === 1 ? "curtida" : "curtidas"}`}
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-full border px-3 font-display font-semibold text-estadio transition-colors disabled:opacity-50",
          size === "lg" ? "text-lg" : "text-base",
          state.liked ? "border-erro/40 bg-white" : "border-estadio/20 bg-white hover:bg-partida/50",
        )}
      >
        <KitIcon name={state.liked ? "heart-filled" : "heart"} size={size === "lg" ? 24 : 20} />
        {state.count}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-erro">
          {error}
        </span>
      )}
    </span>
  );
}
