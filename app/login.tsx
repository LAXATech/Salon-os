import { useState } from "react";
import { Href, router } from "expo-router";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { salonSchema, signupSchema } from "@/lib/validation";
import { useTheme } from "@/theme/useTheme";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { LiquidTabs } from "@/components/ui/LiquidTabs";

type LoginTab = "owner" | "staff";

export default function LoginScreen() {
  const p = useTheme();
  const signInWithEmail = useAuthStore((s) => s.signInWithEmail);
  const signUpSalonOwner = useAuthStore((s) => s.signUpSalonOwner);
  const signInStaffWithId = useAuthStore((s) => s.signInStaffWithId);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<LoginTab>("owner");
  const [ownerMode, setOwnerMode] = useState<"signin" | "signup">("signin");
  const [salonName, setSalonName] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit() {
    if (tab === "owner" && ownerMode === "signup") {
      const parsedSalon = salonSchema.safeParse({ name: salonName });
      if (!parsedSalon.success) {
        showToast("error", parsedSalon.error.issues[0]?.message ?? "Enter a salon name");
        return;
      }
      const parsed = signupSchema.safeParse({
        fullName,
        phone,
        email,
        password,
        confirmPassword,
      });
      if (!parsed.success) {
        showToast("error", parsed.error.issues[0]?.message ?? "Check your details");
        return;
      }
      setBusy(true);
      const res = await signUpSalonOwner({
        salonName: parsedSalon.data.name,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        email: parsed.data.email,
        password: parsed.data.password,
      });
      setBusy(false);
      if (res.error) {
        showToast("error", res.error);
        return;
      }
      if (res.needsEmailConfirmation) {
        showToast("success", "Account created — verify your email, then sign in");
        setOwnerMode("signin");
        setPassword("");
        setConfirmPassword("");
        return;
      }
      showToast("success", "Salon account created");
      router.replace((res.route ?? "/(app)/(tabs)/dashboard") as unknown as Href);
      return;
    }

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

    const nextRoute = res.route ?? "/(app)/(tabs)/billing";
    router.replace(nextRoute as unknown as Href);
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
            <Image
              source={require("../assets/logo-full.png")}
              style={{ width: 260, height: 84 }}
              resizeMode="contain"
              accessibilityLabel="SalonPro logo"
            />
            <Text style={{ color: p.muted }} className="mt-2 text-center text-sm">
              Company, Salon Owner, or Staff sign-in
            </Text>
          </View>

          <Card className="gap-4 p-5">
            <LiquidTabs
              value={tab}
              onChange={(next) => setTab(next)}
              options={[
                { id: "owner", label: "Owner / Company" },
                { id: "staff", label: "Staff Login" },
              ]}
            />

            {tab === "owner" ? (
              <>
                {ownerMode === "signup" && (
                  <>
                    <Input
                      label="Salon name"
                      required
                      placeholder="e.g. Aura Studio"
                      value={salonName}
                      onChangeText={setSalonName}
                    />
                    <Input
                      label="Owner full name"
                      required
                      placeholder="Your name"
                      value={fullName}
                      onChangeText={setFullName}
                    />
                    <Input
                      label="Mobile number (optional)"
                      placeholder="+91 98765 43210"
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                    />
                  </>
                )}
                <Input
                  label="Email"
                  required={ownerMode === "signup"}
                  placeholder="owner@salon.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={email}
                  onChangeText={setEmail}
                />
              </>
            ) : (
              <Input
                label="User ID"
                placeholder="Owner-provided User ID"
                autoCapitalize="none"
                autoCorrect={false}
                value={userId}
                onChangeText={setUserId}
                helperText="Use the User ID provided by your salon owner"
              />
            )}

            <Input
              label="Password"
              required={tab === "owner" && ownerMode === "signup"}
              placeholder={tab === "owner" && ownerMode === "signup" ? "At least 8 characters" : "Enter password"}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />

            {tab === "owner" && ownerMode === "signup" && (
              <Input
                label="Confirm password"
                required
                placeholder="Re-enter password"
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            )}

            <Button
              title={
                tab === "owner"
                  ? ownerMode === "signup"
                    ? "Create salon account"
                    : "Sign in"
                  : "Sign in as staff"
              }
              onPress={() => void handleSubmit()}
              loading={busy}
            />

            {tab === "owner" && (
              <Pressable
                onPress={() => {
                  setOwnerMode((m) => (m === "signin" ? "signup" : "signin"));
                  setConfirmPassword("");
                }}
                className="items-center py-1 active:opacity-70"
              >
                <Text style={{ color: p.accentText }} className="text-xs font-medium">
                  {ownerMode === "signin"
                    ? "New salon owner? Create account"
                    : "Already have an account? Sign in"}
                </Text>
              </Pressable>
            )}

          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
