import { describe, expect, it } from "vitest";
import { afStatusToFd, catalogVenueName, competitionName, isExtraBrazilianFixture } from "./api-football-parse";

describe("isExtraBrazilianFixture", () => {
  it("traz estaduais e Série B; deixa de fora o que a football-data já cobre e outros países", () => {
    expect(isExtraBrazilianFixture({ league: { id: 477, country: "Brazil" } })).toBe(true); // Gaúcho - 1
    expect(isExtraBrazilianFixture({ league: { id: 72, country: "Brazil" } })).toBe(true); // Série B
    expect(isExtraBrazilianFixture({ league: { id: 71, country: "Brazil" } })).toBe(false); // Série A
    expect(isExtraBrazilianFixture({ league: { id: 13, country: "Brazil" } })).toBe(false); // Libertadores
    expect(isExtraBrazilianFixture({ league: { id: 128, country: "Argentina" } })).toBe(false);
  });
});

describe("afStatusToFd", () => {
  it("agendado, ao vivo, encerrado e cancelado no vocabulário da football-data", () => {
    expect(afStatusToFd("NS")).toBe("SCHEDULED");
    expect(afStatusToFd("TBD")).toBe("SCHEDULED");
    expect(afStatusToFd("2H")).toBe("IN_PLAY");
    expect(afStatusToFd("HT")).toBe("PAUSED");
    expect(afStatusToFd("PEN")).toBe("FINISHED");
    expect(afStatusToFd("WO")).toBe("AWARDED");
    expect(afStatusToFd("PST")).toBe("POSTPONED");
    expect(afStatusToFd("CANC")).toBe("CANCELLED");
  });
});

describe("competitionName", () => {
  it("dá nome de campeonato estadual à 1ª divisão do estado", () => {
    expect(competitionName("Gaúcho - 1")).toBe("Campeonato Gaúcho");
    expect(competitionName("Paulista - A1")).toBe("Campeonato Paulista");
    expect(competitionName("Gaúcho - 2")).toBe("Gaúcho - 2");
    expect(competitionName("Copa Do Brasil")).toBe("Copa Do Brasil");
  });
});

describe("catalogVenueName", () => {
  it("troca o nome oficial pelo nome do catálogo quando há apelido conhecido", () => {
    expect(catalogVenueName("Estádio Francisco Novelletto Neto")).toBe("Estádio Passo d'Areia");
    expect(catalogVenueName("Estádio José Pinheiro Borda")).toBe("Estádio José Pinheiro Borda");
    expect(catalogVenueName(null)).toBeNull();
  });
});
