import { PropsWithChildren } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";
import { useAppStore } from "@/stores/app";
import { Icon } from "./Icon";

interface ScreenShellProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
  scroll?: boolean;
}

export function ScreenShell({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightSlot,
  scroll = true,
  children,
}: PropsWithChildren<ScreenShellProps>) {
  const p = useTheme();
  const activeSalon = useAppStore((s) => s.activeSalon);
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  const content = (
    <View className={isTablet ? "mx-auto w-full max-w-5xl px-6 pb-10" : "w-full px-4 pb-10"}>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={["top"]}>
      <View
        style={{ backgroundColor: p.bg, borderBottomColor: p.border }}
        className={`flex-row items-center justify-between border-b py-3 ${isTablet ? "px-8" : "px-4"}`}
      >
        <View className="flex-1 flex-row items-center gap-2.5 pr-2">
          {showBack && (
            <Pressable
              onPress={onBack ?? (() => router.back())}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={{
                backgroundColor: p.surface,
                borderColor: p.border,
                borderWidth: 1,
              }}
              className="h-9 w-9 items-center justify-center rounded-xl active:opacity-75"
            >
              <Icon name="chevronLeft" size={16} color={p.ink} />
            </Pressable>
          )}
          <View className="flex-1">
            <Text style={{ color: p.ink }} className="text-[19px] font-bold tracking-tight" numberOfLines={1}>
              {title}
            </Text>
            {!!(subtitle !== undefined ? subtitle : activeSalon?.name) && (
              <Text style={{ color: p.muted }} className="text-xs" numberOfLines={1}>
                {subtitle !== undefined ? subtitle : activeSalon?.name}
              </Text>
            )}
          </View>
        </View>
        {rightSlot ? <View className="shrink-0">{rightSlot}</View> : null}
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        {scroll ? (
          <ScrollView
            className="flex-1 pt-3.5"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          <View className="flex-1 pt-3.5">{content}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
