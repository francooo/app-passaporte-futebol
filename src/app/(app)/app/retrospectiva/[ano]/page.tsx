import type { Metadata } from "next";
import { SPORT_INFO } from "@shared/sports";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { AchievementGrid, formatDay } from "@/components/visits/achievements";
import { RecapShare } from "@/components/visits/recap-share";
import { TeamCrest } from "@/components/visits/team-crest";
import { countryNames } from "@/lib/catalog/country-map";
import { getCurrentUser } from "@/lib/dal";
import { recapImagePath } from "@/lib/recap-share";
import { recapForUser, statsForUser } from "@/lib/visits";

export async function generateMetadata({ params }: PageProps<"/app/retrospectiva/[ano]">): Promise<Metadata> {
  const { ano } = await params;
  return { title: `Retrospectiva ${ano.slice(0, 4)}` };
}

const number = new Intl.NumberFormat("pt-BR");
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export default function RetrospectivaPage({ params }: PageProps<"/app/retrospectiva/[ano]">) {
  return (
    <Suspense fallback={<div className="h-[32rem] animate-pulse rounded-ticket bg-white/60" />}>
      <Recap params={params} />
    </Suspense>
  );
}

async function Recap({ params }: Pick<PageProps<"/app/retrospectiva/[ano]">, "params">) {
  const { ano } = await params;
  if (!/^\d{4}$/.test(ano)) notFound();
  const year = Number(ano);
  const user = await getCurrentUser();
  const [recap, stats] = await Promise.all([recapForUser(user.id, year), statsForUser(user.id)]);
  const otherYears = stats.recapYears.filter((y) => y !== year);

  if (!recap) {
    return (
      <div className="flex flex-col gap-5">
        <h1 className="titulo-display text-5xl text-estadio lg:text-7xl">Retrospectiva {year}</h1>
        <div className="papel flex flex-col items-center gap-3 rounded-2xl border border-dashed border-linha p-8 text-center">
          <KitIcon name="calendar" size={56} />
          <p className="titulo-display text-2xl text-estadio">Nenhum carimbo em {year}</p>
          <p className="max-w-md text-suave">A retrospectiva junta os estádios, países e conquistas de cada ano.</p>
          <ButtonLink href="/app/registrar" icon={<KitIcon name="camera-ai" size={26} />}>
            Adicionar carimbo
          </ButtonLink>
        </div>
        <OtherYears years={otherYears} />
      </div>
    );
  }

  const newCountries = await countryNames(recap.newCountries);
  const maxMonth = Math.max(...recap.months, 1);
  const imagePath = recapImagePath(user.id, year);

  return (
    <div className="flex flex-col gap-6 lg:gap-10">
      {/* 1. Abertura */}
      <section className="perfurado rounded-ticket bg-ingresso p-2">
        <div className="flex flex-col gap-2 rounded-2xl bg-estadio p-6 text-marfim lg:p-10">
          <p className="font-display text-lg uppercase tracking-widest text-ingresso">Retrospectiva</p>
          <h1 className="titulo-display text-6xl text-marfim lg:text-8xl">Seu {year} no estádio</h1>
          <p className="max-w-xl text-lg text-visita">
            {plural(recap.stamps, "carimbo", "carimbos")} em {plural(recap.stadiums, "lugar", "lugares")} e {plural(recap.countries, "país", "países")}.
          </p>
        </div>
      </section>

      {/* 2. Números */}
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        <Big value={recap.stamps} label={recap.stamps === 1 ? "carimbo" : "carimbos"} />
        <Big value={recap.stadiums} label={recap.stadiums === 1 ? "estádio" : "estádios"} />
        <Big value={recap.countries} label={recap.countries === 1 ? "país" : "países"} />
        {recap.km != null ? <Big value={recap.km} label="km viajados" /> : <Big value={recap.matches} label={recap.matches === 1 ? "partida" : "partidas"} />}
      </ul>

      {/* 3. Mês a mês */}
      <Block title="Mês a mês">
        <div className="flex h-44 items-end gap-1.5 border-b border-linha" role="img" aria-label={recap.months.map((n, i) => `${MONTHS[i]}: ${n}`).join(", ")}>
          {recap.months.map((n, i) => (
            <div key={MONTHS[i]} className="flex flex-1 flex-col items-center justify-end gap-1">
              {n > 0 && <span className="font-display text-sm text-tinta">{n}</span>}
              <span className="w-full max-w-10 rounded-t bg-estadio" style={{ height: `${(n / maxMonth) * 130}px` }} />
            </div>
          ))}
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {MONTHS.map((m) => (
            <span key={m} className="flex-1 text-center text-xs text-suave">
              {m}
            </span>
          ))}
        </div>
      </Block>

      {/* 4. Destaques */}
      <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
        <Moment title="Primeiro carimbo" m={recap.first} />
        {recap.stamps > 1 && <Moment title="Último carimbo" m={recap.last} />}
        {recap.topStadium && (
          <Highlight title="Casa do ano" href={`/app/estadios/${recap.topStadium.id}`}>
            <span className="block font-display text-2xl font-semibold text-estadio">{recap.topStadium.name}</span>
            <span className="text-sm text-suave">
              {[recap.topStadium.city, plural(recap.topStadium.count, "carimbo", "carimbos")].filter(Boolean).join(" · ")}
            </span>
          </Highlight>
        )}
        {recap.biggestStadium && (
          <Highlight title="Maior estádio" href={`/app/estadios/${recap.biggestStadium.id}`}>
            <span className="block font-display text-2xl font-semibold text-estadio">{recap.biggestStadium.name}</span>
            <span className="text-sm text-suave">{number.format(recap.biggestStadium.capacity)} lugares</span>
          </Highlight>
        )}
        {recap.mostSeenTeam && (
          <Highlight title="Time que você mais viu">
            <span className="flex items-center gap-3">
              <TeamCrest team={recap.mostSeenTeam.team} size={36} />
              <span className="font-display text-2xl font-semibold text-estadio">{recap.mostSeenTeam.team.name}</span>
            </span>
            <span className="text-sm text-suave">{plural(recap.mostSeenTeam.count, "partida", "partidas")}</span>
          </Highlight>
        )}
        {newCountries.length > 0 && (
          <Highlight title={newCountries.length === 1 ? "País novo no passaporte" : "Países novos no passaporte"}>
            <span className="block font-display text-2xl font-semibold text-estadio">{newCountries.join(", ")}</span>
          </Highlight>
        )}
        {recap.team && recap.team.winRate != null && (
          <Highlight title={`${recap.team.team.name} com você no estádio`}>
            <span className="block font-display text-2xl font-semibold text-estadio">{recap.team.winRate}% de vitórias</span>
            <span className="text-sm text-suave">
              {plural(recap.team.wins, "vitória", "vitórias")} · {plural(recap.team.draws, "empate", "empates")} · {plural(recap.team.losses, "derrota", "derrotas")}
            </span>
          </Highlight>
        )}
        {recap.predictions.judged > 0 && (
          <Highlight title="Palpites">
            <span className="block font-display text-2xl font-semibold text-estadio">
              {recap.predictions.exact + recap.predictions.winner} de {recap.predictions.judged} certos
            </span>
            <span className="text-sm text-suave">{plural(recap.predictions.exact, "na mosca", "na mosca")}</span>
          </Highlight>
        )}
        {recap.bySport.length > 1 && (
          <Highlight title="Esportes">
            <span className="block font-display text-xl text-estadio">
              {recap.bySport.map((b) => `${b.matches} ${SPORT_INFO[b.sport].label.toLowerCase()}`).join(" · ")}
            </span>
          </Highlight>
        )}
      </div>

      {/* 5. Conquistas do ano */}
      {recap.achievements.length > 0 && (
        <Block title={`Conquistas de ${year}`}>
          <AchievementGrid items={recap.achievements} showLocked={false} />
        </Block>
      )}

      {/* 6. Compartilhar */}
      <Block title="Compartilhe seu ano">
        <div className="flex flex-col gap-5 md:flex-row md:items-start">
          {/* Imagem gerada no servidor (next/og) */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imagePath}
            alt={`Card da retrospectiva ${year}: ${plural(recap.stamps, "carimbo", "carimbos")}, ${plural(recap.stadiums, "estádio", "estádios")}, ${plural(recap.countries, "país", "países")}`}
            width={1080}
            height={1350}
            className="w-full max-w-xs rounded-2xl border border-linha shadow-md"
          />
          <div className="flex flex-col gap-3">
            <p className="max-w-md text-tinta">
              O card mostra só os números do ano e o seu primeiro nome. Quem receber o link vê apenas a imagem.
            </p>
            <RecapShare imagePath={imagePath} year={year} />
          </div>
        </div>
      </Block>

      <OtherYears years={otherYears} />
    </div>
  );
}

function OtherYears({ years }: { years: number[] }) {
  if (years.length === 0) return null;
  return (
    <nav aria-label="Outras retrospectivas" className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-suave">Outros anos:</span>
      {years.map((y) => (
        <Link key={y} href={`/app/retrospectiva/${y}`} className="rounded-full border border-estadio/30 px-3 py-1 font-display text-lg text-estadio hover:bg-partida">
          {y}
        </Link>
      ))}
    </nav>
  );
}

function plural(n: number, one: string, many: string) {
  return `${number.format(n)} ${n === 1 ? one : many}`;
}

function Big({ value, label }: { value: number; label: string }) {
  return (
    <li className="flex flex-col rounded-2xl border border-linha bg-white/80 p-4 lg:p-6">
      <span className="titulo-display text-5xl tabular-nums text-estadio lg:text-7xl">{number.format(value)}</span>
      <span className="font-display text-lg text-tinta lg:text-2xl">{label}</span>
    </li>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-linha bg-white/80 p-4 lg:p-6">
      <h2 className="titulo-display text-3xl text-estadio lg:text-4xl">{title}</h2>
      {children}
    </section>
  );
}

function Highlight({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  const body = (
    <>
      <span className="font-display text-sm uppercase tracking-wider text-suave">{title}</span>
      {children}
    </>
  );
  return href ? (
    <Link href={href} className="flex flex-col gap-1 rounded-2xl border border-linha bg-white p-4 transition-shadow hover:shadow-md lg:p-5">
      {body}
    </Link>
  ) : (
    <div className="flex flex-col gap-1 rounded-2xl border border-linha bg-white p-4 lg:p-5">{body}</div>
  );
}

function Moment({ title, m }: { title: string; m: { day: string; stadium: { id: string; name: string; city: string | null }; match: string | null; score: string | null } }) {
  return (
    <Highlight title={`${title} · ${formatDay(m.day)}`} href={`/app/estadios/${m.stadium.id}`}>
      <span className="block font-display text-2xl font-semibold text-estadio">{m.match ?? m.stadium.name}</span>
      <span className="text-sm text-suave">
        {[m.match ? m.stadium.name : m.stadium.city, m.score].filter(Boolean).join(" · ")}
      </span>
    </Highlight>
  );
}
