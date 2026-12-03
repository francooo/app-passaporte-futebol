import { describe, expect, it } from "vitest";
import { commentSchema, postEditSchema, postSchema, reportSchema } from "../../../shared/schemas";
import { timeAgo } from "../../../shared/relative-time";
import { canSee, decodeCursor, encodeCursor, excerpt, hotScore, shareTitle, shouldAutoHide } from "./rules";

describe("canSee", () => {
  const stranger = { isAuthor: false, isModerator: false };
  it("publicação visível aparece para todos", () => {
    expect(canSee("visible", stranger)).toBe(true);
  });
  it("oculta ou removida só para o autor e a moderação", () => {
    expect(canSee("hidden", stranger)).toBe(false);
    expect(canSee("removed", stranger)).toBe(false);
    expect(canSee("hidden", { isAuthor: true, isModerator: false })).toBe(true);
    expect(canSee("removed", { isAuthor: false, isModerator: true })).toBe(true);
  });
});

describe("shouldAutoHide", () => {
  it("esconde na 3ª denúncia aberta", () => {
    expect(shouldAutoHide("visible", 2)).toBe(false);
    expect(shouldAutoHide("visible", 3)).toBe(true);
  });
  it("não mexe no que já foi oculto ou removido", () => {
    expect(shouldAutoHide("hidden", 5)).toBe(false);
    expect(shouldAutoHide("removed", 5)).toBe(false);
  });
});

describe("cursor do feed", () => {
  it("Recentes: ida e volta", () => {
    const createdAt = new Date("2026-12-03T12:00:00.000Z");
    const raw = encodeCursor({ kind: "recent", createdAt, id: "4b1c-uuid" });
    expect(decodeCursor(raw, "recent")).toEqual({ kind: "recent", createdAt, id: "4b1c-uuid" });
  });
  it("Em alta: offset", () => {
    expect(decodeCursor(encodeCursor({ kind: "hot", offset: 40 }), "hot")).toEqual({ kind: "hot", offset: 40 });
  });
  it("cursor inválido ou de outra ordem volta para o começo", () => {
    expect(decodeCursor("lixo", "recent")).toBeNull();
    expect(decodeCursor("h.20", "recent")).toBeNull();
    expect(decodeCursor("r.1.abc", "hot")).toBeNull();
    expect(decodeCursor("r.1.abc'; drop", "recent")).toBeNull();
    expect(decodeCursor(null, "recent")).toBeNull();
  });
});

describe("hotScore e excerpt", () => {
  it("comentário vale o dobro", () => {
    expect(hotScore(3, 2)).toBe(7);
  });
  it("corta no fim da palavra", () => {
    expect(excerpt("curto")).toBe("curto");
    expect(excerpt(null)).toBeNull();
    const text = "palavra ".repeat(60);
    const cut = excerpt(text, 50)!;
    expect(cut.endsWith("palavra…")).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(51);
  });
});

describe("shareTitle", () => {
  it("partida com placar", () => {
    expect(
      shareTitle({ kind: "match", stadiumName: "Arena do Grêmio", home: "Grêmio", away: "Internacional", homeScore: 2, awayScore: 1 }),
    ).toBe("Grêmio 2 × 1 Internacional · Arena do Grêmio");
  });
  it("partida sem resultado e visita", () => {
    expect(shareTitle({ kind: "match", stadiumName: "Maracanã", home: "Flamengo", away: "Vasco", homeScore: null, awayScore: null })).toBe(
      "Flamengo × Vasco · Maracanã",
    );
    expect(shareTitle({ kind: "visit", stadiumName: "Beira-Rio", home: null, away: null, homeScore: null, awayScore: null })).toBe(
      "Visita ao Beira-Rio",
    );
  });
  it("respeita o limite do título", () => {
    const t = shareTitle({ kind: "visit", stadiumName: "x".repeat(200), home: null, away: null, homeScore: null, awayScore: null });
    expect(t.length).toBe(120);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-03T15:00:00Z");
  it("formatos relativos", () => {
    expect(timeAgo("2026-12-03T14:59:30Z", now)).toBe("agora");
    expect(timeAgo("2026-12-03T14:55:00Z", now)).toBe("há 5 min");
    expect(timeAgo("2026-12-03T12:00:00Z", now)).toBe("há 3 h");
    expect(timeAgo("2026-12-02T12:00:00Z", now)).toBe("ontem");
    expect(timeAgo("2026-11-29T12:00:00Z", now)).toBe("há 4 dias");
  });
  it("depois de uma semana, a data", () => {
    expect(timeAgo("2026-11-12T12:00:00Z", now)).toBe("12 nov");
    expect(timeAgo("2025-11-12T12:00:00Z", now)).toBe("12 nov 2025");
  });
});

describe("schemas da comunidade", () => {
  it("publicação exige tipo e título", () => {
    expect(postSchema.safeParse({ kind: "dica", title: "Acesso pelo portão 3" }).success).toBe(true);
    expect(postSchema.safeParse({ kind: "dica", title: "oi" }).success).toBe(false);
    expect(postSchema.safeParse({ kind: "spam", title: "Acesso pelo portão 3" }).success).toBe(false);
  });
  it("texto vazio vira null", () => {
    const parsed = postSchema.parse({ kind: "pergunta", title: "Tem estacionamento?", body: "   " });
    expect(parsed.body).toBeNull();
  });
  it("edição aceita campos parciais e não aceita visitId", () => {
    expect(postEditSchema.parse({ title: "Novo título" })).toEqual({ title: "Novo título" });
    expect("visitId" in postEditSchema.parse({ visitId: "x" })).toBe(false);
  });
  it("comentário e denúncia", () => {
    expect(commentSchema.safeParse({ body: "  " }).success).toBe(false);
    expect(commentSchema.safeParse({ body: "Valeu pela dica!" }).success).toBe(true);
    expect(reportSchema.safeParse({ targetKind: "post", targetId: "a", reason: "spam" }).success).toBe(true);
    expect(reportSchema.safeParse({ targetKind: "user", targetId: "a", reason: "spam" }).success).toBe(false);
  });
});
