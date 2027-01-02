import { SPORT_INFO } from "@shared/sports";
import { router, useLocalSearchParams, type Href } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { YearRecap } from "@shared/api-types";
import { AchievementGrid, formatDay } from "@/components/achievements";
import { Button } from "@/components/button";
import { KitIcon } from "@/components/kit-icon";
import { TeamCrest } from "@/components/team-crest";
import { useAuth } from "@/lib/auth-context";
import { useLoad } from "@/lib/catalog";
import { visitsApi } from "@/lib/visits";
import { colors, font, radius, type } from "@/theme";

const number = new Intl.NumberFormat("pt-BR");
const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const plural = (n: number, one: string, many: string) => `${number.format(n)} ${n === 1 ? one : many}`;

/** Retrospectiva do ano ("Seu ano no estádio"), com o card para compartilhar (mesmos dados do web). */
export default function RetrospectivaScreen() {
  const { ano } = useLocalSearchParams<{ ano: string }>();
  const year = Number(ano);
  const { token } = useAuth();
  const { data, error, loading, reload } = useLoad(() => visitsApi(token).recap(year), [token, year]);

  async function share() {
    if (!data) return;
    await Share.share({ message: `Meu ${year} no estádio no Passaporte Esportivo: ${data.imageUrl}`, url: data.imageUrl }).catch(() => {});
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/estatisticas" as Href))}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
          hitSlop={8}
          style={styles.back}
        >
          <KitIcon name="back" size={22} />
          <Text style={styles.backText}>Voltar</Text>
        </Pressable>

        {loading && !data ? (
          <ActivityIndicator color={colors.estadio} style={{ paddingVertical: 48 }} />
        ) : error || !data ? (
          <View style={{ gap: 12 }}>
            <Text style={[type.titulo, styles.h1]}>Retrospectiva {Number.isFinite(year) ? year : ""}</Text>
            <Text style={styles.error}>{error ?? "Não foi possível carregar."}</Text>
            <Button variant="secundario" onPress={reload}>
              Tentar de novo
            </Button>
          </View>
        ) : (
          <Recap r={data.recap} imageUrl={data.imageUrl} onShare={share} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Recap({ r, imageUrl, onShare }: { r: YearRecap; imageUrl: string; onShare: () => void }) {
  const maxMonth = Math.max(...r.months, 1);
  return (
    <>
      <View style={styles.hero}>
        <Text style={styles.eyebrow}>RETROSPECTIVA</Text>
        <Text style={[type.titulo, styles.heroTitle]} accessibilityRole="header">
          Seu {r.year} no estádio
        </Text>
        <Text style={styles.heroText}>
          {plural(r.stamps, "carimbo", "carimbos")} em {plural(r.stadiums, "lugar", "lugares")} e {plural(r.countries, "país", "países")}.
        </Text>
      </View>

      <View style={styles.tiles}>
        <Big value={r.stamps} label={r.stamps === 1 ? "carimbo" : "carimbos"} />
        <Big value={r.stadiums} label={r.stadiums === 1 ? "estádio" : "estádios"} />
        <Big value={r.countries} label={r.countries === 1 ? "país" : "países"} />
        {r.km != null ? <Big value={r.km} label="km viajados" /> : <Big value={r.matches} label={r.matches === 1 ? "partida" : "partidas"} />}
      </View>

      <Block title="Mês a mês">
        <View
          style={styles.bars}
          accessible
          accessibilityLabel={r.months.map((n, i) => `${MONTH_NAMES[i]}: ${n}`).join(", ")}
        >
          {r.months.map((n, i) => (
            <View key={i} style={styles.barCol}>
              {n > 0 && <Text style={styles.barValue}>{n}</Text>}
              <View style={[styles.bar, { height: (n / maxMonth) * 110 }]} />
              <Text style={styles.barLabel}>{MONTHS[i]}</Text>
            </View>
          ))}
        </View>
      </Block>

      <Moment title="Primeiro carimbo" m={r.first} />
      {r.stamps > 1 && <Moment title="Último carimbo" m={r.last} />}
      {r.topStadium && (
        <Highlight title="Casa do ano" onPress={() => router.push(`/estadio/${r.topStadium!.id}` as Href)}>
          <Text style={styles.hlMain}>{r.topStadium.name}</Text>
          <Text style={type.suave}>{[r.topStadium.city, plural(r.topStadium.count, "carimbo", "carimbos")].filter(Boolean).join(" · ")}</Text>
        </Highlight>
      )}
      {r.biggestStadium && (
        <Highlight title="Maior estádio" onPress={() => router.push(`/estadio/${r.biggestStadium!.id}` as Href)}>
          <Text style={styles.hlMain}>{r.biggestStadium.name}</Text>
          <Text style={type.suave}>{number.format(r.biggestStadium.capacity)} lugares</Text>
        </Highlight>
      )}
      {r.mostSeenTeam && (
        <Highlight title="Time que você mais viu">
          <View style={styles.teamRow}>
            <TeamCrest team={r.mostSeenTeam.team} size={32} />
            <Text style={styles.hlMain}>{r.mostSeenTeam.team.name}</Text>
          </View>
          <Text style={type.suave}>{plural(r.mostSeenTeam.count, "partida", "partidas")}</Text>
        </Highlight>
      )}
      {r.newCountries.length > 0 && (
        <Highlight title={r.newCountries.length === 1 ? "País novo no passaporte" : "Países novos no passaporte"}>
          <Text style={styles.hlMain}>{plural(r.newCountries.length, "país", "países")}</Text>
        </Highlight>
      )}
      {r.team && r.team.winRate != null && (
        <Highlight title={`${r.team.team.name} com você no estádio`}>
          <Text style={styles.hlMain}>{r.team.winRate}% de vitórias</Text>
          <Text style={type.suave}>
            {plural(r.team.wins, "vitória", "vitórias")} · {plural(r.team.draws, "empate", "empates")} · {plural(r.team.losses, "derrota", "derrotas")}
          </Text>
        </Highlight>
      )}
      {r.predictions.judged > 0 && (
        <Highlight title="Palpites">
          <Text style={styles.hlMain}>
            {r.predictions.exact + r.predictions.winner} de {r.predictions.judged} certos
          </Text>
          <Text style={type.suave}>{plural(r.predictions.exact, "na mosca", "na mosca")}</Text>
        </Highlight>
      )}
      {r.bySport.length > 1 && (
        <Highlight title="Esportes">
          <Text style={styles.hlMain}>{r.bySport.map((b) => `${b.matches} ${SPORT_INFO[b.sport].label.toLowerCase()}`).join(" · ")}</Text>
        </Highlight>
      )}

      {r.achievements.length > 0 && (
        <Block title={`Conquistas de ${r.year}`}>
          <AchievementGrid items={r.achievements} showLocked={false} />
        </Block>
      )}

      <Block title="Compartilhe seu ano">
        <Image
          source={{ uri: imageUrl }}
          style={styles.card}
          resizeMode="contain"
          accessibilityLabel={`Card da retrospectiva ${r.year}: ${plural(r.stamps, "carimbo", "carimbos")}, ${plural(r.stadiums, "estádio", "estádios")}, ${plural(r.countries, "país", "países")}`}
        />
        <Text style={type.suave}>O card mostra só os números do ano e o seu primeiro nome. Quem receber o link vê apenas a imagem.</Text>
        <Button icon={<KitIcon name="share" size={22} />} onPress={onShare}>
          Compartilhar
        </Button>
      </Block>
    </>
  );
}

function Big({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={`${number.format(value)} ${label}`}>
      <Text style={[type.titulo, styles.bigValue]} adjustsFontSizeToFit numberOfLines={1}>
        {number.format(value)}
      </Text>
      <Text style={styles.bigLabel}>{label}</Text>
    </View>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.block}>
      <Text style={[type.titulo, styles.blockTitle]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Highlight({ title, onPress, children }: { title: string; onPress?: () => void; children: ReactNode }) {
  const body = (
    <>
      <Text style={styles.hlTitle}>{title.toUpperCase()}</Text>
      {children}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={styles.hl} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    <View style={styles.hl}>{body}</View>
  );
}

function Moment({ title, m }: { title: string; m: YearRecap["first"] }) {
  return (
    <Highlight title={`${title} · ${formatDay(m.day)}`} onPress={() => router.push(`/estadio/${m.stadium.id}` as Href)}>
      <Text style={styles.hlMain}>{m.match ?? m.stadium.name}</Text>
      <Text style={type.suave}>{[m.match ? m.stadium.name : m.stadium.city, m.score].filter(Boolean).join(" · ")}</Text>
    </Highlight>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.marfim },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 },
  backText: { fontFamily: font.sansSemi, fontSize: 15, color: colors.estadio },
  error: { fontFamily: font.sans, fontSize: 15, color: colors.erro },
  h1: { fontSize: 36 },
  hero: { gap: 6, padding: 20, borderRadius: radius.cartao, borderWidth: 4, borderColor: colors.ingresso, backgroundColor: colors.estadio },
  eyebrow: { fontFamily: font.displaySemi, fontSize: 14, letterSpacing: 3, color: colors.ingresso },
  heroTitle: { fontSize: 44, lineHeight: 50, color: colors.marfim },
  heroText: { fontFamily: font.sans, fontSize: 16, color: colors.visita },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  big: { width: "48.5%", flexGrow: 1, padding: 14, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  bigValue: { fontSize: 40 },
  bigLabel: { fontFamily: font.displayMedium, fontSize: 17, color: colors.tinta },
  block: { gap: 12, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  blockTitle: { fontSize: 26 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 160 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 3 },
  bar: { width: "80%", backgroundColor: colors.estadio, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barValue: { fontFamily: font.displaySemi, fontSize: 13, color: colors.tinta },
  barLabel: { fontFamily: font.sans, fontSize: 11, color: colors.suave },
  hl: { gap: 4, padding: 14, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  hlTitle: { fontFamily: font.displayMedium, fontSize: 13, letterSpacing: 1, color: colors.suave },
  hlMain: { fontFamily: font.displaySemi, fontSize: 20, color: colors.estadio, flexShrink: 1 },
  teamRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  card: { width: "100%", aspectRatio: 1080 / 1350, borderRadius: radius.cartao, backgroundColor: colors.estadio },
});
