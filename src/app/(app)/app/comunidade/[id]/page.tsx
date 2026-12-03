import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { PostDetail } from "@shared/api-types";
import { SPORT_INFO } from "@shared/sports";
import { Comments } from "@/components/community/comments";
import { KindBadge, PostByline, StatusNotice } from "@/components/community/community-bits";
import { LikeButton } from "@/components/community/like-button";
import { OwnerActions } from "@/components/community/owner-actions";
import { PhotoGallery } from "@/components/community/photo-gallery";
import { ReportButton } from "@/components/community/report-button";
import { KitIcon } from "@/components/ui/kit-icon";
import { getPost } from "@/lib/community/posts";
import { getCurrentUser } from "@/lib/dal";
import { AppError } from "@/lib/errors";

export const metadata: Metadata = { title: "Publicação" };

export default function PublicacaoPage({ params, searchParams }: PageProps<"/app/comunidade/[id]">) {
  return (
    <Suspense fallback={<p className="text-suave">Carregando publicação…</p>}>
      <Publicacao params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Publicacao({ params, searchParams }: PageProps<"/app/comunidade/[id]">) {
  const [user, { id }, query] = await Promise.all([getCurrentUser(), params, searchParams]);
  let post: PostDetail;
  try {
    post = await getPost(user, id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
  const visible = post.status === "visible";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 lg:gap-6">
      <Link href="/app/comunidade" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-estadio">
        <KitIcon name="back" size={22} /> Comunidade
      </Link>

      {query.fotos === "falhou" && (
        <p role="status" className="rounded-xl border border-erro/40 bg-white p-3 text-erro">
          Publicado, mas alguma foto não foi enviada. Abra “Editar” para tentar de novo.
        </p>
      )}

      <article className="flex flex-col gap-4 rounded-2xl border border-linha bg-white p-5 sm:p-6">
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
        <h1 className="titulo-display text-4xl leading-tight text-estadio lg:text-5xl">{post.title}</h1>
        <PostByline author={post.author} createdAt={post.createdAt} editedAt={post.editedAt} />
        <StatusNotice status={post.status} />
        {post.stadium && (
          <Link
            href={`/app/estadios/${post.stadium.id}`}
            className="flex w-fit items-center gap-2 rounded-full bg-partida px-3 py-2 font-display text-lg font-semibold text-estadio hover:bg-partida/70"
          >
            <KitIcon name="location-pin" size={20} />
            {post.stadium.name}
            {post.stadium.city ? <span className="font-normal text-suave">· {post.stadium.city}</span> : null}
          </Link>
        )}
        {post.body && <div className="whitespace-pre-line break-words text-lg leading-relaxed text-tinta">{post.body}</div>}
        <PhotoGallery photos={post.photos} title={post.title} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-4">
          <LikeButton postId={post.id} initialLiked={post.likedByMe} initialCount={post.likeCount} disabled={!visible} size="lg" />
          {post.mine ? <OwnerActions postId={post.id} canEdit={post.status !== "removed"} /> : <ReportButton targetKind="post" targetId={post.id} />}
        </div>
      </article>

      <Comments postId={post.id} initial={post.comments} canComment={visible} />
    </div>
  );
}
