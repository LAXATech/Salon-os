import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, LayoutChangeEvent, Platform, Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme/useTheme";

export interface LiquidTabOption<T extends string> {
  id: T;
  label: string;
}

interface LiquidTabsProps<T extends string> {
  options: readonly LiquidTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: "sm" | "md";
}

export function LiquidTabs<T extends string>({
  options,
  value,
  onChange,
  size = "md",
}: LiquidTabsProps<T>) {
  const p = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const pad = 4;
  const count = Math.max(1, options.length);
  const tabWidth = containerWidth > 0 ? (containerWidth - pad * 2) / count : 0;
  const activeIdx = Math.max(0, options.findIndex((o) => o.id === value));

  const translateX = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(0)).current;
  const hasMeasured = useRef(false);
  const reduceMotionRef = useRef(false);
  const nativeDriver = Platform.OS !== "web";

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        reduceMotionRef.current = val;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const toValue = activeIdx * tabWidth;
    if (!hasMeasured.current || reduceMotionRef.current) {
      hasMeasured.current = true;
      translateX.setValue(toValue);
      stretch.setValue(0);
      return;
    }

    Animated.parallel([
      Animated.spring(translateX, {
        toValue,
        damping: 20,
        stiffness: 230,
        mass: 0.85,
        useNativeDriver: nativeDriver,
      }),
      Animated.sequence([
        Animated.timing(stretch, {
          toValue: 1,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: nativeDriver,
        }),
        Animated.spring(stretch, {
          toValue: 0,
          damping: 16,
          stiffness: 240,
          mass: 0.7,
          useNativeDriver: nativeDriver,
        }),
      ]),
    ]).start();
  }, [activeIdx, tabWidth, translateX, stretch, nativeDriver]);

  const scaleX = stretch.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.09],
  });
  const scaleY = stretch.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.94],
  });

  const height = size === "sm" ? 38 : 42;

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e: LayoutChangeEvent) => setContainerWidth(e.nativeEvent.layout.width)}
      style={{
        height,
        padding: pad,
        borderRadius: 999,
        backgroundColor: p.surfaceAlt,
        borderWidth: 1,
        borderColor: p.border,
        flexDirection: "row",
        alignItems: "center",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: pad,
            bottom: pad,
            left: pad,
            width: tabWidth,
            borderRadius: 999,
            backgroundColor: p.surface,
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.9)",
            shadowColor: p.ink,
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.08,
            shadowRadius: 8,
            elevation: 2,
            transform: [{ translateX }, { scaleX }, { scaleY }],
          }}
        />
      )}

      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            onPress={() => onChange(opt.id)}
            accessibilityRole="tab"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active }}
            style={{ flex: 1, height: "100%", alignItems: "center", justifyContent: "center" }}
            className="active:opacity-75"
          >
            <Text
              numberOfLines={1}
              style={{
                color: active ? p.accentText : p.secondary,
                fontWeight: active ? "600" : "500",
              }}
              className={size === "sm" ? "text-xs" : "text-sm"}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
