import "server-only";
import { and, count, countDistinct, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import type { CountryMap, FirstDivisionPin, LeagueClubRef, LeagueProgress, VisitedSummary } from "@shared/api-types";
import { db } from "@/db";
import { countries, countryLeagues, leagueClubs, stadiums, visits } from "@/db/schema";
import { projectCountry } from "./country-geo";
import { commonsThumb } from "./rules";
import { leagueProgressFor } from "../achievements";

/** Mapa do país: contorno, pinos da 1ª divisão (com miniatura) e os demais estádios (pontos). */
export async function countryMapData(iso3: string): Promise<CountryMap | null> {
  const [country] = await db
    .select({ iso3: countries.iso3, name: countries.namePt })
    .from(countries)
    .where(eq(countries.iso3, iso3));
  if (!country) return null;

  const [venues, [league]] = await Promise.all([
    db
      .select({
        id: stadiums.id,
        name: stadiums.name,
        city: stadiums.city,
        lat: stadiums.lat,
        lng: stadiums.lng,
        capacity: sql<number | null>`coalesce(${stadiums.capacityOverride}, ${stadiums.capacity})`,
        openedOn: stadiums.openedOn,
        photoUrl: stadiums.photoUrl,
        photoAuthor: stadiums.photoAuthor,
        photoLicense: stadiums.photoLicense,
        photoLicenseUrl: stadiums.photoLicenseUrl,
        photoPageUrl: stadiums.photoPageUrl,
      })
      .from(stadiums)
      .where(
        and(
          eq(stadiums.country, iso3),
          eq(stadiums.status, "approved"),
          sql`'futebol' = any(${stadiums.sports})`,
          isNotNull(stadiums.lat),
          isNotNull(stadiums.lng),
        ),
      ),
    db.select().from(countryLeagues).where(eq(countryLeagues.country, iso3)),
  ]);

  const projection = projectCountry(
    iso3,
    venues.map((v) => [v.lng!, v.lat!]),
  );
  if (!projection) return null;

  const published = league?.publishedAt && league.status !== "sem-liga" ? league : null;
  const clubs = published
    ? await db
        .select({ name: leagueClubs.name, shortName: leagueClubs.shortName, crestUrl: leagueClubs.crestUrl, stadiumId: leagueClubs.stadiumId })
        .from(leagueClubs)
        .where(
          and(
            eq(leagueClubs.country, iso3),
            or(eq(leagueClubs.lastSeenAt, published.publishedAt!), eq(leagueClubs.override, "incluir")),
            sql`${leagueClubs.override} is distinct from 'excluir'`,
          ),
        )
        .orderBy(leagueClubs.name)
    : [];

  const byId = new Map(venues.map((v) => [v.id, v]));
  const pins = new Map<string, FirstDivisionPin>();
  const clubsWithoutPin: LeagueClubRef[] = [];
  for (const c of clubs) {
    const ref: LeagueClubRef = { name: c.name, shortName: c.shortName, crestUrl: c.crestUrl };
    const v = c.stadiumId ? byId.get(c.stadiumId) : undefined;
    const point = v ? projection.project(v.lng!, v.lat!) : null;
    if (!v || !point) {
      clubsWithoutPin.push(ref);
      continue;
    }
    const pin = pins.get(v.id);
    if (pin) {
      pin.clubs.push(ref);
      continue;
    }
    pins.set(v.id, {
      stadium: {
        id: v.id,
        name: v.name,
        city: v.city || null,
        capacity: v.capacity,
        openedYear: v.openedOn ? v.openedOn.getUTCFullYear() : null,
        thumbUrl: commonsThumb(v.photoUrl, 250),
        photo:
          v.photoUrl && v.photoLicense && v.photoPageUrl
            ? {
                url: commonsThumb(v.photoUrl, 960)!,
                author: v.photoAuthor,
                license: v.photoLicense,
                licenseUrl: v.photoLicenseUrl,
                pageUrl: v.photoPageUrl,
              }
            : null,
      },
      ...point,
      clubs: [ref],
    });
  }

  const others: CountryMap["others"] = [];
  for (const v of venues) {
    if (pins.has(v.id)) continue;
    const point = projection.project(v.lng!, v.lat!);
    if (point) others.push({ id: v.id, name: v.name, ...point });
  }

  return {
    country,
    viewBox: projection.viewBox,
    outline: projection.outline,
    neighbors: projection.neighbors,
    league: published
      ? {
          name: published.name ?? "",
          source: published.source ?? "",
          updatedAt: published.publishedAt!.toISOString(),
          clubCount: clubs.length,
        }
      : null,
    firstDivision: [...pins.values()].sort((a, b) => a.stadium.name.localeCompare(b.stadium.name, "pt-BR")),
    clubsWithoutPin,
    others,
  };
}

/**
 * Países e estádios em que o usuário tem carimbo: pinta o mapa-múndi e marca os pinos do mapa do país.
 * Um carimbo num país conta como visita ao país, qualquer que seja o esporte.
 */
export async function visitedSummary(userId: string): Promise<VisitedSummary> {
  const [byCountry, ids] = await Promise.all([
    db
      .select({ iso3: stadiums.country, stamps: count(), stadiums: countDistinct(visits.stadiumId) })
      .from(visits)
      .innerJoin(stadiums, eq(stadiums.id, visits.stadiumId))
      .where(eq(visits.userId, userId))
      .groupBy(stadiums.country),
    db.selectDistinct({ id: visits.stadiumId }).from(visits).where(eq(visits.userId, userId)),
  ]);
  return {
    countries: byCountry.map((c) => ({ iso3: c.iso3, stamps: Number(c.stamps), stadiums: Number(c.stadiums) })),
    stadiumIds: ids.map((r) => r.id),
  };
}

/** Dia do primeiro carimbo em cada estádio (sem data, vale o dia do registro). */
export async function firstStampDays(userId: string) {
  const rows = await db
    .select({ id: visits.stadiumId, day: sql<string>`min(coalesce(${visits.date}, ${visits.createdAt}::date))::text` })
    .from(visits)
    .where(eq(visits.userId, userId))
    .groupBy(visits.stadiumId);
  return new Map(rows.map((r) => [r.id, r.day]));
}

/**
 * Progresso do usuário na 1ª divisão de cada país com liga publicada: estádios (com pino no mapa) dos clubes
 * atuais e quantos ele já carimbou. Mesmo filtro de clubes e estádios de countryMapData.
 */
export async function leagueProgress(userId: string, firstDays?: Map<string, string>): Promise<LeagueProgress[]> {
  const [rows, days] = await Promise.all([
    db
      .select({ country: countryLeagues.country, countryName: countries.namePt, league: countryLeagues.name, stadiumId: leagueClubs.stadiumId })
      .from(leagueClubs)
      .innerJoin(countryLeagues, eq(countryLeagues.country, leagueClubs.country))
      .innerJoin(countries, eq(countries.iso3, leagueClubs.country))
      .innerJoin(stadiums, eq(stadiums.id, leagueClubs.stadiumId))
      .where(
        and(
          isNotNull(countryLeagues.publishedAt),
          ne(countryLeagues.status, "sem-liga"),
          or(eq(leagueClubs.lastSeenAt, countryLeagues.publishedAt), eq(leagueClubs.override, "incluir")),
          sql`${leagueClubs.override} is distinct from 'excluir'`,
          eq(stadiums.status, "approved"),
          eq(stadiums.country, leagueClubs.country),
          sql`'futebol' = any(${stadiums.sports})`,
          isNotNull(stadiums.lat),
          isNotNull(stadiums.lng),
        ),
      ),
    firstDays ?? firstStampDays(userId),
  ]);
  const byCountry = new Map<string, { countryName: string; league: string; ids: string[] }>();
  for (const r of rows) {
    const e = byCountry.get(r.country) ?? { countryName: r.countryName, league: r.league ?? "", ids: [] };
    e.ids.push(r.stadiumId!);
    byCountry.set(r.country, e);
  }
  return [...byCountry].map(([country, e]) => ({ country, countryName: e.countryName, league: e.league, ...leagueProgressFor(e.ids, days) }));
}

/** Nomes em português de países (ISO3), na ordem recebida. */
export async function countryNames(iso3s: string[]) {
  if (iso3s.length === 0) return [];
  const rows = await db.select({ iso3: countries.iso3, name: countries.namePt }).from(countries).where(inArray(countries.iso3, iso3s));
  const byIso = new Map(rows.map((r) => [r.iso3, r.name]));
  return iso3s.map((c) => byIso.get(c) ?? c);
}
