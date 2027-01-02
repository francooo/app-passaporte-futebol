import { eq } from "drizzle-orm";
import { ImageResponse } from "next/og";
import { db } from "@/db";
import { users } from "@/db/schema";
import { parseRecapToken } from "@/lib/recap-share";
import { recapForUser } from "@/lib/visits";

const C = { estadio: "#123A32", claro: "#1D5245", ingresso: "#F7C928", marfim: "#FFF9E8", partida: "#F6E7B0", visita: "#D6E3D6" };
const number = new Intl.NumberFormat("pt-BR");

/**
 * GET /api/recap/<token>.png — card da retrospectiva para compartilhar (1080×1350).
 * Só os números do ano e o primeiro nome; o token assinado impede ver a retrospectiva de outra pessoa.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/recap/[token]">) {
  const parsed = parseRecapToken((await params).token.replace(/\.png$/, ""));
  if (!parsed) return new Response("Link inválido.", { status: 404 });

  const [[user], recap] = await Promise.all([
    db.select({ name: users.name }).from(users).where(eq(users.id, parsed.userId)).limit(1),
    recapForUser(parsed.userId, parsed.year),
  ]);
  if (!user || !recap) return new Response("Retrospectiva não encontrada.", { status: 404 });

  const firstName = user.name?.trim().split(/\s+/)[0] ?? null;
  const tiles: Array<[number, string]> = [
    [recap.stamps, recap.stamps === 1 ? "carimbo" : "carimbos"],
    [recap.stadiums, recap.stadiums === 1 ? "estádio" : "estádios"],
    [recap.countries, recap.countries === 1 ? "país" : "países"],
    recap.km != null ? [recap.km, "km viajados"] : [recap.matches, recap.matches === 1 ? "partida" : "partidas"],
  ];
  const unlocked = recap.achievements.length;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.estadio, color: C.marfim, padding: 72 }}>
        <div style={{ display: "flex", fontSize: 30, letterSpacing: 4, color: C.ingresso, fontWeight: 700 }}>PASSAPORTE ESPORTIVO</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 48 }}>
          <div style={{ display: "flex", fontSize: 44, color: C.visita }}>{firstName ? `O ano de ${firstName} no estádio` : "Meu ano no estádio"}</div>
          <div style={{ display: "flex", fontSize: 220, fontWeight: 800, lineHeight: 1, color: C.ingresso, marginTop: 8 }}>{recap.year}</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 56, gap: 24 }}>
          {tiles.map(([value, label]) => (
            <div key={label} style={{ display: "flex", flexDirection: "column", width: 456, padding: "28px 32px", borderRadius: 28, background: C.claro }}>
              <div style={{ display: "flex", fontSize: 96, fontWeight: 800, lineHeight: 1 }}>{number.format(value)}</div>
              <div style={{ display: "flex", fontSize: 36, color: C.partida, marginTop: 8 }}>{label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 48, gap: 16, fontSize: 36 }}>
          {recap.topStadium && (
            <div style={{ display: "flex" }}>
              <span style={{ color: C.visita, marginRight: 14 }}>Casa do ano:</span>
              <span style={{ fontWeight: 700 }}>{recap.topStadium.name}</span>
            </div>
          )}
          {recap.newCountries.length > 0 && (
            <div style={{ display: "flex" }}>
              <span style={{ color: C.visita, marginRight: 14 }}>Países novos:</span>
              <span style={{ fontWeight: 700 }}>{recap.newCountries.length}</span>
            </div>
          )}
          {unlocked > 0 && (
            <div style={{ display: "flex" }}>
              <span style={{ color: C.visita, marginRight: 14 }}>Conquistas:</span>
              <span style={{ fontWeight: 700 }}>{recap.achievements.map((a) => a.title).slice(0, 3).join(" · ") + (unlocked > 3 ? ` +${unlocked - 3}` : "")}</span>
            </div>
          )}
        </div>
        <div style={{ display: "flex", marginTop: "auto", fontSize: 28, color: C.visita }}>Cada estádio vira um carimbo no seu passaporte.</div>
      </div>
    ),
    { width: 1080, height: 1350, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
