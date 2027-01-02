import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { Oswald_500Medium, Oswald_600SemiBold, Oswald_700Bold } from "@expo-google-fonts/oswald";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BiometricGate } from "@/components/biometric-gate";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { colors } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Oswald_500Medium,
    Oswald_600SemiBold,
    Oswald_700Bold,
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator fontsLoaded={fontsLoaded} />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/** Mantém o splash até fontes e sessão estarem prontas; depois libera só as rotas do estado atual. */
function RootNavigator({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { status } = useAuth();
  const ready = fontsLoaded && status !== "loading";

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.marfim } }}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={status === "signedIn"}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="estadios" />
          <Stack.Screen name="estadio/[id]" />
          <Stack.Screen name="mapa/[pais]" />
          <Stack.Screen name="registrar" />
          <Stack.Screen name="carimbo/[id]" />
          <Stack.Screen name="moderacao" />
          <Stack.Screen name="comunidade/[id]" />
          <Stack.Screen name="comunidade/nova" />
          <Stack.Screen name="comunidade/pessoa/[id]" />
          <Stack.Screen name="retrospectiva/[ano]" />
        </Stack.Protected>
        <Stack.Protected guard={status === "signedOut"}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
      {status === "signedIn" && <BiometricGate />}
    </>
  );
}
