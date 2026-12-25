import "../global.css";
import { useEffect } from "react";
import { AppState } from "react-native";
import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider } from "@/providers/AppProvider";
import { ToastBanner } from "@/components/ui/ToastBanner";
import { useTheme } from "@/theme/useTheme";
import { useAuthStore } from "@/stores/auth";
import { useDeviceLockStore } from "@/stores/deviceLock";

function RootNavigator() {
  const p = useTheme();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const session = useAuthStore((s) => s.session);
  const loadLock = useDeviceLockStore((s) => s.load);
  const markBackgrounded = useDeviceLockStore((s) => s.markBackgrounded);
  const checkForegroundResume = useDeviceLockStore((s) => s.checkForegroundResume);
  const isLockedFor = useDeviceLockStore((s) => s.isLockedFor);

  useEffect(() => {
    void bootstrap();
    void loadLock();

    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        markBackgrounded();
      } else if (next === "active") {
        const uid = useAuthStore.getState().session?.user.id;
        checkForegroundResume(uid);
      }
    });
    return () => sub.remove();
  }, [bootstrap, loadLock, markBackgrounded, checkForegroundResume]);

  useEffect(() => {
    if (session?.user.id && isLockedFor(session.user.id)) {
      router.replace("/lock");
    }
  }, [session?.user.id, isLockedFor]);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
      <ToastBanner />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
