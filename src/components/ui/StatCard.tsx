import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";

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
      ? p.accent
      : tone === "success"
        ? p.success
        : tone === "warning"
          ? p.warning
          : tone === "danger"
            ? p.danger
            : p.ink;

  const pillMap = {
    neutral: { bg: p.surfaceAlt, fg: p.muted },
    accent: { bg: p.accentSoft, fg: p.accentText },
    success: { bg: p.successSoft, fg: p.success },
    warning: { bg: p.warningSoft, fg: p.warning },
    danger: { bg: p.dangerSoft, fg: p.danger },
  };
  const pillStyle = rightPill ? pillMap[rightPill.tone ?? "neutral"] : null;

  return (
    <View
      style={{ backgroundColor: p.surface, borderColor: p.border }}
      className="min-w-0 flex-1 rounded-2xl border p-3.5"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <Text style={{ color: p.muted }} className="text-[11px] font-medium" numberOfLines={1}>
            {label}
          </Text>
          <Text
            style={{ color: valueColor }}
            className="mt-1 text-xl font-bold tracking-tight"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
          >
            {value}
          </Text>
          {!!hint && (
            <Text style={{ color: p.muted }} className="mt-0.5 text-[11px]" numberOfLines={2}>
              {hint}
            </Text>
          )}
        </View>
        {rightPill && pillStyle && (
          <View style={{ backgroundColor: pillStyle.bg }} className="rounded-full px-2.5 py-1">
            <Text style={{ color: pillStyle.fg }} className="text-[11px] font-semibold">
              {rightPill.label}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
