import { Text, View } from "react-native";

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
  | "scissors";

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
}

/**
 * Crisp dependency-free hairline vector icons rendered with pure RN primitives.
 */
export function Icon({ name, size = 18, color }: IconProps) {
  const s = size;
  const stroke = Math.max(1.5, Number((s / 11).toFixed(2)));

  switch (name) {
    case "home":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.56,
              borderLeftWidth: stroke,
              borderTopWidth: stroke,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
              marginBottom: -s * 0.28,
            }}
          />
          <View
            style={{
              width: s * 0.62,
              height: s * 0.44,
              borderLeftWidth: stroke,
              borderRightWidth: stroke,
              borderBottomWidth: stroke,
              borderColor: color,
              borderBottomLeftRadius: 2,
              borderBottomRightRadius: 2,
            }}
          />
        </View>
      );

    case "billing":
    case "receipt":
      return (
        <View
          style={{
            width: s * 0.72,
            height: s * 0.88,
            borderWidth: stroke,
            borderColor: color,
            borderRadius: 3,
            paddingHorizontal: s * 0.12,
            paddingVertical: s * 0.14,
            justifyContent: "space-between",
          }}
        >
          <View style={{ height: stroke, backgroundColor: color, borderRadius: 1 }} />
          <View style={{ height: stroke, backgroundColor: color, borderRadius: 1, width: "75%" }} />
          <View style={{ height: stroke, backgroundColor: color, borderRadius: 1, width: "55%" }} />
        </View>
      );

    case "customers":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: s * 0.36,
              height: s * 0.36,
              borderRadius: s * 0.18,
              borderWidth: stroke,
              borderColor: color,
              marginBottom: 1.5,
            }}
          />
          <View
            style={{
              width: s * 0.72,
              height: s * 0.32,
              borderTopLeftRadius: s * 0.36,
              borderTopRightRadius: s * 0.36,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
            }}
          />
        </View>
      );

    case "staff":
    case "shield":
      return (
        <View
          style={{
            width: s * 0.74,
            height: s * 0.84,
            borderWidth: stroke,
            borderColor: color,
            borderTopLeftRadius: 3,
            borderTopRightRadius: 3,
            borderBottomLeftRadius: s * 0.4,
            borderBottomRightRadius: s * 0.4,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: s * 0.24,
              height: s * 0.24,
              borderRadius: s * 0.12,
              backgroundColor: color,
              opacity: 0.22,
            }}
          />
        </View>
      );

    case "more":
      return (
        <View style={{ width: s, height: s, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: s * 0.14 }}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={{
                width: Math.max(3, s * 0.17),
                height: Math.max(3, s * 0.17),
                borderRadius: 99,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );

    case "plus":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View style={{ position: "absolute", width: s * 0.72, height: stroke, backgroundColor: color, borderRadius: 2 }} />
          <View style={{ position: "absolute", width: stroke, height: s * 0.72, backgroundColor: color, borderRadius: 2 }} />
        </View>
      );

    case "minus":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: s * 0.68, height: stroke, backgroundColor: color, borderRadius: 2 }} />
        </View>
      );

    case "search":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.56,
              borderRadius: s * 0.28,
              borderWidth: stroke,
              borderColor: color,
              marginTop: -s * 0.1,
              marginLeft: -s * 0.1,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: s * 0.3,
              height: stroke,
              backgroundColor: color,
              borderRadius: 2,
              right: s * 0.1,
              bottom: s * 0.16,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );

    case "chevronRight":
      return (
        <View
          style={{
            width: s * 0.42,
            height: s * 0.42,
            borderTopWidth: stroke,
            borderRightWidth: stroke,
            borderColor: color,
            transform: [{ rotate: "45deg" }],
            marginLeft: -s * 0.12,
          }}
        />
      );

    case "chevronLeft":
      return (
        <View
          style={{
            width: s * 0.42,
            height: s * 0.42,
            borderBottomWidth: stroke,
            borderLeftWidth: stroke,
            borderColor: color,
            transform: [{ rotate: "45deg" }],
            marginRight: -s * 0.12,
          }}
        />
      );

    case "chevronDown":
      return (
        <View
          style={{
            width: s * 0.4,
            height: s * 0.4,
            borderBottomWidth: stroke,
            borderRightWidth: stroke,
            borderColor: color,
            transform: [{ rotate: "45deg" }],
            marginTop: -s * 0.14,
          }}
        />
      );

    case "check":
      return (
        <View
          style={{
            width: s * 0.62,
            height: s * 0.34,
            borderLeftWidth: stroke * 1.15,
            borderBottomWidth: stroke * 1.15,
            borderColor: color,
            transform: [{ rotate: "-45deg" }],
            marginTop: -s * 0.08,
          }}
        />
      );

    case "close":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              position: "absolute",
              width: s * 0.72,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: "45deg" }],
              borderRadius: 2,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: s * 0.72,
              height: stroke,
              backgroundColor: color,
              transform: [{ rotate: "-45deg" }],
              borderRadius: 2,
            }}
          />
        </View>
      );

    case "chart":
      return (
        <View style={{ width: s, height: s, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: s * 0.12, paddingBottom: s * 0.12 }}>
          <View style={{ width: s * 0.18, height: s * 0.35, backgroundColor: color, borderRadius: 2, opacity: 0.55 }} />
          <View style={{ width: s * 0.18, height: s * 0.74, backgroundColor: color, borderRadius: 2 }} />
          <View style={{ width: s * 0.18, height: s * 0.52, backgroundColor: color, borderRadius: 2, opacity: 0.75 }} />
        </View>
      );

    case "pin":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: s * 0.58,
              height: s * 0.58,
              borderRadius: s * 0.29,
              borderWidth: stroke,
              borderColor: color,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View style={{ width: s * 0.2, height: s * 0.2, borderRadius: s * 0.1, backgroundColor: color }} />
          </View>
        </View>
      );

    case "lock":
      return (
        <View style={{ width: s, height: s, alignItems: "center", justifyContent: "center" }}>
          <View
            style={{
              width: s * 0.42,
              height: s * 0.28,
              borderTopLeftRadius: s * 0.21,
              borderTopRightRadius: s * 0.21,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
              marginBottom: -1,
            }}
          />
          <View
            style={{
              width: s * 0.68,
              height: s * 0.46,
              borderRadius: 3,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
        </View>
      );

    case "calendar":
      return (
        <View
          style={{
            width: s * 0.82,
            height: s * 0.8,
            borderRadius: 3,
            borderWidth: stroke,
            borderColor: color,
            overflow: "hidden",
          }}
        >
          <View style={{ height: s * 0.22, backgroundColor: color, opacity: 0.35 }} />
        </View>
      );

    case "settings":
      return (
        <View
          style={{
            width: s * 0.72,
            height: s * 0.72,
            borderRadius: s * 0.36,
            borderWidth: stroke * 1.4,
            borderColor: color,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View style={{ width: s * 0.2, height: s * 0.2, borderRadius: 99, backgroundColor: color }} />
        </View>
      );

    case "sparkles":
    case "scissors":
    case "whatsapp":
    case "link":
    case "copy":
    case "logout":
    default: {
      const glyphMap: Record<string, string> = {
        sparkles: "✦",
        scissors: "✂",
        whatsapp: "✆",
        link: "↗",
        copy: "⧉",
        logout: "↪",
      };
      return (
        <Text style={{ color, fontSize: s * 0.85, fontWeight: "700", lineHeight: s }}>
          {glyphMap[name] ?? "•"}
        </Text>
      );
    }
  }
}
