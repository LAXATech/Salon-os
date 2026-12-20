import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";

interface AvatarBadgeProps {
  name: string;
  size?: "sm" | "md" | "lg";
  tone?: "accent" | "success" | "neutral" | "warning";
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

export function AvatarBadge({ name, size = "md", tone = "accent" }: AvatarBadgeProps) {
  const p = useTheme();
  const dim = size === "sm" ? 34 : size === "lg" ? 48 : 40;
  const fontSize = size === "sm" ? 12 : size === "lg" ? 17 : 14;
  const radius = size === "lg" ? 14 : 11;

  const colors =
    tone === "success"
      ? { bg: p.successSoft, fg: p.success }
      : tone === "warning"
        ? { bg: p.warningSoft, fg: p.warning }
        : tone === "neutral"
          ? { bg: p.surfaceAlt, fg: p.ink }
          : { bg: p.accentSoft, fg: p.accent };

  return (
    <View
      style={{
        width: dim,
        height: dim,
        borderRadius: radius,
        backgroundColor: colors.bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: colors.fg, fontSize, fontWeight: "700" }}>
        {getInitials(name)}
      </Text>
    </View>
  );
}
