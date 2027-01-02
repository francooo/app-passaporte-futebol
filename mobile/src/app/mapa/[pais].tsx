import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, ScrollView, usePanGesture, usePinchGesture, useSimultaneousGestures } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
  SlideInDown,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  ZoomIn,
  type SharedValue,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import type { CountryMap, FirstDivisionPin } from "@shared/api-types";
import { centerOn, clampCamera, clusterPins, easeOutCubic, FOCUS_ZOOM, homeCamera, lerpCamera, MAX_ZOOM, MIN_ZOOM, zoomIntoCluster, type Camera, type Cluster } from "@shared/map-camera";
import { Button } from "@/components/button";
import { KitIcon } from "@/components/kit-icon";
import { PhotoCreditLine } from "@/components/stadium-bits";
import { TeamCrest } from "@/components/team-crest";
import { useAuth } from "@/lib/auth-context";
import { catalogApi, useLoad } from "@/lib/catalog";
import { visitsApi } from "@/lib/visits";
import { remoteImage } from "@/lib/remote-image";
import { colors, font, radius, type } from "@/theme";

/** Raio do pino da 1ª divisão (px): alvo de toque de 48 px. */
const PIN_R = 24;
const FLY_MS = 650;
const number = new Intl.NumberFormat("pt-BR");

type PxPin = FirstDivisionPin & { px: number; py: number };

/**
 * Mapa do país: estádios da 1ª divisão com miniatura (zoom + card); demais estádios como pontos.
 * Mesma API do site (/api/catalog/countries/:iso3/map) e mesma matemática de câmera (shared/map-camera).
 */
export default function CountryMapScreen() {
  const { pais } = useLocalSearchParams<{ pais: string }>();
  const iso3 = (pais ?? "").toUpperCase();
  const { data, error, loading, reload } = useLoad(() => catalogApi.countryMap(iso3), [iso3]);
  const { token } = useAuth();
  // Estádios carimbados pelo usuário (selo nos pinos e na lista); sem rede, o mapa funciona sem o selo
  const visited = useLoad(() => visitsApi(token).visited(), [token]);
  const stamped = useMemo(() => new Set(visited.data?.stadiumIds ?? []), [visited.data]);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaView style={styles.safe} edges={["top"]}>
        {loading ? (
          <ActivityIndicator color={colors.estadio} style={styles.loading} />
        ) : error || !data ? (
          <View style={styles.content}>
            <BackLink />
            <Text style={styles.error}>{error ?? "País não encontrado."}</Text>
            <Button variant="secundario" onPress={reload}>
              Tentar de novo
            </Button>
          </View>
        ) : (
          <CountryMapView data={data} selected={selected} onSelect={setSelected} stamped={stamped} />
        )}
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

function BackLink() {
  return (
    <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={styles.back}>
      <KitIcon name="back" size={22} />
      <Text style={styles.backText}>Voltar</Text>
    </Pressable>
  );
}

function CountryMapView({
  data,
  selected,
  onSelect,
  stamped,
}: {
  data: CountryMap;
  selected: string | null;
  onSelect: (id: string | null) => void;
  stamped: Set<string>;
}) {
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [, , VW, VH] = data.viewBox.split(" ").map(Number);
  // Caixa do mapa na largura toda da tela; o país (VW × VH) fica inteiro e centralizado nela,
  // e os países vizinhos preenchem a sobra
  const boxW = screenW;
  const boxH = Math.min(screenH * 0.62, 640);
  const s = Math.min(boxW / VW, boxH / VH); // px por unidade do mapa
  const contentW = VW * s;
  const contentH = VH * s;
  const home = useMemo(() => homeCamera(boxW, boxH, contentW, contentH), [boxW, boxH, contentW, contentH]);
  const reduceMotion = useReducedMotion();

  const k = useSharedValue(1);
  const tx = useSharedValue(home.tx);
  const ty = useSharedValue(home.ty);
  const [zoom, setZoom] = useState(1);
  const [chooser, setChooser] = useState<Cluster<PxPin> | null>(null);
  const [before, setBefore] = useState<Camera | null>(null);

  const pins = useMemo<PxPin[]>(() => data.firstDivision.map((p) => ({ ...p, px: p.x * s, py: p.y * s, x: p.x * s, y: p.y * s })), [data.firstDivision, s]);
  const selectedPin = pins.find((p) => p.stadium.id === selected) ?? null;

  const camera = useCallback((): Camera => ({ k: k.value, tx: tx.value, ty: ty.value }), [k, tx, ty]);
  // Voo: um progresso 0→1 guia a câmera (centro em linha reta, zoom logarítmico); um gesto interrompe
  const progress = useSharedValue(1);
  const from = useSharedValue<Camera>(home);
  const to = useSharedValue<Camera>(home);
  useAnimatedReaction(
    () => progress.value,
    (p, prev) => {
      if (prev == null || p === prev) return;
      const c = lerpCamera(from.value, to.value, easeOutCubic(p), boxW, boxH);
      k.value = c.k;
      tx.value = c.tx;
      ty.value = c.ty;
    },
  );
  const flyTo = useCallback(
    (target: Camera) => {
      from.value = { k: k.value, tx: tx.value, ty: ty.value };
      to.value = target;
      progress.value = 0;
      progress.value = withTiming(1, { duration: reduceMotion ? 0 : FLY_MS, easing: Easing.linear }, (done) => {
        if (done) scheduleOnRN(setZoom, target.k);
      });
    },
    [k, tx, ty, from, to, progress, reduceMotion],
  );

  const open = useCallback(
    (id: string) => {
      const pin = pins.find((p) => p.stadium.id === id);
      if (!pin) return;
      setChooser(null);
      if (!before) setBefore(camera());
      const target = centerOn(pin, Math.max(k.value, FOCUS_ZOOM), boxW, boxH, contentW, contentH);
      flyTo(target);
      onSelect(id);
    },
    [pins, before, camera, k, boxW, boxH, contentW, contentH, flyTo, onSelect],
  );

  const close = useCallback(() => {
    onSelect(null);
    if (before) flyTo(before);
    setBefore(null);
  }, [before, flyTo, onSelect]);

  // Botão Voltar do Android fecha o card antes de sair da tela
  useEffect(() => {
    if (!selected) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [selected, close]);

  const pan = usePanGesture({
    minDistance: 6,
    onActivate: () => {
      "worklet";
      cancelAnimation(progress);
    },
    onUpdate: (e) => {
      "worklet";
      const c = clampCamera({ k: k.value, tx: tx.value + e.changeX, ty: ty.value + e.changeY }, boxW, boxH, contentW, contentH);
      tx.value = c.tx;
      ty.value = c.ty;
    },
  });
  const pinch = usePinchGesture({
    onActivate: () => {
      "worklet";
      cancelAnimation(progress);
    },
    onUpdate: (e) => {
      "worklet";
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k.value * e.scaleChange));
      const ratio = next / k.value;
      const c = clampCamera(
        { k: next, tx: e.focalX - (e.focalX - tx.value) * ratio, ty: e.focalY - (e.focalY - ty.value) * ratio },
        boxW,
        boxH,
        contentW,
        contentH,
      );
      tx.value = c.tx;
      ty.value = c.ty;
      k.value = next;
    },
    onDeactivate: () => {
      "worklet";
      scheduleOnRN(setZoom, k.value);
    },
  });
  const gestures = useSimultaneousGestures(pan, pinch);

  const layer = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: k.value }] }));

  const clusters = useMemo(
    () => clusterPins(pins.filter((p) => p.stadium.id !== selected), (PIN_R * 2) / zoom),
    [pins, selected, zoom],
  );

  const openCluster = (c: Cluster<PxPin>) => {
    const zoom = zoomIntoCluster(c.items, PIN_R * 2, k.value, boxW, boxH);
    if (!zoom) setChooser(c);
    else {
      setChooser(null);
      flyTo(centerOn(zoom.center, zoom.k, boxW, boxH, contentW, contentH));
    }
  };

  const zoomBy = (factor: number) => {
    const c = camera();
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k * factor));
    const cx = boxW / 2;
    const cy = boxH / 2;
    flyTo(centerOn({ x: (cx - c.tx) / c.k, y: (cy - c.ty) / c.k }, next, boxW, boxH, contentW, contentH));
  };

  const [onlyStamped, setOnlyStamped] = useState(false);
  const allRows = useMemo(
    () => pins.flatMap((pin) => pin.clubs.map((club) => ({ club, pin }))).sort((a, b) => a.club.name.localeCompare(b.club.name, "pt-BR")),
    [pins],
  );
  const rows = onlyStamped ? allRows.filter((r) => stamped.has(r.pin.stadium.id)) : allRows;
  const stampedCount = pins.filter((p) => stamped.has(p.stadium.id)).length;
  const dotR = 3.5 / (s * zoom);

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackLink />
        <View>
          <Text style={[type.titulo, styles.title]} accessibilityRole="header">
            {data.country.name}
          </Text>
          <Text style={type.suave}>
            {data.league ? `1ª divisão · ${data.league.name} · ${data.league.clubCount} clubes` : "A 1ª divisão deste país ainda não está definida no catálogo."}
          </Text>
        </View>

        <View style={styles.mapBox}>
          <GestureDetector gesture={gestures}>
            <View style={[styles.map, { width: boxW, height: boxH }]} accessibilityLabel={`Mapa de ${data.country.name}`}>
              <Animated.View style={[styles.layer, { width: contentW, height: contentH }, layer]}>
                {/* O Svg cobre a janela inteira no zoom 1 (não só o país): os vizinhos aparecem na sobra */}
                <Svg
                  viewBox={`${-home.tx / s} ${-home.ty / s} ${boxW / s} ${boxH / s}`}
                  width={boxW}
                  height={boxH}
                  style={{ position: "absolute", left: -home.tx, top: -home.ty }}
                >
                  <Path d={data.neighbors} fill="#F1EEE3" stroke="#B9C6BE" strokeWidth={0.75 / (s * zoom)} />
                  <Path d={data.outline} fill={colors.estadio} stroke={colors.ingresso} strokeWidth={1 / (s * zoom)} />
                  {data.others.map((o) => (
                    <Circle key={o.id} cx={o.x} cy={o.y} r={dotR} fill={colors.marfim} stroke={colors.estadio} strokeWidth={dotR * 0.35} />
                  ))}
                </Svg>
              </Animated.View>

              {clusters.map((c) =>
                c.items.length === 1 ? (
                  <PinView key={c.items[0].stadium.id} pin={c.items[0]} k={k} tx={tx} ty={ty} stamped={stamped.has(c.items[0].stadium.id)} onPress={() => open(c.items[0].stadium.id)} />
                ) : (
                  <ClusterView key={c.items.map((i) => i.stadium.id).join("-")} cluster={c} k={k} tx={tx} ty={ty} onPress={() => openCluster(c)} />
                ),
              )}
              {selectedPin && <PinView pin={selectedPin} k={k} tx={tx} ty={ty} stamped={stamped.has(selectedPin.stadium.id)} onPress={() => {}} active />}

              <View style={styles.zoomBar}>
                <Pressable onPress={() => zoomBy(2)} accessibilityRole="button" accessibilityLabel="Aproximar" style={styles.zoomBtn}>
                  <Text style={styles.zoomText}>+</Text>
                </Pressable>
                <Pressable onPress={() => zoomBy(0.5)} accessibilityRole="button" accessibilityLabel="Afastar" style={[styles.zoomBtn, styles.zoomSep]}>
                  <Text style={styles.zoomText}>−</Text>
                </Pressable>
                <Pressable onPress={() => flyTo(home)} accessibilityRole="button" accessibilityLabel="Ver o país inteiro" style={[styles.zoomBtn, styles.zoomSep]}>
                  <KitIcon name="globe" size={18} />
                </Pressable>
              </View>
            </View>
          </GestureDetector>
          <Text style={[styles.small, styles.legend]}>Pinos: 1ª divisão (toque para ver o estádio) · ✓ verde: você já carimbou · Pontos: outros estádios · Mapa: Natural Earth</Text>
        </View>

        {chooser && (
          <View style={styles.chooser}>
            <Text style={[type.rotulo, styles.small]}>{chooser.items.length} estádios aqui</Text>
            {chooser.items.map((it) => (
              <Pressable key={it.stadium.id} onPress={() => open(it.stadium.id)} accessibilityRole="button" style={styles.row}>
                <TeamCrest team={it.clubs[0] ?? null} size={28} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {it.clubs.map((c) => c.shortName ?? c.name).join(" / ")}
                  </Text>
                  <Text style={type.suave} numberOfLines={1}>
                    {it.stadium.name}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}

        {data.league && (
          <View style={styles.list}>
            <Text style={[type.titulo, styles.subtitle]} accessibilityRole="header">
              1ª divisão
            </Text>
            <View style={styles.visitedBar}>
              <Text style={styles.rowTitle}>{`Você carimbou ${stampedCount} de ${pins.length} ${pins.length === 1 ? "estádio" : "estádios"}`}</Text>
              <Pressable
                onPress={() => setOnlyStamped((v) => !v)}
                disabled={stampedCount === 0 && !onlyStamped}
                accessibilityRole="button"
                accessibilityState={{ selected: onlyStamped, disabled: stampedCount === 0 && !onlyStamped }}
                style={[styles.filterChip, onlyStamped && styles.filterChipOn, stampedCount === 0 && !onlyStamped && styles.disabled]}
              >
                <KitIcon name="stamp-visita" size={18} />
                <Text style={styles.filterText}>Só visitados</Text>
              </Pressable>
            </View>
            {pins.length > 0 && (
              <View style={styles.progressTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.round((stampedCount / pins.length) * 100)}%` },
                    stampedCount >= pins.length && styles.progressDone,
                  ]}
                />
              </View>
            )}
            {rows.map(({ club, pin }) => (
              <Pressable
                key={`${club.name}-${pin.stadium.id}`}
                onPress={() => open(pin.stadium.id)}
                accessibilityRole="button"
                accessibilityLabel={`${club.name}, ${pin.stadium.name}`}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <TeamCrest team={club} size={32} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {club.name}
                  </Text>
                  <Text style={type.suave} numberOfLines={1}>
                    {pin.stadium.name}
                  </Text>
                </View>
                {stamped.has(pin.stadium.id) && (
                  <View style={styles.check} accessibilityLabel="Você já carimbou">
                    <Text style={styles.checkText}>✓</Text>
                  </View>
                )}
              </Pressable>
            ))}
            {!onlyStamped && data.clubsWithoutPin.map((club) => (
              <View key={`sem-${club.name}`} style={[styles.row, styles.rowMuted]}>
                <TeamCrest team={club} size={32} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{club.name}</Text>
                  <Text style={type.suave}>Estádio fora do mapa ou não catalogado</Text>
                </View>
              </View>
            ))}
            <Text style={styles.small}>
              {data.league.source.startsWith("api-football-")
                ? `Fonte: API-Football, lista da temporada ${data.league.source.slice("api-football-".length)}. Pode não refletir acessos e rebaixamentos mais recentes.`
                : `Fonte: ${data.league.source === "football-data" ? "football-data.org" : "Wikidata"}. Acessos e rebaixamentos entram na atualização diária.`}
            </Text>
          </View>
        )}
      </ScrollView>

      {selectedPin && <StadiumCard pin={selectedPin} stamped={stamped.has(selectedPin.stadium.id)} onClose={close} />}
    </View>
  );
}

function usePinStyle(pin: { x: number; y: number }, k: SharedValue<number>, tx: SharedValue<number>, ty: SharedValue<number>, r: number) {
  return useAnimatedStyle(() => ({
    transform: [{ translateX: pin.x * k.value + tx.value - r }, { translateY: pin.y * k.value + ty.value - r }],
  }));
}

function PinView({
  pin,
  k,
  tx,
  ty,
  onPress,
  active,
  stamped,
}: {
  pin: PxPin;
  k: SharedValue<number>;
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  onPress: () => void;
  active?: boolean;
  stamped?: boolean;
}) {
  const r = active ? PIN_R * 1.2 : PIN_R;
  const style = usePinStyle(pin, k, tx, ty, r);
  const club = pin.clubs[0];
  const initials = (club?.shortName ?? club?.name ?? "?").slice(0, 3).toUpperCase();
  return (
    <Animated.View style={[styles.pinWrap, { width: r * 2, height: r * 2 }, style]} entering={ZoomIn.springify()}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${pin.clubs.map((c) => c.shortName ?? c.name).join(" / ")}, ${pin.stadium.name}${stamped ? " (você já carimbou)" : ""}`}
        style={[styles.pin, { width: r * 2, height: r * 2, borderRadius: r }, active && styles.pinActive]}
      >
        {pin.stadium.thumbUrl ? (
          <Image source={remoteImage(pin.stadium.thumbUrl)} style={{ width: r * 2 - 6, height: r * 2 - 6, borderRadius: r }} resizeMode="cover" />
        ) : (
          <View style={[styles.pinFallback, { width: r * 2 - 6, height: r * 2 - 6, borderRadius: r }]}>
            <Text style={styles.pinInitials}>{initials}</Text>
          </View>
        )}
      </Pressable>
      {club?.crestUrl && (
        <View style={styles.pinCrest} pointerEvents="none">
          <TeamCrest team={club} size={16} />
        </View>
      )}
      {stamped && (
        <View style={styles.pinCheck} pointerEvents="none">
          <Text style={styles.pinCheckText}>✓</Text>
        </View>
      )}
    </Animated.View>
  );
}

function ClusterView({ cluster, k, tx, ty, onPress }: { cluster: Cluster<PxPin>; k: SharedValue<number>; tx: SharedValue<number>; ty: SharedValue<number>; onPress: () => void }) {
  const style = usePinStyle(cluster, k, tx, ty, PIN_R);
  return (
    <Animated.View style={[styles.pinWrap, { width: PIN_R * 2, height: PIN_R * 2 }, style]} entering={ZoomIn}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${cluster.items.length} estádios da 1ª divisão. Toque para aproximar.`}
        style={styles.cluster}
      >
        <Text style={styles.clusterText}>{cluster.items.length}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** Card que sobe: foto, escudo com mola e os dados em sequência. */
function StadiumCard({ pin, stamped, onClose }: { pin: FirstDivisionPin; stamped: boolean; onClose: () => void }) {
  const s = pin.stadium;
  const rows: Array<[string, string]> = [
    ["Capacidade", s.capacity != null ? number.format(s.capacity) : "não informada"],
    ["Inauguração", s.openedYear ? String(s.openedYear) : "não informada"],
  ];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(250)} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" />
      </Animated.View>
      <Animated.View entering={SlideInDown.duration(380).easing(Easing.out(Easing.cubic))} style={styles.card} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.cardContent}>
          <View>
            <View style={styles.photo}>
              {s.photo ? (
                <Animated.Image entering={FadeIn.duration(600)} source={remoteImage(s.photo.url)} style={styles.photoImg} resizeMode="cover" accessibilityLabel={`Foto do ${s.name}`} />
              ) : (
                <KitIcon name="stadium" size={56} />
              )}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" style={styles.close} hitSlop={8}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
            <View style={styles.crests}>
              {pin.clubs.map((c, i) => (
                <Animated.View key={c.name} entering={ZoomIn.springify().delay(120 + i * 80)} style={styles.crestBubble}>
                  <TeamCrest team={c} size={38} />
                </Animated.View>
              ))}
            </View>
          </View>
          <View style={styles.cardBody}>
            {s.photo && <PhotoCreditLine photo={s.photo} />}
            <Animated.View entering={FadeInDown.delay(180)}>
              <Text style={[type.rotulo, styles.small]}>1ª divisão · {pin.clubs.map((c) => c.name).join(" · ")}</Text>
              <Text style={[type.titulo, styles.cardTitle]} accessibilityRole="header">
                {s.name}
              </Text>
              {s.city && <Text style={type.suave}>{s.city}</Text>}
            </Animated.View>
            {stamped && (
              <Animated.View entering={FadeInDown.delay(220)} style={styles.stampedBadge}>
                <KitIcon name="stamp-visita" size={18} />
                <Text style={styles.stampedText}>Você já carimbou este estádio</Text>
              </Animated.View>
            )}
            <View style={styles.facts}>
              {rows.map(([label, value], i) => (
                <Animated.View key={label} entering={FadeInDown.delay(250 + i * 70)} style={styles.fact}>
                  <Text style={[type.rotulo, styles.small]}>{label}</Text>
                  <Text style={styles.factValue}>{value}</Text>
                </Animated.View>
              ))}
            </View>
            <Animated.View entering={FadeInDown.delay(400)} style={styles.actions}>
              <Button onPress={() => router.push({ pathname: "/estadio/[id]", params: { id: s.id } })}>Ver estádio</Button>
              <Button variant="secundario" icon={<KitIcon name="camera-ai" size={20} />} onPress={() => router.push({ pathname: "/registrar", params: { estadio: s.id } })}>
                Registrar visita
              </Button>
            </Animated.View>
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.marfim },
  loading: { paddingVertical: 48 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 16 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
  backText: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio },
  error: { fontFamily: font.sans, color: colors.erro },
  title: { fontSize: 32 },
  subtitle: { fontSize: 24 },
  small: { fontFamily: font.sans, fontSize: 12, color: colors.suave },
  legend: { paddingHorizontal: 20 },
  mapBox: { alignItems: "center", gap: 8, marginHorizontal: -20 },
  map: { overflow: "hidden", backgroundColor: "#D7E4EA" },
  layer: { position: "absolute", left: 0, top: 0, transformOrigin: "left top" },
  pinWrap: { position: "absolute", left: 0, top: 0 },
  pin: { alignItems: "center", justifyContent: "center", backgroundColor: colors.ingresso, borderWidth: 1.5, borderColor: colors.estadio, overflow: "hidden" },
  pinActive: { backgroundColor: colors.branco, borderWidth: 2 },
  pinFallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.estadioClaro },
  pinInitials: { fontFamily: font.display, fontSize: 13, color: colors.ingresso },
  pinCrest: { position: "absolute", right: -4, bottom: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.branco, borderWidth: 1, borderColor: colors.estadio, alignItems: "center", justifyContent: "center" },
  cluster: { flex: 1, borderRadius: PIN_R, backgroundColor: colors.ingresso, borderWidth: 3, borderColor: colors.estadio, alignItems: "center", justifyContent: "center" },
  clusterText: { fontFamily: font.display, fontSize: 20, color: colors.estadio },
  zoomBar: { position: "absolute", right: 8, top: 8, borderWidth: 2, borderColor: colors.estadio, borderRadius: 10, backgroundColor: colors.marfim, overflow: "hidden" },
  zoomBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  zoomSep: { borderTopWidth: 1, borderTopColor: "rgba(18,58,50,0.3)" },
  zoomText: { fontFamily: font.display, fontSize: 24, color: colors.estadio },
  chooser: { gap: 4, padding: 12, borderRadius: radius.cartao, borderWidth: 2, borderColor: colors.estadio, backgroundColor: colors.marfim },
  list: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingHorizontal: 10, borderRadius: radius.campo, backgroundColor: colors.branco, borderWidth: 1, borderColor: colors.linha },
  rowPressed: { backgroundColor: colors.partida },
  rowMuted: { opacity: 0.65 },
  progressTrack: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.linha },
  progressFill: { height: "100%", borderRadius: 4, backgroundColor: colors.estadioClaro },
  progressDone: { backgroundColor: colors.ingresso },
  visitedBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  filterChip: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  filterChipOn: { borderColor: colors.estadio, backgroundColor: colors.visita },
  filterText: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio },
  disabled: { opacity: 0.4 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.estadio, backgroundColor: colors.visita, alignItems: "center", justifyContent: "center" },
  checkText: { fontFamily: font.sansBold, fontSize: 12, color: colors.estadio },
  pinCheck: { position: "absolute", left: -4, top: -4, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.visita, borderWidth: 1, borderColor: colors.estadio, alignItems: "center", justifyContent: "center" },
  pinCheckText: { fontFamily: font.sansBold, fontSize: 11, color: colors.estadio, lineHeight: 13 },
  stampedBadge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.visita },
  stampedText: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio },
  rowTitle: { fontFamily: font.sansSemi, fontSize: 15, color: colors.estadio },
  backdrop: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(18,58,50,0.35)" },
  card: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "85%", backgroundColor: colors.marfim, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 4, borderBottomWidth: 0, borderColor: colors.ingresso, overflow: "hidden" },
  cardContent: { paddingBottom: 32 },
  photo: { height: 190, backgroundColor: colors.partida, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  photoImg: { width: "100%", height: "100%" },
  close: { position: "absolute", right: 12, top: 12, width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.estadio, backgroundColor: colors.marfim, alignItems: "center", justifyContent: "center" },
  closeText: { fontFamily: font.display, fontSize: 22, color: colors.estadio },
  crests: { position: "absolute", left: 20, bottom: -28, flexDirection: "row", gap: 8 },
  crestBubble: { width: 60, height: 60, borderRadius: 30, borderWidth: 4, borderColor: colors.ingresso, backgroundColor: colors.branco, alignItems: "center", justifyContent: "center" },
  cardBody: { paddingHorizontal: 20, paddingTop: 40, gap: 12 },
  cardTitle: { fontSize: 28 },
  facts: { flexDirection: "row", gap: 8 },
  fact: { flex: 1, padding: 12, borderRadius: radius.campo, backgroundColor: colors.branco },
  factValue: { fontFamily: font.display, fontSize: 22, color: colors.estadio },
  actions: { gap: 8 },
});
