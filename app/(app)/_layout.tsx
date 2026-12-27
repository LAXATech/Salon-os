import { useEffect } from "react";
import { Href, Redirect, router, Stack } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme/useTheme";
import { Button } from "@/components/ui/Button";

export default function AppLayout() {
  const {
    activeSalon,
    accessMode,
    inspectReadOnly,
    isPlatformAdmin,
    setInspectReadOnly,
    setActiveSalon,
  } = useAppStore();
  const session = useAuthStore((s) => s.session);
  const ready = useAuthStore((s) => s.ready);
  const workspaceReady = useAuthStore((s) => s.workspaceReady);
  const hydrateWorkspace = useAuthStore((s) => s.hydrateWorkspace);
  const signOut = useAuthStore((s) => s.signOut);
  const p = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (ready && session?.user?.id && !workspaceReady) {
      void hydrateWorkspace(session.user.id);
    }
  }, [ready, session?.user?.id, workspaceReady, hydrateWorkspace]);

  // Never render any protected app route while auth state is still resolving.
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={p.accent} />
      </View>
    );
  }

  // Strictly block unauthenticated access to every route under app/(app)/.
  if (!session) {
    return <Redirect href="/login" />;
  }

  // Wait for tenant/role hydration before mounting workspace screens.
  if (!workspaceReady) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={p.accent} />
      </View>
    );
  }

  // Authenticated account with no active salon membership and no platform-admin access.
  if (!activeSalon && !isPlatformAdmin) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <View
          style={{
            backgroundColor: p.surface,
            borderColor: p.border,
            borderRadius: 24,
            maxWidth: 420,
            width: "100%",
          }}
          className="gap-4 border p-6"
        >
          <Text style={{ color: p.ink, fontWeight: "600" }} className="text-lg">
            No active salon access
          </Text>
          <Text style={{ color: p.secondary }} className="text-sm leading-5">
            Your account is signed in, but it does not belong to an active salon. Contact your salon owner or VN Company admin to enable access.
          </Text>
          <Button
            title="Sign out"
            onPress={() => {
              void (async () => {
                await signOut();
                router.replace("/login");
              })();
            }}
          />
        </View>
      </View>
    );
  }

  const isInspecting = accessMode === "inspect" && Boolean(activeSalon);

  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {isInspecting && (
        <View
          style={{
            backgroundColor: inspectReadOnly ? p.warningSoft : p.accentSoft,
            borderBottomColor: p.border,
            paddingTop: Math.max(8, insets.top),
          }}
          className="flex-row items-center justify-between gap-2 border-b px-4 pb-2"
        >
          <View className="min-w-0 flex-1">
            <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>
              Viewing: {activeSalon?.name} ({inspectReadOnly ? "Read-only" : "Edits enabled"})
            </Text>
          </View>
          <View className="shrink-0 flex-row items-center gap-2">
            <Pressable
              onPress={() => setInspectReadOnly(!inspectReadOnly)}
              accessibilityRole="button"
              style={{ backgroundColor: p.surface, borderColor: p.border }}
              className="rounded-md border px-2 py-1 active:opacity-80"
            >
              <Text style={{ color: p.ink }} className="text-xs font-medium">
                {inspectReadOnly ? "Allow edits" : "Lock edits"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setActiveSalon(null, null, { allowedFeatures: null, accessMode: null });
                router.replace("/(app)/admin" as unknown as Href);
              }}
              accessibilityRole="button"
              style={{ backgroundColor: p.ink }}
              className="rounded-md px-2 py-1 active:opacity-80"
            >
              <Text style={{ color: p.surface }} className="text-xs font-medium">Exit</Text>
            </Pressable>
          </View>
        </View>
      )}
      <Stack screenOptions={{ headerShown: false }} />
    </View>
  );
}
