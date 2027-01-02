import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/button";
import { KitIcon } from "@/components/kit-icon";
import { Logo } from "@/components/logo";
import { useAuth } from "@/lib/auth-context";
import { biometric } from "@/lib/biometric";
import { colors, font, type } from "@/theme";

/** Depois de quanto tempo em segundo plano o app volta a pedir a biometria. */
const LOCK_AFTER_MS = 5 * 60 * 1000;

/**
 * Cobre o app com a tela de desbloqueio quando "Destravar com biometria" está ligada:
 * ao abrir e ao voltar do segundo plano depois de 5 minutos. As telas ficam montadas por baixo,
 * então o usuário volta para onde estava.
 */
export function BiometricGate() {
  const { signOut } = useAuth();
  const [state, setState] = useState<"checking" | "locked" | "open">("checking");
  const [failed, setFailed] = useState(false);
  const backgroundAt = useRef<number | null>(null);
  const prompting = useRef(false);

  const tryUnlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    setFailed(false);
    const ok = await biometric.unlock();
    prompting.current = false;
    if (ok) setState("open");
    else setFailed(true);
  }, []);

  useEffect(() => {
    biometric.isEnabled().then((on) => {
      if (on) {
        setState("locked");
        tryUnlock();
      } else setState("open");
    });
  }, [tryUnlock]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", async (next) => {
      if (next === "background") {
        if (!prompting.current) backgroundAt.current = Date.now();
      } else if (next === "active" && backgroundAt.current != null) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (away > LOCK_AFTER_MS && (await biometric.isEnabled())) {
          setState("locked");
          tryUnlock();
        }
      }
    });
    return () => sub.remove();
  }, [tryUnlock]);

  if (state === "open") return null;

  return (
    <SafeAreaView style={styles.overlay} accessibilityViewIsModal>
      <View style={styles.box}>
        <Logo />
        <KitIcon name="lock" size={56} />
        <Text style={[type.titulo, styles.title]} accessibilityRole="header">
          Passaporte bloqueado
        </Text>
        <Text style={styles.text}>
          {state === "checking" ? " " : failed ? "Não foi possível confirmar. Tente de novo ou entre com sua conta." : "Use sua digital para continuar."}
        </Text>
        {state === "locked" && (
          <View style={styles.actions}>
            <Button onPress={tryUnlock}>{failed ? "Tentar de novo" : "Destravar"}</Button>
            <Button
              variant="secundario"
              onPress={async () => {
                await signOut();
              }}
            >
              Entrar de outro jeito
            </Button>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  overlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.marfim, zIndex: 1000, elevation: 1000 },
  box: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 28 },
  title: { fontSize: 32, textAlign: "center" },
  text: { fontFamily: font.sans, fontSize: 15, color: colors.tinta, textAlign: "center" },
  actions: { alignSelf: "stretch", gap: 10, marginTop: 8 },
});
