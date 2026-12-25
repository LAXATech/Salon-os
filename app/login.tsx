import { useState } from "react";
import { Href, router } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useDeviceLockStore } from "@/stores/deviceLock";
import { useTheme } from "@/theme/useTheme";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

type LoginTab = "owner" | "staff";

export default function LoginScreen() {
  const p = useTheme();
  const signInWithEmail = useAuthStore((s) => s.signInWithEmail);
  const signInStaffWithId = useAuthStore((s) => s.signInStaffWithId);
  const setDemoMode = useAuthStore((s) => s.setDemoMode);
  const showToast = useAppStore((s) => s.showToast);
  const hasLockFor = useDeviceLockStore((s) => s.hasLockFor);

  const [tab, setTab] = useState<LoginTab>("owner");
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    setBusy(true);
    const res =
      tab === "owner"
        ? await signInWithEmail(email, password)
        : await signInStaffWithId(userId, password);
    setBusy(false);

    if (res.error) {
      showToast("error", res.error);
      return;
    }

    const signedInUserId = useAuthStore.getState().session?.user.id;
    const nextRoute = res.route ?? "/(app)/(tabs)/billing";

    if (tab === "staff" && signedInUserId && !hasLockFor(signedInUserId)) {
      router.replace({
        pathname: "/lock",
        params: { mode: "setup", next: nextRoute },
      } as unknown as Href);
      return;
    }

    router.replace(nextRoute as unknown as Href);
  }

  function handleDemo() {
    setDemoMode(true);
    showToast("info", "Opened in local demo mode");
    router.replace("/(app)/(tabs)/dashboard");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            padding: 24,
            maxWidth: 440,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <View className="mb-6 items-center">
            <View
              style={{ backgroundColor: p.accentSoft }}
              className="mb-3 h-12 w-12 items-center justify-center rounded-xl"
            >
              <Icon name="scissors" size={22} color={p.accentText} />
            </View>
            <Text style={{ color: p.ink }} className="text-2xl font-medium">
              Premium Salon OS
            </Text>
            <Text style={{ color: p.muted }} className="mt-1 text-center text-sm">
              Company, Salon Owner, or Staff sign-in
            </Text>
          </View>

          <Card className="gap-4 p-5">
            <View
              style={{ backgroundColor: p.surfaceAlt }}
              className="flex-row rounded-lg p-1"
            >
              {(
                [
                  { id: "owner", label: "Owner / Company" },
                  { id: "staff", label: "Staff Login" },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setTab(item.id)}
                    style={{ backgroundColor: active ? p.surface : "transparent" }}
                    className="flex-1 rounded-md py-2 active:opacity-80"
                  >
                    <Text
                      style={{ color: active ? p.ink : p.muted }}
                      className="text-center text-sm font-medium"
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {tab === "owner" ? (
              <Input
                label="Email"
                placeholder="owner@salon.com"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            ) : (
              <Input
                label="User ID"
                placeholder="Owner-provided User ID"
                autoCapitalize="none"
                autoCorrect={false}
                value={userId}
                onChangeText={setUserId}
                helperText="Sign in once, then set your quick pattern lock"
              />
            )}

            <Input
              label="Password"
              placeholder="Enter password"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            <Button
              title={tab === "owner" ? "Sign in" : "Sign in as staff"}
              onPress={() => void handleSubmit()}
              loading={busy}
            />

            {__DEV__ && (
              <Pressable onPress={handleDemo} className="mt-1 items-center py-2 active:opacity-70">
                <Text style={{ color: p.accentText }} className="text-xs font-medium">
                  Open local demo workspace
                </Text>
              </Pressable>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
