import { Text, TextInput, TextInputProps, View } from "react-native";
import { Icon, IconName } from "@/components/ui/Icon";
import { useTheme } from "@/theme/useTheme";

interface InputProps extends TextInputProps {
  label?: string;
  required?: boolean;
  helperText?: string;
  error?: string;
  containerClassName?: string;
  leftIcon?: IconName;
}

export function Input({
  label,
  required = false,
  helperText,
  error,
  containerClassName = "",
  leftIcon,
  style,
  ...rest
}: InputProps) {
  const p = useTheme();
  return (
    <View className={`gap-1.5 ${containerClassName}`}>
      {!!label && (
        <Text style={{ color: p.muted }} className="text-xs font-semibold uppercase tracking-wider">
          {label}
          {required ? <Text style={{ color: p.danger }}> *</Text> : null}
        </Text>
      )}
      <View>
        <TextInput
          placeholderTextColor={p.muted}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          style={[
            {
              backgroundColor: p.surface,
              borderColor: error ? p.danger : p.border,
              color: p.ink,
            },
            leftIcon ? { paddingLeft: 42 } : null,
            rest.multiline ? { textAlignVertical: "top" as const, minHeight: 88 } : null,
            style,
          ]}
          className="min-h-12 rounded-xl border px-4 py-3 text-base"
          {...rest}
        />
        {leftIcon ? (
          <View
            pointerEvents="none"
            className="absolute bottom-0 left-4 top-0 justify-center"
          >
            <Icon name={leftIcon} size={18} color={p.muted} />
          </View>
        ) : null}
      </View>
      {!!error ? (
        <Text accessibilityRole="alert" style={{ color: p.danger }} className="text-xs font-medium">
          {error}
        </Text>
      ) : !!helperText ? (
        <Text style={{ color: p.muted }} className="text-xs">
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}
