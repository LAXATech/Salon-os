import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";

export function ToastBanner() {
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);
  const p = useTheme();
  const insets = useSafeAreaInsets();

  if (!toast) return null;
  const dotColor =
    toast.type === "error" ? p.danger : toast.type === "success" ? p.success : p.accent;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, top: insets.top + 8, zIndex: 1000 }}
      className="items-center"
    >
      <Pressable
        onPress={clearToast}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${toast.type}: ${toast.text}. Tap to dismiss`}
        style={{
          backgroundColor: p.surface,
          borderColor: p.border,
          borderRadius: 999,
          shadowColor: p.ink,
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.1,
          shadowRadius: 16,
          elevation: 6,
        }}
        className="w-full max-w-md flex-row items-center gap-2.5 border px-5 py-3"
      >
        <View style={{ backgroundColor: dotColor, width: 8, height: 8, borderRadius: 4 }} />
        <Text style={{ color: p.ink, fontWeight: "500" }} className="flex-1 text-sm">
          {toast.text}
        </Text>
      </Pressable>
    </View>
  );
}
