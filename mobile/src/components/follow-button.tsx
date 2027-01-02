import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ApiRequestError } from "@/lib/api";
import { communityApi } from "@/lib/community";
import { colors, font, radius } from "@/theme";

type Info = { followers: number; following: number; viewerFollows: boolean };

const number = new Intl.NumberFormat("pt-BR");

/** Botão Seguir/Seguindo com os contadores (resposta imediata; volta se a API recusar). */
export function FollowButton({ token, userId, initial, me }: { token: string | null; userId: string; initial: Info; me: boolean }) {
  const [info, setInfo] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (busy) return;
    const previous = info;
    const next = !info.viewerFollows;
    setInfo({ ...info, viewerFollows: next, followers: Math.max(0, info.followers + (next ? 1 : -1)) });
    setBusy(true);
    setError(null);
    try {
      setInfo(await communityApi(token).follow(userId, next));
    } catch (e) {
      setInfo(previous);
      setError(e instanceof ApiRequestError ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.counts} accessibilityLabel={`${info.followers} ${info.followers === 1 ? "seguidor" : "seguidores"}, seguindo ${info.following}`}>
        <Text style={styles.n}>{number.format(info.followers)}</Text> {info.followers === 1 ? "seguidor" : "seguidores"} · <Text style={styles.n}>{number.format(info.following)}</Text> seguindo
      </Text>
      {!me && (
        <Pressable
          onPress={toggle}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ selected: info.viewerFollows, busy }}
          style={[styles.button, info.viewerFollows ? styles.on : styles.off, busy && styles.busy]}
        >
          <Text style={styles.buttonText}>{info.viewerFollows ? "Seguindo" : "Seguir"}</Text>
        </Pressable>
      )}
      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 6 },
  counts: { fontFamily: font.sans, fontSize: 14, color: colors.tinta },
  n: { fontFamily: font.displaySemi, fontSize: 17, color: colors.estadio },
  button: { minHeight: 44, paddingHorizontal: 18, borderRadius: radius.campo, alignItems: "center", justifyContent: "center" },
  off: { backgroundColor: colors.ingresso },
  on: { borderWidth: 2, borderColor: colors.estadio, backgroundColor: colors.visita },
  busy: { opacity: 0.6 },
  buttonText: { fontFamily: font.displaySemi, fontSize: 17, color: colors.estadio },
  error: { width: "100%", fontFamily: font.sans, fontSize: 13, color: colors.erro },
});
