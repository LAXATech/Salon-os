import { useEffect, useRef, useState } from "react";
import { Href, router, Tabs } from "expo-router";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme/useTheme";
import { t } from "@/i18n/translations";
import { isFeatureAllowed } from "@/lib/accessGrants";
import { Icon, IconName } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";

interface MoreMenuItem {
  label: string;
  route: string;
  icon: IconName;
  show: boolean;
}

interface FloatingTabConfig {
  name: string;
  label: string;
  icon: IconName;
  visible: boolean;
  onPress?: () => void;
}

function FloatingTabBar({
  state,
  navigation,
  tabs,
  bottomInset,
  moreOpen,
}: BottomTabBarProps & { tabs: FloatingTabConfig[]; bottomInset: number; moreOpen: boolean }) {
  const p = useTheme();
  const visibleTabs = tabs.filter((tab) => tab.visible);
  const activeRouteName = state.routes[state.index]?.name;
  const activeIdx = Math.max(
    0,
    visibleTabs.findIndex((tab) => tab.name === activeRouteName),
  );

  const [barWidth, setBarWidth] = useState(0);
  const padX = 8;
  const slotWidth = barWidth > 0 && visibleTabs.length > 0 ? (barWidth - padX * 2) / visibleTabs.length : 0;

  const pillX = useRef(new Animated.Value(0)).current;
  const pillStretch = useRef(new Animated.Value(0)).current;
  const iconJump = useRef(visibleTabs.map(() => new Animated.Value(0))).current;
  const hasMeasured = useRef(false);
  const reduceMotionRef = useRef(false);
  const nativeDriver = Platform.OS !== "web";

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        reduceMotionRef.current = val;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (slotWidth <= 0) return;
    const toValue = activeIdx * slotWidth;
    if (!hasMeasured.current || reduceMotionRef.current) {
      hasMeasured.current = true;
      pillX.setValue(toValue);
      pillStretch.setValue(0);
      return;
    }

    const anims: Animated.CompositeAnimation[] = [
      Animated.spring(pillX, {
        toValue,
        damping: 19,
        stiffness: 220,
        mass: 0.9,
        useNativeDriver: nativeDriver,
      }),
      Animated.sequence([
        Animated.timing(pillStretch, {
          toValue: 1,
          duration: 115,
          easing: Easing.out(Easing.quad),
          useNativeDriver: nativeDriver,
        }),
        Animated.spring(pillStretch, {
          toValue: 0,
          damping: 15,
          stiffness: 240,
          mass: 0.72,
          useNativeDriver: nativeDriver,
        }),
      ]),
    ];

    const activeIconAnim = iconJump[activeIdx];
    if (activeIconAnim) {
      anims.push(
        Animated.sequence([
          Animated.timing(activeIconAnim, {
            toValue: 1,
            duration: 120,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: nativeDriver,
          }),
          Animated.spring(activeIconAnim, {
            toValue: 0,
            damping: 14,
            stiffness: 260,
            mass: 0.65,
            useNativeDriver: nativeDriver,
          }),
        ]),
      );
    }

    Animated.parallel(anims).start();
  }, [activeIdx, slotWidth, pillX, pillStretch, iconJump, nativeDriver]);

  const pillScaleX = pillStretch.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.14],
  });
  const pillScaleY = pillStretch.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.9],
  });

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 14,
        right: 14,
        bottom: Math.max(bottomInset, 12),
        alignItems: "center",
      }}
    >
      <View
        accessibilityRole="tablist"
        onLayout={(e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)}
        style={{
          width: "100%",
          maxWidth: 520,
          height: 70,
          borderRadius: 35,
          paddingHorizontal: padX,
          flexDirection: "row",
          alignItems: "center",
          position: "relative",
          backgroundColor: "rgba(255, 255, 255, 0.88)",
          borderWidth: 1,
          borderColor: "rgba(226, 232, 240, 0.95)",
          shadowColor: p.ink,
          shadowOffset: { width: 0, height: 12 },
          shadowOpacity: 0.11,
          shadowRadius: 26,
          elevation: 10,
          ...(Platform.OS === "web"
            ? ({ backdropFilter: "blur(24px) saturate(180%)", WebkitBackdropFilter: "blur(24px) saturate(180%)" } as object)
            : {}),
        }}
      >
        {/* Gliding liquid-glass active capsule */}
        {slotWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: padX + 4,
              top: 7,
              bottom: 7,
              width: Math.max(40, slotWidth - 8),
              borderRadius: 28,
              backgroundColor: "rgba(0, 119, 204, 0.11)",
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.85)",
              shadowColor: p.accent,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.12,
              shadowRadius: 8,
              transform: [{ translateX: pillX }, { scaleX: pillScaleX }, { scaleY: pillScaleY }],
            }}
          />
        )}

        {visibleTabs.map((tab, idx) => {
          const focused = activeRouteName === tab.name;
          const color = focused ? p.accent : p.muted;
          const jumpY = iconJump[idx]?.interpolate({
            inputRange: [0, 1],
            outputRange: [0, -3.5],
          });
          const jumpScale = iconJump[idx]?.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.12],
          });
          return (
            <Pressable
              key={tab.name}
              onPress={() => {
                if (tab.onPress) {
                  const j = iconJump[idx];
                  if (j && !reduceMotionRef.current) {
                    Animated.sequence([
                      Animated.timing(j, { toValue: 1, duration: 100, useNativeDriver: nativeDriver }),
                      Animated.spring(j, { toValue: 0, damping: 14, stiffness: 260, useNativeDriver: nativeDriver }),
                    ]).start();
                  }
                  tab.onPress();
                  return;
                }
                if (!focused) {
                  navigation.navigate(tab.name);
                }
              }}
              accessibilityRole={tab.onPress ? "button" : "tab"}
              accessibilityLabel={tab.onPress ? "More options" : tab.label}
              accessibilityState={tab.onPress ? { expanded: moreOpen } : { selected: focused }}
              style={{
                flex: 1,
                height: 56,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 28,
                paddingHorizontal: 2,
              }}
              className="active:opacity-80"
            >
              <Animated.View
                style={
                  jumpY && jumpScale
                    ? { transform: [{ translateY: jumpY }, { scale: jumpScale }] }
                    : undefined
                }
              >
                <Icon name={tab.icon} size={19} color={color} strokeWidth={focused ? 2.15 : 1.8} />
              </Animated.View>
              <Text
                numberOfLines={1}
                style={{
                  color,
                  fontSize: 11,
                  lineHeight: 14,
                  fontWeight: focused ? "600" : "500",
                  marginTop: 2,
                  textAlign: "center",
                }}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const isPlatformAdmin = useAppStore((s) => s.isPlatformAdmin);
  const language = useAppStore((s) => s.language);
  const signOut = useAuthStore((s) => s.signOut);
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const [moreOpen, setMoreOpen] = useState(false);

  const modules = activeSalon?.enabled_modules;
  const isOwnerOrInspect = activeRole === "salon_owner" || allowedFeatures === null;
  const showHome = isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "dashboard");
  const showBilling = isFeatureAllowed(allowedFeatures, "billing");
  const showCustomers = isFeatureAllowed(allowedFeatures, "customers");
  const showDaybook = isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "daybook");

  const label = (key: "dashboard" | "billing" | "customers" | "staff" | "settings") =>
    t(language, key);

  const tabConfigs: FloatingTabConfig[] = [
    { name: "dashboard", label: "Home", icon: "home", visible: showHome },
    { name: "billing", label: label("billing"), icon: "billing", visible: showBilling },
    { name: "customers", label: label("customers"), icon: "customers", visible: showCustomers },
    { name: "daybook", label: "Daybook", icon: "receipt", visible: showDaybook },
    { name: "more", label: "More", icon: "more", visible: true, onPress: () => setMoreOpen(true) },
  ];

  const allMoreItems: MoreMenuItem[] = [
    {
      label: t(language, "services"),
      route: "/(app)/services",
      icon: "scissors",
      show: isFeatureAllowed(allowedFeatures, "services"),
    },
    {
      label: "Bill history",
      route: "/(app)/bill-history",
      icon: "receipt",
      show: showBilling,
    },
    {
      label: "Reports & analytics",
      route: "/(app)/reports",
      icon: "chart",
      show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "reports"),
    },
    {
      label: "Staff logins & access",
      route: "/(app)/staff-logins",
      icon: "lock",
      show: isOwnerOrInspect,
    },
    {
      label: "Products & inventory",
      route: "/(app)/inventory",
      icon: "box",
      show: Boolean(modules?.inventory) && isFeatureAllowed(allowedFeatures, "inventory"),
    },
    {
      label: "GPS attendance",
      route: "/(app)/(tabs)/staff",
      icon: "pin",
      show: Boolean(modules?.gps_attendance || modules?.staff) && isFeatureAllowed(allowedFeatures, "staff"),
    },
    {
      label: "WhatsApp campaigns",
      route: "/(app)/marketing",
      icon: "whatsapp",
      show: Boolean(modules?.marketing) && isFeatureAllowed(allowedFeatures, "marketing"),
    },
    {
      label: "Bill settings",
      route: "/(app)/(tabs)/settings",
      icon: "settings",
      show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "settings"),
    },
    {
      label: "VN Company Console",
      route: "/(app)/admin",
      icon: "shield",
      show: isPlatformAdmin,
    },
  ];
  const moreItems = allMoreItems.filter((item) => item.show);

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
        }}
        tabBar={(props) =>
          isDesktop ? null : (
            <FloatingTabBar {...props} tabs={tabConfigs} bottomInset={insets.bottom} moreOpen={moreOpen} />
          )
        }
      >
        <Tabs.Screen name="dashboard" options={{ href: showHome ? undefined : null }} />
        <Tabs.Screen name="billing" options={{ href: showBilling ? undefined : null }} />
        <Tabs.Screen name="customers" options={{ href: showCustomers ? undefined : null }} />
        <Tabs.Screen name="daybook" options={{ href: showDaybook ? undefined : null }} />
        <Tabs.Screen name="more" />
        <Tabs.Screen name="staff" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
      </Tabs>

      <ModalSheet visible={moreOpen} title="Menu" onClose={() => setMoreOpen(false)}>
        <View className="gap-1.5 pb-2">
          {moreItems.map((item) => (
            <Pressable
              key={item.route}
              onPress={() => {
                setMoreOpen(false);
                router.push(item.route as unknown as Href);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={{
                backgroundColor: p.surface,
                borderColor: p.border,
              }}
              className="flex-row items-center justify-between rounded-2xl border px-3 py-3 active:opacity-75"
            >
              <View className="flex-row items-center gap-3">
                <View
                  style={{ backgroundColor: p.accentSoft }}
                  className="h-9 w-9 items-center justify-center rounded-xl"
                >
                  <Icon name={item.icon} size={17} color={p.accent} />
                </View>
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  {item.label}
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={p.muted} />
            </Pressable>
          ))}

          <Pressable
            onPress={() => {
              setMoreOpen(false);
              void (async () => {
                await signOut();
                router.replace("/login");
              })();
            }}
            accessibilityRole="button"
            accessibilityLabel="Switch user or sign out"
            style={{ backgroundColor: p.dangerSoft }}
            className="mt-1 flex-row items-center justify-between rounded-2xl px-3 py-3 active:opacity-75"
          >
            <View className="flex-row items-center gap-3">
              <View
                style={{ backgroundColor: p.surface }}
                className="h-9 w-9 items-center justify-center rounded-xl"
              >
                <Icon name="logout" size={17} color={p.danger} />
              </View>
              <Text style={{ color: p.danger }} className="text-sm font-medium">
                Switch user / Sign out
              </Text>
            </View>
          </Pressable>
        </View>
      </ModalSheet>
    </>
  );
}
