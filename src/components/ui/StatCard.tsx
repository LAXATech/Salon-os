import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { Icon, IconName } from "./Icon";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: IconName;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
  rightPill?: { label: string; tone?: "neutral" | "accent" | "success" | "warning" | "danger" };
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
  rightPill,
}: StatCardProps) {
  const p = useTheme();

  const toneMap = {
    default: {
      border: p.border,
      iconBg: p.accentSoft,
      iconFg: p.accent,
      valueFg: p.ink,
      dot: p.accent,
    },
    accent: {
      border: p.accentSoft,
      iconBg: p.accentSoft,
      iconFg: p.accent,
      valueFg: p.accent,
      dot: p.accent,
    },
    success: {
      border: p.successSoft,
      iconBg: p.successSoft,
      iconFg: p.success,
      valueFg: p.success,
      dot: p.success,
    },
    warning: {
      border: p.warningSoft,
      iconBg: p.warningSoft,
      iconFg: p.warning,
      valueFg: p.warning,
      dot: p.warning,
    },
    danger: {
      border: p.dangerSoft,
      iconBg: p.dangerSoft,
      iconFg: p.danger,
      valueFg: p.danger,
      dot: p.danger,
    },
  };
  const colors = toneMap[tone];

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
      style={{
        backgroundColor: p.surface,
        borderColor: colors.border,
        borderRadius: 22,
        shadowColor: p.ink,
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
        elevation: 2,
      }}
      className="flex-1 border p-4"
    >
      <View className="flex-row items-center justify-between gap-2">
        {icon ? (
          <View
            style={{ backgroundColor: colors.iconBg, borderRadius: 14 }}
            className="h-10 w-10 items-center justify-center"
          >
            <Icon name={icon} size={18} color={colors.iconFg} />
          </View>
        ) : (
          <Text style={{ color: p.muted, fontWeight: "500" }} className="min-w-0 flex-1 text-xs" numberOfLines={1}>
            {label}
          </Text>
        )}
        {rightPill && pillStyle ? (
          <View style={{ backgroundColor: pillStyle.bg }} className="rounded-full px-2.5 py-0.5">
            <Text style={{ color: pillStyle.fg, fontWeight: "500" }} className="text-xs">
              {rightPill.label}
            </Text>
          </View>
        ) : (
          <View style={{ backgroundColor: colors.dot, width: 7, height: 7, borderRadius: 4 }} />
        )}
      </View>

      <Text
        style={[{ color: colors.valueFg, fontWeight: "600" }, tabularStyle]}
        className="mt-3 text-2xl"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {value}
      </Text>
      {icon ? (
        <Text style={{ color: p.secondary, fontWeight: "500" }} className="mt-1 text-xs" numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      {!!hint && (
        <Text style={[{ color: p.muted }, tabularStyle]} className="mt-0.5 text-xs" numberOfLines={1}>
          {hint}
        </Text>
      )}
    </View>
  );
}
