import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { formatCurrency } from "@/lib/math";

interface BarPoint {
  label: string;
  value: number;
}

export function VerticalBarChart({
  data,
  currency = "INR",
  height = 128,
}: {
  data: BarPoint[];
  currency?: string;
  height?: number;
}) {
  const p = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  const peakIdx = data.reduce((best, cur, idx, arr) => (cur.value > (arr[best]?.value ?? -1) ? idx : best), 0);

  if (data.length === 0) {
    return (
      <Text style={{ color: p.muted }} className="py-8 text-center text-sm">
        No sales data for this period.
      </Text>
    );
  }

  return (
    <View className="gap-2">
      <View className="flex-row items-center justify-between gap-2">
        <Text style={{ color: p.muted }} className="min-w-0 flex-1 text-[11px] font-medium" numberOfLines={1}>
          Peak: {formatCurrency(data[peakIdx]?.value ?? 0, currency)}
        </Text>
        <Text style={{ color: p.muted }} className="shrink-0 text-[11px]" numberOfLines={1}>
          {data[peakIdx]?.label ?? ""}
        </Text>
      </View>

      <View
        style={{ height, borderBottomColor: p.border }}
        className="flex-row items-end justify-between gap-2 border-b pb-1 pt-2"
      >
        {data.map((item, idx) => {
          const ratio = item.value <= 0 ? 0.08 : Math.max(0.14, item.value / max);
          const barHeight = Math.round(ratio * (height - 20));
          const isHighlighted = idx === peakIdx || idx === data.length - 1;
          return (
            <View key={`${item.label}-${idx}`} className="flex-1 items-center justify-end">
              <View
                style={{
                  height: barHeight,
                  backgroundColor: isHighlighted ? p.accent : p.barInactive,
                  width: "68%",
                  maxWidth: 32,
                  borderTopLeftRadius: 6,
                  borderTopRightRadius: 6,
                  borderBottomLeftRadius: 2,
                  borderBottomRightRadius: 2,
                }}
              />
            </View>
          );
        })}
      </View>

      <View className="flex-row items-center justify-between gap-2">
        {data.map((item, idx) => (
          <Text
            key={`lbl-${item.label}-${idx}`}
            style={{ color: idx === peakIdx ? p.accent : p.muted }}
            className="flex-1 text-center text-[10px] font-semibold"
            numberOfLines={1}
          >
            {item.label}
          </Text>
        ))}
      </View>
    </View>
  );
}
