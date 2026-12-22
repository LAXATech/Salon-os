import { useState } from "react";
import { Href, router, Tabs } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "@/stores/app";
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
  const activeRole = useAppStore((s) => s.activeRole);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const isPlatformAdmin = useAppStore((s) => s.isPlatformAdmin);
  const language = useAppStore((s) => s.language);
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [moreOpen, setMoreOpen] = useState(false);

  const label = (key: "dashboard" | "billing" | "customers" | "staff" | "settings") =>
    t(language, key);

  // Custom tab labels auto-shrink so long labels (e.g. Tamil translations) fit on narrow phones.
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
      label: "Bill history",
      route: "/(app)/bill-history",
      icon: "receipt",
      show: isFeatureAllowed(allowedFeatures, "billing"),
    },
    {
      label: t(language, "services"),
      route: "/(app)/services",
      icon: "scissors",
      show: isFeatureAllowed(allowedFeatures, "services"),
    },
    {
      label: "Products & inventory",
      route: "/(app)/inventory",
      icon: "box",
      show: isFeatureAllowed(allowedFeatures, "inventory"),
    },
    {
      label: "Inventory reports",
      route: "/(app)/inventory-report",
      icon: "chart",
      show: isFeatureAllowed(allowedFeatures, "inventory"),
    },
    {
      label: "WhatsApp marketing",
      route: "/(app)/marketing",
      icon: "whatsapp",
      show: isFeatureAllowed(allowedFeatures, "marketing"),
    },
    {
      label: "Reports & analytics",
      route: "/(app)/reports",
      icon: "chart",
      show:
        (activeRole === "salon_owner" || activeRole === "salon_manager") &&
        isFeatureAllowed(allowedFeatures, "reports"),
    },
    {
      label: "Owner access & permissions",
      route: "/(app)/owner-access",
      icon: "lock",
      show: activeRole === "salon_owner",
    },
    {
      label: t(language, "settings"),
      route: "/(app)/(tabs)/settings",
      icon: "settings",
      show: true,
    },
    {
      label: "Super Admin console",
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
            href: isFeatureAllowed(allowedFeatures, "dashboard") ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="home" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="billing"
          options={{
            title: label("billing"),
            tabBarLabel: tabLabel(label("billing")),
            href: isFeatureAllowed(allowedFeatures, "billing") ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="billing" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="customers"
          options={{
            title: label("customers"),
            tabBarLabel: tabLabel(label("customers")),
            href: isFeatureAllowed(allowedFeatures, "customers") ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="customers" size={18} color={color} />,
          }}
        />
        <Tabs.Screen
          name="staff"
          options={{
            title: label("staff"),
            tabBarLabel: tabLabel(label("staff")),
            href: isFeatureAllowed(allowedFeatures, "staff") ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name="staff" size={18} color={color} />,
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
        {/* Hidden route so Settings remains directly navigable */}
        <Tabs.Screen
          name="settings"
          options={{
            href: null,
          }}
        />
      </Tabs>

      <ModalSheet visible={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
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
              className="flex-row items-center justify-between border-b px-2 py-3 last:border-b-0 active:opacity-75"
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
        </View>
      </ModalSheet>
    </>
  );
}
