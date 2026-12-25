import { Href, router, Stack } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";

export default function AppLayout() {
  const { activeSalon, accessMode, inspectReadOnly, setInspectReadOnly, setActiveSalon } = useAppStore();
  const p = useTheme();
  const insets = useSafeAreaInsets();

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
