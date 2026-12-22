import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { pickSeriesColor, seriesPalette } from "@/theme/tokens";

interface AvatarBadgeProps {
  name: string;
  size?: "sm" | "md" | "lg";
  tone?: "accent" | "success" | "neutral" | "warning" | "teal" | "cobalt" | "plum" | "auto";
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

export function AvatarBadge({ name, size = "md", tone = "neutral" }: AvatarBadgeProps) {
  const p = useTheme();
  const dim = size === "sm" ? 32 : size === "lg" ? 48 : 40;
  const fontSize = size === "sm" ? 12 : size === "lg" ? 16 : 13;
  const radius = size === "lg" ? 12 : 8;

  const autoColor = tone === "auto" ? pickSeriesColor(name) : null;
  const colors = autoColor
    ? { bg: autoColor.soft, fg: autoColor.ink, border: autoColor.soft }
    : tone === "success"
      ? { bg: p.successSoft, fg: p.success, border: p.successSoft }
      : tone === "warning"
        ? { bg: p.warningSoft, fg: p.warning, border: p.warningSoft }
        : tone === "accent"
          ? { bg: p.accentSoft, fg: p.accentText, border: p.accentSoft }
          : tone === "teal"
            ? { bg: seriesPalette[1]!.soft, fg: seriesPalette[1]!.ink, border: seriesPalette[1]!.soft }
            : tone === "cobalt"
              ? { bg: seriesPalette[2]!.soft, fg: seriesPalette[2]!.ink, border: seriesPalette[2]!.soft }
              : tone === "plum"
                ? { bg: seriesPalette[4]!.soft, fg: seriesPalette[4]!.ink, border: seriesPalette[4]!.soft }
                : { bg: p.surfaceAlt, fg: p.secondary, border: p.border };

  return (
    <View
      style={{
        width: dim,
        height: dim,
        borderRadius: radius,
        backgroundColor: colors.bg,
        borderColor: colors.border,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: colors.fg, fontSize, fontWeight: "500" }}>
        {getInitials(name)}
      </Text>
    </View>
  );
}
