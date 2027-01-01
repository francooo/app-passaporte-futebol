import { describe, expect, it } from "vitest";
import { espnCodeForName, espnSlugOf, espnStatusToFd, matchTeam, monthsBetween, parseEspnEvent, stateSuffix, type RawEspnEvent, type TeamCandidate } from "./espn-parse";

// Resposta real da ESPN (Gauchão, 01/01/2027), resumida
const scheduled: RawEspnEvent = {
  id: "401940777",
  date: "2027-01-09T22:00Z",
  competitions: [
    {
      timeValid: true,
      venue: { fullName: "Estádio Francisco Stédile (Centenário)", address: { city: "Caxias do Sul" } },
      status: { type: { name: "STATUS_SCHEDULED", state: "pre", completed: false } },
      competitors: [
        { homeAway: "home", score: "0", team: { id: "17131", displayName: "Caxias do Sul", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/17131.png" } },
        { homeAway: "away", score: "0", team: { id: "7391", displayName: "São Luiz-RS", logo: "" } },
      ],
    },
  ],
};

describe("parseEspnEvent", () => {
  it("jogo marcado: horário UTC, local, times e sem placar (a ESPN manda 0 antes do início)", () => {
    const g = parseEspnEvent(scheduled)!;
    expect(g.id).toBe("401940777");
    expect(g.utcDate.toISOString()).toBe("2027-01-09T22:00:00.000Z");
    expect(g.status).toBe("TIMED");
    expect(g.venue).toBe("Estádio Francisco Stédile (Centenário)");
    expect(g.home).toEqual({ id: "17131", name: "Caxias do Sul", logo: "https://a.espncdn.com/i/teamlogos/soccer/500/17131.png" });
    expect(g.away.logo).toBeNull();
    expect([g.homeScore, g.awayScore]).toEqual([null, null]);
  });

  it("jogo encerrado: placar numérico", () => {
    const c = scheduled.competitions[0];
    const done: RawEspnEvent = {
      ...scheduled,
      competitions: [
        {
          ...c,
          status: { type: { name: "STATUS_FULL_TIME", state: "post", completed: true } },
          competitors: [
            { ...c.competitors[0], score: "2" },
            { ...c.competitors[1], score: "1" },
          ],
        },
      ],
    };
    const g = parseEspnEvent(done)!;
    expect(g.status).toBe("FINISHED");
    expect([g.homeScore, g.awayScore]).toEqual([2, 1]);
  });

  it("sem um dos times: ignora", () => {
    expect(parseEspnEvent({ ...scheduled, competitions: [{ ...scheduled.competitions[0], competitors: [scheduled.competitions[0].competitors[0]] }] })).toBeNull();
  });
});

describe("espnStatusToFd", () => {
  it("no vocabulário da football-data", () => {
    expect(espnStatusToFd({ name: "STATUS_SCHEDULED", state: "pre" })).toBe("TIMED");
    expect(espnStatusToFd({ name: "STATUS_SCHEDULED", state: "pre" }, false)).toBe("SCHEDULED");
    expect(espnStatusToFd({ name: "STATUS_SECOND_HALF", state: "in" })).toBe("IN_PLAY");
    expect(espnStatusToFd({ name: "STATUS_HALFTIME", state: "in" })).toBe("PAUSED");
    expect(espnStatusToFd({ name: "STATUS_FINAL_PEN", state: "post", completed: true })).toBe("FINISHED");
    expect(espnStatusToFd({ name: "STATUS_POSTPONED", state: "post" })).toBe("POSTPONED");
    expect(espnStatusToFd({ name: "STATUS_NOVO", state: "post", completed: true })).toBe("FINISHED");
    expect(espnStatusToFd({ name: "STATUS_NOVO", state: "in" })).toBe("IN_PLAY");
  });
});

describe("monthsBetween", () => {
  it("meses da janela, virando o ano", () => {
    expect(monthsBetween(new Date("2026-12-29T00:00:00Z"), new Date("2027-01-31T00:00:00Z"))).toEqual(["202612", "202701"]);
    expect(monthsBetween(new Date("2027-01-10T00:00:00Z"), new Date("2027-01-20T00:00:00Z"))).toEqual(["202701"]);
  });
});

describe("competições", () => {
  it("o nome da API-Football leva à competição da ESPN", () => {
    expect(espnCodeForName("Campeonato Gaúcho")).toBe("espn-gaucho");
    expect(espnCodeForName("Serie B")).toBe("espn-serie-b");
    expect(espnCodeForName("Copa Do Brasil")).toBe("espn-copa-do-brasil");
    expect(espnCodeForName("Campeonato Pernambucano")).toBeNull();
    expect(espnSlugOf("espn-paulista")).toBe("bra.camp.paulista");
    expect(espnSlugOf("af-477")).toBeNull();
  });
});

describe("matchTeam", () => {
  // Times da football-data (nome, nome curto) e um time criado pela ESPN
  const pool: TeamCandidate[] = [
    { id: "gre", name: "Grêmio FBPA", shortName: "Grêmio" },
    { id: "bot", name: "Botafogo FR", shortName: "Botafogo" },
    { id: "vas", name: "CR Vasco da Gama", shortName: "Vasco da Gama" },
    { id: "cam", name: "CA Mineiro", shortName: "Mineiro" },
    { id: "rbb", name: "RB Bragantino", shortName: "Bragantino" },
    { id: "sao", name: "São Paulo FC", shortName: "São Paulo" },
    { id: "cor", name: "SC Corinthians Paulista", shortName: "Corinthians" },
    { id: "sjo", name: "São José-RS", shortName: null },
  ];

  it("nome curto igual, mesmas palavras e apelidos conhecidos", () => {
    expect(matchTeam("Grêmio", pool)).toBe("gre");
    expect(matchTeam("Gremio", pool)).toBe("gre");
    expect(matchTeam("Vasco da Gama", pool)).toBe("vas");
    expect(matchTeam("Atlético-MG", pool)).toBe("cam");
    expect(matchTeam("Red Bull Bragantino", pool)).toBe("rbb");
    expect(matchTeam("São Paulo", pool)).toBe("sao");
  });

  it("nome com estado não liga ao time de outro estado", () => {
    expect(stateSuffix("Botafogo-SP")).toBe("SP");
    expect(matchTeam("Botafogo-SP", pool)).toBeNull();
    expect(matchTeam("América Mineiro", pool)).toBeNull();
  });

  it("nome sem estado liga ao time com estado quando é o único", () => {
    expect(matchTeam("Sao Jose", pool)).toBe("sjo");
    expect(matchTeam("Sao Jose", [...pool, { id: "sja", name: "São José-AP", shortName: null }])).toBeNull();
  });
});
