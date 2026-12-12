import { describe, expect, it } from "vitest";
import { currentStatements, isCurrentMember, isWomensLeague, isLowerTierName, pickStadium, plausibleLeagueSize, rankLeaguesByStadiums, type RawClub, type Statement } from "./league-rules";

const PRIMERA = "Q223170";
const NACIONAL = "Q1000";
const CLUB = "Q476028";
const types = new Set([CLUB, "Q103229495"]);

const st = (value: string, extra: Partial<Statement> = {}): Statement => ({ value, rank: "normal", start: null, ended: false, ...extra });
const club = (extra: Partial<RawClub>): RawClub => ({
  qid: "Q1",
  name: "Club Atlético River Plate",
  types: [CLUB],
  dissolved: false,
  countries: ["Q414"],
  leagues: [st(PRIMERA)],
  venues: [],
  logoFile: null,
  ...extra,
});

describe("currentStatements", () => {
  it("ignora as encerradas e prefere as preferidas", () => {
    expect(currentStatements([st(NACIONAL, { ended: true }), st(PRIMERA)]).map((s) => s.value)).toEqual([PRIMERA]);
    expect(currentStatements([st(NACIONAL), st(PRIMERA, { rank: "preferred" })]).map((s) => s.value)).toEqual([PRIMERA]);
  });
  it("com datas de início, fica a mais recente (clube que subiu)", () => {
    const list = [st(NACIONAL, { start: "2019-01-01" }), st(PRIMERA, { start: "2024-01-01" })];
    expect(currentStatements(list).map((s) => s.value)).toEqual([PRIMERA]);
  });
});

describe("isCurrentMember", () => {
  it("aceita clube atual da liga", () => {
    expect(isCurrentMember(club({}), PRIMERA, types)).toBe(true);
  });
  it("recusa clube extinto (Alumni), jogador e partida (sem P31 de clube)", () => {
    expect(isCurrentMember(club({ name: "Alumni Athletic Club", dissolved: true }), PRIMERA, types)).toBe(false);
    expect(isCurrentMember(club({ name: "Diego Perotti", types: ["Q5"] }), PRIMERA, types)).toBe(false);
    expect(isCurrentMember(club({ name: "Chacarita v Ferro, 8 December 1937", types: ["Q16466010"] }), PRIMERA, types)).toBe(false);
  });
  it("recusa clube de outro país marcado com a liga por engano (Sporting Oslo)", () => {
    expect(isCurrentMember(club({ name: "Sporting Oslo", countries: ["Q20"] }), PRIMERA, types, "Q414")).toBe(false);
    expect(isCurrentMember(club({ countries: [] }), PRIMERA, types, "Q414")).toBe(true);
  });
  it("recusa time feminino e reserva", () => {
    expect(isCurrentMember(club({ name: "Racing Club women's" }), PRIMERA, types)).toBe(false);
    expect(isCurrentMember(club({ name: "Boca Juniors Reserves" }), PRIMERA, types)).toBe(false);
  });
  it("recusa clube cuja liga atual é outra", () => {
    expect(isCurrentMember(club({ leagues: [st(PRIMERA, { ended: true }), st(NACIONAL)] }), PRIMERA, types)).toBe(false);
  });
});

describe("pickStadium", () => {
  const catalog = new Map([
    ["Q_BOMBONERA", { id: "bombonera", capacity: 58840 }],
    ["Q_BRANDSEN", { id: "brandsen", capacity: 2000 }],
    ["Q_KEMPES", { id: "kempes", capacity: 60000 }],
  ]);
  it("escolhe o maior entre os estádios do catálogo (Boca)", () => {
    expect(pickStadium([st("Q_BRANDSEN"), st("Q_BOMBONERA"), st("Q_FORA_DO_CATALOGO")], catalog)).toBe("bombonera");
  });
  it("prefere o estádio que vale hoje", () => {
    expect(pickStadium([st("Q_KEMPES", { ended: true }), st("Q_BRANDSEN")], catalog)).toBe("brandsen");
  });
  it("sem estádio no catálogo, devolve null", () => {
    expect(pickStadium([st("Q_OUTRO")], catalog)).toBeNull();
  });
});

describe("plausibleLeagueSize e isWomensLeague", () => {
  it("8 a 40 clubes", () => {
    expect(plausibleLeagueSize(7)).toBe(false);
    expect(plausibleLeagueSize(30)).toBe(true);
    expect(plausibleLeagueSize(41)).toBe(false);
  });
  it("identifica liga feminina", () => {
    expect(isWomensLeague("Campeonato Argentino de Futebol Feminino")).toBe(true);
    expect(isWomensLeague("Primeira Divisão da Argentina")).toBe(false);
    expect(isWomensLeague("Liga X", ["women's association football"])).toBe(true);
  });
});

describe("rankLeaguesByStadiums", () => {
  it("1ª divisão = liga dos donos dos maiores estádios, mesmo com menos clubes listados", () => {
    const capacity = new Map<string, number | null>([
      ["grande1", 80000],
      ["grande2", 60000],
      ["medio", 20000],
      ["peq1", 5000],
      ["peq2", 4000],
      ["peq3", 3000],
      ["peq4", 2000],
    ]);
    const links = [
      { stadium: "grande1", league: "primeira" },
      { stadium: "grande2", league: "primeira" },
      { stadium: "grande2", league: "primeira" }, // dois clubes no mesmo estádio: conta uma vez
      { stadium: "medio", league: "segunda" },
      { stadium: "peq1", league: "segunda" },
      { stadium: "peq2", league: "segunda" },
      { stadium: "peq3", league: "segunda" },
      { stadium: "peq4", league: "amadora" },
      { stadium: "desconhecido", league: "amadora" },
    ];
    const ranked = rankLeaguesByStadiums(links, capacity);
    expect(ranked.map((r) => r.league)).toEqual(["primeira", "segunda", "amadora"]);
    expect(ranked[0]).toEqual({ league: "primeira", score: 140000, stadiums: 2 });
    expect(ranked[2].score).toBe(2000);
  });

  it("sem ligas: lista vazia", () => {
    expect(rankLeaguesByStadiums([], new Map())).toEqual([]);
  });
});

describe("isLowerTierName", () => {
  it("barra divisões de baixo, copas e ligas amadoras", () => {
    for (const n of [
      "Segunda División (Campeonato Peruano de Futebol)",
      "Campeonato Equatoriano de Futebol – Segunda Divisão",
      "Copa Peru",
      "Liga Nacional B",
      "K League 2",
      "Botola 2",
      "China League Two",
      "Japan Football League Division 3",
      "Liga de Futebol Amador da Rússia",
      "MLS Next Pro",
      "USL Premier Development League",
      "Belgian Provincial leagues",
    ])
      expect(isLowerTierName(n), n).toBe(true);
  });
  it("deixa passar as ligas principais", () => {
    for (const n of [
      "Campeonato Japonês de futebol",
      "Russian Premier Liga",
      "Major League Soccer",
      "Liga MX",
      "Jupiler Pro League",
      "Super Liga Chinesa",
      "A-League",
      "Campeonato Chileno de Futebol",
      "Liga AUF Uruguaya",
      "Primera División",
      "Botola Pro",
    ])
      expect(isLowerTierName(n), n).toBe(false);
  });
});
