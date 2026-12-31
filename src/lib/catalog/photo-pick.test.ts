import { describe, expect, it } from "vitest";
import { isPhotoCandidate, orderArticles, pickCategoryFile, wikiHost } from "./photo-pick";

describe("photo-pick", () => {
  it("aceita fotos e recusa mapas, logos, plantas e svg", () => {
    expect(isPhotoCandidate("Estadio do Morumbi 2022.jpg")).toBe(true);
    expect(isPhotoCandidate("Morumbi aerial.JPEG")).toBe(true);
    expect(isPhotoCandidate("Morumbi location map.jpg")).toBe(false);
    expect(isPhotoCandidate("São Paulo FC logo.jpg")).toBe(false);
    expect(isPhotoCandidate("Planta do estádio.jpg")).toBe(false);
    expect(isPhotoCandidate("Morumbi.svg")).toBe(false);
    expect(isPhotoCandidate("Morumbi.png")).toBe(false);
  });

  it("ordena as Wikipédias (en, pt, es…), sem Commons, e limita a quantidade", () => {
    const r = orderArticles([
      { site: "commonswiki", title: "Category:X" },
      { site: "jawiki", title: "X" },
      { site: "ptwiki", title: "X" },
      { site: "enwiki", title: "X" },
      { site: "enwikivoyage", title: "X" },
      { site: "zh_min_nanwiki", title: "X" },
      { site: "kowiki", title: "X" },
    ]);
    expect(r.map((a) => a.site)).toEqual(["enwiki", "ptwiki", "jawiki", "zh_min_nanwiki"]);
    expect(wikiHost("zh_min_nanwiki")).toBe("zh-min-nan.wikipedia.org");
  });

  it("na categoria, prefere o arquivo com o nome do estádio", () => {
    const files = ["Bench detail.jpg", "Morumbi seating plan.jpg", "Estadio do Morumbi 2019.jpg"];
    expect(pickCategoryFile(files, "Estádio do Morumbi")).toBe("Estadio do Morumbi 2019.jpg");
    expect(pickCategoryFile(["Bench detail.jpg"], "Estádio do Morumbi")).toBe("Bench detail.jpg");
    expect(pickCategoryFile(["Map.svg"], "Estádio do Morumbi")).toBeNull();
  });
});
