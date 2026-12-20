import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { formatCurrency } from "@/lib/math";

interface BarPoint {
  label: string;
  value: number;
}

export function SimpleBarChart({ data, currency = "INR" }: { data: BarPoint[]; currency?: string }) {
  const p = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));

  if (data.length === 0) {
    return (
      <Text style={{ color: p.muted }} className="py-6 text-center text-sm">
        No sales data for this period.
      </Text>
    );
  }

  return (
    <View className="gap-2.5">
      {data.map((item) => {
        const pct = Math.max(4, Math.round((item.value / max) * 100));
        return (
          <View key={item.label} className="gap-1">
            <View className="flex-row items-center justify-between gap-2">
              <Text style={{ color: p.ink }} className="min-w-0 flex-1 text-xs font-medium" numberOfLines={1}>
                {item.label}
              </Text>
              <Text style={{ color: p.muted }} className="shrink-0 text-xs font-semibold">
                {formatCurrency(item.value, currency)}
              </Text>
            </View>
            <View style={{ backgroundColor: p.surfaceAlt }} className="h-2.5 w-full overflow-hidden rounded-full">
              <View style={{ backgroundColor: p.accent, width: `${pct}%` }} className="h-full rounded-full" />
            </View>
          </View>
        );
      })}
    </View>
  );
}
