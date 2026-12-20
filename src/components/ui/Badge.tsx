import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger";

export function Badge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  const p = useTheme();
  const map: Record<Tone, { bg: string; fg: string }> = {
    neutral: { bg: p.surfaceAlt, fg: p.muted },
    accent: { bg: p.accentSoft, fg: p.accentText },
    success: { bg: p.successSoft, fg: p.success },
    warning: { bg: p.warningSoft, fg: p.warning },
    danger: { bg: p.dangerSoft, fg: p.danger },
  };
  const colors = map[tone];
  return (
    <View style={{ backgroundColor: colors.bg }} className="self-start rounded-full px-2.5 py-0.5">
      <Text style={{ color: colors.fg }} className="text-[11px] font-semibold capitalize">
        {label}
      </Text>
    </View>
  );
}
