import {
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { AdapterAccountType } from "next-auth/adapters";
import { CONTENT_STATUSES, POST_KINDS, REPORT_REASONS } from "../../shared/community";
import { SPORTS, VENUE_TYPES } from "../../shared/sports";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { mode: "date" }).notNull().defaultNow();

/** Binário (fotos dos registros guardadas no Neon). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const roleEnum = pgEnum("role", ["user", "moderator", "admin"]);
export const statusEnum = pgEnum("catalog_status", ["approved", "pending", "rejected"]);
export const teamKindEnum = pgEnum("team_kind", ["club", "national"]);
export const visitKindEnum = pgEnum("visit_kind", ["visit", "match"]);
/** Esportes (shared/sports.ts). Registros e partidas antigos são futebol. */
export const sportEnum = pgEnum("sport", SPORTS);
export const venueTypeEnum = pgEnum("venue_type", VENUE_TYPES);

// ── Auth.js (formato exigido pelo @auth/drizzle-adapter) ─────────────────────

export const users = pgTable("users", {
  id: id(),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  image: text("image"),
  // Campos do Passaporte
  passwordHash: text("password_hash"),
  bio: text("bio"),
  favoriteTeamId: text("favorite_team_id").references((): AnyPgColumn => teams.id, { onDelete: "set null" }),
  /** Cidade onde mora: base do cálculo de km viajados (ida e volta até cada estádio). */
  homeCity: text("home_city"),
  homeLat: doublePrecision("home_lat"),
  homeLng: doublePrecision("home_lng"),
  nationality: text("nationality"),
  state: text("state"),
  language: text("language").notNull().default("pt"),
  isPrivate: boolean("is_private").notNull().default(false),
  role: roleEnum("role").notNull().default("user"),
  premiumUntil: timestamp("premium_until", { mode: "date" }),
  /** Sessões web (JWT) iniciadas antes deste instante são recusadas (troca de senha, Google assumindo a conta). */
  sessionsValidAfter: timestamp("sessions_valid_after", { mode: "date" }),
  createdAt: createdAt(),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<AdapterAccountType>().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/** Recuperação de senha: guardamos só o hash do token enviado por e-mail. */
export const passwordResetTokens = pgTable("password_reset_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
  usedAt: timestamp("used_at", { mode: "date" }),
  createdAt: createdAt(),
});

/** Sessões do app mobile: token opaco (Bearer); guardamos só o hash. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: timestamp("expires", { mode: "date" }).notNull(),
    lastUsedAt: timestamp("last_used_at", { mode: "date" }),
    revokedAt: timestamp("revoked_at", { mode: "date" }),
    createdAt: createdAt(),
  },
  (t) => [index("api_tokens_user_idx").on(t.userId)],
);

/** Janela fixa de tentativas (ex.: login por IP/e-mail). */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { mode: "date" }).notNull().defaultNow(),
});

// ── Catálogo ─────────────────────────────────────────────────────────────────

/** Países do catálogo (sincronizados do Wikidata). */
export const countries = pgTable("countries", {
  /** ISO 3166-1 alfa-3 */
  iso3: text("iso3").primaryKey(),
  iso2: text("iso2"),
  namePt: text("name_pt").notNull(),
  wikidataId: text("wikidata_id"),
  stadiumCount: integer("stadium_count").notNull().default(0),
  lastSyncedAt: timestamp("last_synced_at", { mode: "date" }),
  syncError: text("sync_error"),
});

export const stadiums = pgTable(
  "stadiums",
  {
    id: id(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    state: text("state"),
    /** ISO 3166-1 alfa-3, igual aos ids do world-map.svg */
    country: text("country").notNull(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    capacity: integer("capacity"),
    /** Capacidade incerta na fonte (vários valores sem data): exibir "a confirmar". */
    capacityNeedsReview: boolean("capacity_needs_review").notNull().default(false),
    /** Correção manual (moderação); a sincronização nunca sobrescreve. */
    capacityOverride: integer("capacity_override"),
    address: text("address"),
    /** Ex.: "openstreetmap" — exige atribuição na tela. */
    addressSource: text("address_source"),
    openedOn: date("opened_on", { mode: "date" }),
    clubs: text("clubs").array(),
    /** Esportes jogados no local (filtro da busca do registro). */
    sports: sportEnum("sports").array().notNull().default(sql`'{futebol}'::sport[]`),
    venueType: venueTypeEnum("venue_type").notNull().default("estadio"),
    website: text("website"),
    photoUrl: text("photo_url"),
    photoAuthor: text("photo_author"),
    photoLicense: text("photo_license"),
    photoLicenseUrl: text("photo_license_url"),
    photoPageUrl: text("photo_page_url"),
    /** Origem da foto: null = P18 do Wikidata; "wikipedia" (imagem do artigo) | "moderacao" (sugestão aprovada, suggestions.ts). */
    photoSource: text("photo_source"),
    /** Última busca de foto fora do P18 (photos.ts), para não repetir todo dia. */
    photoCheckedAt: timestamp("photo_checked_at", { mode: "date" }),
    wikidataId: text("wikidata_id").unique(),
    source: text("source"),
    sourceUpdatedAt: date("source_updated_at", { mode: "date" }),
    status: statusEnum("status").notNull().default("pending"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("stadiums_country_idx").on(t.country, t.capacity),
    index("stadiums_name_idx").on(t.name),
  ],
);

export const teams = pgTable(
  "teams",
  {
    id: id(),
    name: text("name").notNull(),
    country: text("country").notNull(),
    sport: sportEnum("sport").notNull().default("futebol"),
    kind: teamKindEnum("kind").notNull().default("club"),
    shortName: text("short_name"),
    crestUrl: text("crest_url"),
    /** Nome do estádio informado pelo provedor (liga partidas ao catálogo). */
    venueName: text("venue_name"),
    /** Id do time na API-Football (2ª fonte de resultados), guardado na primeira busca. */
    apiFootballId: text("api_football_id"),
    /** Origem: "football-data" (importado) ou null (criado por usuário no preenchimento manual). */
    provider: text("provider"),
    providerId: text("provider_id"),
    /** Ginásio/estádio do mandante no catálogo (jogos de vôlei não trazem o local). */
    homeStadiumId: text("home_stadium_id").references((): AnyPgColumn => stadiums.id, { onDelete: "set null" }),
    specialBadge: text("special_badge"),
    status: statusEnum("status").notNull().default("pending"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("teams_name_idx").on(t.name), uniqueIndex("teams_provider_idx").on(t.provider, t.providerId)],
);

/** Competições importadas (football-data.org: BSA, PL, CL…; API-Sports: bkb-26, vlb-25…). */
export const competitions = pgTable("competitions", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  sport: sportEnum("sport").notNull().default("futebol"),
  provider: text("provider").notNull().default("football-data"),
  country: text("country"),
  emblemUrl: text("emblem_url"),
  lastSyncedAt: timestamp("last_synced_at", { mode: "date" }),
  syncError: text("sync_error"),
});

// ── 1ª divisão por país (mapa do país) ──────────────────────────────────────

/** Liga principal de futebol masculino de cada país (fonte: football-data, Wikidata "nível 1" ou moderação). */
export const countryLeagues = pgTable("country_leagues", {
  country: text("country")
    .primaryKey()
    .references(() => countries.iso3, { onDelete: "cascade" }),
  leagueQid: text("league_qid"),
  name: text("name"),
  /** "football-data" | "wikidata-nivel1" | "wikidata-estadios" | "api-football-2024" | "moderacao" */
  source: text("source"),
  /** Código da competição na football-data (BSA, PL…), quando a liga vem de lá. */
  competitionCode: text("competition_code"),
  /** "auto" (sincronizada) | "confirmada" (revisada pela moderação) | "sem-liga" */
  status: text("status").notNull().default("sem-liga"),
  clubCount: integer("club_count").notNull().default(0),
  /** Última lista publicada (clubes com lastSeenAt igual a esta data são os atuais). */
  publishedAt: timestamp("published_at", { mode: "date" }),
  lastSyncedAt: timestamp("last_synced_at", { mode: "date" }),
  /** Motivo de não publicar (ex.: quantidade de clubes fora do esperado) ou erro da fonte. */
  syncError: text("sync_error"),
  /** Última busca dos escudos que faltam na API-Football (crests.ts). */
  crestsCheckedAt: timestamp("crests_checked_at", { mode: "date" }),
});

/** Clubes da 1ª divisão. "Atual" = visto na última publicação da liga ou incluído pela moderação. */
export const leagueClubs = pgTable(
  "league_clubs",
  {
    id: id(),
    country: text("country")
      .notNull()
      .references(() => countries.iso3, { onDelete: "cascade" }),
    /** Item do clube no Wikidata, ou "fd:<id>" para times da football-data. */
    clubKey: text("club_key").notNull(),
    teamId: text("team_id").references(() => teams.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    shortName: text("short_name"),
    crestUrl: text("crest_url"),
    crestAuthor: text("crest_author"),
    crestLicense: text("crest_license"),
    crestPageUrl: text("crest_page_url"),
    stadiumId: text("stadium_id").references(() => stadiums.id, { onDelete: "set null" }),
    firstSeenAt: timestamp("first_seen_at", { mode: "date" }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { mode: "date" }),
    /** Correção da moderação: "incluir" | "excluir". A sincronização nunca muda este campo. */
    override: text("override"),
    /** Estádio escolhido pela moderação: a sincronização não troca. */
    stadiumLocked: boolean("stadium_locked").notNull().default(false),
  },
  (t) => [uniqueIndex("league_clubs_key_idx").on(t.country, t.clubKey), index("league_clubs_stadium_idx").on(t.stadiumId)],
);

// ── Sugestões para o catálogo (Firecrawl, categoria do Commons) ────────────

/**
 * Valor proposto para um campo do catálogo, com a fonte. Nada vai para o app sem a moderação aprovar.
 * Imagem sem licença livre conferida (licensed = false) não pode ser aprovada.
 */
export const catalogSuggestions = pgTable(
  "catalog_suggestions",
  {
    id: id(),
    /** "stadium" (stadiums.id) | "club" (league_clubs.id) */
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull(),
    /** "photo" | "crest" | "capacity" | "openedOn" | "address" | "website" */
    field: text("field").notNull(),
    /** URL da imagem, número ou texto. */
    value: text("value").notNull(),
    author: text("author"),
    license: text("license"),
    licenseUrl: text("license_url"),
    /** Licença livre conferida (Commons, Flickr CC). Imagem sem isso fica só como referência. */
    licensed: boolean("licensed").notNull().default(false),
    /** Página onde o valor foi encontrado. */
    sourceUrl: text("source_url"),
    /** "commons-categoria" | "firecrawl" */
    origin: text("origin").notNull(),
    /** "pendente" | "aprovada" | "rejeitada" */
    status: text("status").notNull().default("pendente"),
    decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { mode: "date" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("catalog_suggestions_value_idx").on(t.targetKind, t.targetId, t.field, t.value),
    index("catalog_suggestions_status_idx").on(t.status, t.createdAt),
  ],
);

/** Cópia das imagens aprovadas de sites de terceiros (escudos), para não depender do site de origem. */
export const catalogImages = pgTable("catalog_images", {
  id: id(),
  data: bytea("data").notNull(),
  mime: text("mime").notNull(),
  sourceUrl: text("source_url").notNull(),
  createdAt: createdAt(),
});

/** Partidas importadas (só leitura): base da tela "Encontre a partida". */
export const matches = pgTable(
  "matches",
  {
    id: id(),
    provider: text("provider").notNull().default("football-data"),
    providerId: text("provider_id").notNull(),
    sport: sportEnum("sport").notNull().default("futebol"),
    competitionCode: text("competition_code")
      .notNull()
      .references(() => competitions.code, { onDelete: "cascade" }),
    utcDate: timestamp("utc_date", { mode: "date" }).notNull(),
    status: text("status").notNull(),
    homeTeamId: text("home_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    awayTeamId: text("away_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    /** Estádio do nosso catálogo, quando foi possível ligar pelo nome do estádio ou pelos clubes. */
    stadiumId: text("stadium_id").references(() => stadiums.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("matches_provider_idx").on(t.provider, t.providerId),
    index("matches_date_idx").on(t.utcDate),
    index("matches_stadium_idx").on(t.stadiumId, t.utcDate),
  ],
);

// ── Visitas e partidas ───────────────────────────────────────────────────────

export const visits = pgTable(
  "visits",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stadiumId: text("stadium_id")
      .notNull()
      .references(() => stadiums.id, { onDelete: "restrict" }),
    kind: visitKindEnum("kind").notNull(),
    sport: sportEnum("sport").notNull().default("futebol"),
    /** Opcional: "pode registrar sem data" */
    date: date("date", { mode: "date" }),
    /** Partida escolhida em "Encontre a partida" (null = preenchimento manual ou visita). */
    matchId: text("match_id").references(() => matches.id, { onDelete: "set null" }),
    homeTeamId: text("home_team_id").references(() => teams.id, { onDelete: "set null" }),
    awayTeamId: text("away_team_id").references(() => teams.id, { onDelete: "set null" }),
    /** Resultado oficial (90 min + prorrogação). Null enquanto o jogo não termina (resultStatus "pending"). */
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    /** Palpite do torcedor, informado quando o carimbo é criado antes do fim do jogo. */
    predictedHomeScore: integer("predicted_home_score"),
    predictedAwayScore: integer("predicted_away_score"),
    /** Partida: "pending" (aguardando o resultado) ou "final". Null em visita. */
    resultStatus: text("result_status"),
    /** De onde veio o resultado: "football-data", "api-football" ou "manual". */
    resultSource: text("result_source"),
    /** Início do jogo; o término previsto (início + 2 h) libera a busca do resultado. */
    kickoffAt: timestamp("kickoff_at", { mode: "date" }),
    /** Jogo na API-Football (carimbos do preenchimento manual). */
    externalFixtureId: text("external_fixture_id"),
    /** Última busca do resultado (evita repetir a cada abertura). */
    resultCheckedAt: timestamp("result_checked_at", { mode: "date" }),
    /** Nome da competição (vem da partida ou do preenchimento manual). */
    competition: text("competition"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("visits_user_idx").on(t.userId, t.date), index("visits_pending_idx").on(t.resultStatus, t.kickoffAt)],
);

export const visitPhotos = pgTable(
  "visit_photos",
  {
    id: id(),
    visitId: text("visit_id")
      .notNull()
      .references(() => visits.id, { onDelete: "cascade" }),
    /** WebP ~1600 px e miniatura ~400 px, gerados no servidor (sharp). */
    data: bytea("data").notNull(),
    thumb: bytea("thumb").notNull(),
    mime: text("mime").notNull().default("image/webp"),
    bytes: integer("bytes").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("visit_photos_position_idx").on(t.visitId, t.position)],
);

// ── Moderação ────────────────────────────────────────────────────────────────

export const moderationLog = pgTable("moderation_log", {
  id: id(),
  kind: text("kind").notNull(),
  targetId: text("target_id").notNull(),
  action: text("action").notNull(),
  actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
  data: jsonb("data"),
  createdAt: createdAt(),
});

// ── Comunidade ───────────────────────────────────────────────────────────────

export const postKindEnum = pgEnum("post_kind", POST_KINDS);
export const contentStatusEnum = pgEnum("content_status", CONTENT_STATUSES);
export const reportReasonEnum = pgEnum("report_reason", REPORT_REASONS);

/** Publicação da comunidade (dica, pergunta, momento, aviso), opcionalmente ligada a um local. */
export const posts = pgTable(
  "posts",
  {
    id: id(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: postKindEnum("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    sport: sportEnum("sport"),
    stadiumId: text("stadium_id").references(() => stadiums.id, { onDelete: "set null" }),
    /** Carimbo de origem ("Compartilhar na comunidade"). */
    visitId: text("visit_id").references(() => visits.id, { onDelete: "set null" }),
    status: contentStatusEnum("status").notNull().default("visible"),
    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    /** Denúncias não resolvidas. */
    reportCount: integer("report_count").notNull().default(0),
    createdAt: createdAt(),
    editedAt: timestamp("edited_at", { mode: "date" }),
    lastActivityAt: timestamp("last_activity_at", { mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("posts_feed_idx").on(t.status, t.createdAt.desc(), t.id),
    index("posts_stadium_idx").on(t.stadiumId, t.createdAt),
    index("posts_author_idx").on(t.authorId, t.createdAt),
  ],
);

export const postPhotos = pgTable(
  "post_photos",
  {
    id: id(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    /** WebP ~1600 px e miniatura ~400 px (mesmo processamento das fotos dos carimbos). */
    data: bytea("data").notNull(),
    thumb: bytea("thumb").notNull(),
    mime: text("mime").notNull().default("image/webp"),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("post_photos_position_idx").on(t.postId, t.position)],
);

export const postComments = pgTable(
  "post_comments",
  {
    id: id(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    status: contentStatusEnum("status").notNull().default("visible"),
    reportCount: integer("report_count").notNull().default(0),
    createdAt: createdAt(),
    editedAt: timestamp("edited_at", { mode: "date" }),
  },
  (t) => [index("post_comments_post_idx").on(t.postId, t.createdAt)],
);

export const postLikes = pgTable(
  "post_likes",
  {
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

/** Quem segue quem na Comunidade (seguir é livre; perfil privado continua escondendo o passaporte). */
export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.followerId, t.followeeId] }),
    index("follows_followee_idx").on(t.followeeId),
    check("follows_not_self", sql`${t.followerId} <> ${t.followeeId}`),
  ],
);

/** Denúncia de publicação ou comentário (uma por pessoa e conteúdo). */
export const contentReports = pgTable(
  "content_reports",
  {
    id: id(),
    targetKind: text("target_kind", { enum: ["post", "comment"] }).notNull(),
    targetId: text("target_id").notNull(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: reportReasonEnum("reason").notNull(),
    note: text("note"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { mode: "date" }),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolution: text("resolution", { enum: ["kept", "removed"] }),
  },
  (t) => [
    uniqueIndex("content_reports_unique_idx").on(t.targetKind, t.targetId, t.reporterId),
    index("content_reports_open_idx").on(t.resolvedAt, t.createdAt),
  ],
);
