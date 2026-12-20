import { PropsWithChildren } from "react";
import { View, ViewProps } from "react-native";
import { useTheme } from "@/theme/useTheme";

export function Card({ children, style, className = "", ...rest }: PropsWithChildren<ViewProps>) {
  const p = useTheme();
  return (
    <View
      style={[{ backgroundColor: p.surface, borderColor: p.border }, style]}
      className={`rounded-2xl border p-4 ${className}`}
      {...rest}
    >
      {children}
    </View>
  );
}
