import * as ImagePicker from "expo-image-picker";
import { Alert } from "react-native";
import type { PickedPhoto } from "./visits";

/** Pergunta de onde vem a foto (câmera ou galeria). null = cancelou. */
function askSource(): Promise<"camera" | "galeria" | null> {
  return new Promise((resolve) =>
    Alert.alert("Adicionar fotos", "De onde vêm as fotos?", [
      { text: "Tirar foto", onPress: () => resolve("camera") },
      { text: "Galeria", onPress: () => resolve("galeria") },
      { text: "Cancelar", style: "cancel", onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) }),
  );
}

/**
 * Fotos para o carimbo: tira na hora (câmera) ou escolhe na galeria, até `free`.
 * Devolve [] quando cancela; lança erro com mensagem quando a permissão da câmera é negada.
 */
export async function pickPhotos(free: number): Promise<PickedPhoto[]> {
  if (free <= 0) return [];
  const source = await askSource();
  if (!source) return [];
  let result: ImagePicker.ImagePickerResult;
  if (source === "camera") {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new Error("Permissão da câmera negada. Libere nas configurações do aparelho ou escolha da galeria.");
    result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
  } else {
    result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: free, quality: 1 });
  }
  if (result.canceled) return [];
  return result.assets.slice(0, free).map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
}
