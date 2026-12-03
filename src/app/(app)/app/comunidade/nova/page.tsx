import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostForm, type FormStadium } from "@/components/community/post-form";
import { KitIcon } from "@/components/ui/kit-icon";
import { getStadium } from "@/lib/catalog/queries";
import { shareTitle } from "@/lib/community/rules";
import { getCurrentUser } from "@/lib/dal";
import { getVisit } from "@/lib/visits";

export const metadata: Metadata = { title: "Nova publicação" };

export default function NovaPublicacaoPage({ searchParams }: PageProps<"/app/comunidade/nova">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <Link href="/app/comunidade" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-estadio">
        <KitIcon name="back" size={22} /> Comunidade
      </Link>
      <h1 className="titulo-display text-4xl text-estadio lg:text-6xl">Nova publicação</h1>
      <Suspense fallback={<div className="h-128 animate-pulse rounded-2xl bg-white/60" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Form({ searchParams }: Pick<PageProps<"/app/comunidade/nova">, "searchParams">) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const visitId = one(params.carimbo);
  const stadiumId = one(params.local);

  // "Compartilhar na comunidade" a partir de um carimbo do próprio usuário
  const visit = visitId ? await getVisit(user.id, visitId) : null;
  if (visit) {
    const stadium: FormStadium | null = visit.stadium.pending
      ? null
      : { ...visit.stadium, sports: [visit.sport] };
    return (
      <PostForm
        mode="create"
        initial={{
          kind: "momento",
          title: shareTitle({
            kind: visit.kind,
            stadiumName: visit.stadium.name,
            home: visit.home?.name ?? null,
            away: visit.away?.name ?? null,
            homeScore: visit.homeScore,
            awayScore: visit.awayScore,
          }),
          // A anotação do carimbo é particular: não vai para o texto público
          body: "",
          sport: visit.sport,
          stadium,
        }}
        visit={{ id: visit.id, photos: visit.photos }}
      />
    );
  }

  const s = stadiumId ? await getStadium(stadiumId) : null;
  return (
    <PostForm
      mode="create"
      initial={{
        kind: "dica",
        title: "",
        body: "",
        sport: s && s.sports.length === 1 ? s.sports[0] : null,
        stadium: s ? { id: s.id, name: s.name, city: s.city, state: s.state, country: s.country, thumbUrl: s.thumbUrl, sports: s.sports } : null,
      }}
    />
  );
}
