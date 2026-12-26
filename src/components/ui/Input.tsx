import { useState } from "react";
import { Platform, Pressable, Text, TextInput, TextInputProps, TextStyle, View } from "react-native";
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
  secureTextEntry = false,
  ...rest
}: InputProps) {
  const p = useTheme();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const baseHeight = multiline ? "min-h-20" : "min-h-11";
  const isPassword = secureTextEntry;
  // Remove the browser focus ring on web so the container border is the only visible focus state.
  const webNoOutline =
    Platform.OS === "web" ? ({ outlineStyle: "none", outlineWidth: 0 } as unknown as TextStyle) : null;

  const passwordToggle = isPassword ? (
    <Pressable
      onPress={() => setPasswordVisible((v) => !v)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
      className="pl-2 active:opacity-60"
    >
      <Icon name={passwordVisible ? "eyeOff" : "eye"} size={18} color={p.muted} />
    </Pressable>
  ) : null;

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
          className={`${baseHeight} min-w-0 flex-row items-center gap-2 rounded-2xl border px-3.5`}
        >
          <Icon name={leftIcon} size={16} color={p.muted} />
          <TextInput
            placeholderTextColor={p.muted}
            accessibilityLabel={rest.accessibilityLabel ?? label}
            multiline={multiline}
            secureTextEntry={isPassword && !passwordVisible}
            style={[
              { color: p.ink, flex: 1, minWidth: 0, paddingVertical: 8 },
              webNoOutline,
              multiline ? { textAlignVertical: "top" } : null,
              style,
            ]}
            className="text-sm"
            {...rest}
          />
          {passwordToggle}
        </View>
      ) : (
        <View
          style={{
            backgroundColor: p.surface,
            borderColor: error ? p.danger : p.border,
          }}
          className={`${baseHeight} min-w-0 flex-row items-center rounded-2xl border px-3.5`}
        >
          <TextInput
            placeholderTextColor={p.muted}
            accessibilityLabel={rest.accessibilityLabel ?? label}
            multiline={multiline}
            secureTextEntry={isPassword && !passwordVisible}
            style={[
              { color: p.ink, flex: 1, minWidth: 0, paddingVertical: 8 },
              webNoOutline,
              multiline ? { textAlignVertical: "top" } : null,
              style,
            ]}
            className="text-sm"
            {...rest}
          />
          {passwordToggle}
        </View>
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
