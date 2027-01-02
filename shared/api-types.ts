import type { FieldErrors } from "./schemas";
import type { ContentStatus, PostKind, ReportReason } from "./community";
import type { Sport, VenueType } from "./sports";

export type { Sport, VenueType } from "./sports";

/** Contrato da API mobile (src/app/api/mobile/*). */

export type ApiUser = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  premium: boolean;
  /** "moderator"/"admin" veem a moderação de locais e times. */
  role: "user" | "moderator" | "admin";
};

export type AuthResponse = { token: string; user: ApiUser };

export type MessageResponse = { message: string };

export type ApiError = {
  error: "validation" | "unauthorized" | "not_found" | "too_large" | "conflict" | "rate_limited" | "server";
  message: string;
  fields?: FieldErrors;
};

// ── Catálogo de estádios (src/app/api/catalog/*) ─────────────────────────────

export type CatalogCountry = { iso3: string; iso2: string | null; name: string; stadiumCount: number };

export type StadiumSummary = {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  country: string;
  capacity: number | null;
  /** Capacidade incerta na fonte: exibir "a confirmar". */
  capacityNeedsReview: boolean;
  /** Miniatura de 330 px (largura padrão do Wikimedia Commons). */
  thumbUrl: string | null;
  /** Esportes jogados no local e tipo (estádio, arena, ginásio). */
  sports: Sport[];
  venueType: VenueType;
  /** Local cadastrado por usuário, ainda em moderação (só o autor vê). */
  pending?: boolean;
  /**
   * Partidas agendadas no estádio (estádio do mandante), por data. Busca e lista do país: o próximo jogo
   * em 30 dias; estádios perto: até 3 em 14 dias. Ausente nas demais rotas.
   */
  upcoming?: UpcomingMatch[];
};

export type StadiumPage = { items: StadiumSummary[]; nextPage: number | null; total: number };

export type PhotoCredit = {
  url: string;
  author: string | null;
  license: string;
  licenseUrl: string | null;
  /** Página do arquivo no Wikimedia Commons. */
  pageUrl: string;
};

export type StadiumDetail = StadiumSummary & {
  countryName: string;
  lat: number | null;
  lng: number | null;
  address: string | null;
  /** "openstreetmap" exige a atribuição "© OpenStreetMap" junto ao endereço. */
  addressSource: string | null;
  openedYear: number | null;
  clubs: string[];
  website: string | null;
  photo: PhotoCredit | null;
  wikidataUrl: string | null;
};

// ── Registros, partidas e estatísticas ───────────────────────────────────────

export type TeamRef = { id: string | null; name: string; crestUrl: string | null };

export type VisitPhoto = { id: string; thumbUrl: string; url: string };

export type VisitSummary = {
  id: string;
  kind: "visit" | "match";
  sport: Sport;
  /** "AAAA-MM-DD" ou null (registro sem data). */
  date: string | null;
  stadium: {
    id: string;
    name: string;
    city: string | null;
    state: string | null;
    country: string;
    thumbUrl: string | null;
    /** Local cadastrado pelo usuário e ainda não aprovado (sem página pública). */
    pending?: boolean;
  };
  home: TeamRef | null;
  away: TeamRef | null;
  /** Resultado oficial; null enquanto o jogo não termina. */
  homeScore: number | null;
  awayScore: number | null;
  competition: string | null;
  /** Palpite do torcedor (carimbo criado antes do fim do jogo). */
  prediction: { home: number; away: number } | null;
  /** Situação do resultado (só partidas). */
  result: VisitResultState | null;
  /** Palpite × resultado: placar exato, vencedor/empate, ou errou. */
  predictionOutcome: "exact" | "winner" | "miss" | null;
};

export type VisitResultState = {
  status: "pending" | "final";
  source: "football-data" | "api-football" | "api-basketball" | "api-volleyball" | "espn" | "manual" | null;
  /** Início + 2 h (ISO); antes disso a tela mostra "resultado por volta de…". */
  expectedEndAt: string | null;
  /** Pendente e sem busca automática possível (ou ela desistiu): pedir o resultado à mão. */
  needsManual: boolean;
};

export type VisitDetail = VisitSummary & {
  note: string | null;
  matchId: string | null;
  photos: VisitPhoto[];
};

export type VisitList = {
  items: VisitSummary[];
  /** Totais de todo o histórico (independem dos filtros). */
  totals: { stamps: number; stadiums: number };
  /** Anos e competições com registros, para montar os filtros. */
  years: number[];
  competitions: string[];
  /** Esportes com registros (o filtro de esporte só aparece com mais de um). */
  sports: Sport[];
};

export type MatchResult = {
  id: string;
  sport: Sport;
  competition: { code: string; name: string };
  /** ISO (UTC). */
  utcDate: string;
  home: TeamRef;
  away: TeamRef;
  homeScore: number | null;
  awayScore: number | null;
  stadiumId: string | null;
  /** Status do football-data; diferente de FINISHED = ainda não terminou (hoje/ao vivo). */
  status?: string;
};

export type CompetitionOption = { code: string; name: string; emblemUrl: string | null; sport: Sport };

/** Partida agendada (ainda não jogada) num estádio do catálogo. */
export type UpcomingMatch = {
  id: string;
  sport: Sport;
  /** ISO (UTC); o cliente formata no fuso do aparelho. */
  utcDate: string;
  competition: { code: string; name: string };
  home: TeamRef;
  away: TeamRef;
};

export type NearbyStadium = StadiumSummary & {
  distanceKm: number;
};

export type FanStats = {
  countries: number;
  stadiums: number;
  matches: number;
  visits: number;
  /** null quando o usuário ainda não informou a cidade onde mora. */
  km: number | null;
  homeCity: string | null;
  byYear: Array<{ year: number; count: number }>;
  /** Partidas por esporte (só os esportes com partidas), da maior para a menor. */
  bySport: Array<{ sport: Sport; matches: number }>;
  team: {
    team: TeamRef;
    wins: number;
    draws: number;
    losses: number;
    /** % de vitórias (0–100) entre as partidas com placar em que o time jogou. */
    winRate: number | null;
  } | null;
  /** Times que aparecem nas partidas registradas (seletor "Desempenho do seu time"). */
  teamsSeen: TeamRef[];
  biggestStadiums: Array<{ id: string; name: string; city: string | null; capacity: number; thumbUrl: string | null }>;
  /** Palpites com resultado: total, placares exatos e vencedor/empate certo (sem contar os exatos). */
  predictions: { judged: number; exact: number; winner: number };
  /** Todas as conquistas, desbloqueadas ou não (ordem do catálogo). */
  achievements: Achievement[];
  /** 1ª divisão: país de casa e os de maior progresso. */
  leagues: LeagueProgress[];
  /** Anos com carimbo, do mais recente para o mais antigo (retrospectivas). */
  recapYears: number[];
};

export type Achievement = {
  id: string;
  title: string;
  description: string;
  /** AAAA-MM-DD do carimbo que cruzou a meta; null se ainda bloqueada. */
  unlockedAt: string | null;
  progress: { current: number; target: number };
};

export type LeagueProgress = {
  /** ISO3 */
  country: string;
  countryName: string;
  league: string;
  total: number;
  stamped: number;
  /** AAAA-MM-DD em que o último estádio que faltava foi carimbado; null se incompleta. */
  completedAt: string | null;
};

type RecapMoment = {
  day: string;
  stadium: { id: string; name: string; city: string | null };
  match: string | null;
  score: string | null;
};

export type YearRecap = {
  year: number;
  stamps: number;
  matches: number;
  visits: number;
  stadiums: number;
  countries: number;
  km: number | null;
  /** ISO3 dos países carimbados pela primeira vez no ano. */
  newCountries: string[];
  /** Carimbos por mês (jan = 0). */
  months: number[];
  bySport: FanStats["bySport"];
  team: FanStats["team"];
  mostSeenTeam: { team: TeamRef; count: number } | null;
  topStadium: { id: string; name: string; city: string | null; count: number } | null;
  biggestStadium: FanStats["biggestStadiums"][number] | null;
  first: RecapMoment;
  last: RecapMoment;
  predictions: FanStats["predictions"];
  achievements: Achievement[];
};

/** GET /api/me/recap/[ano] */
export type RecapResponse = { recap: YearRecap; imageUrl: string };

// ── Moderação (src/app/api/moderation/*) ──────────────────────────────────────

type PendingBase = {
  id: string;
  /** ISO */
  createdAt: string;
  /** Nome de quem cadastrou (null se a conta foi apagada). */
  author: string | null;
  /** Carimbos que usam o cadastro. */
  uses: number;
};

export type PendingVenue = PendingBase & {
  name: string;
  city: string;
  state: string | null;
  country: string;
  sports: Sport[];
  venueType: VenueType;
  lat: number | null;
  lng: number | null;
  /** Locais aprovados da mesma cidade com nome parecido. */
  duplicates: Array<{ id: string; name: string; city: string | null }>;
};

export type PendingTeam = PendingBase & {
  name: string;
  shortName: string | null;
  sport: Sport;
  crestUrl: string | null;
  /** Times aprovados do mesmo esporte com nome parecido. */
  duplicates: Array<{ id: string; name: string; crestUrl: string | null }>;
};

export type ModerationQueue = { venues: PendingVenue[]; teams: PendingTeam[]; reports: ReportedItem[] };

export type MeProfile = ApiUser & { homeCity: string | null; favoriteTeam: TeamRef | null; isPrivate: boolean };

// ── Comunidade (src/app/api/community/*) ─────────────────────────────────────

export type { ContentStatus, PostKind, ReportReason } from "./community";

/** Autor exibido em publicações e comentários. */
export type PostAuthor = { id: string; name: string | null; image: string | null };

export type PostPhoto = { id: string; thumbUrl: string; url: string; width: number | null; height: number | null };

export type PostSummary = {
  id: string;
  kind: PostKind;
  title: string;
  /** Até ~280 caracteres do texto (o detalhe traz o texto inteiro). */
  excerpt: string | null;
  sport: Sport | null;
  stadium: { id: string; name: string; city: string | null; country: string } | null;
  author: PostAuthor;
  /** Até 4 miniaturas; photoCount traz o total. */
  photos: PostPhoto[];
  photoCount: number;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  /** hidden/removed só chegam para o autor e para moderadores. */
  status: ContentStatus;
  /** Publicação criada a partir de um carimbo. */
  fromVisit: boolean;
  /** ISO */
  createdAt: string;
  editedAt: string | null;
  /** Quem está vendo é o autor (pode editar e excluir). */
  mine: boolean;
};

export type PostComment = {
  id: string;
  body: string;
  author: PostAuthor;
  status: ContentStatus;
  createdAt: string;
  editedAt: string | null;
  mine: boolean;
};

export type CommentPage = { items: PostComment[]; nextCursor: string | null; total: number };

export type PostDetail = PostSummary & {
  body: string | null;
  /** Todas as fotos (o resumo traz só as primeiras). */
  photos: PostPhoto[];
  /** Primeira página dos comentários (do mais antigo para o mais novo). */
  comments: CommentPage;
  /** Carimbo de origem, só para o autor (para levar mais fotos dele). */
  visitId: string | null;
};

export type PostPage = { items: PostSummary[]; nextCursor: string | null };

export type PublicProfile = {
  id: string;
  name: string | null;
  image: string | null;
  bio: string | null;
  /** ISO: "na comunidade desde". */
  memberSince: string;
  postCount: number;
  /** Perfil privado: sem resumo do passaporte. */
  isPrivate: boolean;
  passport: {
    countries: number;
    stadiums: number;
    stamps: number;
    bySport: Array<{ sport: Sport; stamps: number }>;
    favoriteTeam: TeamRef | null;
    /** Só as desbloqueadas. */
    achievements: Achievement[];
  } | null;
  me: boolean;
  /** Seguir é livre; os números aparecem mesmo em perfil privado. */
  followers: number;
  following: number;
  viewerFollows: boolean;
};

/** GET /api/community/people/[id]/followers | /following */
export type FollowPage = { items: PostAuthor[]; nextCursor: string | null };

/** Publicação ou comentário com denúncias em aberto (aba Denúncias da moderação). */
export type ReportedItem = {
  kind: "post" | "comment";
  id: string;
  /** Publicação a abrir (a própria, ou a do comentário). */
  postId: string;
  title: string;
  excerpt: string | null;
  thumbUrls: string[];
  author: PostAuthor | null;
  status: ContentStatus;
  reasons: Array<{ reason: ReportReason; count: number }>;
  notes: string[];
  reportCount: number;
  /** ISO da denúncia mais antiga em aberto. */
  firstReportAt: string;
};

// ── Mapa do país (1ª divisão) ────────────────────────────────────────────────

export type LeagueClubRef = { name: string; shortName: string | null; crestUrl: string | null };

/** Estádio de clube da 1ª divisão: pino com miniatura e zoom. */
export type FirstDivisionPin = {
  stadium: {
    id: string;
    name: string;
    city: string | null;
    capacity: number | null;
    openedYear: number | null;
    /** Miniatura 250px do Commons (null sem foto). */
    thumbUrl: string | null;
    photo: PhotoCredit | null;
  };
  /** Posição no viewBox do mapa. */
  x: number;
  y: number;
  clubs: LeagueClubRef[];
};

/** GET /api/me/visited: países (com carimbos e estádios distintos) e estádios carimbados pelo usuário. */
export type VisitedSummary = {
  countries: Array<{ iso3: string; stamps: number; stadiums: number }>;
  stadiumIds: string[];
};

export type CountryMap = {
  country: { iso3: string; name: string };
  viewBox: string;
  outline: string;
  /** Países em volta, para preencher a janela do mapa (mesmas coordenadas do viewBox, podem passar dele). */
  neighbors: string;
  league: { name: string; source: string; updatedAt: string | null; clubCount: number } | null;
  firstDivision: FirstDivisionPin[];
  /** Clubes da 1ª divisão sem estádio no catálogo (ou fora do território enquadrado). */
  clubsWithoutPin: LeagueClubRef[];
  /** Demais estádios de futebol aprovados: ponto simples, sem zoom. */
  others: Array<{ id: string; name: string; x: number; y: number }>;
};

// ── Moderação de ligas ──────────────────────────────────────────────────────

export type LeagueOverviewRow = {
  iso3: string;
  name: string;
  /** "alerta": a última sincronização falhou ou foi barrada pela trava (lista anterior mantida). */
  state: "alerta" | "sem-liga" | "auto" | "confirmada";
  league: string | null;
  source: string | null;
  clubCount: number;
  withoutStadium: number;
  syncError: string | null;
  lastSyncedAt: string | null;
};

export type LeagueClubRow = {
  id: string;
  name: string;
  crestUrl: string | null;
  wikidataUrl: string | null;
  /** Veio na última sincronização publicada. */
  inLatest: boolean;
  /** Aparece no mapa (última lista ou incluído à mão, e não excluído). */
  current: boolean;
  override: "incluir" | "excluir" | null;
  stadium: { id: string; name: string; city: string | null } | null;
  stadiumLocked: boolean;
};

export type LeagueDetail = {
  country: { iso3: string; name: string };
  league: { name: string | null; qid: string | null; source: string | null; status: string; syncError: string | null; publishedAt: string | null } | null;
  /** País com liga da football-data: a moderação não troca a liga, só corrige clubes. */
  fixedSource: boolean;
  clubs: LeagueClubRow[];
};

export type LeagueSuggestion = { qid: string; name: string; members: number };

// ── Sugestões para o catálogo (moderação) ────────────────────────────────────

export type SuggestionField = "photo" | "crest" | "capacity" | "openedOn" | "address" | "website";

export type CatalogSuggestionRow = {
  id: string;
  targetKind: "stadium" | "club";
  targetId: string;
  targetName: string;
  country: string;
  field: SuggestionField;
  value: string;
  /** Valor atual no catálogo (URL da imagem, número ou texto), para comparar. */
  current: string | null;
  author: string | null;
  license: string | null;
  /** Licença livre conferida. Imagem sem isso não pode ser aprovada. */
  licensed: boolean;
  sourceUrl: string | null;
  origin: string;
  createdAt: string;
};
