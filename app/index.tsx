import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Href, Redirect } from "expo-router";
import { useAuthStore } from "@/stores/auth";
import { useDeviceLockStore } from "@/stores/deviceLock";
import { useTheme } from "@/theme/useTheme";

export default function Index() {
  const p = useTheme();
  const session = useAuthStore((s) => s.session);
  const ready = useAuthStore((s) => s.ready);
  const demoMode = useAuthStore((s) => s.demoMode);
  const hydrateWorkspace = useAuthStore((s) => s.hydrateWorkspace);
  const lockLoaded = useDeviceLockStore((s) => s.loaded);
  const isLockedFor = useDeviceLockStore((s) => s.isLockedFor);
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || !lockLoaded) return;
    if (demoMode) {
      setTarget("/(app)/(tabs)/dashboard");
      return;
    }
    if (!session) {
      setTarget("/login");
      return;
    }
    if (isLockedFor(session.user.id)) {
      setTarget("/lock");
      return;
    }
    let mounted = true;
    void hydrateWorkspace(session.user.id).then((route) => {
      if (mounted) setTarget(route);
    });
    return () => {
      mounted = false;
    };
  }, [ready, lockLoaded, session, demoMode, isLockedFor, hydrateWorkspace]);

  if (!target) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={p.accent} />
      </View>
    );
  }

  return <Redirect href={target as unknown as Href} />;
}
