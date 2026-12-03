import { POST_KIND_INFO, POST_LIMITS, REPORT_REASON_LABEL, REPORT_REASONS, type ReportReason } from "@shared/community";
import { timeAgo } from "@shared/relative-time";
import { SPORT_INFO } from "@shared/sports";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { ContentStatus, PostAuthor, PostKind, PostSummary } from "@shared/api-types";
import { useAuth } from "@/lib/auth-context";
import { communityApi, communityPhoto } from "@/lib/community";
import { colors, font, radius, type } from "@/theme";
import { Button } from "./button";
import { KitIcon } from "./kit-icon";

export const authorName = (author: PostAuthor) => author.name?.trim() || "Torcedor";

/** Foto do autor (Google) ou ícone padrão. */
export function AuthorAvatar({ author, size = 32 }: { author: PostAuthor; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      {author.image ? (
        <Image source={{ uri: author.image }} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      ) : (
        <KitIcon name="profile" size={size * 0.55} />
      )}
    </View>
  );
}

export function KindBadge({ kind }: { kind: PostKind }) {
  const info = POST_KIND_INFO[kind];
  return (
    <View style={styles.badge}>
      <KitIcon name={info.icon} size={16} />
      <Text style={styles.badgeText}>{info.label.toUpperCase()}</Text>
    </View>
  );
}

const openPerson = (id: string) => router.push(`/comunidade/pessoa/${id}` as Href);

/** "Fulano · há 3 h · editada"; tocar no nome abre o perfil público. */
export function Byline({ author, createdAt, editedAt }: { author: PostAuthor; createdAt: string; editedAt: string | null }) {
  return (
    <View style={styles.byline}>
      <Pressable onPress={() => openPerson(author.id)} accessibilityRole="link" accessibilityLabel={`Perfil de ${authorName(author)}`} style={styles.bylineAuthor} hitSlop={6}>
        <AuthorAvatar author={author} size={28} />
        <Text style={styles.bylineName} numberOfLines={1}>
          {authorName(author)}
        </Text>
      </Pressable>
      <Text style={type.suave} numberOfLines={1}>
        · {timeAgo(createdAt)}
        {editedAt ? " · editada" : ""}
      </Text>
    </View>
  );
}

export function StatusNotice({ status, what = "publicação" }: { status: ContentStatus; what?: "publicação" | "comentário" }) {
  if (status === "visible") return null;
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <KitIcon name="flag" size={20} />
      <Text style={[type.corpo, styles.flex]}>
        {status === "hidden"
          ? `Esta ${what} recebeu denúncias e está em análise: só você e a moderação veem.`
          : `Esta ${what} foi removida pela moderação: só você vê.`}
      </Text>
    </View>
  );
}

/** Curtir/descurtir com resposta imediata (volta ao estado anterior se a API recusar). */
export function LikeButton({ postId, liked, count, disabled }: { postId: string; liked: boolean; count: number; disabled?: boolean }) {
  const { token } = useAuth();
  const [state, setState] = useState({ liked, count });
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy || disabled) return;
    const previous = state;
    const next = !state.liked;
    setState({ liked: next, count: Math.max(0, state.count + (next ? 1 : -1)) });
    setBusy(true);
    try {
      const res = await communityApi(token).like(postId, next);
      setState({ liked: res.likedByMe, count: res.likeCount });
    } catch {
      setState(previous);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Pressable
      onPress={toggle}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: state.liked, disabled: !!disabled }}
      accessibilityLabel={`${state.liked ? "Descurtir" : "Curtir"} · ${state.count} ${state.count === 1 ? "curtida" : "curtidas"}`}
      hitSlop={6}
      style={({ pressed }) => [styles.action, state.liked && styles.actionLiked, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <KitIcon name={state.liked ? "heart-filled" : "heart"} size={20} />
      <Text style={styles.actionText}>{state.count}</Text>
    </Pressable>
  );
}

/** Cartão do feed: toca para abrir; curtir e autor funcionam direto no cartão. */
export function PostCard({ post, showStadium = true }: { post: PostSummary; showStadium?: boolean }) {
  const { token } = useAuth();
  const extra = post.photoCount - post.photos.length;
  const needsAuth = post.status !== "visible";
  return (
    <Pressable
      onPress={() => router.push(`/comunidade/${post.id}` as Href)}
      accessibilityRole="link"
      accessibilityLabel={`${POST_KIND_INFO[post.kind].label}: ${post.title}`}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.row}>
        <KindBadge kind={post.kind} />
        {post.sport && (
          <View style={styles.meta}>
            <KitIcon name={SPORT_INFO[post.sport].icon} size={16} />
            <Text style={type.suave}>{SPORT_INFO[post.sport].label}</Text>
          </View>
        )}
        {post.fromVisit && (
          <View style={styles.meta}>
            <KitIcon name="stamp-partida" size={16} />
            <Text style={type.suave}>do passaporte</Text>
          </View>
        )}
      </View>
      <Text style={[type.titulo, styles.cardTitle]}>{post.title}</Text>
      {post.status !== "visible" && <StatusNotice status={post.status} />}
      {post.excerpt && (
        <Text style={type.corpo} numberOfLines={3}>
          {post.excerpt}
        </Text>
      )}
      {post.photos.length > 0 && (
        <View style={styles.photos}>
          {post.photos.map((p, i) => (
            <View key={p.id} style={post.photos.length === 1 ? styles.photoSingle : styles.photoCell}>
              <Image
                source={communityPhoto(post.photos.length === 1 ? p.url : p.thumbUrl, token, needsAuth)}
                style={styles.photoImg}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              {extra > 0 && i === post.photos.length - 1 && (
                <View style={styles.more}>
                  <Text style={styles.moreText}>+{extra}</Text>
                </View>
              )}
            </View>
          ))}
        </View>
      )}
      {showStadium && post.stadium && (
        <Pressable
          onPress={() => router.push({ pathname: "/estadio/[id]", params: { id: post.stadium!.id } })}
          accessibilityRole="link"
          hitSlop={6}
          style={styles.meta}
        >
          <KitIcon name="location-pin" size={18} />
          <Text style={styles.stadium} numberOfLines={1}>
            {post.stadium.name}
            {post.stadium.city ? ` · ${post.stadium.city}` : ""}
          </Text>
        </Pressable>
      )}
      <View style={styles.footer}>
        <View style={styles.flex}>
          <Byline author={post.author} createdAt={post.createdAt} editedAt={post.editedAt} />
        </View>
        <LikeButton postId={post.id} liked={post.likedByMe} count={post.likeCount} disabled={post.status !== "visible"} />
        <View style={styles.action} accessibilityLabel={`${post.commentCount} comentários`}>
          <KitIcon name="comment" size={20} />
          <Text style={styles.actionText}>{post.commentCount}</Text>
        </View>
      </View>
    </Pressable>
  );
}

/** Denúncia: motivos (5, por isso um Modal e não um Alert) e observação opcional. */
export function ReportSheet({
  target,
  onClose,
}: {
  target: { kind: "post" | "comment"; id: string } | null;
  onClose: () => void;
}) {
  const { token } = useAuth();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<{ busy: boolean; error: string | null; done: string | null }>({ busy: false, error: null, done: null });
  const what = target?.kind === "comment" ? "comentário" : "publicação";

  function close() {
    setReason(null);
    setNote("");
    setState({ busy: false, error: null, done: null });
    onClose();
  }

  async function send() {
    if (!target) return;
    if (!reason) {
      setState((s) => ({ ...s, error: "Escolha o motivo." }));
      return;
    }
    setState({ busy: true, error: null, done: null });
    try {
      const res = await communityApi(token).report({ targetKind: target.kind, targetId: target.id, reason, note: note.trim() || null });
      setState({ busy: false, error: null, done: res.alreadyReported ? "Você já tinha denunciado." : "Obrigado! A moderação vai analisar." });
    } catch (e) {
      setState({ busy: false, error: (e as Error).message, done: null });
    }
  }

  return (
    <Modal visible={target != null} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <Text style={[type.titulo, styles.sheetTitle]} accessibilityRole="header">
            Denunciar {what}
          </Text>
          {state.done ? (
            <Text style={type.corpo}>{state.done}</Text>
          ) : (
            <>
              {REPORT_REASONS.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setReason(r)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: reason === r }}
                  style={[styles.reason, reason === r && styles.reasonActive]}
                >
                  <View style={[styles.radio, reason === r && styles.radioOn]} />
                  <Text style={type.corpo}>{REPORT_REASON_LABEL[r]}</Text>
                </Pressable>
              ))}
              <TextInput
                value={note}
                onChangeText={setNote}
                maxLength={POST_LIMITS.reportNoteMax}
                placeholder="Detalhes (opcional)"
                placeholderTextColor={colors.suave}
                multiline
                accessibilityLabel="Detalhes da denúncia (opcional)"
                style={styles.noteInput}
              />
            </>
          )}
          {state.error && <Text style={styles.error}>{state.error}</Text>}
          <View style={styles.sheetActions}>
            <Button variant="secundario" onPress={close} style={styles.flex}>
              {state.done ? "Fechar" : "Cancelar"}
            </Button>
            {!state.done && (
              <Button onPress={send} loading={state.busy} style={styles.flex}>
                Enviar
              </Button>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function LoadingFooter({ loading, error, onRetry }: { loading: boolean; error: string | null; onRetry: () => void }) {
  if (loading) return <ActivityIndicator color={colors.estadio} style={{ paddingVertical: 20 }} />;
  if (!error) return null;
  return (
    <Pressable onPress={onRetry} accessibilityRole="button">
      <Text style={[styles.error, { paddingVertical: 16 }]}>{error} Toque para tentar de novo.</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  avatar: { alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: colors.estadio, backgroundColor: colors.partida },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.partida },
  badgeText: { fontFamily: font.displaySemi, fontSize: 12, letterSpacing: 0.8, color: colors.estadio },
  byline: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  bylineAuthor: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minHeight: 44 },
  bylineName: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio, flexShrink: 1 },
  notice: { flexDirection: "row", gap: 8, padding: 12, borderRadius: radius.campo, borderWidth: 1, borderColor: "rgba(179,38,30,0.3)", backgroundColor: colors.branco },
  action: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(18,58,50,0.15)",
    backgroundColor: colors.branco,
  },
  actionLiked: { borderColor: "rgba(179,38,30,0.4)" },
  actionText: { fontFamily: font.displaySemi, fontSize: 16, color: colors.estadio },
  card: { gap: 10, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24 },
  cardTitle: { fontSize: 24, lineHeight: 28 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 6, borderRadius: radius.campo, overflow: "hidden" },
  photoSingle: { width: "100%", aspectRatio: 4 / 3, backgroundColor: colors.partida },
  photoCell: { width: "48.5%", aspectRatio: 1, backgroundColor: colors.partida },
  photoImg: { width: "100%", height: "100%" },
  more: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(18,58,50,0.6)" },
  moreText: { fontFamily: font.displaySemi, fontSize: 24, color: colors.marfim },
  stadium: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio, flexShrink: 1 },
  footer: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.linha },
  sheetBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(18,58,50,0.5)" },
  sheet: { gap: 10, padding: 20, paddingBottom: 32, borderTopLeftRadius: radius.ingresso, borderTopRightRadius: radius.ingresso, backgroundColor: colors.marfim },
  sheetTitle: { fontSize: 26 },
  reason: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  reasonActive: { borderColor: colors.estadio, backgroundColor: colors.partida },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.estadio },
  radioOn: { backgroundColor: colors.estadio },
  noteInput: { minHeight: 64, padding: 12, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco, fontFamily: font.sans, fontSize: 16, color: colors.tinta, textAlignVertical: "top" },
  sheetActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  error: { fontFamily: font.sans, fontSize: 14, color: colors.erro },
});
