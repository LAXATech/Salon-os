import { View } from "react-native";
import { useTheme } from "@/theme/useTheme";

/**
 * Calm static loading placeholder (no looping opacity pulse).
 */
export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  const p = useTheme();

  return (
    <View
      style={{ backgroundColor: p.surface, borderColor: p.border }}
      className="gap-2 rounded-xl border p-4"
    >
      <View style={{ backgroundColor: p.surfaceAlt }} className="h-4 w-2/5 rounded-md" />
      {Array.from({ length: lines }).map((_, idx) => (
        <View
          key={idx}
          style={{ backgroundColor: p.surfaceAlt }}
          className={`h-3 rounded-md ${idx === lines - 1 ? "w-2/3" : "w-full"}`}
        />
      ))}
    </View>
  );
}
