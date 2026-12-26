import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";

export type IconName =
  | "home"
  | "billing"
  | "customers"
  | "staff"
  | "more"
  | "plus"
  | "minus"
  | "search"
  | "chevronRight"
  | "chevronLeft"
  | "chevronDown"
  | "check"
  | "close"
  | "lock"
  | "link"
  | "copy"
  | "pin"
  | "chart"
  | "whatsapp"
  | "settings"
  | "sparkles"
  | "calendar"
  | "shield"
  | "logout"
  | "receipt"
  | "scissors"
  | "box"
  | "eye"
  | "eyeOff";

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

/**
 * Unified 1.9px-stroke rounded SVG icon set matching the reference app style.
 */
export function Icon({ name, size = 18, color, strokeWidth = 1.9 }: IconProps) {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none" as const,
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {renderGlyph(name, common)}
    </Svg>
  );
}

function renderGlyph(
  name: IconName,
  p: {
    stroke: string;
    strokeWidth: number;
    strokeLinecap: "round";
    strokeLinejoin: "round";
    fill: "none";
  },
) {
  switch (name) {
    case "home":
      return (
        <>
          <Path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" {...p} />
        </>
      );
    case "billing":
    case "receipt":
      return (
        <>
          <Path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" {...p} />
          <Line x1="9" y1="8" x2="15" y2="8" {...p} />
          <Line x1="9" y1="12" x2="15" y2="12" {...p} />
          <Line x1="9" y1="16" x2="12" y2="16" {...p} />
        </>
      );
    case "customers":
      return (
        <>
          <Circle cx="12" cy="8" r="3.5" {...p} />
          <Path d="M5 20a7 7 0 0 1 14 0" {...p} />
        </>
      );
    case "staff":
      return (
        <>
          <Circle cx="9" cy="8" r="3" {...p} />
          <Path d="M3 19a6 6 0 0 1 12 0" {...p} />
          <Circle cx="17" cy="9" r="2.2" {...p} />
          <Path d="M16.5 14.2A4.8 4.8 0 0 1 21 19" {...p} />
        </>
      );
    case "shield":
      return (
        <Path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" {...p} />
      );
    case "more":
      return (
        <>
          <Circle cx="5" cy="12" r="1.2" fill={p.stroke} stroke="none" />
          <Circle cx="12" cy="12" r="1.2" fill={p.stroke} stroke="none" />
          <Circle cx="19" cy="12" r="1.2" fill={p.stroke} stroke="none" />
        </>
      );
    case "plus":
      return (
        <>
          <Line x1="12" y1="5" x2="12" y2="19" {...p} />
          <Line x1="5" y1="12" x2="19" y2="12" {...p} />
        </>
      );
    case "minus":
      return <Line x1="5" y1="12" x2="19" y2="12" {...p} />;
    case "search":
      return (
        <>
          <Circle cx="11" cy="11" r="6.5" {...p} />
          <Line x1="16" y1="16" x2="20" y2="20" {...p} />
        </>
      );
    case "chevronRight":
      return <Polyline points="9 6 15 12 9 18" {...p} />;
    case "chevronLeft":
      return <Polyline points="15 6 9 12 15 18" {...p} />;
    case "chevronDown":
      return <Polyline points="6 9 12 15 18 9" {...p} />;
    case "check":
      return <Polyline points="5 12.5 9.5 17 19 7.5" {...p} />;
    case "close":
      return (
        <>
          <Line x1="6" y1="6" x2="18" y2="18" {...p} />
          <Line x1="18" y1="6" x2="6" y2="18" {...p} />
        </>
      );
    case "lock":
      return (
        <>
          <Rect x="5" y="11" width="14" height="9" rx="2" {...p} />
          <Path d="M8 11V8a4 4 0 0 1 8 0v3" {...p} />
        </>
      );
    case "link":
      return (
        <>
          <Path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1" {...p} />
          <Path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1" {...p} />
        </>
      );
    case "copy":
      return (
        <>
          <Rect x="9" y="9" width="11" height="11" rx="2" {...p} />
          <Path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" {...p} />
        </>
      );
    case "pin":
      return (
        <>
          <Path d="M12 21s6-5.4 6-10a6 6 0 1 0-12 0c0 4.6 6 10 6 10z" {...p} />
          <Circle cx="12" cy="11" r="2" {...p} />
        </>
      );
    case "chart":
      return (
        <>
          <Line x1="4" y1="20" x2="20" y2="20" {...p} />
          <Rect x="6" y="12" width="3" height="8" rx="0.5" {...p} />
          <Rect x="10.5" y="6" width="3" height="14" rx="0.5" {...p} />
          <Rect x="15" y="10" width="3" height="10" rx="0.5" {...p} />
        </>
      );
    case "whatsapp":
      return (
        <>
          <Path d="M4 20l1.4-4.2A8 8 0 1 1 8.2 18.6L4 20z" {...p} />
          <Path d="M9.5 9.5c.3 1.4 2.1 3.7 4 4.5l1.2-1.2 1.8.8-.8 1.6c-1.8.6-5.8-1.6-7.2-5l1.2-1.2.8 1.8z" {...p} />
        </>
      );
    case "settings":
      return (
        <>
          <Circle cx="12" cy="12" r="3" {...p} />
          <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" {...p} />
        </>
      );
    case "sparkles":
      return (
        <Path d="M12 4l1.9 5.1L19 11l-5.1 1.9L12 18l-1.9-5.1L5 11l5.1-1.9L12 4z" {...p} />
      );
    case "scissors":
      return (
        <>
          <Circle cx="6.5" cy="7" r="2.5" {...p} />
          <Circle cx="6.5" cy="17" r="2.5" {...p} />
          <Line x1="8.4" y1="8.7" x2="19.5" y2="17.5" {...p} />
          <Line x1="8.4" y1="15.3" x2="19.5" y2="6.5" {...p} />
        </>
      );
    case "box":
      return (
        <>
          <Path d="M21 8l-9-5-9 5 9 5 9-5z" {...p} />
          <Path d="M3 8v8l9 5 9-5V8" {...p} />
          <Line x1="12" y1="13" x2="12" y2="21" {...p} />
        </>
      );
    case "eye":
      return (
        <>
          <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" {...p} />
          <Circle cx="12" cy="12" r="3" {...p} />
        </>
      );
    case "eyeOff":
      return (
        <>
          <Path d="M10.6 5.2A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.3 4.1" {...p} />
          <Path d="M6.5 6.8C3.7 8.6 2 12 2 12s3.6 7 10 7c1.7 0 3.2-.4 4.6-1.1" {...p} />
          <Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" {...p} />
          <Line x1="3" y1="3" x2="21" y2="21" {...p} />
        </>
      );
    case "calendar":
      return (
        <>
          <Rect x="3" y="5" width="18" height="16" rx="2" {...p} />
          <Line x1="3" y1="10" x2="21" y2="10" {...p} />
          <Line x1="8" y1="3" x2="8" y2="7" {...p} />
          <Line x1="16" y1="3" x2="16" y2="7" {...p} />
        </>
      );
    case "logout":
      return (
        <>
          <Path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8" {...p} />
          <Polyline points="16 8 20 12 16 16" {...p} />
          <Line x1="9" y1="12" x2="20" y2="12" {...p} />
        </>
      );
  }
}
