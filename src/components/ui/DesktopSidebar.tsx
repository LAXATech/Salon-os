import { Href, router, usePathname } from "expo-router";
import { Image, Platform, Pressable, ScrollView, Text, View, ViewStyle } from "react-native";
import { useAppStore } from "@/stores/app";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme/useTheme";
import { t } from "@/i18n/translations";
import { isFeatureAllowed } from "@/lib/accessGrants";
import { Icon, IconName } from "./Icon";

interface NavItem {
  label: string;
  route: string;
  match: string[];
  icon: IconName;
  show: boolean;
}

export function DesktopSidebar() {
  const pathname = usePathname();
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const isPlatformAdmin = useAppStore((s) => s.isPlatformAdmin);
  const language = useAppStore((s) => s.language);
  const signOut = useAuthStore((s) => s.signOut);
  const p = useTheme();

  const modules = activeSalon?.enabled_modules;
  const isOwnerOrInspect = activeRole === "salon_owner" || allowedFeatures === null;
  const isAdminOnly = isPlatformAdmin && !activeSalon;

  const workspaceItems: NavItem[] = isAdminOnly
    ? [
        {
          label: "VN Company Console",
          route: "/(app)/admin",
          match: ["/admin", "/salon-inspect"],
          icon: "shield",
          show: true,
        },
      ]
    : [
        {
          label: "Home",
          route: "/(app)/(tabs)/dashboard",
          match: ["/dashboard", "/"],
          icon: "home",
          show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "dashboard"),
        },
        {
          label: t(language, "billing"),
          route: "/(app)/(tabs)/billing",
          match: ["/billing"],
          icon: "billing",
          show: isFeatureAllowed(allowedFeatures, "billing"),
        },
        {
          label: t(language, "customers"),
          route: "/(app)/(tabs)/customers",
          match: ["/customers"],
          icon: "customers",
          show: isFeatureAllowed(allowedFeatures, "customers"),
        },
        {
          label: "Daybook",
          route: "/(app)/(tabs)/daybook",
          match: ["/daybook"],
          icon: "receipt",
          show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "daybook"),
        },
        {
          label: t(language, "services"),
          route: "/(app)/services",
          match: ["/services"],
          icon: "scissors",
          show: isFeatureAllowed(allowedFeatures, "services"),
        },
        {
          label: "Bill history",
          route: "/(app)/bill-history",
          match: ["/bill-history", "/invoice"],
          icon: "receipt",
          show: isFeatureAllowed(allowedFeatures, "billing"),
        },
        {
          label: "Reports",
          route: "/(app)/reports",
          match: ["/reports"],
          icon: "chart",
          show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "reports"),
        },
      ];

  const manageItems: NavItem[] = isAdminOnly
    ? []
    : [
        {
          label: "Staff logins",
          route: "/(app)/staff-logins",
          match: ["/staff-logins"],
          icon: "lock",
          show: isOwnerOrInspect,
        },
        {
          label: "Products & inventory",
          route: "/(app)/inventory",
          match: ["/inventory", "/inventory-report"],
          icon: "box",
          show: Boolean(modules?.inventory) && isFeatureAllowed(allowedFeatures, "inventory"),
        },
        {
          label: "GPS attendance",
          route: "/(app)/(tabs)/staff",
          match: ["/staff"],
          icon: "pin",
          show: Boolean(modules?.gps_attendance || modules?.staff) && isFeatureAllowed(allowedFeatures, "staff"),
        },
        {
          label: "WhatsApp campaigns",
          route: "/(app)/marketing",
          match: ["/marketing"],
          icon: "whatsapp",
          show: Boolean(modules?.marketing) && isFeatureAllowed(allowedFeatures, "marketing"),
        },
        {
          label: "Bill settings",
          route: "/(app)/(tabs)/settings",
          match: ["/settings"],
          icon: "settings",
          show: isOwnerOrInspect || isFeatureAllowed(allowedFeatures, "settings"),
        },
        {
          label: "VN Company Console",
          route: "/(app)/admin",
          match: ["/admin", "/salon-inspect"],
          icon: "shield",
          show: isPlatformAdmin,
        },
      ];

  const visibleWorkspace = workspaceItems.filter((item) => item.show);
  const visibleManage = manageItems.filter((item) => item.show);

  function isActive(item: NavItem): boolean {
    if (!pathname) return false;
    return item.match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(`${m}/`)));
  }

  function renderNavRow(item: NavItem) {
    const active = isActive(item);
    const webTransition =
      Platform.OS === "web"
        ? ({
            transitionProperty: "background-color, border-color, transform",
            transitionDuration: "180ms",
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          } as unknown as ViewStyle)
        : null;
    return (
      <Pressable
        key={item.route}
        onPress={() => router.push(item.route as unknown as Href)}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        style={[
          {
            backgroundColor: active ? p.accentSoft : "transparent",
            borderColor: active ? "rgba(0, 119, 204, 0.14)" : "transparent",
            borderWidth: 1,
          },
          webTransition,
        ]}
        className="h-10 flex-row items-center gap-2.5 rounded-xl px-3 active:scale-[0.98] active:opacity-80"
      >
        <View className="w-5 items-center justify-center">
          <Icon name={item.icon} size={18} color={active ? p.accent : p.muted} />
        </View>
        <Text
          style={{ color: active ? p.accentText : p.secondary, fontWeight: active ? "600" : "500" }}
          className="flex-1 text-sm"
          numberOfLines={1}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  }

  return (
    <View
      style={{
        width: 248,
        backgroundColor: p.surface,
        borderRightColor: p.border,
        borderRightWidth: 1,
      }}
      className="h-full shrink-0"
    >
      {/* Brand header */}
      <View
        style={{ borderBottomColor: p.border }}
        className="min-h-16 flex-row items-center gap-3 border-b px-4 py-3"
      >
        <Image
          source={require("../../../assets/logo-mark.png")}
          style={{ width: 34, height: 34, borderRadius: 8 }}
          resizeMode="contain"
          accessibilityLabel="SalonPro logo"
        />
        <View className="min-w-0 flex-1">
          <Text style={{ color: p.ink, fontWeight: "500" }} className="text-sm" numberOfLines={1}>
            SalonPro
          </Text>
          <Text style={{ color: p.muted }} className="text-xs" numberOfLines={1}>
            {activeSalon?.name ?? (isPlatformAdmin ? "VN Company" : "Local workspace")}
          </Text>
        </View>
      </View>

      {/* Navigation sections */}
      <ScrollView className="flex-1 px-3 py-4" showsVerticalScrollIndicator={false}>
        <View className="gap-1">
          <Text style={{ color: p.muted, fontWeight: "500" }} className="mb-1 px-2.5 text-xs">
            Workspace
          </Text>
          {visibleWorkspace.map(renderNavRow)}
        </View>

        {visibleManage.length > 0 && (
          <View className="mt-6 gap-1">
            <Text style={{ color: p.muted, fontWeight: "500" }} className="mb-1 px-2.5 text-xs">
              Manage
            </Text>
            {visibleManage.map(renderNavRow)}
          </View>
        )}
      </ScrollView>

      {/* Footer actions */}
      <View style={{ borderTopColor: p.border }} className="gap-1 border-t p-3">
        <Pressable
          onPress={() => {
            void (async () => {
              await signOut();
              router.replace("/login");
            })();
          }}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          className="h-9 flex-row items-center gap-2.5 rounded-lg px-2.5 active:opacity-75"
        >
          <View className="w-5 items-center justify-center">
            <Icon name="logout" size={16} color={p.danger} />
          </View>
          <Text style={{ color: p.danger, fontWeight: "500" }} className="text-sm">
            Sign out
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
