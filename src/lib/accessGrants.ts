import type { AppFeatureKey } from "../types/database.ts";

export interface FeatureOption {
  key: AppFeatureKey;
  label: string;
  description: string;
  route: string;
  tab: boolean;
  core: boolean;
}

export const SALON_FEATURE_OPTIONS: FeatureOption[] = [
  {
    key: "billing",
    label: "Billing",
    description: "Quick checkout, flat discounts, tax toggle & WhatsApp bills",
    route: "/(app)/(tabs)/billing",
    tab: true,
    core: true,
  },
  {
    key: "customers",
    label: "Customers",
    description: "Customer profiles, visit dates & full service history",
    route: "/(app)/(tabs)/customers",
    tab: true,
    core: true,
  },
  {
    key: "services",
    label: "Services",
    description: "Categories, services & pricing menu",
    route: "/(app)/services",
    tab: false,
    core: true,
  },
  {
    key: "daybook",
    label: "Daybook & Payouts",
    description: "Daily collections, payouts & cash history",
    route: "/(app)/daybook",
    tab: false,
    core: true,
  },
  {
    key: "reports",
    label: "Reports",
    description: "Daily/monthly sales & service-wise history",
    route: "/(app)/reports",
    tab: false,
    core: true,
  },
  {
    key: "settings",
    label: "Bill Settings",
    description: "Logo, contact, socials, tax default & customer fields",
    route: "/(app)/(tabs)/settings",
    tab: true,
    core: true,
  },
  {
    key: "dashboard",
    label: "Home Dashboard",
    description: "Overview KPIs, charts & recent bills",
    route: "/(app)/(tabs)/dashboard",
    tab: true,
    core: false,
  },
  {
    key: "inventory",
    label: "Products & Inventory",
    description: "Retail stock, suppliers, purchases & returns",
    route: "/(app)/inventory",
    tab: false,
    core: false,
  },
  {
    key: "staff",
    label: "GPS Attendance",
    description: "Staff check-in/out, leave & attendance",
    route: "/(app)/(tabs)/staff",
    tab: true,
    core: false,
  },
  {
    key: "marketing",
    label: "WhatsApp Campaigns",
    description: "Bulk promotional campaigns & recall reminders",
    route: "/(app)/marketing",
    tab: false,
    core: false,
  },
];

export const CORE_FEATURE_OPTIONS = SALON_FEATURE_OPTIONS.filter((opt) => opt.core);

/**
 * Extracts a normalized access code (e.g. SLN-AB12-CD34) from either a raw code
 * or a pasted URL like `premiumsalonos://access?code=SLN-AB12-CD34` or `https://.../access/SLN-AB12-CD34`.
 */
export function extractAccessCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";

  const queryMatch = trimmed.match(/[?&]code=([^&#]+)/i);
  if (queryMatch?.[1]) {
    try {
      return decodeURIComponent(queryMatch[1]).trim().toUpperCase();
    } catch {
      return queryMatch[1].trim().toUpperCase();
    }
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
