import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Href, Redirect } from "expo-router";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme/useTheme";

export default function Index() {
  const p = useTheme();
  const session = useAuthStore((s) => s.session);
  const ready = useAuthStore((s) => s.ready);
  const hydrateWorkspace = useAuthStore((s) => s.hydrateWorkspace);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (!session) {
      setTarget("/login");
      return;
    }
    let mounted = true;
    void hydrateWorkspace(session.user.id).then((route) => {
      if (mounted) setTarget(route);
    });
    return () => {
      mounted = false;
    };
  }, [ready, session, hydrateWorkspace]);

  if (!target) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={p.accent} />
      </View>
    );
  }

  return <Redirect href={target as unknown as Href} />;
}
