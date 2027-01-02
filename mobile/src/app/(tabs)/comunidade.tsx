import { POST_KIND_INFO, POST_KINDS, type PostKind } from "@shared/community";
import { SPORT_INFO, SPORTS, type Sport } from "@shared/sports";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PostSummary } from "@shared/api-types";
import { Button } from "@/components/button";
import { LoadingFooter, PostCard } from "@/components/community-bits";
import { KitIcon } from "@/components/kit-icon";
import { Logo } from "@/components/logo";
import { Chip, EmptyState } from "@/components/visit-bits";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useReloadOnFocus } from "@/lib/catalog";
import { communityApi } from "@/lib/community";
import { colors, font, radius, type } from "@/theme";

/** Feed da Comunidade: Recentes ou Em alta, filtros por tipo, esporte e local (vindo da página do local), carregamento contínuo. */
export default function ComunidadeScreen() {
  const { token } = useAuth();
  const params = useLocalSearchParams<{ local?: string; localNome?: string }>();
  const local = params.local || null;
  const [following, setFollowing] = useState(false);
  const [order, setOrder] = useState<"recent" | "hot">("recent");
  const [kind, setKind] = useState<PostKind | null>(null);
  const [sport, setSport] = useState<Sport | null>(null);
  const [items, setItems] = useState<PostSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (next: string | null, mode: "replace" | "append" | "refresh") => {
      const id = ++requestId.current;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const page = await communityApi(token).feed({
          aba: following ? "seguindo" : undefined,
          ordem: order === "hot" ? "em-alta" : undefined,
          tipo: kind ?? undefined,
          esporte: sport ?? undefined,
          local: local ?? undefined,
          cursor: next ?? undefined,
        });
        if (id !== requestId.current) return; // resposta de um filtro antigo
        setItems((prev) => (mode === "append" ? [...prev, ...page.items.filter((p) => !prev.some((x) => x.id === p.id))] : page.items));
        setCursor(page.nextCursor);
        setLoaded(true);
      } catch (e) {
        if (id === requestId.current) setError(e instanceof ApiRequestError ? e.message : "Não foi possível carregar.");
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, following, order, kind, sport, local],
  );

  useEffect(() => {
    load(null, "replace");
  }, [load]);
  // Voltou de uma publicação nova/editada/excluída: atualiza a lista
  const refresh = useCallback(() => load(null, "refresh"), [load]);
  useReloadOnFocus(refresh);

  const filtered = Boolean(kind || sport || local);
  const header = (
    <View style={styles.header}>
      <Logo />
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          <Text style={[type.titulo, styles.title]} accessibilityRole="header">
            Comunidade
          </Text>
          <Text style={type.suave}>Dicas, perguntas e momentos de quem vive o esporte.</Text>
        </View>
      </View>
      <Button
        icon={<KitIcon name="plus" size={22} />}
        onPress={() => router.push((local ? { pathname: "/comunidade/nova", params: { local } } : "/comunidade/nova") as Href)}
      >
        Publicar
      </Button>
      {local && (
        <View style={styles.localBanner}>
          <KitIcon name="location-pin" size={20} />
          <Text style={[type.corpo, styles.flex]} numberOfLines={2}>
            Publicações sobre <Text style={styles.bold}>{params.localNome || "este local"}</Text>
          </Text>
          <Pressable onPress={() => router.setParams({ local: undefined, localNome: undefined })} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.clear}>Ver tudo</Text>
          </Pressable>
        </View>
      )}
      <View style={[styles.chips, styles.tabs]}>
        <Chip label="Todos" active={!following} onPress={() => setFollowing(false)} />
        <Chip label="Seguindo" icon="heart" active={following} onPress={() => setFollowing(true)} />
      </View>
      <View style={styles.chips}>
        <Chip label="Recentes" active={order === "recent"} onPress={() => setOrder("recent")} />
        <Chip label="Em alta" active={order === "hot"} onPress={() => setOrder("hot")} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollChips}>
        <Chip label="Tudo" active={!kind} onPress={() => setKind(null)} />
        {POST_KINDS.map((k) => (
          <Chip key={k} label={POST_KIND_INFO[k].plural} icon={POST_KIND_INFO[k].icon} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollChips}>
        <Chip label="Todos os esportes" active={!sport} onPress={() => setSport(null)} />
        {SPORTS.map((s) => (
          <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} active={sport === s} onPress={() => setSport(s)} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <SafeAreaView edges={["top"]} style={styles.safe}>
      <FlatList
        data={items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PostCard post={item} />}
        ListHeaderComponent={header}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (!loading && !refreshing && cursor && items.length > 0) load(cursor, "append");
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.estadio} colors={[colors.estadio]} />}
        ListEmptyComponent={
          loaded && !loading && !error ? (
            <EmptyState
              icon="community"
              title={following && !filtered ? "Ninguém por aqui ainda" : filtered ? "Nada por aqui ainda" : "A comunidade está começando"}
              text={
                following && !filtered
                  ? "As publicações de quem você segue aparecem aqui. Abra o perfil de alguém na comunidade e toque em Seguir."
                  : filtered
                  ? "Nenhuma publicação com esses filtros. Tente outro tipo ou esporte."
                  : "Compartilhe uma dica de acesso, pergunte algo ou mostre um momento do seu passaporte."
              }
            />
          ) : undefined
        }
        ListFooterComponent={<LoadingFooter loading={loading} error={error} onRetry={() => load(items.length ? cursor : null, items.length ? "append" : "replace")} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.marfim },
  list: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, gap: 14 },
  header: { gap: 14, marginBottom: 4 },
  titleRow: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  title: { fontSize: 40 },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: "row", gap: 8 },
  scrollChips: { gap: 8, paddingRight: 8 },
  tabs: { paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.linha },
  localBanner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.papel },
  bold: { fontFamily: font.sansBold },
  clear: { fontFamily: font.sansBold, fontSize: 14, color: colors.estadio, textDecorationLine: "underline" },
});
