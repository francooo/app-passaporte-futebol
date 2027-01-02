import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { POST_KIND_INFO, POST_KINDS } from "@shared/community";
import { SPORT_INFO, SPORTS } from "@shared/sports";
import { FilterChip } from "@/components/community/community-bits";
import { FeedList } from "@/components/community/feed-list";
import { ButtonLink } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { getStadium } from "@/lib/catalog/queries";
import { parseFeedParams } from "@/lib/community/params";
import { listPosts } from "@/lib/community/posts";
import { getCurrentUser } from "@/lib/dal";

export const metadata: Metadata = { title: "Comunidade" };

export default function ComunidadePage({ searchParams }: PageProps<"/app/comunidade">) {
  return (
    <div className="flex flex-col gap-5 lg:gap-8">
      <Suspense fallback={<FeedSkeleton />}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function FeedSkeleton() {
  return (
    <>
      <div className="h-24 animate-pulse rounded-2xl bg-white/60" />
      <div className="h-64 animate-pulse rounded-2xl bg-white/60" />
      <div className="h-64 animate-pulse rounded-2xl bg-white/60" />
    </>
  );
}

async function Feed({ searchParams }: Pick<PageProps<"/app/comunidade">, "searchParams">) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const filters = parseFeedParams(params);
  // O perfil público mostra as publicações de uma pessoa; aqui o feed não filtra por autor
  filters.authorId = null;
  const [page, stadium] = await Promise.all([listPosts(user, filters), filters.stadiumId ? getStadium(filters.stadiumId) : null]);

  const current: Record<string, string | null> = {
    aba: filters.following ? "seguindo" : null,
    tipo: filters.kind ?? null,
    esporte: filters.sport ?? null,
    local: filters.stadiumId ?? null,
    ordem: filters.order === "hot" ? "em-alta" : null,
  };
  const hrefWith = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...current, ...changes })) if (value) next.set(key, value);
    return `/app/comunidade${next.size ? `?${next}` : ""}`;
  };
  const query = new URLSearchParams(Object.entries(current).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  const filtered = Boolean(filters.kind || filters.sport || filters.stadiumId);

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="titulo-display text-5xl text-estadio lg:text-7xl">Comunidade</h1>
          <p className="mt-1 font-display text-xl tracking-wide text-tinta lg:text-2xl">Dicas, perguntas e momentos de quem vive o esporte.</p>
        </div>
        <ButtonLink
          href={`/app/comunidade/nova${stadium ? `?local=${stadium.id}` : ""}`}
          icon={<KitIcon name="plus" size={24} />}
          className="shrink-0"
        >
          Publicar
        </ButtonLink>
      </div>

      {stadium && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-linha bg-white p-4">
          <p className="flex items-center gap-2 font-display text-xl text-estadio">
            <KitIcon name="location-pin" size={22} />
            Sobre o local: <Link href={`/app/estadios/${stadium.id}`} className="font-semibold underline underline-offset-4">{stadium.name}</Link>
          </p>
          <Link href={hrefWith({ local: null })} className="min-h-11 content-center text-sm font-semibold text-estadio underline underline-offset-4">
            Ver todos os locais
          </Link>
        </div>
      )}

      <div className="flex flex-col gap-3">
        <nav aria-label="Publicações de quem" className="flex gap-2 border-b border-linha pb-3">
          <FilterChip href={hrefWith({ aba: null })} active={!filters.following}>
            Todos
          </FilterChip>
          <FilterChip href={hrefWith({ aba: "seguindo" })} active={Boolean(filters.following)}>
            <KitIcon name="heart" size={20} />
            Seguindo
          </FilterChip>
        </nav>
        <nav aria-label="Ordem" className="flex gap-2">
          <FilterChip href={hrefWith({ ordem: null })} active={filters.order !== "hot"}>
            Recentes
          </FilterChip>
          <FilterChip href={hrefWith({ ordem: "em-alta" })} active={filters.order === "hot"}>
            Em alta
          </FilterChip>
        </nav>
        <nav aria-label="Tipo de publicação" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <FilterChip href={hrefWith({ tipo: null })} active={!filters.kind}>
            Tudo
          </FilterChip>
          {POST_KINDS.map((k) => (
            <FilterChip key={k} href={hrefWith({ tipo: k })} active={filters.kind === k}>
              <KitIcon name={POST_KIND_INFO[k].icon} size={20} />
              {POST_KIND_INFO[k].plural}
            </FilterChip>
          ))}
        </nav>
        <nav aria-label="Esporte" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          <FilterChip href={hrefWith({ esporte: null })} active={!filters.sport}>
            Todos os esportes
          </FilterChip>
          {SPORTS.map((s) => (
            <FilterChip key={s} href={hrefWith({ esporte: s })} active={filters.sport === s}>
              <KitIcon name={SPORT_INFO[s].icon} size={20} />
              {SPORT_INFO[s].label}
            </FilterChip>
          ))}
        </nav>
      </div>

      {page.items.length ? (
        <FeedList key={query} initial={page} query={query} showStadium={!stadium} />
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-estadio/30 bg-white/60 p-8 text-center">
          <KitIcon name="community" size={56} />
          <h2 className="titulo-display text-3xl text-estadio">
            {filters.following && !filtered ? "Ninguém por aqui ainda" : filtered ? "Nada por aqui ainda" : "A comunidade está começando"}
          </h2>
          <p className="max-w-md text-suave">
            {filters.following && !filtered
              ? "As publicações de quem você segue aparecem aqui. Abra o perfil de alguém na comunidade e toque em Seguir."
              : stadium
              ? `Ninguém publicou sobre ${stadium.name} ainda. Que tal ser a primeira pessoa?`
              : filtered
                ? "Nenhuma publicação com esses filtros. Tente outro tipo ou esporte."
                : "Compartilhe uma dica de acesso, pergunte algo ou mostre um momento do seu passaporte."}
          </p>
          <ButtonLink href={`/app/comunidade/nova${stadium ? `?local=${stadium.id}` : ""}`} icon={<KitIcon name="plus" size={24} />}>
            Publicar
          </ButtonLink>
        </div>
      )}
    </>
  );
}
