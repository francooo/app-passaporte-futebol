import type { Achievement, LeagueProgress } from "@shared/api-types";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { KitIcon } from "@/components/kit-icon";
import { colors, font, radius } from "@/theme";

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDay = (day: string) => shortDate.format(new Date(`${day}T12:00:00Z`)).replace(/\./g, "");

/** Grade de conquistas: desbloqueadas em destaque (com a data), bloqueadas em cinza com o progresso. */
export function AchievementGrid({ items, showLocked = true }: { items: Achievement[]; showLocked?: boolean }) {
  const list = showLocked ? items : items.filter((a) => a.unlockedAt);
  return (
    <View style={styles.grid}>
      {list.map((a) => {
        const unlocked = Boolean(a.unlockedAt);
        const pct = Math.round((a.progress.current / a.progress.target) * 100);
        return (
          <View
            key={a.id}
            style={[styles.card, unlocked ? styles.cardOn : styles.cardOff]}
            accessible
            accessibilityLabel={`${a.title}: ${unlocked ? `conquistada em ${formatDay(a.unlockedAt!)}` : `bloqueada, ${a.progress.current} de ${a.progress.target}`}. ${a.description}`}
          >
            <View style={styles.cardHead}>
              <View style={[styles.badge, unlocked ? styles.badgeOn : styles.badgeOff]}>
                <KitIcon name={unlocked ? "trophy" : "lock"} size={20} />
              </View>
              <Text style={[styles.title, !unlocked && styles.muted]} numberOfLines={2}>
                {a.title}
              </Text>
            </View>
            <Text style={styles.desc}>{a.description}</Text>
            {unlocked ? (
              <Text style={styles.date}>Conquistada em {formatDay(a.unlockedAt!)}</Text>
            ) : (
              <View style={styles.progressRow}>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct}%` }]} />
                </View>
                <Text style={styles.count}>
                  {a.progress.current}/{a.progress.target}
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Barra "7 de 20" de uma liga; com onPress vira um botão (abre o mapa do país). */
export function LeagueBar({ league: l, onPress, compact = false }: { league: LeagueProgress; onPress?: () => void; compact?: boolean }) {
  const pct = l.total ? Math.round((l.stamped / l.total) * 100) : 0;
  const body = (
    <>
      <View style={styles.leagueHead}>
        <View style={styles.flex}>
          {!compact && (
            <Text style={styles.leagueCountry} numberOfLines={1}>
              {l.countryName}
            </Text>
          )}
          <Text style={styles.leagueName} numberOfLines={1}>
            {l.league}
          </Text>
        </View>
        <Text style={styles.leagueCount}>
          {l.stamped} de {l.total}
        </Text>
      </View>
      <View style={[styles.track, styles.trackLeague]}>
        <View style={[styles.fill, { width: `${pct}%` }, l.completedAt ? styles.fillDone : null]} />
      </View>
      {l.completedAt && <Text style={styles.date}>Completa em {formatDay(l.completedAt)}</Text>}
    </>
  );
  const label = `${l.countryName}, ${l.league}: ${l.stamped} de ${l.total} estádios`;
  return onPress ? (
    <Pressable onPress={onPress} style={styles.leagueCard} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.leagueBox} accessible accessibilityLabel={label}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { width: "48.5%", flexGrow: 1, gap: 6, padding: 10, borderRadius: radius.campo, borderWidth: 1 },
  cardOn: { borderColor: colors.estadio, backgroundColor: colors.visita },
  cardOff: { borderColor: colors.linha, borderStyle: "dashed", backgroundColor: colors.marfim },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  badgeOn: { backgroundColor: colors.ingresso },
  badgeOff: { backgroundColor: colors.linha, opacity: 0.6 },
  title: { flex: 1, fontFamily: font.displaySemi, fontSize: 16, lineHeight: 19, color: colors.estadio },
  muted: { color: colors.suave },
  desc: { fontFamily: font.sans, fontSize: 12, color: colors.tinta },
  date: { fontFamily: font.sans, fontSize: 12, fontWeight: "600", color: colors.estadio },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: "auto" },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.linha },
  trackLeague: { flex: 0, height: 10, borderRadius: 5 },
  fill: { height: "100%", borderRadius: 4, backgroundColor: colors.estadioClaro },
  fillDone: { backgroundColor: colors.ingresso },
  count: { fontFamily: font.sans, fontSize: 12, color: colors.suave },
  leagueCard: { gap: 6, padding: 10, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  leagueBox: { gap: 6 },
  leagueHead: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  leagueCountry: { fontFamily: font.displaySemi, fontSize: 16, color: colors.estadio },
  leagueName: { fontFamily: font.sans, fontSize: 12, color: colors.suave },
  leagueCount: { fontFamily: font.displaySemi, fontSize: 16, color: colors.tinta },
});
