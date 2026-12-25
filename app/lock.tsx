import { useMemo, useRef, useState } from "react";
import { Href, router, useLocalSearchParams } from "expo-router";
import { PanResponder, Pressable, Text, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { LockKind, useDeviceLockStore } from "@/stores/deviceLock";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";

const GRID_SIZE = 264;
const DOTS = Array.from({ length: 9 }, (_, i) => {
  const row = Math.floor(i / 3);
  const col = i % 3;
  return {
    id: i + 1,
    x: 44 + col * 88,
    y: 44 + row * 88,
  };
});

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

export default function LockScreen() {
  const { mode, next } = useLocalSearchParams<{ mode?: string; next?: string }>();
  const isSetup = mode === "setup";
  const p = useTheme();
  const session = useAuthStore((s) => s.session);
  const hydrateWorkspace = useAuthStore((s) => s.hydrateWorkspace);
  const signOut = useAuthStore((s) => s.signOut);
  const showToast = useAppStore((s) => s.showToast);

  const storedKind = useDeviceLockStore((s) => s.kind);
  const setSecret = useDeviceLockStore((s) => s.setSecret);
  const verifySecret = useDeviceLockStore((s) => s.verifySecret);
  const getLockoutRemainingSec = useDeviceLockStore((s) => s.getLockoutRemainingSec);
  const shouldForceSignOut = useDeviceLockStore((s) => s.shouldForceSignOut);
  const clearLock = useDeviceLockStore((s) => s.clearLock);

  const [kind, setKind] = useState<LockKind>(isSetup ? "pattern" : storedKind);
  const [pattern, setPattern] = useState<number[]>([]);
  const [pin, setPin] = useState("");
  const [confirmStep, setConfirmStep] = useState(false);
  const [firstSecret, setFirstSecret] = useState("");
  const [errorText, setErrorText] = useState("");
  const patternRef = useRef<number[]>([]);
  patternRef.current = pattern;

  async function goToApp() {
    if (next && next.startsWith("/")) {
      router.replace(next as unknown as Href);
      return;
    }
    if (session?.user.id) {
      const route = await hydrateWorkspace(session.user.id);
      router.replace(route as unknown as Href);
      return;
    }
    router.replace("/(app)/(tabs)/billing");
  }

  async function handleSecretCompleted(secret: string) {
    setErrorText("");
    if (isSetup) {
      if (kind === "pattern" && secret.split("-").filter(Boolean).length < 4) {
        setErrorText("Connect at least 4 dots");
        setPattern([]);
        return;
      }
      if (kind === "pin" && secret.length < 4) {
        setErrorText("Enter at least 4 digits");
        return;
      }
      if (!confirmStep) {
        setFirstSecret(secret);
        setPattern([]);
        setPin("");
        setConfirmStep(true);
        return;
      }
      if (secret !== firstSecret) {
        setErrorText(kind === "pattern" ? "Pattern does not match — try again" : "PIN does not match — try again");
        setFirstSecret("");
        setPattern([]);
        setPin("");
        setConfirmStep(false);
        return;
      }
      if (!session?.user.id) {
        router.replace("/login");
        return;
      }
      try {
        await setSecret(session.user.id, kind, secret);
        showToast("success", kind === "pattern" ? "Pattern lock saved" : "PIN lock saved");
        await goToApp();
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : "Could not save lock");
      }
      return;
    }

    const waitSec = getLockoutRemainingSec();
    if (waitSec > 0) {
      setErrorText(`Too many attempts — try again in ${waitSec}s`);
      setPattern([]);
      setPin("");
      return;
    }

    if (verifySecret(secret)) {
      await goToApp();
    } else if (shouldForceSignOut()) {
      showToast("error", "Too many wrong attempts — sign in with password");
      await handleSwitchUser();
    } else {
      const nextWait = getLockoutRemainingSec();
      setErrorText(
        nextWait > 0
          ? `Too many attempts — try again in ${nextWait}s`
          : kind === "pattern"
            ? "Wrong pattern — try again"
            : "Wrong PIN — try again",
      );
      setPattern([]);
      setPin("");
    }
  }

  function hitTestDot(x: number, y: number): number | null {
    for (const dot of DOTS) {
      const dx = x - dot.x;
      const dy = y - dot.y;
      if (Math.sqrt(dx * dx + dy * dy) <= 32) {
        return dot.id;
      }
    }
    return null;
  }

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          setErrorText("");
          const id = hitTestDot(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          if (id !== null) {
            setPattern([id]);
          } else {
            setPattern([]);
          }
        },
        onPanResponderMove: (evt) => {
          const id = hitTestDot(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          if (id !== null && !patternRef.current.includes(id)) {
            setPattern((prev) => (prev.includes(id) ? prev : [...prev, id]));
          }
        },
        onPanResponderRelease: () => {
          const current = patternRef.current;
          if (current.length > 0) {
            void handleSecretCompleted(current.join("-"));
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [confirmStep, firstSecret, isSetup, kind, session?.user.id],
  );

  function handleKey(key: string) {
    setErrorText("");
    if (key === "del") {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    if (!key || pin.length >= 6) return;
    const nextPin = pin + key;
    setPin(nextPin);

    if (!isSetup && nextPin.length >= 4 && verifySecret(nextPin)) {
      void goToApp();
    }
  }

  async function handleSwitchUser() {
    await clearLock();
    await signOut();
    router.replace("/login");
  }

  const title = isSetup
    ? confirmStep
      ? kind === "pattern"
        ? "Confirm your pattern"
        : "Confirm your PIN"
      : kind === "pattern"
        ? "Draw quick unlock pattern"
        : "Set quick unlock PIN"
    : kind === "pattern"
      ? "Draw pattern to unlock"
      : "Enter PIN to unlock";

  const subtitle = isSetup
    ? kind === "pattern"
      ? "Connect at least 4 dots for fast daily unlock on this device"
      : "Enter a 4–6 digit PIN for fast daily unlock"
    : "Quick lock protects this salon device after inactivity";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <View className="flex-1 items-center justify-between px-6 py-8">
        <View className="items-center">
          <View
            style={{ backgroundColor: p.accentSoft }}
            className="mb-3 h-12 w-12 items-center justify-center rounded-xl"
          >
            <Icon name="lock" size={22} color={p.accentText} />
          </View>
          <Text style={{ color: p.ink }} className="text-xl font-medium">
            {title}
          </Text>
          <Text style={{ color: p.muted }} className="mt-1 max-w-[280px] text-center text-xs leading-5">
            {subtitle}
          </Text>
          {!!errorText && (
            <Text style={{ color: p.danger }} className="mt-3 text-xs font-medium">
              {errorText}
            </Text>
          )}
        </View>

        {kind === "pattern" ? (
          <View className="items-center gap-4">
            <View
              {...panResponder.panHandlers}
              style={{
                width: GRID_SIZE,
                height: GRID_SIZE,
                backgroundColor: p.surface,
                borderColor: p.border,
                borderWidth: 1,
                borderRadius: 16,
              }}
            >
              <Svg width={GRID_SIZE} height={GRID_SIZE}>
                {pattern.slice(1).map((dotId, idx) => {
                  const prev = DOTS[pattern[idx]! - 1]!;
                  const cur = DOTS[dotId - 1]!;
                  return (
                    <Line
                      key={`${prev.id}-${cur.id}`}
                      x1={prev.x}
                      y1={prev.y}
                      x2={cur.x}
                      y2={cur.y}
                      stroke={errorText ? p.danger : p.accent}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                  );
                })}
                {DOTS.map((dot) => {
                  const active = pattern.includes(dot.id);
                  return (
                    <Circle
                      key={dot.id}
                      cx={dot.x}
                      cy={dot.y}
                      r={active ? 16 : 12}
                      fill={active ? (errorText ? p.dangerSoft : p.accentSoft) : p.surfaceAlt}
                      stroke={active ? (errorText ? p.danger : p.accent) : p.border}
                      strokeWidth={2}
                    />
                  );
                })}
                {DOTS.map((dot) => {
                  const active = pattern.includes(dot.id);
                  return (
                    <Circle
                      key={`inner-${dot.id}`}
                      cx={dot.x}
                      cy={dot.y}
                      r={5}
                      fill={active ? (errorText ? p.danger : p.accent) : p.muted}
                    />
                  );
                })}
              </Svg>
            </View>
            {pattern.length > 0 && (
              <Pressable onPress={() => setPattern([])} className="active:opacity-70">
                <Text style={{ color: p.secondary }} className="text-xs font-medium">
                  Clear pattern
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View className="w-full max-w-[300px] items-center gap-4">
            <View className="flex-row gap-3">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <View
                  key={idx}
                  style={{
                    backgroundColor: idx < pin.length ? p.accent : "transparent",
                    borderColor: idx < pin.length ? p.accent : p.border,
                  }}
                  className="h-4 w-4 rounded-full border-2"
                />
              ))}
            </View>
            <View className="w-full flex-row flex-wrap justify-between gap-y-3">
              {DIGITS.map((digit, i) => {
                if (!digit) return <View key={i} className="h-14 w-[30%]" />;
                return (
                  <Pressable
                    key={digit}
                    onPress={() => handleKey(digit)}
                    style={{ backgroundColor: p.surface, borderColor: p.border }}
                    className="h-14 w-[30%] items-center justify-center rounded-xl border active:opacity-70"
                  >
                    <Text style={{ color: p.ink }} className="text-lg font-medium">
                      {digit === "del" ? "Del" : digit}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={isSetup ? (confirmStep ? "Save PIN" : "Continue") : "Unlock"}
              className="w-full"
              onPress={() => void handleSecretCompleted(pin)}
            />
          </View>
        )}

        <View className="items-center gap-2">
          {isSetup && (
            <Pressable
              onPress={() => {
                setKind((prev) => (prev === "pattern" ? "pin" : "pattern"));
                setConfirmStep(false);
                setFirstSecret("");
                setPattern([]);
                setPin("");
                setErrorText("");
              }}
              className="py-1 active:opacity-70"
            >
              <Text style={{ color: p.secondary }} className="text-xs font-medium">
                {kind === "pattern" ? "Use 4-digit PIN instead" : "Use pattern lock instead"}
              </Text>
            </Pressable>
          )}
          {isSetup && (
            <Pressable onPress={() => void goToApp()} className="py-1 active:opacity-70">
              <Text style={{ color: p.muted }} className="text-xs">
                Skip for now
              </Text>
            </Pressable>
          )}
          <Pressable onPress={() => void handleSwitchUser()} className="py-2 active:opacity-70">
            <Text style={{ color: p.accentText }} className="text-xs font-medium">
              Switch user / Sign in with password
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
