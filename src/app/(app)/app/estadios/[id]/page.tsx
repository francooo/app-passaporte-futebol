import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Capacity, PhotoCreditLine, place } from "@/components/catalog/stadium-bits";
import { PostCard } from "@/components/community/post-card";
import { ButtonLink } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { Ticket } from "@/components/ui/ticket";
import { getStadium, nextMatchAt } from "@/lib/catalog/queries";
import { latestForStadium } from "@/lib/community/posts";
import { getCurrentUser } from "@/lib/dal";
import { UpcomingMatches } from "@/components/visits/upcoming-matches";
import { SPORT_INFO } from "@shared/sports";

export const metadata: Metadata = { title: "Estádio" };

export default function EstadioPage({ params }: PageProps<"/app/estadios/[id]">) {
  return (
    <Suspense fallback={<p className="text-suave">Carregando estádio…</p>}>
      <EstadioContent params={params} />
    </Suspense>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-dashed border-linha py-3 last:border-0">
      <dt className="rotulo-display text-xs text-suave">{label}</dt>
      <dd className="text-tinta">{children}</dd>
    </div>
  );
}

async function EstadioContent({ params }: Pick<PageProps<"/app/estadios/[id]">, "params">) {
  const { id } = await params;
  const s = await getStadium(id);
  const upcoming = s ? await nextMatchAt(s.id) : [];
  if (!s) notFound();

  const mapsUrl = s.lat != null && s.lng != null ? `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}` : null;

  return (
    <article className="flex flex-col gap-5 lg:gap-8">
      <Link href={`/app/estadios?pais=${s.country}`} className="inline-flex items-center gap-1 text-sm font-semibold text-estadio">
        <KitIcon name="back" size={18} /> Estádios: {s.countryName}
      </Link>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-8">
        <figure className="lg:col-span-7">
          <Ticket className="-mx-5 rounded-none px-5 md:mx-0 md:rounded-ticket" innerClassName="p-2">
            <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-partida">
              {s.photo ? (
                <Image
                  src={s.photo.url}
                  alt={`Foto do ${s.name}`}
                  fill
                  sizes="(min-width: 1024px) 700px, 100vw"
                  className="object-cover"
                  priority
                  unoptimized
                />
              ) : (
                <div className="grid h-full place-items-center">
                  <KitIcon name="stadium" size={96} />
                </div>
              )}
            </div>
          </Ticket>
          {s.photo && (
            <figcaption>
              <PhotoCreditLine photo={s.photo} className="mt-2" />
            </figcaption>
          )}
        </figure>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <div>
            <h1 className="titulo-display text-4xl text-estadio lg:text-5xl">{s.name}</h1>
            <p className="mt-2 flex items-center gap-1 text-suave">
              <KitIcon name="location-pin" size={18} /> {place(s)} · {s.countryName}
            </p>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-linha bg-papel px-5 py-4">
            <span className="rotulo-display text-sm text-estadio">Capacidade</span>
            <Capacity value={s.capacity} needsReview={s.capacityNeedsReview} size="lg" />
          </div>

          <dl className="rounded-2xl border border-linha bg-white px-5 py-1">
            {s.address && (
              <Info label="Endereço">
                {s.address}
                {s.addressSource === "openstreetmap" && (
                  <span className="mt-1 block text-xs text-suave">
                    ©{" "}
                    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline">
                      OpenStreetMap
                    </a>
                  </span>
                )}
              </Info>
            )}
            {s.sports.length > 0 && (
              <Info label={s.sports.length > 1 ? "Esportes" : "Esporte"}>
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {s.sports.map((sp) => (
                    <span key={sp} className="inline-flex items-center gap-1">
                      <KitIcon name={SPORT_INFO[sp].icon} size={18} /> {SPORT_INFO[sp].label}
                    </span>
                  ))}
                </span>
              </Info>
            )}
            {s.openedYear && <Info label="Inauguração">{s.openedYear}</Info>}
            {s.clubs.length > 0 && <Info label={s.clubs.length > 1 ? "Clubes mandantes" : "Clube mandante"}>{s.clubs.join(", ")}</Info>}
            {s.website && (
              <Info label="Site oficial">
                <a href={s.website} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-estadio underline">
                  {s.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
              </Info>
            )}
          </dl>

          {upcoming.length > 0 && (
            <div className="rounded-2xl border border-linha bg-white px-5 py-3">
              <UpcomingMatches matches={upcoming} />
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={`/app/registrar?estadio=${s.id}`} className="flex-1" icon={<KitIcon name="camera-ai" size={26} />}>
              Registrar visita
            </ButtonLink>
            {mapsUrl && (
              <ButtonLink href={mapsUrl} variant="secundario" className="flex-1" target="_blank" rel="noopener noreferrer">
                Abrir no mapa
              </ButtonLink>
            )}
          </div>

          {s.wikidataUrl && (
            <p className="text-xs text-suave">
              Fonte dos dados:{" "}
              <a href={s.wikidataUrl} target="_blank" rel="noopener noreferrer" className="underline">
                Wikidata
              </a>
              {s.capacityNeedsReview && " · a fonte traz valores diferentes para a capacidade"}
            </p>
          )}
        </div>
      </div>

      <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-white/60" />}>
        <StadiumCommunity stadiumId={s.id} name={s.name} />
      </Suspense>
    </article>
  );
}

/** O que a comunidade publicou sobre o local (3 mais recentes) e atalhos para ver tudo ou publicar. */
async function StadiumCommunity({ stadiumId, name }: { stadiumId: string; name: string }) {
  const user = await getCurrentUser();
  const page = await latestForStadium(user, stadiumId, 3);
  return (
    <section aria-labelledby="comunidade-local" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="comunidade-local" className="titulo-display text-3xl text-estadio lg:text-4xl">
            Comunidade
          </h2>
          <p className="text-suave">Dicas, perguntas e momentos sobre {name}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {page.items.length > 0 && (
            <ButtonLink href={`/app/comunidade?local=${stadiumId}`} variant="secundario" className="min-h-11 text-lg">
              Ver todas
            </ButtonLink>
          )}
          <ButtonLink href={`/app/comunidade/nova?local=${stadiumId}`} className="min-h-11 text-lg" icon={<KitIcon name="plus" size={22} />}>
            Publicar sobre este local
          </ButtonLink>
        </div>
      </div>
      {page.items.length ? (
        <ul className="grid gap-4 lg:grid-cols-3">
          {page.items.map((post) => (
            <li key={post.id}>
              <PostCard post={post} showStadium={false} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-estadio/30 bg-white/60 p-5 text-suave">
          Ninguém publicou sobre este local ainda. Conte como chegar, onde sentar ou mostre seu momento.
        </p>
      )}
    </section>
  );
}
