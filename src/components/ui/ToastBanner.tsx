import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";

export function ToastBanner() {
  const toast = useAppStore((s) => s.toast);
  const clearToast = useAppStore((s) => s.clearToast);
  const insets = useSafeAreaInsets();
  const p = useTheme();

  if (!toast) return null;
  const bg = toast.type === "error" ? p.danger : toast.type === "success" ? p.success : p.accent;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, top: insets.top + 8, zIndex: 1000, elevation: 12 }}
      className="items-center"
    >
      <Pressable
        onPress={clearToast}
        style={{ backgroundColor: bg }}
        className="w-full max-w-md rounded-xl px-4 py-3 shadow-md"
      >
        <Text className="text-center text-sm font-semibold text-white">{toast.text}</Text>
      </Pressable>
    </View>
  );
}
