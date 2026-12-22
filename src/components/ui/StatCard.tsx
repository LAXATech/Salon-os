import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
  rightPill?: { label: string; tone?: "neutral" | "accent" | "success" | "warning" | "danger" };
}

export function StatCard({ label, value, hint, tone = "default", rightPill }: StatCardProps) {
  const p = useTheme();
  const valueColor =
    tone === "accent"
      ? p.accentText
      : tone === "success"
        ? p.success
        : tone === "warning"
          ? p.warning
          : tone === "danger"
            ? p.danger
            : p.ink;

  const pillMap = {
    neutral: { bg: p.surfaceAlt, fg: p.secondary },
    accent: { bg: p.accentSoft, fg: p.accentText },
    success: { bg: p.successSoft, fg: p.success },
    warning: { bg: p.warningSoft, fg: p.warning },
    danger: { bg: p.dangerSoft, fg: p.danger },
  };
  const pillStyle = rightPill ? pillMap[rightPill.tone ?? "neutral"] : null;

  return (
    <View
      style={{ backgroundColor: p.surface, borderColor: p.border }}
      className="flex-1 rounded-xl border p-4"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text style={{ color: p.muted }} className="text-xs" numberOfLines={1}>
            {label}
          </Text>
          <Text
            style={[{ color: valueColor, fontWeight: "500" }, tabularStyle]}
            className="mt-1 text-2xl"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {value}
          </Text>
          {!!hint && (
            <Text style={[{ color: p.muted }, tabularStyle]} className="mt-1 text-xs" numberOfLines={1}>
              {hint}
            </Text>
          )}
        </View>
        {rightPill && pillStyle && (
          <View style={{ backgroundColor: pillStyle.bg }} className="rounded-md px-2 py-1">
            <Text style={{ color: pillStyle.fg, fontWeight: "500" }} className="text-xs">
              {rightPill.label}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
