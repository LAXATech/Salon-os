import { PropsWithChildren, useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";
import { useAppStore } from "@/stores/app";
import { Icon } from "./Icon";
import { DesktopSidebar } from "./DesktopSidebar";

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
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768;

  const enterOpacity = useRef(new Animated.Value(0)).current;
  const enterY = useRef(new Animated.Value(8)).current;
  const nativeDriver = Platform.OS !== "web";

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) {
          enterOpacity.setValue(1);
          enterY.setValue(0);
          return;
        }
        enterOpacity.setValue(0);
        enterY.setValue(8);
        Animated.parallel([
          Animated.timing(enterOpacity, {
            toValue: 1,
            duration: 210,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
          }),
          Animated.spring(enterY, {
            toValue: 0,
            damping: 22,
            stiffness: 220,
            mass: 0.85,
            useNativeDriver: nativeDriver,
          }),
        ]).start();
      })
      .catch(() => {
        if (!cancelled) {
          enterOpacity.setValue(1);
          enterY.setValue(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [title, enterOpacity, enterY, nativeDriver]);

  const content = (
    <Animated.View
      style={{
        opacity: enterOpacity,
        transform: [{ translateY: enterY }],
        width: "100%",
        maxWidth: isDesktop ? 1440 : isTablet ? 1024 : undefined,
        alignSelf: "center",
        paddingHorizontal: isDesktop ? 32 : isTablet ? 24 : 16,
        paddingBottom: isDesktop
          ? scroll
            ? 48
            : 16
          : scroll
            ? Math.max(insets.bottom, 12) + 98
            : 0,
        ...(scroll ? {} : { flex: 1 }),
      }}
    >
      {children}
    </Animated.View>
  );

  const mainPane = (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View
        style={{
          backgroundColor: isDesktop ? p.surface : p.accent,
          borderBottomColor: isDesktop ? p.border : "transparent",
          borderBottomWidth: isDesktop ? 1 : 0,
          borderBottomLeftRadius: isDesktop ? 0 : 28,
          borderBottomRightRadius: isDesktop ? 0 : 28,
          ...(isDesktop
            ? {}
            : {
              shadowColor: p.accent,
              shadowOffset: { width: 0, height: 6 },
              shadowOpacity: 0.16,
              shadowRadius: 14,
              elevation: 5,
            }),
        }}
        className={`flex-row items-center justify-between ${isDesktop ? "min-h-16 px-8 py-3" : isTablet ? "min-h-16 px-6 pb-4 pt-3" : "min-h-16 px-5 pb-4 pt-3"}`}
      >
        <View
          className={
            isDesktop
              ? "mx-auto w-full max-w-[1440px] flex-row items-center justify-between gap-4"
              : "flex-1 flex-row items-center justify-between gap-2"
          }
        >
          <View className="min-w-0 flex-1 flex-row items-center gap-3 pr-2">
            {showBack && (
              <Pressable
                onPress={onBack ?? (() => router.back())}
                accessibilityRole="button"
                accessibilityLabel="Back"
                style={{
                  backgroundColor: isDesktop ? p.surfaceAlt : p.surface,
                  borderColor: isDesktop ? p.border : "transparent",
                  borderWidth: isDesktop ? 1 : 0,
                }}
                className="h-9 w-9 items-center justify-center rounded-full active:opacity-75"
              >
                <Icon name="chevronLeft" size={18} color={isDesktop ? p.ink : p.accent} />
              </Pressable>
            )}
            <View className="min-w-0 flex-1">
              <Text
                style={{ color: isDesktop ? p.ink : p.onAccent, fontWeight: "600" }}
                className={isDesktop ? "text-xl" : "text-lg"}
                numberOfLines={1}
              >
                {title}
              </Text>
              {!!(subtitle !== undefined ? subtitle : activeSalon?.name) && (
                <Text
                  style={{ color: isDesktop ? p.muted : p.onAccent }}
                  className="text-xs"
                  numberOfLines={1}
                >
                  {subtitle !== undefined ? subtitle : activeSalon?.name}
                </Text>
              )}
            </View>
          </View>
          {rightSlot}
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        {scroll ? (
          <ScrollView
            className={isDesktop ? "flex-1 pt-6" : "flex-1 pt-4"}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          <View className={isDesktop ? "flex-1 pt-6" : "flex-1 pt-4"}>{content}</View>
        )}
      </KeyboardAvoidingView>
    </View>
  );

  if (isDesktop) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: p.bg, flexDirection: "row" }} edges={["top"]}>
        <StatusBar style="dark" />
        <DesktopSidebar />
        {mainPane}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.accent }} edges={["top"]}>
      <StatusBar style="light" />
      {mainPane}
    </SafeAreaView>
  );
}
