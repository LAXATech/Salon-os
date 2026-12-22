import { useState } from "react";
import { LayoutChangeEvent, Text, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";
import { useTheme } from "@/theme/useTheme";
import { pickSeriesColor, tabularStyle } from "@/theme/tokens";
import { formatCurrency } from "@/lib/math";

interface BarPoint {
  label: string;
  value: number;
  color?: string;
}

/**
 * Crisp SVG bar chart with hairline gridlines and curated multi-color series bars.
 */
export function VerticalBarChart({
  data,
  currency = "INR",
  height = 176,
  multiColor = true,
  showShareBar = false,
}: {
  data: BarPoint[];
  currency?: string;
  height?: number;
  multiColor?: boolean;
  showShareBar?: boolean;
}) {
  const p = useTheme();
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);
  const peakIdx = data.reduce(
    (best, cur, idx, arr) => (cur.value > (arr[best]?.value ?? -1) ? idx : best),
    0,
  );

  const onLayout = (e: LayoutChangeEvent) => {
    setWidth(Math.max(0, Math.round(e.nativeEvent.layout.width)));
  };

  if (data.length === 0) {
    return (
      <Text style={{ color: p.muted }} className="py-8 text-center text-sm">
        No sales data for this period
      </Text>
    );
  }

  const getBarColor = (item: BarPoint, idx: number, isPeak: boolean) => {
    if (item.color) return item.color;
    if (item.value <= 0) return p.border;
    if (!multiColor) return isPeak ? p.accent : p.barInactive;
    return pickSeriesColor(idx).main;
  };

  const plotHeight = height - 16;
  const step = width > 0 ? width / data.length : 0;
  const barWidth = Math.min(28, Math.max(10, Math.round(step * 0.56)));
  const peakColor = getBarColor(data[peakIdx]!, peakIdx, true);

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <View
            style={{
              backgroundColor: data[peakIdx]?.value ? peakColor : p.barInactive,
              width: 8,
              height: 8,
              borderRadius: 4,
            }}
          />
          <Text style={[{ color: p.ink, fontWeight: "500" }, tabularStyle]} className="text-xs" numberOfLines={1}>
            Peak {formatCurrency(data[peakIdx]?.value ?? 0, currency)}
          </Text>
        </View>
        <Text style={[{ color: p.muted }, tabularStyle]} className="text-xs" numberOfLines={1}>
          {data[peakIdx]?.label ?? ""}
        </Text>
      </View>

      {showShareBar && total > 0 && (
        <View
          style={{ backgroundColor: p.surfaceAlt }}
          className="h-2 w-full flex-row overflow-hidden rounded-md"
        >
          {data.map((item, idx) => {
            if (item.value <= 0) return null;
            return (
              <View
                key={`share-${item.label}-${idx}`}
                style={{
                  backgroundColor: getBarColor(item, idx, idx === peakIdx),
                  flex: item.value,
                }}
              />
            );
          })}
        </View>
      )}

      <View onLayout={onLayout} style={{ height: plotHeight }}>
        {width > 0 && (
          <Svg width={width} height={plotHeight}>
            {[0, 0.33, 0.66, 1].map((t) => {
              const y = Math.round(t * (plotHeight - 2)) + 1;
              return (
                <Line
                  key={t}
                  x1={0}
                  y1={y}
                  x2={width}
                  y2={y}
                  stroke={p.border}
                  strokeWidth={1}
                />
              );
            })}
            {data.map((item, idx) => {
              const ratio = item.value <= 0 ? 0.03 : Math.max(0.08, item.value / max);
              const bh = Math.round(ratio * (plotHeight - 6));
              const x = Math.round(idx * step + (step - barWidth) / 2);
              const y = plotHeight - bh;
              const isPeak = idx === peakIdx && item.value > 0;
              return (
                <Rect
                  key={`${item.label}-${idx}`}
                  x={x}
                  y={y}
                  width={barWidth}
                  height={bh}
                  rx={4}
                  ry={4}
                  fill={getBarColor(item, idx, isPeak)}
                  fillOpacity={item.value <= 0 ? 0.6 : isPeak ? 1 : 0.85}
                />
              );
            })}
          </Svg>
        )}
      </View>

      <View className="flex-row items-center justify-between gap-1">
        {data.map((item, idx) => {
          const isPeak = idx === peakIdx && item.value > 0;
          const color = getBarColor(item, idx, isPeak);
          return (
            <View key={`lbl-${item.label}-${idx}`} className="flex-1 items-center gap-1">
              <Text
                style={[
                  {
                    color: isPeak ? p.ink : p.muted,
                    fontWeight: isPeak ? "500" : "400",
                  },
                  tabularStyle,
                ]}
                className="text-center text-xs"
                numberOfLines={1}
              >
                {item.label}
              </Text>
              {multiColor && item.value > 0 && (
                <View style={{ backgroundColor: color, width: 5, height: 5, borderRadius: 3 }} />
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}
