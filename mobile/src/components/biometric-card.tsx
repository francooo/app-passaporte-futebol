import { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { KitIcon } from "@/components/kit-icon";
import { biometric } from "@/lib/biometric";
import { colors, font, radius, type } from "@/theme";

/** Chave "Destravar com biometria" (só aparece se o aparelho tiver digital cadastrada). */
export function BiometricCard() {
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([biometric.isAvailable(), biometric.isEnabled()]).then(([a, e]) => {
      setAvailable(a);
      setEnabled(a && e);
    });
  }, []);

  if (!available) return null;

  async function toggle(on: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      if (on) {
        // Confirma uma vez antes de ligar, para ninguém se trancar fora do app
        if (!(await biometric.unlock("Confirme sua digital para ligar o desbloqueio"))) {
          setMessage("Não foi possível confirmar a digital. A opção continua desligada.");
          return;
        }
      }
      await biometric.setEnabled(on);
      setEnabled(on);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.item}>
      <View style={styles.itemIcon}>
        <KitIcon name="lock" size={26} />
      </View>
      <View style={styles.flex}>
        <Text style={[type.titulo, styles.itemTitle]}>Destravar com biometria</Text>
        <Text style={type.suave}>
          {enabled
            ? "O app pede sua digital ao abrir e ao voltar depois de 5 minutos fora."
            : "Peça a digital ao abrir o app, para ninguém ver seu passaporte no seu celular."}
        </Text>
        {message && <Text style={styles.error}>{message}</Text>}
      </View>
      <Switch
        value={enabled}
        onValueChange={toggle}
        disabled={busy}
        accessibilityLabel="Destravar com biometria"
        trackColor={{ false: colors.linha, true: colors.estadio }}
        thumbColor={enabled ? colors.ingresso : colors.branco}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Mesmo visual dos itens de "Outras configurações" do Perfil
  item: { flexDirection: "row", alignItems: "flex-start", gap: 16, padding: 16, borderRadius: radius.cartao, borderWidth: 1, borderColor: colors.linha, backgroundColor: colors.branco },
  itemIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.partida, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1, minWidth: 0 },
  itemTitle: { fontSize: 20 },
  error: { fontFamily: font.sans, fontSize: 13, color: colors.erro, marginTop: 6 },
});
