import { REPORT_REASON_LABEL } from "@shared/community";
import { router, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { PendingTeam, PendingVenue, ReportedItem } from "@shared/api-types";
import { SPORT_INFO, SPORTS, VENUE_TYPES, type Sport, type VenueType } from "@shared/sports";
import { Button } from "@/components/button";
import { KitIcon } from "@/components/kit-icon";
import { Screen } from "@/components/screen";
import { TextField } from "@/components/text-field";
import { Chip, TeamCrest } from "@/components/visit-bits";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLoad } from "@/lib/catalog";
import { communityApi, communityPhoto } from "@/lib/community";
import { moderationApi, type MergeTarget } from "@/lib/moderation";
import { formatDay } from "@/lib/visits";
import { colors, font, radius, type } from "@/theme";

/** Moderação de locais e times cadastrados e denúncias da comunidade (só moderadores; igual a /app/moderacao no web). */
export default function ModeracaoScreen() {
  const { token, user } = useAuth();
  const allowed = user?.role === "moderator" || user?.role === "admin";
  const { data, error, loading, reload } = useLoad(() => (allowed ? moderationApi(token).queue() : Promise.resolve(null)), [token, allowed]);
  const [tab, setTab] = useState<"locais" | "times" | "denuncias" | null>(null);
  // Abre na primeira aba com pendências: locais, times, denúncias (igual ao web)
  const current =
    tab ?? (data && !data.venues.length ? (data.teams.length ? "times" : data.reports.length ? "denuncias" : "locais") : "locais");
  const [notice, setNotice] = useState<string | null>(null);
  const done = (msg: string) => {
    setNotice(msg);
    reload();
  };

  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={8} style={styles.back}>
        <KitIcon name="back" size={22} />
        <Text style={styles.backText}>Voltar</Text>
      </Pressable>
      <Text style={[type.titulo, styles.title]} accessibilityRole="header">
        Moderação
      </Text>
      <Text style={type.suave}>Locais e times cadastrados pelos usuários e denúncias da comunidade.</Text>

      {!allowed ? (
        <Text style={styles.error}>Apenas moderadores.</Text>
      ) : loading && !data ? (
        <ActivityIndicator color={colors.estadio} />
      ) : error || !data ? (
        <Text style={styles.error}>{error ?? "Não foi possível carregar."}</Text>
      ) : (
        <>
          <View style={styles.wrap}>
            <Chip label={`Locais (${data.venues.length})`} active={current === "locais"} onPress={() => setTab("locais")} />
            <Chip label={`Times (${data.teams.length})`} active={current === "times"} onPress={() => setTab("times")} />
            <Chip label={`Denúncias (${data.reports.length})`} active={current === "denuncias"} onPress={() => setTab("denuncias")} />
          </View>
          {notice && (
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              {notice}
            </Text>
          )}
          {current === "locais" ? (
            data.venues.length ? (
              data.venues.map((v) => <VenueCard key={v.id} venue={v} onDone={done} />)
            ) : (
              <AllDone text="Nenhum local aguardando moderação." />
            )
          ) : current === "times" ? (
            data.teams.length ? (
              data.teams.map((t) => <TeamCard key={t.id} team={t} onDone={done} />)
            ) : (
              <AllDone text="Nenhum time aguardando moderação." />
            )
          ) : data.reports.length ? (
            data.reports.map((r) => <ReportCard key={`${r.kind}-${r.id}`} item={r} onDone={done} />)
          ) : (
            <AllDone text="Nenhuma denúncia em aberto." />
          )}
        </>
      )}
    </Screen>
  );
}

function AllDone({ text }: { text: string }) {
  return (
    <View style={styles.allDone}>
      <KitIcon name="stamp-visita" size={44} />
      <Text style={[type.titulo, styles.name]}>Tudo em dia</Text>
      <Text style={type.suave}>{text}</Text>
    </View>
  );
}

/** Conteúdo denunciado: manter (volta a aparecer) ou remover (com confirmação). */
function ReportCard({ item, onDone }: { item: ReportedItem; onDone: (msg: string) => void }) {
  const { token } = useAuth();
  const { busy, error, send } = useSend(onDone);
  const what = item.kind === "post" ? "Publicação" : "Comentário";
  const decide = (action: "keep" | "remove") =>
    send(
      async () => {
        await communityApi(token).resolveReport(item, { action });
        return { warning: null };
      },
      action === "keep" ? `${what} mantida: voltou a aparecer para todos.` : `${what} removida da comunidade.`,
    );

  return (
    <View style={styles.card}>
      <View style={styles.wrap}>
        <Text style={styles.pill}>{what}</Text>
        <Text style={[styles.pill, styles.pillAlert]}>
          {item.reportCount} {item.reportCount === 1 ? "denúncia" : "denúncias"}
        </Text>
      </View>
      {item.status === "hidden" && <Text style={[type.suave, styles.error, styles.small]}>Fora do ar até você decidir.</Text>}
      <Text style={[type.titulo, styles.name]}>{item.title}</Text>
      {item.excerpt && <Text style={type.corpo}>{item.excerpt}</Text>}
      {item.thumbUrls.length > 0 && (
        <View style={styles.row}>
          {item.thumbUrls.map((url) => (
            <Image key={url} source={communityPhoto(url, token, true)} style={styles.reportThumb} accessibilityIgnoresInvertColors />
          ))}
        </View>
      )}
      <Text style={[type.suave, styles.small]}>
        Por {item.author?.name ?? "conta apagada"} · primeira denúncia em {formatDay(item.firstReportAt.slice(0, 10))}
      </Text>
      <View style={styles.wrap}>
        {item.reasons.map((r) => (
          <Text key={r.reason} style={styles.reason}>
            {REPORT_REASON_LABEL[r.reason]} · {r.count}
          </Text>
        ))}
      </View>
      {item.notes.map((n, i) => (
        <Text key={i} style={[type.corpo, styles.note]}>
          “{n}”
        </Text>
      ))}
      <Text style={styles.link} accessibilityRole="link" onPress={() => router.push(`/comunidade/${item.postId}` as Href)}>
        Abrir a publicação
      </Text>
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.row}>
        <Button onPress={() => decide("keep")} disabled={busy} style={styles.flex}>
          Manter
        </Button>
        <Button
          variant="secundario"
          disabled={busy}
          style={styles.flex}
          onPress={() =>
            Alert.alert("Remover?", "Some para todos; o autor ainda vê, com o aviso “removida pela moderação”.", [
              { text: "Voltar", style: "cancel" },
              { text: "Remover", style: "destructive", onPress: () => decide("remove") },
            ])
          }
        >
          Remover
        </Button>
      </View>
    </View>
  );
}

const VENUE_TYPE_LABEL: Record<VenueType, string> = { ginasio: "Ginásio", arena: "Arena", estadio: "Estádio" };

function useSend(onDone: (msg: string) => void) {
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  async function send(run: () => Promise<{ warning: string | null }>, success: string) {
    setState({ busy: true, error: null });
    try {
      const r = await run();
      setState({ busy: false, error: null });
      onDone(r.warning ? `${success} ${r.warning}` : success);
    } catch (error) {
      const message =
        error instanceof ApiRequestError ? (Object.values(error.body.fields ?? {}).flat()[0] ?? error.message) : "Não foi possível salvar.";
      setState({ busy: false, error: message });
    }
  }
  return { ...state, send };
}

const meta = (p: { author: string | null; createdAt: string; uses: number }) =>
  `Por ${p.author ?? "conta apagada"} em ${formatDay(p.createdAt.slice(0, 10))} · ${p.uses} ${p.uses === 1 ? "carimbo" : "carimbos"}`;

function confirmReject(name: string, onYes: () => void) {
  Alert.alert("Recusar?", `“${name}” some para os outros usuários; os carimbos do autor continuam funcionando.`, [
    { text: "Voltar", style: "cancel" },
    { text: "Recusar", style: "destructive", onPress: onYes },
  ]);
}

function MergeBox({
  kind,
  pendingId,
  duplicates,
  busy,
  onMerge,
}: {
  kind: "local" | "time";
  pendingId: string;
  duplicates: MergeTarget[];
  busy: boolean;
  onMerge: (t: MergeTarget) => void;
}) {
  const { token } = useAuth();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<MergeTarget[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => moderationApi(token).targets(kind, pendingId, term, controller.signal).then(setResults, () => {}), 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [token, q, kind, pendingId]);

  const list = [...duplicates, ...(q.trim().length >= 2 ? results.filter((r) => !duplicates.some((d) => d.id === r.id)) : [])];
  return (
    <View style={styles.mergeBox}>
      <Text style={styles.label}>{duplicates.length ? "Possíveis duplicados" : "É duplicado de outro cadastro?"}</Text>
      {list.map((t) => (
        <View key={t.id} style={styles.mergeRow}>
          {kind === "time" && <TeamCrest team={t.crestUrl ? { crestUrl: t.crestUrl } : null} size={22} />}
          <Text style={[type.corpo, styles.flex]} numberOfLines={1}>
            {t.name}
            {t.city ? ` · ${t.city}` : ""}
          </Text>
          <Pressable onPress={() => onMerge(t)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Mesclar com ${t.name}`} hitSlop={8}>
            <Text style={styles.link}>Mesclar</Text>
          </Pressable>
        </View>
      ))}
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Mesclar com outro… (busque pelo nome)"
        placeholderTextColor={colors.suave}
        accessibilityLabel="Buscar cadastro aprovado para mesclar"
        style={styles.input}
      />
      <Text style={[type.suave, styles.small]}>Mesclar move os carimbos para o cadastro escolhido e apaga este.</Text>
    </View>
  );
}

function VenueCard({ venue: v, onDone }: { venue: PendingVenue; onDone: (msg: string) => void }) {
  const { token } = useAuth();
  const { busy, error, send } = useSend(onDone);
  const [name, setName] = useState(v.name);
  const [city, setCity] = useState(v.city);
  const [uf, setUf] = useState(v.state ?? "");
  const [venueType, setVenueType] = useState<VenueType>(v.venueType);
  const [sports, setSports] = useState<Sport[]>(v.sports);
  const api = moderationApi(token);

  function approve() {
    const edits: Record<string, unknown> = {};
    if (name.trim() !== v.name) edits.name = name.trim();
    if (city.trim() !== v.city) edits.city = city.trim();
    if ((uf.trim() || null) !== v.state) edits.state = uf.trim() || null;
    if (venueType !== v.venueType) edits.venueType = venueType;
    if (sports.join() !== v.sports.join()) edits.sports = sports;
    send(() => api.venue(v.id, { action: "approve", edits }), `“${name.trim()}” aprovado.`);
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <KitIcon name={v.venueType === "estadio" ? "stadium" : "arena"} size={36} />
        <View style={styles.flex}>
          <Text style={[type.titulo, styles.name]}>{v.name}</Text>
          <Text style={type.suave}>
            {[v.city, v.state].filter(Boolean).join(" - ")} · {v.country}
          </Text>
          {v.lat != null && v.lng != null && (
            <Pressable
              onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lng}#map=17/${v.lat}/${v.lng}`)}
              accessibilityRole="link"
              hitSlop={6}
            >
              <Text style={styles.link}>Ver no mapa</Text>
            </Pressable>
          )}
          <Text style={[type.suave, styles.small]}>{meta(v)}</Text>
          {v.lat == null && <Text style={styles.error}>Sem localização: não aparece nas listas até ganhar uma.</Text>}
        </View>
      </View>
      <TextField label="Nome" value={name} onChangeText={setName} maxLength={120} />
      <TextField label="Cidade" value={city} onChangeText={setCity} maxLength={80} />
      <TextField label="UF" value={uf} onChangeText={setUf} maxLength={40} autoCapitalize="characters" />
      <Text style={styles.label}>Tipo</Text>
      <View style={styles.wrap}>
        {VENUE_TYPES.map((t) => (
          <Chip key={t} label={VENUE_TYPE_LABEL[t]} active={venueType === t} onPress={() => setVenueType(t)} />
        ))}
      </View>
      <Text style={styles.label}>Esportes</Text>
      <View style={styles.wrap}>
        {SPORTS.map((s) => (
          <Chip
            key={s}
            label={SPORT_INFO[s].label}
            icon={SPORT_INFO[s].icon}
            active={sports.includes(s)}
            onPress={() => setSports((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]))}
          />
        ))}
      </View>
      <MergeBox
        kind="local"
        pendingId={v.id}
        duplicates={v.duplicates}
        busy={busy}
        onMerge={(t) => send(() => api.venue(v.id, { action: "merge", targetId: t.id }), `“${v.name}” mesclado com “${t.name}”.`)}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button loading={busy} onPress={approve}>
        Aprovar
      </Button>
      <Button variant="secundario" disabled={busy} onPress={() => confirmReject(v.name, () => send(() => api.venue(v.id, { action: "reject" }), `“${v.name}” recusado.`))}>
        Recusar
      </Button>
    </View>
  );
}

function TeamCard({ team: t, onDone }: { team: PendingTeam; onDone: (msg: string) => void }) {
  const { token } = useAuth();
  const { busy, error, send } = useSend(onDone);
  const [name, setName] = useState(t.name);
  const [shortName, setShortName] = useState(t.shortName ?? "");
  const api = moderationApi(token);
  const teamEdits = () => {
    const edits: { name?: string; shortName?: string | null } = {};
    if (name.trim() !== t.name) edits.name = name.trim();
    if ((shortName.trim() || null) !== t.shortName) edits.shortName = shortName.trim() || null;
    return edits;
  };

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <TeamCrest team={t.crestUrl ? { crestUrl: t.crestUrl } : null} size={36} />
        <View style={styles.flex}>
          <Text style={[type.titulo, styles.name]}>{t.name}</Text>
          <View style={styles.sportLine}>
            <KitIcon name={SPORT_INFO[t.sport].icon} size={18} />
            <Text style={type.suave}>{SPORT_INFO[t.sport].label}</Text>
          </View>
          <Text style={[type.suave, styles.small]}>{meta(t)}</Text>
        </View>
      </View>
      <TextField label="Nome" value={name} onChangeText={setName} maxLength={80} />
      <TextField label="Nome curto (opcional)" value={shortName} onChangeText={setShortName} maxLength={40} />
      <MergeBox
        kind="time"
        pendingId={t.id}
        duplicates={t.duplicates}
        busy={busy}
        onMerge={(x) => send(() => api.team(t.id, { action: "merge", targetId: x.id }), `“${t.name}” mesclado com “${x.name}”.`)}
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button
        loading={busy}
        onPress={() => send(() => api.team(t.id, { action: "approve", edits: teamEdits() }), `“${name.trim()}” aprovado.`)}
      >
        Aprovar
      </Button>
      <Button variant="secundario" disabled={busy} onPress={() => confirmReject(t.name, () => send(() => api.team(t.id, { action: "reject" }), `“${t.name}” recusado.`))}>
        Recusar
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 },
  backText: { fontFamily: font.displaySemi, fontSize: 18, color: colors.estadio },
  title: { fontSize: 40 },
  row: { flexDirection: "row", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: radius.cartao,
    backgroundColor: colors.marfim,
    borderWidth: 1,
    borderColor: colors.linha,
  },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  sportLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  allDone: { alignItems: "center", gap: 6, padding: 24, borderRadius: radius.cartao, borderWidth: 1, borderStyle: "dashed", borderColor: colors.linha },
  name: { fontSize: 22 },
  label: { fontFamily: font.displaySemi, fontSize: 16, color: colors.estadio },
  small: { fontSize: 13 },
  error: { color: colors.erro },
  notice: { backgroundColor: colors.partida, borderRadius: radius.campo, padding: 10, color: colors.tinta },
  link: { fontFamily: font.displaySemi, fontSize: 15, color: colors.estadio, textDecorationLine: "underline" },
  pill: { fontFamily: font.displaySemi, fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: colors.estadio, backgroundColor: colors.partida, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  pillAlert: { color: colors.erro, backgroundColor: colors.branco },
  reportThumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.partida },
  reason: { fontFamily: font.sans, fontSize: 13, color: colors.estadio, borderWidth: 1, borderColor: "rgba(18,58,50,0.2)", backgroundColor: colors.branco, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  note: { fontSize: 14, borderLeftWidth: 4, borderLeftColor: colors.linha, paddingLeft: 10 },
  mergeBox: { gap: 8, padding: 10, borderRadius: radius.campo, backgroundColor: "rgba(246,231,176,0.5)", borderWidth: 1, borderColor: colors.linha },
  mergeRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40 },
  input: {
    minHeight: 44,
    borderRadius: radius.campo,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
    paddingHorizontal: 12,
    color: colors.tinta,
  },
});
