import Link from "next/link";
import type { PostSummary } from "@shared/api-types";
import { SPORT_INFO } from "@shared/sports";
import { KitIcon } from "@/components/ui/kit-icon";
import { cn } from "@/lib/cn";
import { KindBadge, PostByline, StatusNotice } from "./community-bits";
import { LikeButton } from "./like-button";

/**
 * Cartão do feed. O título é o link da publicação e cobre o cartão inteiro (after:inset-0);
 * curtir, autor e local ficam por cima (relative z-10) e continuam clicáveis.
 */
export function PostCard({ post, showStadium = true }: { post: PostSummary; showStadium?: boolean }) {
  const extra = post.photoCount - post.photos.length;
  return (
    <article className="relative flex flex-col gap-3 rounded-2xl border border-linha bg-white p-4 transition-shadow focus-within:ring-2 focus-within:ring-estadio/30 hover:shadow-md sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <KindBadge kind={post.kind} />
        {post.sport && (
          <span className="inline-flex items-center gap-1 text-sm text-suave">
            <KitIcon name={SPORT_INFO[post.sport].icon} size={16} /> {SPORT_INFO[post.sport].label}
          </span>
        )}
        {post.fromVisit && (
          <span className="inline-flex items-center gap-1 text-sm text-suave">
            <KitIcon name="stamp-partida" size={16} /> do passaporte
          </span>
        )}
      </div>

      <h2 className="titulo-display text-2xl leading-tight text-estadio sm:text-3xl">
        <Link href={`/app/comunidade/${post.id}`} className="outline-none after:absolute after:inset-0 after:rounded-2xl">
          {post.title}
        </Link>
      </h2>

      {post.status !== "visible" && <StatusNotice status={post.status} />}
      {post.excerpt && <p className="line-clamp-3 whitespace-pre-line text-tinta">{post.excerpt}</p>}

      {post.photos.length > 0 && (
        <ul className={cn("grid gap-1.5 overflow-hidden rounded-xl", post.photos.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-4")}>
          {post.photos.map((p, i) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto da comunidade (rota própria, já em WebP) */}
              <img
                src={post.photos.length === 1 ? p.url : p.thumbUrl}
                alt=""
                loading="lazy"
                // Reserva o espaço antes de carregar (sem pulo na lista)
                width={p.width ?? 4}
                height={p.height ?? 3}
                className={cn("w-full bg-partida object-cover", post.photos.length === 1 ? "max-h-96" : "aspect-square")}
              />
              {extra > 0 && i === post.photos.length - 1 && (
                <span className="absolute inset-0 grid place-items-center bg-estadio/60 font-display text-2xl font-semibold text-marfim">+{extra}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {showStadium && post.stadium && (
        <Link
          href={`/app/estadios/${post.stadium.id}`}
          className="relative z-10 inline-flex w-fit items-center gap-1 text-sm font-semibold text-estadio underline-offset-4 hover:underline"
        >
          <KitIcon name="location-pin" size={18} />
          {post.stadium.name}
          {post.stadium.city ? ` · ${post.stadium.city}` : ""}
        </Link>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-3">
        <span className="relative z-10 min-w-0">
          <PostByline author={post.author} createdAt={post.createdAt} editedAt={post.editedAt} />
        </span>
        <span className="relative z-10 flex items-center gap-2">
          <LikeButton postId={post.id} initialLiked={post.likedByMe} initialCount={post.likeCount} disabled={post.status !== "visible"} />
          <span className="inline-flex min-h-11 items-center gap-2 px-2 font-display text-base font-semibold text-estadio" aria-label={`${post.commentCount} comentários`}>
            <KitIcon name="comment" size={20} />
            {post.commentCount}
          </span>
        </span>
      </div>
    </article>
  );
}
