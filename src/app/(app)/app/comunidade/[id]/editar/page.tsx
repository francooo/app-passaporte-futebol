import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PostForm } from "@/components/community/post-form";
import { KitIcon } from "@/components/ui/kit-icon";
import { getStadium } from "@/lib/catalog/queries";
import { getPost } from "@/lib/community/posts";
import { getCurrentUser } from "@/lib/dal";

export const metadata: Metadata = { title: "Editar publicação" };

export default function EditarPublicacaoPage({ params }: PageProps<"/app/comunidade/[id]/editar">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <Suspense fallback={<div className="h-128 animate-pulse rounded-2xl bg-white/60" />}>
        <Form params={params} />
      </Suspense>
    </div>
  );
}

async function Form({ params }: Pick<PageProps<"/app/comunidade/[id]/editar">, "params">) {
  const [user, { id }] = await Promise.all([getCurrentUser(), params]);
  const post = await getPost(user, id).catch(() => null);
  if (!post || !post.mine || post.status === "removed") notFound();
  const s = post.stadium ? await getStadium(post.stadium.id) : null;

  return (
    <>
      <Link href={`/app/comunidade/${post.id}`} className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-estadio">
        <KitIcon name="back" size={22} /> Publicação
      </Link>
      <h1 className="titulo-display text-4xl text-estadio lg:text-6xl">Editar publicação</h1>
      <PostForm
        mode="edit"
        postId={post.id}
        initial={{
          kind: post.kind,
          title: post.title,
          body: post.body ?? "",
          sport: post.sport,
          stadium: s ? { id: s.id, name: s.name, city: s.city, state: s.state, country: s.country, thumbUrl: s.thumbUrl, sports: s.sports } : null,
        }}
        existingPhotos={post.photos}
      />
    </>
  );
}
