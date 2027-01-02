import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { PublicProfile } from "@shared/api-types";
import { SPORT_INFO } from "@shared/sports";
import { AuthorAvatar } from "@/components/community/community-bits";
import { FeedList } from "@/components/community/feed-list";
import { FollowButton } from "@/components/community/follow-button";
import { KitIcon } from "@/components/ui/kit-icon";
import { AchievementGrid } from "@/components/visits/achievements";
import { TeamCrest } from "@/components/visits/team-crest";
import { listPosts } from "@/lib/community/posts";
import { publicProfile } from "@/lib/community/profile";
import { getCurrentUser } from "@/lib/dal";
import { AppError } from "@/lib/errors";

export const metadata: Metadata = { title: "Perfil na comunidade" };

const since = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });

export default function PessoaPage({ params }: PageProps<"/app/comunidade/pessoa/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white/60" />}>
      <Pessoa params={params} />
    </Suspense>
  );
}

async function Pessoa({ params }: Pick<PageProps<"/app/comunidade/pessoa/[id]">, "params">) {
  const [user, { id }] = await Promise.all([getCurrentUser(), params]);
  let profile: PublicProfile;
  try {
    profile = await publicProfile(user, id);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  }
  const page = await listPosts(user, { authorId: id });
  const name = profile.name?.trim() || "Torcedor";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 lg:gap-6">
      <Link href="/app/comunidade" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-estadio">
        <KitIcon name="back" size={22} /> Comunidade
      </Link>

      <section className="papel flex flex-col gap-4 rounded-2xl border border-linha p-5 sm:flex-row sm:items-center sm:p-6">
        <AuthorAvatar author={profile} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="titulo-display truncate text-4xl text-estadio lg:text-5xl">{name}</h1>
          <p className="text-suave">
            Na comunidade desde {since.format(new Date(profile.memberSince))} · {profile.postCount}{" "}
            {profile.postCount === 1 ? "publicação" : "publicações"}
          </p>
          {profile.bio && <p className="mt-2 whitespace-pre-line text-tinta">{profile.bio}</p>}
          <div className="mt-3">
            <FollowButton
              userId={profile.id}
              me={profile.me}
              initial={{ followers: profile.followers, following: profile.following, viewerFollows: profile.viewerFollows }}
            />
          </div>
        </div>
        {profile.me && (
          <Link href="/app/perfil" className="min-h-11 content-center self-start text-sm font-semibold text-estadio underline underline-offset-4">
            {profile.isPrivate ? "Perfil privado · mudar" : "Privacidade"}
          </Link>
        )}
      </section>

      {profile.passport ? (
        <section aria-labelledby="passaporte-resumo" className="flex flex-col gap-3 rounded-2xl border border-linha bg-white p-5">
          <h2 id="passaporte-resumo" className="titulo-display text-2xl text-estadio">
            Passaporte
          </h2>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: profile.passport.countries === 1 ? "país" : "países", value: profile.passport.countries },
              { label: profile.passport.stadiums === 1 ? "local" : "locais", value: profile.passport.stadiums },
              { label: profile.passport.stamps === 1 ? "carimbo" : "carimbos", value: profile.passport.stamps },
            ].map((item) => (
              <div key={item.label} className="flex flex-col-reverse rounded-xl bg-partida/50 p-3">
                <dt className="font-display text-lg text-estadio">{item.label}</dt>
                <dd className="titulo-display text-4xl text-estadio">{item.value}</dd>
              </div>
            ))}
          </dl>
          {profile.passport.bySport.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {profile.passport.bySport.map((s) => (
                <li key={s.sport} className="inline-flex items-center gap-2 rounded-full border border-estadio/20 px-3 py-1 text-sm text-estadio">
                  <KitIcon name={SPORT_INFO[s.sport].icon} size={18} /> {SPORT_INFO[s.sport].label}: {s.stamps}
                </li>
              ))}
            </ul>
          )}
          {profile.passport.favoriteTeam && (
            <p className="flex items-center gap-2 text-tinta">
              <TeamCrest team={profile.passport.favoriteTeam} size={28} /> Time do coração: <strong>{profile.passport.favoriteTeam.name}</strong>
            </p>
          )}
          {profile.passport.achievements.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="font-display text-lg font-semibold text-estadio">Conquistas ({profile.passport.achievements.length})</h3>
              <AchievementGrid items={profile.passport.achievements} showLocked={false} />
            </div>
          )}
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-2xl border border-linha bg-white p-4 text-suave">
          <KitIcon name="lock" size={22} /> Perfil privado: o passaporte de {name} não aparece aqui.
        </p>
      )}

      <section aria-labelledby="publicacoes" className="flex flex-col gap-4">
        <h2 id="publicacoes" className="titulo-display text-3xl text-estadio">
          Publicações
        </h2>
        {page.items.length ? (
          <FeedList initial={page} query={`autor=${encodeURIComponent(id)}`} />
        ) : (
          <p className="text-suave">{profile.me ? "Você ainda não publicou na comunidade." : `${name} ainda não publicou na comunidade.`}</p>
        )}
      </section>
    </div>
  );
}
