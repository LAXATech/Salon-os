export interface ThemePalette {
  mode: "light" | "dark";
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  ink: string;
  secondary: string;
  muted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  onAccent: string;
  barInactive: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
  overlayStrong: string;
  cameraBg: string;
  cameraInk: string;
  cameraButtonBg: string;
  cameraButtonInk: string;
}

export const spacing = {
  "2xs": 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  section: 32,
  "3xl": 40,
  "4xl": 48,
  "5xl": 64,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 16,
  control: 16,
  card: 22,
  sheet: 28,
  full: 999,
} as const;

export const borderWidths = {
  hairline: 1,
  focus: 2,
} as const;

export const typography = {
  // Core scale (keep these keys stable — used across the app)
  display: { fontSize: 30, lineHeight: 36, fontWeight: "600" as const, letterSpacing: -0.3 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "600" as const, letterSpacing: -0.2 },
  section: { fontSize: 18, lineHeight: 24, fontWeight: "600" as const, letterSpacing: -0.1 },
  subtitle: { fontSize: 15, lineHeight: 22, fontWeight: "500" as const, letterSpacing: 0 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: "400" as const, letterSpacing: 0 },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const, letterSpacing: 0 },

  // Extended roles
  bodyStrong: { fontSize: 14, lineHeight: 20, fontWeight: "600" as const, letterSpacing: 0 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const, letterSpacing: 0 },
  caption: { fontSize: 11, lineHeight: 14, fontWeight: "500" as const, letterSpacing: 0 },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: "600" as const, letterSpacing: 0.6 },
  button: { fontSize: 14, lineHeight: 20, fontWeight: "600" as const, letterSpacing: 0.1 },
  buttonSmall: { fontSize: 12, lineHeight: 16, fontWeight: "600" as const, letterSpacing: 0.1 },
  metric: { fontSize: 24, lineHeight: 30, fontWeight: "600" as const, letterSpacing: -0.2 },
  metricSmall: { fontSize: 18, lineHeight: 24, fontWeight: "600" as const, letterSpacing: 0 },
  tab: { fontSize: 11, lineHeight: 14, fontWeight: "500" as const, letterSpacing: 0 },
} as const;

export type TypographyRole = keyof typeof typography;

export const fontWeights = {
  regular: "400" as const,
  medium: "500" as const,
  semibold: "600" as const,
  bold: "700" as const,
};

// System-first typography: iOS renders SF Pro, Android renders Roboto,
// and web falls back through the stack below (no network font dependency).
export const fontFamilies = {
  sans: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
} as const;

export const tabularStyle = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

export interface SeriesColor {
  key: "blue" | "orange" | "green" | "rose" | "plum" | "teal";
  main: string;
  soft: string;
  ink: string;
}

// Reference-inspired bright blue, coral-orange, emerald, rose, plum, and teal series
export const seriesPalette: readonly SeriesColor[] = [
  { key: "blue", main: "#0077CC", soft: "#E8F3FE", ink: "#035388" },
  { key: "orange", main: "#EA580C", soft: "#FFF1EB", ink: "#C2410C" },
  { key: "green", main: "#16A34A", soft: "#EAFBF0", ink: "#15803D" },
  { key: "rose", main: "#E11D48", soft: "#FEF2F2", ink: "#B91C1C" },
  { key: "plum", main: "#7C3AED", soft: "#F3E8FF", ink: "#6D28D9" },
  { key: "teal", main: "#0D9488", soft: "#E6F7F5", ink: "#0F766E" },
] as const;

export const paymentMethodColors: Record<string, SeriesColor> = {
  cash: seriesPalette[2]!, // green
  upi: seriesPalette[0]!, // blue
  card: seriesPalette[4]!, // plum
  advance: seriesPalette[1]!, // orange
};

export function pickSeriesColor(indexOrSeed: number | string): SeriesColor {
  if (typeof indexOrSeed === "number") {
    const idx = Math.abs(Math.floor(indexOrSeed)) % seriesPalette.length;
    return seriesPalette[idx]!;
  }
  let hash = 0;
  for (let i = 0; i < indexOrSeed.length; i += 1) {
    hash = (hash * 31 + indexOrSeed.charCodeAt(i)) | 0;
  }
  return seriesPalette[Math.abs(hash) % seriesPalette.length]!;
}

// Clean light theme adopting the reference app's sky-blue primary chrome, cool slate neutrals, and semantic pastel KPI accents
export const lightPalette: ThemePalette = {
  mode: "light",
  bg: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceAlt: "#F1F5F9",
  border: "#E2E8F0",
  ink: "#0F172A",
  secondary: "#475569",
  muted: "#64748B",
  accent: "#0077CC",
  accentSoft: "#E8F3FE",
  accentText: "#035388",
  onAccent: "#FFFFFF",
  barInactive: "#CBD5E1",
  success: "#15803D",
  successSoft: "#EAFBF0",
  warning: "#C2410C",
  warningSoft: "#FFF1EB",
  danger: "#B91C1C",
  dangerSoft: "#FEF2F2",
  overlay: "rgba(15, 23, 42, 0.4)",
  overlayStrong: "rgba(15, 23, 42, 0.72)",
  cameraBg: "#0A0A0B",
  cameraInk: "#FFFFFF",
  cameraButtonBg: "#FFFFFF",
  cameraButtonInk: "#0F172A",
};

// Dark counterpart for future theme switching. The app currently ships light-only.
export const darkPalette: ThemePalette = {
  mode: "dark",
  bg: "#0B1220",
  surface: "#111C2E",
  surfaceAlt: "#17253B",
  border: "#24344D",
  ink: "#F1F5F9",
  secondary: "#CBD5E1",
  muted: "#94A3B8",
  accent: "#38A8F2",
  accentSoft: "#0F2E4A",
  accentText: "#7CC7FA",
  onAccent: "#04121F",
  barInactive: "#334155",
  success: "#4ADE80",
  successSoft: "#0D2B1B",
  warning: "#FB923C",
  warningSoft: "#3A1B0C",
  danger: "#F87171",
  dangerSoft: "#3A1418",
  overlay: "rgba(2, 6, 23, 0.6)",
  overlayStrong: "rgba(2, 6, 23, 0.82)",
  cameraBg: "#0A0A0B",
  cameraInk: "#FFFFFF",
  cameraButtonBg: "#FFFFFF",
  cameraButtonInk: "#0F172A",
};

// ---------------------------------------------------------------------------
// Brand & neutral ramps (Tailwind-style 50 → 950 naming)
// ---------------------------------------------------------------------------

export const brandRamp = {
  50: "#F0F8FF",
  100: "#E0F1FE",
  200: "#B9E0FD",
  300: "#7CC7FA",
  400: "#38A8F2",
  500: "#0D8CE0",
  600: "#0077CC", // primary accent
  700: "#0362A8",
  800: "#075285",
  900: "#0B456E",
} as const;

export const slateRamp = {
  50: "#F8FAFC", // page background
  100: "#F1F5F9", // surface alt
  200: "#E2E8F0", // border
  300: "#CBD5E1", // inactive bar / disabled fill
  400: "#94A3B8",
  500: "#64748B", // muted text
  600: "#475569", // secondary text
  700: "#334155",
  800: "#1E293B",
  900: "#0F172A", // primary ink
  950: "#020617",
} as const;

export const semanticTones = {
  success: { main: "#15803D", soft: "#EAFBF0", ink: "#166534" },
  warning: { main: "#C2410C", soft: "#FFF1EB", ink: "#9A3412" },
  danger: { main: "#B91C1C", soft: "#FEF2F2", ink: "#991B1B" },
  info: { main: "#0077CC", soft: "#E8F3FE", ink: "#035388" },
  neutral: { main: "#64748B", soft: "#F1F5F9", ink: "#334155" },
} as const;

// ---------------------------------------------------------------------------
// Elevation / shadows
// ---------------------------------------------------------------------------

export interface ShadowToken {
  offsetY: number;
  opacity: number;
  radius: number;
  elevation: number;
}

export const shadows = {
  subtle: { offsetY: 1, opacity: 0.04, radius: 3, elevation: 1 },
  card: { offsetY: 3, opacity: 0.05, radius: 12, elevation: 2 },
  primary: { offsetY: 4, opacity: 0.22, radius: 10, elevation: 3 },
  raised: { offsetY: 6, opacity: 0.1, radius: 16, elevation: 6 },
  modal: { offsetY: 12, opacity: 0.12, radius: 24, elevation: 8 },
  floating: { offsetY: 12, opacity: 0.11, radius: 26, elevation: 10 },
  header: { offsetY: 6, opacity: 0.16, radius: 14, elevation: 5 },
} as const satisfies Record<string, ShadowToken>;

export type ShadowName = keyof typeof shadows;

/** Build a cross-platform React Native shadow style from a token. */
export function shadowStyle(token: ShadowToken, shadowColor: string) {
  return {
    shadowColor,
    shadowOffset: { width: 0, height: token.offsetY },
    shadowOpacity: token.opacity,
    shadowRadius: token.radius,
    elevation: token.elevation,
  };
}

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------

export const motion = {
  duration: {
    instant: 100,
    fast: 120,
    normal: 180,
    enter: 210,
    slow: 320,
  },
  easing: {
    standard: "cubic-bezier(0.22, 1, 0.36, 1)",
    decelerate: "cubic-bezier(0.33, 1, 0.68, 1)",
    accelerate: "cubic-bezier(0.32, 0, 0.67, 0)",
  },
  spring: {
    snappy: { damping: 20, stiffness: 230, mass: 0.85 },
    gentle: { damping: 22, stiffness: 220, mass: 0.85 },
    tab: { damping: 19, stiffness: 220, mass: 0.9 },
    pop: { damping: 14, stiffness: 260, mass: 0.65 },
  },
  pressScale: 0.98,
  pressOpacity: 0.85,
  subtleOpacity: 0.75,
  enterOffsetY: 8,
} as const;

// ---------------------------------------------------------------------------
// Layout, breakpoints, iconography, z-index
// ---------------------------------------------------------------------------

export const breakpoints = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  contentTablet: 1024,
  contentDesktop: 1440,
  formMax: 440,
  modalMax: 512,
} as const;

export const layout = {
  sidebarWidth: 248,
  topBarMinHeight: 64,
  floatingTabHeight: 70,
  floatingTabMaxWidth: 520,
  floatingTabInset: 14,
  contentPadding: { mobile: 16, tablet: 24, desktop: 32 },
  mobileScrollBottomExtra: 98,
  touchTarget: 44,
  controlHeight: { sm: 36, md: 44, lg: 48 },
} as const;

export const iconography = {
  viewBox: 24,
  strokeWidth: 1.9,
  strokeWidthActive: 2.15,
  sizes: { xs: 14, sm: 16, md: 18, lg: 20, xl: 24 },
} as const;

export const opacity = {
  disabled: 0.5,
  pressed: 0.85,
  subtle: 0.75,
  glass: 0.88,
  scrim: 0.4,
  scrimStrong: 0.72,
} as const;

export const zIndex = {
  base: 0,
  header: 10,
  dropdown: 40,
  tabBar: 50,
  overlay: 100,
  modal: 200,
  toast: 1000,
} as const;
