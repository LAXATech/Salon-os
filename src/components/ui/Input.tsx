import { Text, TextInput, TextInputProps, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Icon, IconName } from "@/components/ui/Icon";

interface InputProps extends TextInputProps {
  label?: string;
  required?: boolean;
  helperText?: string;
  error?: string;
  leftIcon?: IconName;
  containerClassName?: string;
}

export function Input({
  label,
  required = false,
  helperText,
  error,
  leftIcon,
  containerClassName = "",
  style,
  multiline,
  ...rest
}: InputProps) {
  const p = useTheme();
  const baseHeight = multiline ? "min-h-20" : "min-h-11";

  return (
    <View className={`gap-2 ${containerClassName}`}>
      {!!label && (
        <Text style={{ color: p.secondary, fontWeight: "500" }} className="text-xs">
          {label}
          {required ? <Text style={{ color: p.danger }}> *</Text> : null}
        </Text>
      )}
      {leftIcon ? (
        <View
          style={{
            backgroundColor: p.surface,
            borderColor: error ? p.danger : p.border,
          }}
          className={`${baseHeight} flex-row items-center gap-2 rounded-lg border px-3`}
        >
          <Icon name={leftIcon} size={16} color={p.muted} />
          <TextInput
            placeholderTextColor={p.muted}
            accessibilityLabel={rest.accessibilityLabel ?? label}
            multiline={multiline}
            style={[
              { color: p.ink, flex: 1, paddingVertical: 8 },
              multiline ? { textAlignVertical: "top" } : null,
              style,
            ]}
            className="text-sm"
            {...rest}
          />
        </View>
      ) : (
        <TextInput
          placeholderTextColor={p.muted}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          multiline={multiline}
          style={[
            {
              backgroundColor: p.surface,
              borderColor: error ? p.danger : p.border,
              color: p.ink,
            },
            multiline ? { textAlignVertical: "top" } : null,
            style,
          ]}
          className={`${baseHeight} rounded-lg border px-3 py-2 text-sm`}
          {...rest}
        />
      )}
      {!!error ? (
        <Text accessibilityRole="alert" style={{ color: p.danger }} className="text-xs">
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
