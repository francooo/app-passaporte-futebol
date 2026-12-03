import Link from "next/link";
import type { ContentStatus, PostAuthor, PostKind } from "@shared/api-types";
import { POST_KIND_INFO } from "@shared/community";
import { timeAgo } from "@shared/relative-time";
import { KitIcon } from "@/components/ui/kit-icon";
import { cn } from "@/lib/cn";

/** Foto do autor (Google) ou ícone padrão; leva ao perfil público. */
export function AuthorAvatar({ author, size = "md" }: { author: PostAuthor; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "size-20" : size === "sm" ? "size-8" : "size-10";
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full border-2 border-estadio bg-partida", box)} aria-hidden>
      {author.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- avatar externo do Google
        <img src={author.image} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <KitIcon name="profile" size={size === "lg" ? 40 : size === "sm" ? 18 : 22} />
      )}
    </span>
  );
}

export const authorName = (author: PostAuthor) => author.name?.trim() || "Torcedor";

/** Selo do tipo da publicação (Dica, Pergunta, Momento, Aviso). */
export function KindBadge({ kind, className }: { kind: PostKind; className?: string }) {
  const info = POST_KIND_INFO[kind];
  return (
    <span className={cn("rotulo-display inline-flex items-center gap-1.5 rounded-full bg-partida px-3 py-1 text-xs text-estadio", className)}>
      <KitIcon name={info.icon} size={16} />
      {info.label}
    </span>
  );
}

/** "Fulano · há 3 h · editada", com link para o perfil público. */
export function PostByline({ author, createdAt, editedAt, linkAuthor = true }: { author: PostAuthor; createdAt: string; editedAt: string | null; linkAuthor?: boolean }) {
  const name = authorName(author);
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-suave">
      <AuthorAvatar author={author} size="sm" />
      {linkAuthor ? (
        <Link href={`/app/comunidade/pessoa/${author.id}`} className="truncate font-semibold text-estadio hover:underline">
          {name}
        </Link>
      ) : (
        <span className="truncate font-semibold text-estadio">{name}</span>
      )}
      <span aria-hidden>·</span>
      <time dateTime={createdAt} suppressHydrationWarning className="shrink-0">
        {timeAgo(createdAt)}
      </time>
      {editedAt && <span className="shrink-0">· editada</span>}
    </span>
  );
}

/** Aviso para o autor (e a moderação) quando a publicação não está visível para todos. */
export function StatusNotice({ status, what = "publicação" }: { status: ContentStatus; what?: "publicação" | "comentário" }) {
  if (status === "visible") return null;
  return (
    <p className="flex items-start gap-2 rounded-xl border border-erro/30 bg-white p-3 text-sm text-tinta" role="status">
      <KitIcon name="flag" size={20} />
      {status === "hidden"
        ? `Esta ${what} recebeu denúncias e está em análise: só você e a moderação veem.`
        : `Esta ${what} foi removida pela moderação: só você vê.`}
    </p>
  );
}

/** Chip de filtro (link) no padrão do Passaporte. */
export function FilterChip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border px-4 font-display text-lg",
        active ? "border-ingresso bg-ingresso font-semibold text-estadio" : "border-estadio/30 bg-white text-estadio hover:bg-partida/50",
      )}
    >
      {children}
    </Link>
  );
}
