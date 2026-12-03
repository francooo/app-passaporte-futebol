/**
 * Comunidade: tipos de publicação, motivos de denúncia e limites (web, API e app).
 * Imports relativos: usado também pelo schema do banco e pelos testes (vitest não resolve @shared).
 */

export const POST_KINDS = ["dica", "pergunta", "momento", "aviso"] as const;
export type PostKind = (typeof POST_KINDS)[number];

/** visible: todos veem · hidden: 3 denúncias, aguardando moderação · removed: removida pela moderação. */
export const CONTENT_STATUSES = ["visible", "hidden", "removed"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const REPORT_REASONS = ["spam", "ofensivo", "falso", "pessoal", "outro"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export type PostKindIcon = "lightbulb" | "question" | "camera-ai" | "megaphone";

export const POST_KIND_INFO: Record<PostKind, { label: string; plural: string; icon: PostKindIcon; hint: string; titleExample: string }> = {
  dica: {
    label: "Dica",
    plural: "Dicas",
    icon: "lightbulb",
    hint: "Como chegar, onde comer, qual setor vale mais a pena…",
    titleExample: "Ex.: Melhor acesso ao Beira-Rio em dia de jogo",
  },
  pergunta: {
    label: "Pergunta",
    plural: "Perguntas",
    icon: "question",
    hint: "Pergunte para quem já foi.",
    titleExample: "Ex.: Dá para ir de metrô até o Maracanã?",
  },
  momento: {
    label: "Momento",
    plural: "Momentos",
    icon: "camera-ai",
    hint: "Fotos e histórias do jogo ou da visita.",
    titleExample: "Ex.: Minha primeira vez na Arena",
  },
  aviso: {
    label: "Aviso",
    plural: "Avisos",
    icon: "megaphone",
    hint: "Obras, mudanças de portão, ingressos…",
    titleExample: "Ex.: Portão 7 fechado para reforma",
  },
};

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  spam: "Spam ou propaganda",
  ofensivo: "Ofensivo ou discurso de ódio",
  falso: "Informação falsa",
  pessoal: "Expõe dados ou fotos de alguém",
  outro: "Outro motivo",
};

export const POST_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  bodyMax: 4000,
  commentMax: 1000,
  reportNoteMax: 300,
  maxPhotos: 6,
  /** Feed e comentários por página. */
  pageSize: 20,
  commentPageSize: 50,
} as const;

/** Denúncias (não resolvidas, de pessoas diferentes) que escondem o conteúdo até a moderação revisar. */
export const AUTO_HIDE_AT = 3;

export type ShareVisit = {
  kind: "visit" | "match";
  stadiumName: string;
  home: string | null;
  away: string | null;
  homeScore: number | null;
  awayScore: number | null;
};

/** Título sugerido ao compartilhar um carimbo: "Grêmio 2 × 1 Internacional · Arena do Grêmio" ou "Visita ao Beira-Rio". */
export function shareTitle(v: ShareVisit, maxLength = 120): string {
  let title: string;
  if (v.kind === "match" && v.home && v.away) {
    const score = v.homeScore != null && v.awayScore != null ? ` ${v.homeScore} × ${v.awayScore} ` : " × ";
    title = `${v.home}${score}${v.away} · ${v.stadiumName}`;
  } else {
    title = `Visita ao ${v.stadiumName}`;
  }
  return title.length > maxLength ? `${title.slice(0, maxLength - 1).trimEnd()}…` : title;
}
