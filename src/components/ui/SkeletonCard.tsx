import { useEffect, useRef } from "react";
import { Animated, Platform, View } from "react-native";
import { useTheme } from "@/theme/useTheme";

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  const p = useTheme();
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const useNative = Platform.OS !== "web";
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 700, useNativeDriver: useNative }),
        Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: useNative }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <View
      style={{ backgroundColor: p.surface, borderColor: p.border }}
      className="rounded-2xl border p-4"
    >
      <Animated.View
        style={{ backgroundColor: p.surfaceAlt, opacity }}
        className="mb-3 h-4 w-1/2 rounded-md"
      />
      {Array.from({ length: lines }).map((_, idx) => (
        <Animated.View
          key={idx}
          style={{ backgroundColor: p.surfaceAlt, opacity }}
          className={`mt-2 h-3 rounded-md ${idx === lines - 1 ? "w-2/3" : "w-full"}`}
        />
      ))}
    </View>
  );
}
