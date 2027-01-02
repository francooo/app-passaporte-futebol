import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY = "passaporte.biometric";

/**
 * "Destravar com biometria": preferência guardada no aparelho (SecureStore, ao lado do token).
 * O token nunca sai do SecureStore; a biometria só decide se o app mostra o conteúdo.
 */
export const biometric = {
  /** Aparelho com sensor e com digital (ou rosto) cadastrada. */
  async isAvailable() {
    if (Platform.OS === "web") return false;
    try {
      return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    } catch {
      return false;
    }
  },
  async isEnabled() {
    if (Platform.OS === "web") return false;
    return (await SecureStore.getItemAsync(KEY)) === "1";
  },
  async setEnabled(on: boolean) {
    if (Platform.OS === "web") return;
    if (on) await SecureStore.setItemAsync(KEY, "1");
    else await SecureStore.deleteItemAsync(KEY);
  },
  /** Pede a digital (o Android oferece o PIN do aparelho como alternativa). */
  async unlock(promptMessage = "Destravar o Passaporte") {
    try {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: "Cancelar" });
      return result.success;
    } catch {
      return false;
    }
  },
};
