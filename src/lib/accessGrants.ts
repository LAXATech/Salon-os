import type { AppFeatureKey } from "../types/database.ts";

export interface FeatureOption {
  key: AppFeatureKey;
  label: string;
  description: string;
  route: string;
  tab: boolean;
}

export const SALON_FEATURE_OPTIONS: FeatureOption[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    description: "Sales overview, KPIs & recent transactions",
    route: "/(app)/(tabs)/dashboard",
    tab: true,
  },
  {
    key: "billing",
    label: "Smart Billing",
    description: "Create bills, payments, refunds & PDF invoices",
    route: "/(app)/(tabs)/billing",
    tab: true,
  },
  {
    key: "customers",
    label: "Customer CRM",
    description: "Customer profiles, visit history & categories",
    route: "/(app)/(tabs)/customers",
    tab: true,
  },
  {
    key: "services",
    label: "Services & Pricing",
    description: "Manage salon services, combos & pricing",
    route: "/(app)/services",
    tab: false,
  },
  {
    key: "inventory",
    label: "Products & Inventory",
    description: "Products, stock, suppliers, purchases, and returns",
    route: "/(app)/inventory",
    tab: false,
  },
  {
    key: "staff",
    label: "Staff & GPS Attendance",
    description: "GPS check-in/out, leave & attendance",
    route: "/(app)/(tabs)/staff",
    tab: true,
  },
  {
    key: "marketing",
    label: "WhatsApp Marketing",
    description: "Campaigns, reminders & WhatsApp sharing",
    route: "/(app)/marketing",
    tab: false,
  },
  {
    key: "reports",
    label: "Sales Reports",
    description: "Daily/monthly sales, staff & service reports",
    route: "/(app)/reports",
    tab: false,
  },
  {
    key: "settings",
    label: "Salon Settings",
    description: "Salon profile, tax & geofence configuration",
    route: "/(app)/(tabs)/settings",
    tab: true,
  },
];

/**
 * Extracts a normalized access code (e.g. SLN-AB12-CD34) from either a raw code
 * or a pasted URL like `premiumsalonos://access?code=SLN-AB12-CD34` or `https://.../access/SLN-AB12-CD34`.
 */
export function extractAccessCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  const queryMatch = trimmed.match(/[?&]code=([^&#]+)/i);
  if (queryMatch?.[1]) {
    return decodeURIComponent(queryMatch[1]).trim().toUpperCase();
  }

  if (trimmed.includes("/")) {
    const cleaned = trimmed.split("?")[0]?.split("#")[0] ?? "";
    const parts = cleaned.split("/").filter(Boolean);
    const last = parts[parts.length - 1] ?? "";
    return last.trim().toUpperCase();
  }

  return trimmed.toUpperCase();
}

export function isFeatureAllowed(
  allowedFeatures: AppFeatureKey[] | null | undefined,
  feature: AppFeatureKey,
): boolean {
  if (!allowedFeatures) return true;
  return allowedFeatures.includes(feature);
}

export function getFirstAllowedRoute(allowedFeatures: AppFeatureKey[] | null | undefined): string {
  if (!allowedFeatures || allowedFeatures.length === 0) {
    return "/(app)/(tabs)/dashboard";
  }
  const firstTab = SALON_FEATURE_OPTIONS.find(
    (opt) => opt.tab && allowedFeatures.includes(opt.key),
  );
  if (firstTab) return firstTab.route;

  const firstAny = SALON_FEATURE_OPTIONS.find((opt) => allowedFeatures.includes(opt.key));
  return firstAny?.route ?? "/(app)/(tabs)/settings";
}
