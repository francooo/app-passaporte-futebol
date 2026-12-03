import { POST_LIMITS } from "@shared/community";
import { SPORT_INFO } from "@shared/sports";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { PostComment } from "@shared/api-types";
import { Button } from "@/components/button";
import { Byline, KindBadge, LikeButton, ReportSheet, StatusNotice } from "@/components/community-bits";
import { KitIcon } from "@/components/kit-icon";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLoad, useReloadOnFocus } from "@/lib/catalog";
import { communityApi, communityPhoto } from "@/lib/community";
import { colors, font, radius, type } from "@/theme";

/** Publicação: texto, fotos, curtir, comentários, denunciar; o autor edita e exclui. */
export default function PublicacaoScreen() {
  const { id, fotos } = useLocalSearchParams<{ id: string; fotos?: string }>();
  const { token } = useAuth();
  const api = communityApi(token);
  const { data: post, error, loading, reload } = useLoad(() => api.get(id), [id, token]);
  useReloadOnFocus(reload);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ kind: "post" | "comment"; id: string } | null>(null);

  useEffect(() => {
    if (!post) return;
    setComments(post.comments.items);
    setCursor(post.comments.nextCursor);
    setTotal(post.comments.total);
  }, [post]);

  const visible = post?.status === "visible";
  const needsAuth = post ? post.status !== "visible" : false;

  async function send() {
    const body = text.trim();
    if (!body || !post) return;
    setSending(true);
    setActionError(null);
    try {
      const c = await api.comment(post.id, { body });
      if (!cursor) setComments((list) => [...list, c]);
      setTotal((n) => n + 1);
      setText("");
    } catch (e) {
      setActionError(e instanceof ApiRequestError ? e.message : "Não foi possível comentar.");
    } finally {
      setSending(false);
    }
  }

  async function more() {
    if (!cursor || !post) return;
    try {
      const page = await api.comments(post.id, cursor);
      setComments((list) => [...list, ...page.items.filter((c) => !list.some((x) => x.id === c.id))]);
      setCursor(page.nextCursor);
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  function removeComment(c: PostComment) {
    Alert.alert("Excluir comentário", "Excluir este comentário?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await api.removeComment(c.id);
            setComments((list) => list.filter((x) => x.id !== c.id));
            if (c.status === "visible") setTotal((n) => Math.max(0, n - 1));
          } catch (e) {
            setActionError((e as Error).message);
          }
        },
      },
    ]);
  }

  function removePost() {
    Alert.alert("Excluir publicação", "As fotos e os comentários somem junto. Não dá para desfazer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await api.remove(id);
            router.back();
          } catch (e) {
            setActionError((e as Error).message);
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/comunidade" as Href))}
            accessibilityRole="button"
            accessibilityLabel="Voltar à Comunidade"
            hitSlop={8}
            style={styles.back}
          >
            <KitIcon name="back" size={22} />
            <Text style={styles.backText}>Comunidade</Text>
          </Pressable>

          {fotos === "falhou" && <Text style={styles.errorBox}>Publicado, mas alguma foto não foi enviada. Toque em Editar para tentar de novo.</Text>}

          {loading && !post ? (
            <ActivityIndicator color={colors.estadio} style={{ paddingVertical: 48 }} />
          ) : error || !post ? (
            <View style={{ gap: 12 }}>
              <Text style={styles.error}>{error ?? "Publicação não encontrada."}</Text>
              <Button variant="secundario" onPress={reload}>
                Tentar de novo
              </Button>
            </View>
          ) : (
            <>
              <View style={styles.card}>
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
                <Text style={[type.titulo, styles.title]} accessibilityRole="header">
                  {post.title}
                </Text>
                <Byline author={post.author} createdAt={post.createdAt} editedAt={post.editedAt} />
                <StatusNotice status={post.status} />
                {post.stadium && (
                  <Pressable
                    onPress={() => router.push({ pathname: "/estadio/[id]", params: { id: post.stadium!.id } })}
                    accessibilityRole="link"
                    style={styles.stadium}
                  >
                    <KitIcon name="location-pin" size={20} />
                    <Text style={styles.stadiumText} numberOfLines={2}>
                      {post.stadium.name}
                      {post.stadium.city ? ` · ${post.stadium.city}` : ""}
                    </Text>
                  </Pressable>
                )}
                {post.body && <Text style={[type.corpo, styles.body]}>{post.body}</Text>}
                {post.photos.length > 0 && (
                  <View style={styles.grid}>
                    {post.photos.map((p, i) => (
                      <Pressable
                        key={p.id}
                        onPress={() => setViewing(p.url)}
                        accessibilityRole="imagebutton"
                        accessibilityLabel={`Ampliar foto ${i + 1} de ${post.photos.length}`}
                        style={post.photos.length === 1 ? styles.single : styles.cell}
                      >
                        <Image
                          source={communityPhoto(post.photos.length === 1 ? p.url : p.thumbUrl, token, needsAuth)}
                          style={styles.photo}
                          resizeMode="cover"
                          accessibilityIgnoresInvertColors
                        />
                      </Pressable>
                    ))}
                  </View>
                )}
                <View style={styles.actions}>
                  <LikeButton key={`${post.id}-${post.likeCount}-${post.likedByMe}`} postId={post.id} liked={post.likedByMe} count={post.likeCount} disabled={!visible} />
                  <View style={styles.flex} />
                  {post.mine ? (
                    <>
                      {post.status !== "removed" && (
                        <Pressable
                          onPress={() => router.push({ pathname: "/comunidade/nova", params: { editar: post.id } } as unknown as Href)}
                          accessibilityRole="button"
                          style={styles.pill}
                        >
                          <Text style={styles.pillText}>Editar</Text>
                        </Pressable>
                      )}
                      <Pressable onPress={removePost} accessibilityRole="button" accessibilityLabel="Excluir publicação" style={styles.pill}>
                        <KitIcon name="trash" size={18} />
                      </Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => setReporting({ kind: "post", id: post.id })} accessibilityRole="button" style={styles.pill}>
                      <KitIcon name="flag" size={18} />
                      <Text style={styles.pillText}>Denunciar</Text>
                    </Pressable>
                  )}
                </View>
              </View>

              <Text style={[type.titulo, styles.section]} accessibilityRole="header">
                Comentários <Text style={type.suave}>({total})</Text>
              </Text>
              {comments.length ? (
                comments.map((c) => (
                  <View key={c.id} style={styles.comment}>
                    <View style={styles.commentHead}>
                      <View style={styles.flex}>
                        <Byline author={c.author} createdAt={c.createdAt} editedAt={c.editedAt} />
                      </View>
                      {c.mine ? (
                        <Pressable onPress={() => removeComment(c)} accessibilityRole="button" accessibilityLabel="Excluir comentário" hitSlop={8} style={styles.iconBtn}>
                          <KitIcon name="trash" size={18} />
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={() => setReporting({ kind: "comment", id: c.id })}
                          accessibilityRole="button"
                          accessibilityLabel="Denunciar comentário"
                          hitSlop={8}
                          style={styles.iconBtn}
                        >
                          <KitIcon name="flag" size={18} />
                        </Pressable>
                      )}
                    </View>
                    {c.status !== "visible" && <StatusNotice status={c.status} what="comentário" />}
                    <Text style={type.corpo}>{c.body}</Text>
                  </View>
                ))
              ) : (
                <Text style={type.suave}>Ninguém comentou ainda.</Text>
              )}
              {cursor && (
                <Button variant="texto" onPress={more}>
                  Ver mais comentários
                </Button>
              )}
              {actionError && <Text style={styles.error}>{actionError}</Text>}
              {visible ? (
                <View style={styles.composer}>
                  <TextInput
                    value={text}
                    onChangeText={setText}
                    maxLength={POST_LIMITS.commentMax}
                    placeholder="Escreva um comentário…"
                    placeholderTextColor={colors.suave}
                    multiline
                    accessibilityLabel="Seu comentário"
                    style={styles.input}
                  />
                  <Pressable
                    onPress={send}
                    disabled={sending || !text.trim()}
                    accessibilityRole="button"
                    accessibilityLabel="Enviar comentário"
                    style={({ pressed }) => [styles.sendBtn, (pressed || sending || !text.trim()) && { opacity: 0.6 }]}
                  >
                    {sending ? <ActivityIndicator color={colors.estadio} /> : <KitIcon name="send" size={24} />}
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.closed}>Comentários fechados enquanto a publicação está em análise.</Text>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(null)} accessibilityRole="button" accessibilityLabel="Fechar foto">
          {viewing && <Image source={communityPhoto(viewing, token, needsAuth)} style={styles.viewerImage} resizeMode="contain" />}
          <Text style={styles.viewerClose}>Toque para fechar</Text>
        </Pressable>
      </Modal>
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.marfim },
  flex: { flex: 1, minWidth: 0 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 14 },
  back: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 44 },
  backText: { fontFamily: font.sansSemi, fontSize: 15, color: colors.estadio },
  card: { gap: 12, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { fontSize: 32, lineHeight: 36 },
  stadium: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 12, minHeight: 44, borderRadius: 999, backgroundColor: colors.partida },
  stadiumText: { fontFamily: font.displaySemi, fontSize: 16, color: colors.estadio, flexShrink: 1 },
  body: { fontSize: 17, lineHeight: 25 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  single: { width: "100%", aspectRatio: 4 / 3 },
  cell: { width: "48.5%", aspectRatio: 1 },
  photo: { width: "100%", height: "100%", borderRadius: radius.campo, backgroundColor: colors.partida },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.linha },
  pill: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(18,58,50,0.25)",
    backgroundColor: colors.branco,
  },
  pillText: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio },
  section: { fontSize: 26, marginTop: 6 },
  comment: { gap: 6, padding: 14, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  commentHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  iconBtn: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 140,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radius.campo,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
    fontFamily: font.sans,
    fontSize: 16,
    color: colors.tinta,
    textAlignVertical: "top",
  },
  sendBtn: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.ingresso },
  closed: { fontFamily: font.sans, fontSize: 14, color: colors.suave, padding: 12, borderRadius: radius.campo, backgroundColor: "rgba(255,255,255,0.7)" },
  error: { fontFamily: font.sans, fontSize: 15, color: colors.erro },
  errorBox: { fontFamily: font.sans, fontSize: 15, color: colors.erro, padding: 12, borderRadius: radius.campo, borderWidth: 1, borderColor: colors.erro, backgroundColor: colors.branco },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center", padding: 12 },
  viewerImage: { width: "100%", height: "85%" },
  viewerClose: { fontFamily: font.sansSemi, fontSize: 14, color: colors.marfim, marginTop: 12 },
});
