import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { pickSeriesColor, tabularStyle } from "@/theme/tokens";
import { formatCurrency } from "@/lib/math";

interface BarPoint {
  label: string;
  value: number;
  sublabel?: string;
  color?: string;
}

export function SimpleBarChart({
  data,
  currency = "INR",
  multiColor = true,
}: {
  data: BarPoint[];
  currency?: string;
  multiColor?: boolean;
}) {
  const p = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));

  if (data.length === 0) {
    return (
      <Text style={{ color: p.muted }} className="py-6 text-center text-sm">
        No sales data for this period
      </Text>
    );
  }

  return (
    <View className="gap-3">
      {data.map((item, idx) => {
        const pct = Math.max(4, Math.round((item.value / max) * 100));
        const seriesColor = item.color ?? (multiColor ? pickSeriesColor(idx).main : idx === 0 ? p.accent : p.barInactive);
        return (
          <View key={`${item.label}-${idx}`} className="gap-1">
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1 flex-row items-center gap-2">
                <View style={{ backgroundColor: seriesColor, width: 7, height: 7, borderRadius: 4 }} />
                <Text style={{ color: p.ink, fontWeight: "500" }} className="shrink text-xs" numberOfLines={1}>
                  {item.label}
                </Text>
                {!!item.sublabel && (
                  <Text style={[{ color: p.muted }, tabularStyle]} className="shrink-0 text-xs" numberOfLines={1}>
                    {item.sublabel}
                  </Text>
                )}
              </View>
              <Text style={[{ color: p.ink, fontWeight: "500" }, tabularStyle]} className="text-xs">
                {formatCurrency(item.value, currency)}
              </Text>
            </View>
            <View style={{ backgroundColor: p.surfaceAlt }} className="h-2 w-full overflow-hidden rounded-md">
              <View
                style={{
                  backgroundColor: seriesColor,
                  width: `${pct}%`,
                }}
                className="h-full rounded-md"
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}
