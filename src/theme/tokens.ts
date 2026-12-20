export interface ThemePalette {
  mode: "light" | "dark";
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  barInactive: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "700" as const },
  title: { fontSize: 20, lineHeight: 26, fontWeight: "700" as const },
  section: { fontSize: 16, lineHeight: 22, fontWeight: "700" as const },
  body: { fontSize: 14, lineHeight: 20, fontWeight: "400" as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: "700" as const, letterSpacing: 1.1 },
} as const;

export const lightPalette: ThemePalette = {
  mode: "light",
  bg: "#F7F7FB",
  surface: "#FFFFFF",
  surfaceAlt: "#F2F1F8",
  border: "#E6E4F0",
  ink: "#181625",
  muted: "#6E6A82",
  accent: "#5242C4",
  accentSoft: "#ECE9FA",
  accentText: "#4132AE",
  barInactive: "#CBC4ED",
  success: "#158651",
  successSoft: "#E6F6EE",
  warning: "#B26A09",
  warningSoft: "#FEF3DA",
  danger: "#C62828",
  dangerSoft: "#FDECEC",
};

export const darkPalette: ThemePalette = {
  mode: "dark",
  bg: "#0F0E17",
  surface: "#181726",
  surfaceAlt: "#222036",
  border: "#2F2C47",
  ink: "#F4F3FA",
  muted: "#9A95B3",
  accent: "#7768E2",
  accentSoft: "#2A2454",
  accentText: "#B9B0F5",
  barInactive: "#3E386D",
  success: "#34D399",
  successSoft: "#122E23",
  warning: "#FBBF24",
  warningSoft: "#352811",
  danger: "#F87171",
  dangerSoft: "#36181C",
};
