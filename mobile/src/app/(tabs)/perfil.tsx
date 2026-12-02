import { router, type Href } from "expo-router";
import { useState } from "react";
import { Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/button";
import { KitIcon, type KitIconName } from "@/components/kit-icon";
import { ProfileSettings } from "@/components/profile-settings";
import { Screen } from "@/components/screen";
import { API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLoad, useReloadOnFocus } from "@/lib/catalog";
import { moderationApi } from "@/lib/moderation";
import { remoteImage } from "@/lib/remote-image";
import { colors, font, radius, type } from "@/theme";

const sections: Array<{ title: string; description: string; icon: KitIconName }> = [
  { title: "Dados pessoais", description: "Nome, foto, bio, nacionalidade e estado.", icon: "profile" },
  { title: "Idioma", description: "Português, Español ou English.", icon: "map" },
  { title: "Privacidade", description: "Defina quem pode ver suas visitas.", icon: "lock" },
];

export default function PerfilScreen() {
  const { user, token, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const moderator = user?.role === "moderator" || user?.role === "admin";
  // Contador de pendentes no atalho da moderação (só para moderadores)
  const queue = useLoad(() => (moderator ? moderationApi(token).queue() : Promise.resolve(null)), [token, moderator]);
  useReloadOnFocus(queue.reload);
  const pending = queue.data ? queue.data.venues.length + queue.data.teams.length : null;

  return (
    <Screen>
      <Text style={[type.titulo, styles.title]} accessibilityRole="header">
        Perfil
      </Text>

      <View style={styles.card}>
        <View style={styles.avatar}>
          {user?.image ? <Image source={remoteImage(user.image)} style={StyleSheet.absoluteFill} /> : <KitIcon name="profile" size={36} />}
        </View>
        <View style={styles.flex}>
          <Text style={[type.titulo, styles.name]} numberOfLines={1}>
            {user?.name ?? "Torcedor"}
          </Text>
          <Text style={type.suave} numberOfLines={1}>
            {user?.email}
          </Text>
          <Text style={[type.rotulo, styles.plan]}>{user?.premium ? "Premium" : "Plano gratuito"}</Text>
        </View>
      </View>

      {moderator && (
        <Pressable onPress={() => router.push("/moderacao" as Href)} accessibilityRole="button" style={styles.item}>
          <View style={styles.itemIcon}>
            <KitIcon name="stamp-visita" size={26} />
          </View>
          <View style={styles.flex}>
            <Text style={[type.titulo, styles.itemTitle]}>Moderação</Text>
            <Text style={type.suave}>
              {pending == null ? "Aprovar locais e times cadastrados pelos usuários." : pending ? `${pending} ${pending === 1 ? "pendente" : "pendentes"}` : "Tudo em dia"}
            </Text>
          </View>
          <KitIcon name="arrow-right" size={20} />
        </Pressable>
      )}

      <Text style={[type.titulo, styles.subtitle]} accessibilityRole="header">
        Cidade e time
      </Text>
      <ProfileSettings />

      <Text style={[type.titulo, styles.subtitle]} accessibilityRole="header">
        Outras configurações
      </Text>
      <View style={styles.list}>
        {sections.map((s) => (
          <View key={s.title} style={styles.item}>
            <View style={styles.itemIcon}>
              <KitIcon name={s.icon} size={26} />
            </View>
            <View style={styles.flex}>
              <Text style={[type.titulo, styles.itemTitle]}>{s.title}</Text>
              <Text style={type.suave}>{s.description}</Text>
              <Text style={[type.rotulo, styles.soon]}>Em breve</Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={styles.credits} accessibilityRole="link" onPress={() => Linking.openURL(`${API_URL}/creditos`)}>
        Créditos das imagens e fontes de dados
      </Text>

      <Button
        variant="secundario"
        loading={leaving}
        onPress={async () => {
          setLeaving(true);
          await signOut();
        }}
      >
        Sair
      </Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  title: { fontSize: 36 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 16,
    borderRadius: radius.cartao,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.papel,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: colors.estadio,
    backgroundColor: colors.partida,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  name: { fontSize: 24 },
  plan: {
    alignSelf: "flex-start",
    marginTop: 8,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.visita,
    overflow: "hidden",
  },
  subtitle: { fontSize: 24 },
  list: { gap: 12 },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
    padding: 16,
    borderRadius: radius.cartao,
    borderWidth: 1,
    borderColor: colors.linha,
    backgroundColor: colors.branco,
  },
  itemIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.partida, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: 20 },
  soon: { fontSize: 11, color: colors.suave, marginTop: 6 },
  credits: { fontFamily: font.sansSemi, fontSize: 14, color: colors.estadio, textDecorationLine: "underline" },
});
