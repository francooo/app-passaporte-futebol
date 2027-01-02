import { SPORT_INFO } from "@shared/sports";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PostSummary } from "@shared/api-types";
import { AuthorAvatar, LoadingFooter, PostCard } from "@/components/community-bits";
import { AchievementGrid } from "@/components/achievements";
import { FollowButton } from "@/components/follow-button";
import { KitIcon } from "@/components/kit-icon";
import { TeamCrest } from "@/components/team-crest";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLoad } from "@/lib/catalog";
import { communityApi } from "@/lib/community";
import { colors, font, radius, type } from "@/theme";

const since = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });

/** Perfil público: nome, foto, publicações e, se o perfil não for privado, o resumo do passaporte. */
export default function PessoaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const api = communityApi(token);
  const profile = useLoad(() => api.person(id), [id, token]);
  const [items, setItems] = useState<PostSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(
    async (next: string | null) => {
      const rid = ++requestId.current;
      setLoading(true);
      setError(null);
      try {
        const page = await communityApi(token).feed({ autor: id, cursor: next ?? undefined });
        if (rid !== requestId.current) return;
        setItems((prev) => (next ? [...prev, ...page.items.filter((p) => !prev.some((x) => x.id === p.id))] : page.items));
        setCursor(page.nextCursor);
      } catch (e) {
        if (rid === requestId.current) setError(e instanceof ApiRequestError ? e.message : "Não foi possível carregar.");
      } finally {
        if (rid === requestId.current) setLoading(false);
      }
    },
    [id, token],
  );
  useEffect(() => {
    load(null);
  }, [load]);

  const p = profile.data;
  const name = p?.name?.trim() || "Torcedor";

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/comunidade" as Href))}
        accessibilityRole="button"
        accessibilityLabel="Voltar"
        hitSlop={8}
        style={styles.back}
      >
        <KitIcon name="back" size={22} />
        <Text style={styles.backText}>Voltar</Text>
      </Pressable>
      {profile.loading && !p ? (
        <ActivityIndicator color={colors.estadio} style={{ paddingVertical: 32 }} />
      ) : profile.error || !p ? (
        <Text style={styles.error}>{profile.error ?? "Pessoa não encontrada."}</Text>
      ) : (
        <>
          <View style={styles.card}>
            <AuthorAvatar author={p} size={72} />
            <View style={styles.flex}>
              <Text style={[type.titulo, styles.name]} accessibilityRole="header" numberOfLines={2}>
                {name}
              </Text>
              <Text style={type.suave}>
                Na comunidade desde {since.format(new Date(p.memberSince))} · {p.postCount} {p.postCount === 1 ? "publicação" : "publicações"}
              </Text>
              {p.bio && <Text style={type.corpo}>{p.bio}</Text>}
              {p.followers != null && (
                <FollowButton
                  key={p.id}
                  token={token}
                  userId={p.id}
                  me={p.me}
                  initial={{ followers: p.followers, following: p.following, viewerFollows: p.viewerFollows }}
                />
              )}
            </View>
          </View>
          {p.passport ? (
            <View style={styles.panel}>
              <Text style={[type.titulo, styles.panelTitle]}>Passaporte</Text>
              <View style={styles.stats}>
                {[
                  { label: p.passport.countries === 1 ? "país" : "países", value: p.passport.countries },
                  { label: p.passport.stadiums === 1 ? "local" : "locais", value: p.passport.stadiums },
                  { label: p.passport.stamps === 1 ? "carimbo" : "carimbos", value: p.passport.stamps },
                ].map((s) => (
                  <View key={s.label} style={styles.stat}>
                    <Text style={styles.statValue}>{s.value}</Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>
              {p.passport.bySport.length > 0 && (
                <View style={styles.sports}>
                  {p.passport.bySport.map((s) => (
                    <View key={s.sport} style={styles.sport}>
                      <KitIcon name={SPORT_INFO[s.sport].icon} size={18} />
                      <Text style={styles.sportText}>
                        {SPORT_INFO[s.sport].label}: {s.stamps}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {p.passport.favoriteTeam && (
                <View style={styles.team}>
                  <TeamCrest team={p.passport.favoriteTeam} size={28} />
                  <Text style={type.corpo}>
                    Time do coração: <Text style={{ fontFamily: font.sansBold }}>{p.passport.favoriteTeam.name}</Text>
                  </Text>
                </View>
              )}
              {p.passport.achievements?.length > 0 && (
                <View style={styles.achievements}>
                  <Text style={[type.titulo, styles.achievementsTitle]}>Conquistas ({p.passport.achievements.length})</Text>
                  <AchievementGrid items={p.passport.achievements} showLocked={false} />
                </View>
              )}
            </View>
          ) : (
            <View style={styles.private}>
              <KitIcon name="lock" size={22} />
              <Text style={[type.suave, styles.flex]}>Perfil privado: o passaporte de {name} não aparece aqui.</Text>
            </View>
          )}
          <Text style={[type.titulo, styles.section]} accessibilityRole="header">
            Publicações
          </Text>
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <FlatList
        data={items}
        keyExtractor={(post) => post.id}
        renderItem={({ item }) => <PostCard post={item} />}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (!loading && cursor) load(cursor);
        }}
        ListEmptyComponent={
          !loading && !error && p ? <Text style={type.suave}>{p.me ? "Você ainda não publicou na comunidade." : `${name} ainda não publicou na comunidade.`}</Text> : undefined
        }
        ListFooterComponent={<LoadingFooter loading={loading} error={error} onRetry={() => load(items.length ? cursor : null)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  achievements: { gap: 8 },
  achievementsTitle: { fontSize: 18 },
  safe: { flex: 1, backgroundColor: colors.marfim },
  list: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, gap: 14 },
  header: { gap: 14 },
  flex: { flex: 1, minWidth: 0 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 },
  backText: { fontFamily: font.sansSemi, fontSize: 15, color: colors.estadio },
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.papel },
  name: { fontSize: 30, lineHeight: 34 },
  panel: { gap: 12, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  panelTitle: { fontSize: 22 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.campo, backgroundColor: "rgba(246,231,176,0.5)" },
  statValue: { fontFamily: font.display, fontSize: 32, color: colors.estadio },
  statLabel: { fontFamily: font.displayMedium, fontSize: 15, color: colors.estadio },
  sports: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sport: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: "rgba(18,58,50,0.2)" },
  sportText: { fontFamily: font.sans, fontSize: 14, color: colors.estadio },
  team: { flexDirection: "row", alignItems: "center", gap: 8 },
  private: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  section: { fontSize: 26 },
  error: { fontFamily: font.sans, fontSize: 15, color: colors.erro },
});
