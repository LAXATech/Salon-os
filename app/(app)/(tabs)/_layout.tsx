import { useState } from "react";
import { Href, router, Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useDeviceLockStore } from "@/stores/deviceLock";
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

export default function TabsLayout() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const isPlatformAdmin = useAppStore((s) => s.isPlatformAdmin);
  const language = useAppStore((s) => s.language);
  const signOut = useAuthStore((s) => s.signOut);
  const clearLock = useDeviceLockStore((s) => s.clearLock);
  const lockNow = useDeviceLockStore((s) => s.lock);
  const hasLockFor = useDeviceLockStore((s) => s.hasLockFor);
  const userId = useAuthStore((s) => s.session?.user.id);
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [moreOpen, setMoreOpen] = useState(false);

  const modules = activeSalon?.enabled_modules;
  const isOwnerOrInspect = activeRole === "salon_owner" || allowedFeatures === null;
  const showHome = isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "dashboard");
  const showBilling = isFeatureAllowed(allowedFeatures, "billing");
  const showCustomers = isFeatureAllowed(allowedFeatures, "customers");
  const showDaybook = isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "daybook");

  const label = (key: "dashboard" | "billing" | "customers" | "staff" | "settings") =>
    t(language, key);

  const tabLabel = (text: string) =>
    function TabLabel({ color }: { focused: boolean; color: string }) {
      return (
        <View style={{ width: "100%", alignItems: "center", paddingHorizontal: 2 }}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ color, fontSize: 12, fontWeight: "500", marginTop: 2, textAlign: "center" }}
          >
            {text}
          </Text>
        </View>
      );
    };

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
          tabBarActiveTintColor: p.accent,
          tabBarInactiveTintColor: p.muted,
          tabBarHideOnKeyboard: true,
          tabBarStyle: {
            backgroundColor: p.surface,
            borderTopColor: p.border,
            borderTopWidth: 1,
            height: 64 + insets.bottom,
            paddingBottom: 8 + insets.bottom,
            paddingTop: 8,
          },
          tabBarLabelStyle: { fontSize: 12, fontWeight: "500", marginTop: 2 },
        }}
      >
        <Tabs.Screen
          name="dashboard"
          options={{
            title: "Home",
            tabBarLabel: tabLabel("Home"),
            href: showHome ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="home" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="billing"
          options={{
            title: label("billing"),
            tabBarLabel: tabLabel(label("billing")),
            href: showBilling ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="billing" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="customers"
          options={{
            title: label("customers"),
            tabBarLabel: tabLabel(label("customers")),
            href: showCustomers ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="customers" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="daybook"
          options={{
            title: "Daybook",
            tabBarLabel: tabLabel("Daybook"),
            href: showDaybook ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="receipt" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="more"
          options={{
            title: "More",
            tabBarLabel: tabLabel("More"),
            tabBarIcon: ({ color }) => <Icon name="more" size={18} color={color} />,
          }}
          listeners={{
            tabPress: (e) => {
              e.preventDefault();
              setMoreOpen(true);
            },
          }}
        />
        <Tabs.Screen name="staff" options={{ href: null }} />
        <Tabs.Screen name="settings" options={{ href: null }} />
      </Tabs>

      <ModalSheet visible={moreOpen} title="Menu" onClose={() => setMoreOpen(false)}>
        <View className="gap-1 pb-2">
          {moreItems.map((item) => (
            <Pressable
              key={item.route}
              onPress={() => {
                setMoreOpen(false);
                router.push(item.route as unknown as Href);
              }}
              style={{
                backgroundColor: p.surface,
                borderBottomColor: p.border,
              }}
              className="flex-row items-center justify-between border-b px-2 py-3 active:opacity-75"
            >
              <View className="flex-row items-center gap-3">
                <View
                  style={{ backgroundColor: p.surfaceAlt }}
                  className="h-8 w-8 items-center justify-center rounded-lg"
                >
                  <Icon name={item.icon} size={16} color={p.secondary} />
                </View>
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  {item.label}
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={p.muted} />
            </Pressable>
          ))}

          {hasLockFor(userId) && (
            <Pressable
              onPress={() => {
                setMoreOpen(false);
                lockNow();
                router.replace("/lock");
              }}
              style={{ backgroundColor: p.surface, borderBottomColor: p.border }}
              className="flex-row items-center justify-between border-b px-2 py-3 active:opacity-75"
            >
              <View className="flex-row items-center gap-3">
                <View style={{ backgroundColor: p.accentSoft }} className="h-8 w-8 items-center justify-center rounded-lg">
                  <Icon name="lock" size={16} color={p.accentText} />
                </View>
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  Lock device
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={p.muted} />
            </Pressable>
          )}

          <Pressable
            onPress={() => {
              setMoreOpen(false);
              void (async () => {
                await clearLock();
                await signOut();
                router.replace("/login");
              })();
            }}
            style={{ backgroundColor: p.surface }}
            className="flex-row items-center justify-between px-2 py-3 active:opacity-75"
          >
            <View className="flex-row items-center gap-3">
              <View style={{ backgroundColor: p.dangerSoft }} className="h-8 w-8 items-center justify-center rounded-lg">
                <Icon name="logout" size={16} color={p.danger} />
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
