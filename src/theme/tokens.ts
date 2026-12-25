export interface ThemePalette {
  mode: "light";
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
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  section: 32,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  full: 999,
} as const;

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: "500" as const },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "500" as const },
  section: { fontSize: 18, lineHeight: 24, fontWeight: "500" as const },
  subtitle: { fontSize: 16, lineHeight: 22, fontWeight: "500" as const },
  body: { fontSize: 14, lineHeight: 20, fontWeight: "400" as const },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: "400" as const },
} as const;

export const tabularStyle = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

export interface SeriesColor {
  key: "terracotta" | "teal" | "cobalt" | "amber" | "plum" | "sage";
  main: string;
  soft: string;
  ink: string;
}

export const seriesPalette: readonly SeriesColor[] = [
  { key: "terracotta", main: "#C2563A", soft: "#FBECE7", ink: "#8F351C" },
  { key: "teal", main: "#0F766E", soft: "#E6F4F2", ink: "#115E59" },
  { key: "cobalt", main: "#2563EB", soft: "#EAF1FE", ink: "#1D4ED8" },
  { key: "amber", main: "#C97A16", soft: "#FDF3E3", ink: "#924E09" },
  { key: "plum", main: "#7E47A3", soft: "#F4ECF9", ink: "#5E317D" },
  { key: "sage", main: "#2D7D53", soft: "#E9F5EE", ink: "#1D5A3A" },
] as const;

export const paymentMethodColors: Record<string, SeriesColor> = {
  cash: seriesPalette[5]!, // sage
  upi: seriesPalette[1]!, // teal
  card: seriesPalette[2]!, // cobalt
  advance: seriesPalette[3]!, // amber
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

// Neutral light surfaces with warm terracotta brand accent + curated multi-color data series
export const lightPalette: ThemePalette = {
  mode: "light",
  bg: "#FAFAFA",
  surface: "#FFFFFF",
  surfaceAlt: "#F4F4F5",
  border: "#E7E7E7",
  ink: "#171717",
  secondary: "#525252",
  muted: "#737373",
  accent: "#B84A2C",
  accentSoft: "#FBECE7",
  accentText: "#8F351C",
  onAccent: "#FFFFFF",
  barInactive: "#D4D4D8",
  success: "#16794B",
  successSoft: "#EAF5EF",
  warning: "#9A5B13",
  warningSoft: "#FAF2E6",
  danger: "#C42B2B",
  dangerSoft: "#FBECEC",
  overlay: "rgba(0, 0, 0, 0.4)",
  overlayStrong: "rgba(0, 0, 0, 0.72)",
  cameraBg: "#0A0A0B",
  cameraInk: "#FFFFFF",
  cameraButtonBg: "#FFFFFF",
  cameraButtonInk: "#171717",
};
