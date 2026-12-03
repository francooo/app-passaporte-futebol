import { POST_KIND_INFO, POST_KINDS, POST_LIMITS, shareTitle, type PostKind } from "@shared/community";
import { SPORT_INFO, SPORTS, type Sport } from "@shared/sports";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PostPhoto, StadiumSummary, VisitPhoto } from "@shared/api-types";
import { Button } from "@/components/button";
import { KitIcon } from "@/components/kit-icon";
import { place, StadiumThumb } from "@/components/stadium-bits";
import { TextField } from "@/components/text-field";
import { Chip } from "@/components/visit-bits";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { catalogApi } from "@/lib/catalog";
import { communityApi, communityPhoto } from "@/lib/community";
import { pickPhotos } from "@/lib/photos";
import { privatePhoto, visitsApi, type PickedPhoto } from "@/lib/visits";
import { colors, font, radius, type } from "@/theme";

type FormStadium = Pick<StadiumSummary, "id" | "name" | "city" | "state" | "country" | "thumbUrl" | "sports">;

/**
 * Nova publicação ou edição (?editar=<id>). Também abre a partir de um carimbo (?carimbo=<id>, "Compartilhar
 * na comunidade") ou da página de um local (?local=<id>).
 */
export default function NovaPublicacaoScreen() {
  const { editar, carimbo, local } = useLocalSearchParams<{ editar?: string; carimbo?: string; local?: string }>();
  const { token } = useAuth();
  const api = communityApi(token);
  const [ready, setReady] = useState(!editar && !carimbo && !local);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [kind, setKind] = useState<PostKind>(carimbo ? "momento" : "dica");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sport, setSport] = useState<Sport | null>(null);
  const [stadium, setStadium] = useState<FormStadium | null>(null);
  const [existing, setExisting] = useState<PostPhoto[]>([]);
  const [stamp, setStamp] = useState<{ id: string; photos: VisitPhoto[] } | null>(null);
  const [stampChosen, setStampChosen] = useState<string[]>([]);
  const [picked, setPicked] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Carrega o que vai preencher o formulário (publicação a editar, carimbo ou local)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (editar) {
          const p = await api.get(editar);
          if (!active) return;
          setKind(p.kind);
          setTitle(p.title);
          setBody(p.body ?? "");
          setSport(p.sport);
          setExisting(p.photos);
          if (p.stadium) {
            const s = await catalogApi.stadium(p.stadium.id).catch(() => null);
            if (active && s) setStadium(s);
          }
        } else if (carimbo) {
          const v = await visitsApi(token).get(carimbo);
          if (!active) return;
          setTitle(
            shareTitle({ kind: v.kind, stadiumName: v.stadium.name, home: v.home?.name ?? null, away: v.away?.name ?? null, homeScore: v.homeScore, awayScore: v.awayScore }),
          );
          setSport(v.sport);
          if (!v.stadium.pending) setStadium({ ...v.stadium, sports: [v.sport] });
          setStamp({ id: v.id, photos: v.photos });
          setStampChosen(v.photos.slice(0, POST_LIMITS.maxPhotos).map((p) => p.id));
        } else if (local) {
          const s = await catalogApi.stadium(local);
          if (!active) return;
          setStadium(s);
          if (s.sports.length === 1) setSport(s.sports[0]);
        }
        if (active) setReady(true);
      } catch (e) {
        if (active) setLoadError(e instanceof ApiRequestError ? e.message : "Não foi possível carregar.");
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editar, carimbo, local, token]);

  const free = POST_LIMITS.maxPhotos - existing.length - stampChosen.length - picked.length;

  async function addPhotos() {
    try {
      const list = await pickPhotos(free);
      if (list.length) setPicked((p) => [...p, ...list].slice(0, POST_LIMITS.maxPhotos));
    } catch (e) {
      setErrors((x) => ({ ...x, form: (e as Error).message }));
    }
  }

  function removeExisting(photo: PostPhoto) {
    Alert.alert("Remover foto", "Remover esta foto da publicação?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: async () => {
          try {
            await api.removePhoto(photo.id);
            setExisting((list) => list.filter((p) => p.id !== photo.id));
          } catch (e) {
            setErrors((x) => ({ ...x, form: (e as Error).message }));
          }
        },
      },
    ]);
  }

  async function submit() {
    if (title.trim().length < POST_LIMITS.titleMin) {
      setErrors({ title: `O título precisa de pelo menos ${POST_LIMITS.titleMin} letras.` });
      return;
    }
    setErrors({});
    setBusy(editar ? "Salvando…" : "Publicando…");
    const payload = { kind, title: title.trim(), body: body.trim() || null, sport, stadiumId: stadium?.id ?? null };
    let id = editar ?? "";
    try {
      if (editar) await api.update(editar, payload);
      else id = (await api.create({ ...payload, visitId: stamp?.id ?? null })).id;
    } catch (e) {
      const fields = e instanceof ApiRequestError ? e.body.fields ?? {} : {};
      setErrors({
        title: fields.title?.[0],
        stadiumId: fields.stadiumId?.[0],
        form: e instanceof ApiRequestError ? e.message : "Algo deu errado. Tente de novo.",
      });
      setBusy(null);
      return;
    }
    // A publicação já existe: se alguma foto falhar, abre mesmo assim (dá para tentar de novo em Editar)
    let failed = 0;
    if (stamp && stampChosen.length && !editar) {
      setBusy("Levando as fotos do carimbo…");
      await api.copyVisitPhotos(id, stampChosen).catch(() => failed++);
    }
    for (const [i, photo] of picked.entries()) {
      setBusy(`Enviando foto ${i + 1} de ${picked.length}…`);
      try {
        await api.addPhoto(id, photo);
      } catch {
        failed++;
      }
    }
    setBusy(null);
    router.replace({ pathname: "/comunidade/[id]", params: { id, ...(failed ? { fotos: "falhou" } : {}) } } as unknown as Href);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={styles.back}>
            <KitIcon name="back" size={22} />
            <Text style={styles.backText}>Voltar</Text>
          </Pressable>
          <Text style={[type.titulo, styles.title]} accessibilityRole="header">
            {editar ? "Editar publicação" : "Nova publicação"}
          </Text>

          {loadError ? (
            <Text style={styles.error}>{loadError}</Text>
          ) : !ready ? (
            <ActivityIndicator color={colors.estadio} style={{ paddingVertical: 48 }} />
          ) : (
            <>
              <View style={styles.section}>
                <Text style={styles.label}>O que você quer compartilhar?</Text>
                <View style={styles.kinds}>
                  {POST_KINDS.map((k) => {
                    const active = kind === k;
                    return (
                      <Pressable
                        key={k}
                        onPress={() => setKind(k)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        style={[styles.kind, active && styles.kindActive]}
                      >
                        <KitIcon name={POST_KIND_INFO[k].icon} size={24} />
                        <Text style={styles.kindText}>{POST_KIND_INFO[k].label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={type.suave}>{POST_KIND_INFO[kind].hint}</Text>
              </View>

              <TextField
                label="Título"
                value={title}
                onChangeText={setTitle}
                maxLength={POST_LIMITS.titleMax}
                placeholder={POST_KIND_INFO[kind].titleExample}
                error={errors.title}
              />

              <View style={styles.section}>
                <Text style={styles.label}>Texto (opcional)</Text>
                <TextInput
                  value={body}
                  onChangeText={setBody}
                  maxLength={POST_LIMITS.bodyMax}
                  multiline
                  placeholder="Conte os detalhes: horário, portão, transporte, preço…"
                  placeholderTextColor={colors.suave}
                  accessibilityLabel="Texto da publicação"
                  style={styles.textarea}
                />
                <Text style={[type.suave, styles.counter]}>
                  {body.length}/{POST_LIMITS.bodyMax}
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={styles.label}>Local (opcional)</Text>
                <VenuePicker
                  value={stadium}
                  onChange={(s) => {
                    setStadium(s);
                    if (s && s.sports.length === 1) setSport(s.sports[0]);
                  }}
                />
                {errors.stadiumId && <Text style={styles.error}>{errors.stadiumId}</Text>}
              </View>

              <View style={styles.section}>
                <Text style={styles.label}>Esporte (opcional)</Text>
                <View style={styles.chips}>
                  <Chip label="Nenhum" active={sport == null} onPress={() => setSport(null)} />
                  {SPORTS.map((s) => (
                    <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} active={sport === s} onPress={() => setSport(s)} />
                  ))}
                </View>
              </View>

              <View style={styles.section}>
                <Text style={styles.label}>Fotos (até {POST_LIMITS.maxPhotos})</Text>
                {stamp && stamp.photos.length > 0 && !editar && (
                  <>
                    <Text style={type.suave}>Fotos do carimbo: toque para escolher quais levar.</Text>
                    <View style={styles.grid}>
                      {stamp.photos.map((p, i) => {
                        const chosen = stampChosen.includes(p.id);
                        return (
                          <Pressable
                            key={p.id}
                            onPress={() => setStampChosen((list) => (chosen ? list.filter((x) => x !== p.id) : free > 0 ? [...list, p.id] : list))}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: chosen }}
                            accessibilityLabel={`Foto ${i + 1} do carimbo`}
                            style={[styles.thumbBox, chosen ? styles.thumbChosen : styles.thumbOff]}
                          >
                            <Image source={privatePhoto(p.thumbUrl, token)} style={styles.thumb} />
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}
                <View style={styles.grid}>
                  {existing.map((p, i) => (
                    <View key={p.id} style={styles.thumbBox}>
                      <Image source={communityPhoto(p.thumbUrl, token, true)} style={styles.thumb} />
                      <RemoveBadge label={`Remover foto ${i + 1}`} onPress={() => removeExisting(p)} />
                    </View>
                  ))}
                  {picked.map((p, i) => (
                    <View key={p.uri} style={styles.thumbBox}>
                      <Image source={{ uri: p.uri }} style={styles.thumb} />
                      <RemoveBadge label={`Remover nova foto ${i + 1}`} onPress={() => setPicked((list) => list.filter((_, j) => j !== i))} />
                    </View>
                  ))}
                </View>
                <Button variant="secundario" onPress={addPhotos} disabled={free <= 0 || !!busy} icon={<KitIcon name="camera-ai" size={22} />}>
                  Adicionar fotos
                </Button>
                <Text style={type.suave}>As fotos ficam públicas para quem usa o app. A localização (GPS) delas é removida no envio.</Text>
              </View>

              {errors.form && <Text style={styles.errorBox}>{errors.form}</Text>}
              {busy && <Text style={type.suave}>{busy}</Text>}
              <Button onPress={submit} loading={!!busy} icon={<KitIcon name={editar ? "stamp-visita" : "send"} size={22} />}>
                {editar ? "Salvar alterações" : "Publicar"}
              </Button>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RemoveBadge({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={styles.remove}>
      <Text style={styles.removeText}>×</Text>
    </Pressable>
  );
}

/** Busca de local do catálogo (só aprovados: cadastros em análise são privados de quem cadastrou). */
function VenuePicker({ value, onChange }: { value: FormStadium | null; onChange: (s: FormStadium | null) => void }) {
  const { token } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StadiumSummary[] | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });

  async function search() {
    const q = query.trim();
    if (q.length < 2) {
      setState({ loading: false, error: "Digite ao menos 2 letras do local ou da cidade." });
      return;
    }
    setState({ loading: true, error: null });
    try {
      const list = await visitsApi(token).searchStadiums(q);
      setResults(list.filter((s) => !s.pending));
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: (e as Error).message });
    }
  }

  if (value) {
    return (
      <View style={styles.selected}>
        <StadiumThumb url={value.thumbUrl} size={52} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.selectedName} numberOfLines={1}>
            {value.name}
          </Text>
          <Text style={type.suave} numberOfLines={1}>
            {place(value)} · {value.country}
          </Text>
        </View>
        <Pressable onPress={() => onChange(null)} accessibilityRole="button" hitSlop={8} style={styles.change}>
          <Text style={styles.changeText}>Trocar</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <KitIcon name="search" size={20} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={search}
            returnKeyType="search"
            placeholder="Ex.: Beira-Rio, Maracanãzinho…"
            placeholderTextColor={colors.suave}
            accessibilityLabel="Nome do local ou cidade"
            style={styles.searchInput}
          />
        </View>
        <Pressable onPress={search} accessibilityRole="button" style={styles.searchBtn}>
          {state.loading ? <ActivityIndicator color={colors.marfim} /> : <Text style={styles.searchBtnText}>Buscar</Text>}
        </Pressable>
      </View>
      {state.error && <Text style={styles.error}>{state.error}</Text>}
      {results &&
        (results.length ? (
          results.slice(0, 10).map((s) => (
            <Pressable key={s.id} onPress={() => onChange(s)} accessibilityRole="button" style={styles.result}>
              <StadiumThumb url={s.thumbUrl} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.selectedName} numberOfLines={1}>
                  {s.name}
                </Text>
                <Text style={type.suave} numberOfLines={1}>
                  {place(s)} · {s.country}
                </Text>
              </View>
            </Pressable>
          ))
        ) : (
          <Text style={type.suave}>Nenhum local encontrado. Tente outro nome ou a cidade.</Text>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.marfim },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 18 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 },
  backText: { fontFamily: font.sansSemi, fontSize: 15, color: colors.estadio },
  title: { fontSize: 34 },
  section: { gap: 8 },
  label: { fontFamily: font.displaySemi, fontSize: 19, color: colors.estadio },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  kind: {
    width: "48.5%",
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radius.campo,
    borderWidth: 2,
    borderColor: "rgba(18,58,50,0.2)",
    backgroundColor: colors.branco,
  },
  kindActive: { borderColor: colors.estadio, backgroundColor: colors.ingresso },
  kindText: { fontFamily: font.displaySemi, fontSize: 18, color: colors.estadio },
  textarea: {
    minHeight: 140,
    padding: 12,
    borderRadius: radius.campo,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
    fontFamily: font.sans,
    fontSize: 16,
    color: colors.tinta,
    textAlignVertical: "top",
  },
  counter: { textAlign: "right", fontSize: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumbBox: { width: 80, height: 80, borderRadius: 10, overflow: "visible" },
  thumbChosen: { borderWidth: 4, borderColor: colors.ingresso, borderRadius: 12 },
  thumbOff: { opacity: 0.5 },
  thumb: { width: "100%", height: "100%", borderRadius: 8, backgroundColor: colors.partida },
  remove: {
    position: "absolute",
    top: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
  },
  removeText: { fontSize: 20, lineHeight: 22, color: colors.estadio },
  selected: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.papel },
  selectedName: { fontFamily: font.displaySemi, fontSize: 18, color: colors.estadio },
  change: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  changeText: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio, textDecorationLine: "underline" },
  searchRow: { flexDirection: "row", gap: 8 },
  searchBox: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: radius.campo,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
  },
  searchInput: { flex: 1, minWidth: 0, fontFamily: font.sans, fontSize: 16, color: colors.tinta, paddingVertical: 10 },
  searchBtn: { minHeight: 48, minWidth: 84, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: radius.campo, backgroundColor: colors.estadio },
  searchBtnText: { fontFamily: font.displaySemi, fontSize: 17, color: colors.marfim },
  result: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  error: { fontFamily: font.sans, fontSize: 14, color: colors.erro },
  errorBox: { fontFamily: font.sans, fontSize: 15, color: colors.erro, padding: 12, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.erro, backgroundColor: colors.branco },
});
