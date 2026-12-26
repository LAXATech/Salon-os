import { PropsWithChildren } from "react";
import { View, ViewProps } from "react-native";
import { useTheme } from "@/theme/useTheme";

export function Card({ children, style, className = "", ...rest }: PropsWithChildren<ViewProps>) {
  const p = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: p.surface,
          borderColor: p.border,
          borderRadius: 22,
          shadowColor: p.ink,
          shadowOffset: { width: 0, height: 3 },
          shadowOpacity: 0.05,
          shadowRadius: 12,
          elevation: 2,
        },
        style,
      ]}
      className={`border p-4 ${className}`}
      {...rest}
    >
      {children}
    </View>
  );
}
