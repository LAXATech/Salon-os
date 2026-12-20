import { Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Button } from "./Button";

interface EmptyStateProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, subtitle, actionLabel, onAction }: EmptyStateProps) {
  const p = useTheme();
  return (
    <View
      style={{ backgroundColor: p.surface, borderColor: p.border }}
      className="items-center rounded-2xl border border-dashed p-8"
    >
      <Text style={{ color: p.ink }} className="text-center text-base font-semibold">
        {title}
      </Text>
      {!!subtitle && (
        <Text style={{ color: p.muted }} className="mt-1.5 text-center text-sm">
          {subtitle}
        </Text>
      )}
      {!!actionLabel && !!onAction && (
        <Button title={actionLabel} onPress={onAction} size="sm" className="mt-4" />
      )}
    </View>
  );
}
