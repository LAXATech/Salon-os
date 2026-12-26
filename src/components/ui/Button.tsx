import { ActivityIndicator, Pressable, Text } from "react-native";
import { useTheme } from "@/theme/useTheme";

type Variant = "primary" | "secondary" | "outline" | "danger" | "ghost";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  accessibilityLabel?: string;
}

export function Button({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  size = "md",
  className = "",
  accessibilityLabel,
}: ButtonProps) {
  const p = useTheme();
  const isDisabled = disabled || loading;

  const bg =
    variant === "primary"
      ? p.accent
      : variant === "secondary"
        ? p.accentSoft
        : variant === "danger"
          ? p.danger
          : variant === "outline"
            ? p.surface
            : "transparent";

  const borderColor = variant === "outline" ? p.border : "transparent";

  const textColor =
    variant === "primary" || variant === "danger"
      ? p.onAccent
      : variant === "secondary" || variant === "ghost"
        ? p.accentText
        : p.ink;

  const pad = size === "sm" ? "px-3.5 py-2 min-h-9" : size === "lg" ? "px-5 py-3.5 min-h-12" : "px-4 py-3 min-h-11";

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={{
        backgroundColor: bg,
        borderColor,
        borderWidth: variant === "outline" ? 1 : 0,
        borderRadius: size === "sm" ? 999 : 16,
        opacity: isDisabled ? 0.5 : 1,
        ...(variant === "primary"
          ? {
              shadowColor: p.accent,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.22,
              shadowRadius: 10,
              elevation: 3,
            }
          : {}),
      }}
      className={`flex-row items-center justify-center active:opacity-85 ${pad} ${className}`}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <Text
          style={{ color: textColor, fontWeight: "600" }}
          className={size === "sm" ? "text-center text-xs" : "text-center text-sm"}
          numberOfLines={1}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}
