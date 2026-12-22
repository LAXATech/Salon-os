import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { seriesPalette } from "@/theme/tokens";

type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "teal" | "cobalt" | "plum";

export function Badge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  const p = useTheme();
  const map: Record<Tone, { bg: string; fg: string; dot: string }> = {
    neutral: { bg: p.surfaceAlt, fg: p.secondary, dot: p.muted },
    accent: { bg: p.accentSoft, fg: p.accentText, dot: p.accent },
    success: { bg: p.successSoft, fg: p.success, dot: p.success },
    warning: { bg: p.warningSoft, fg: p.warning, dot: p.warning },
    danger: { bg: p.dangerSoft, fg: p.danger, dot: p.danger },
    teal: { bg: seriesPalette[1]!.soft, fg: seriesPalette[1]!.ink, dot: seriesPalette[1]!.main },
    cobalt: { bg: seriesPalette[2]!.soft, fg: seriesPalette[2]!.ink, dot: seriesPalette[2]!.main },
    plum: { bg: seriesPalette[4]!.soft, fg: seriesPalette[4]!.ink, dot: seriesPalette[4]!.main },
  };
  const colors = map[tone];
  return (
    <View
      style={{ backgroundColor: colors.bg }}
      className="flex-row items-center gap-1 self-start rounded-md px-2 py-1"
    >
      <View
        style={{ backgroundColor: colors.dot, width: 5, height: 5, borderRadius: 3 }}
      />
      <Text style={{ color: colors.fg, fontWeight: "500" }} className="text-xs">
        {label.charAt(0).toUpperCase() + label.slice(1)}
      </Text>
    </View>
  );
}
