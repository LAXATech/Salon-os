import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Href, router, useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import {
  extractAccessCode,
  getFirstAllowedRoute,
  SALON_FEATURE_OPTIONS,
} from "@/lib/accessGrants";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { AppFeatureKey, Salon, SalonMembership, SalonRole } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Icon, IconName } from "@/components/ui/Icon";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

interface RedeemResult {
  salon: Salon;
  role: SalonRole;
  granted_features: AppFeatureKey[];
}

const FEATURE_ICONS: Record<AppFeatureKey, IconName> = {
  dashboard: "home",
  billing: "billing",
  customers: "customers",
  services: "sparkles",
  daybook: "receipt",
  inventory: "box",
  staff: "pin",
  marketing: "whatsapp",
  reports: "chart",
  settings: "settings",
};

export default function EmployeeAccessPage() {
  const { code: initialCodeParam } = useLocalSearchParams<{ code?: string }>();
  const session = useAuthStore((s) => s.session);
  const { setActiveSalon, showToast } = useAppStore();
  const p = useTheme();

  const [codeInput, setCodeInput] = useState(initialCodeParam ?? "");
  const [urlInput, setUrlInput] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [busy, setBusy] = useState(true);
  const [memberships, setMemberships] = useState<SalonMembership[]>([]);
  const [unlockedResult, setUnlockedResult] = useState<RedeemResult | null>(null);

  const loadExistingAccess = useCallback(async () => {
    if (!session) {
      setBusy(false);
      return;
    }
    setBusy(true);
    let { data, error } = await supabase
      .from("salon_users")
      .select("salon_id, role, is_active, granted_features, salons(*)")
      .eq("user_id", session.user.id)
      .eq("is_active", true);
    if (error && error.message?.toLowerCase().includes("granted_features")) {
      const fallback = await supabase
        .from("salon_users")
        .select("salon_id, role, is_active, salons(*)")
        .eq("user_id", session.user.id)
        .eq("is_active", true);
      data = fallback.data as typeof data;
      error = fallback.error;
    }
    if (!error) setMemberships((data ?? []) as unknown as SalonMembership[]);
    setBusy(false);
  }, [session]);

  useEffect(() => {
    void loadExistingAccess();
  }, [loadExistingAccess]);

  useEffect(() => {
    if (initialCodeParam) setCodeInput(initialCodeParam);
  }, [initialCodeParam]);

  async function handleVerify() {
    const raw = codeInput.trim() || urlInput.trim();
    const normalized = extractAccessCode(raw);
    if (!normalized) {
      showToast("error", "Enter your unique access code or invitation URL");
      return;
    }
    setRedeeming(true);
    const { data, error } = await supabase.rpc("redeem_employee_access_code", {
      p_code_or_url: normalized,
    });
    setRedeeming(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    const payload = data as RedeemResult;
    setUnlockedResult(payload);
    setActiveSalon(payload.salon, payload.role, {
      allowedFeatures: payload.granted_features,
      accessMode: "employee",
    });
    showToast("success", `Access verified for ${payload.salon.name}`);
    await loadExistingAccess();
  }

  function openWorkspace(salon: Salon, role: SalonRole, features: AppFeatureKey[] | null | undefined) {
    if (salon.status !== "active") {
      showToast("error", `Salon is ${salon.status}. Contact your owner.`);
      return;
    }
    const effectiveFeatures = features && features.length > 0 ? features : null;
    setActiveSalon(salon, role, {
      allowedFeatures: effectiveFeatures,
      accessMode: "employee",
    });
    router.replace(getFirstAllowedRoute(effectiveFeatures) as unknown as Href);
  }

  const unlockedSet = new Set(unlockedResult?.granted_features ?? []);

  return (
    <ScreenShell
      title="Employee access"
      subtitle="Join a salon using the invitation shared by your owner"
      showBack
      onBack={() => router.back()}
    >
      <View className="gap-4">
        {/* How It Works Guide */}
        <Card style={{ backgroundColor: p.accentSoft, borderColor: p.border }} className="gap-2 p-4">
          <Text style={{ color: p.accentText }} className="text-xs font-medium">
            How employee access works
          </Text>
          <View className="gap-1">
            {[
              "1. Ask your salon owner for your unique code or link",
              "2. Paste it below and tap Verify code",
              "3. Only the tools approved by your owner appear",
            ].map((step) => (
              <Text key={step} style={{ color: p.ink }} className="text-xs leading-5">
                {step}
              </Text>
            ))}
          </View>
        </Card>

        {/* Code / URL Verification Card */}
        <Card className="gap-3">
          <Text style={{ color: p.ink }} className="text-base font-medium">
            Paste your invitation
          </Text>
          <Input
            label="Unique access code"
            value={codeInput}
            onChangeText={setCodeInput}
            placeholder="SLN-4821-9K7P"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <View className="flex-row items-center gap-3 py-1">
            <View style={{ backgroundColor: p.border }} className="h-px flex-1" />
            <Text style={{ color: p.muted }} className="text-xs font-medium">
              or
            </Text>
            <View style={{ backgroundColor: p.border }} className="h-px flex-1" />
          </View>
          <Input
            label="Invitation URL"
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder="premiumsalonos://access?code=..."
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button
            title="Verify code"
            onPress={() => void handleVerify()}
            loading={redeeming}
            disabled={!codeInput.trim() && !urlInput.trim()}
            className="mt-1"
          />
        </Card>

        {/* Unlocked Workspace Banner */}
        {unlockedResult && (
          <Card style={{ borderColor: p.success }}>
            <Badge label="Verified workspace" tone="success" />
            <Text style={{ color: p.ink }} className="mt-2 text-lg font-medium">
              {unlockedResult.salon.name}
            </Text>
            <Text style={{ color: p.secondary }} className="mt-1 text-xs">
              Allowed features: {unlockedResult.granted_features.join(" · ")}
            </Text>
            <Button
              title="Open workspace"
              onPress={() =>
                openWorkspace(
                  unlockedResult.salon,
                  unlockedResult.role,
                  unlockedResult.granted_features,
                )
              }
              className="mt-3"
            />
          </Card>
        )}

        {/* Assigned Salons */}
        <View className="gap-2">
          <Text style={{ color: p.ink }} className="px-1 text-sm font-medium">
            Your assigned salons
          </Text>
          {busy ? (
            <SkeletonCard lines={2} />
          ) : memberships.length === 0 ? (
            <Card className="p-4">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Waiting for your first invitation
              </Text>
              <Text style={{ color: p.secondary }} className="mt-1 text-xs leading-5">
                Once your salon owner shares a code from Owner access, your salon appears here
              </Text>
            </Card>
          ) : (
            memberships.map((m) => {
              if (!m.salons) return null;
              return (
                <Pressable
                  key={m.salon_id}
                  onPress={() => openWorkspace(m.salons!, m.role, m.granted_features)}
                  className="active:opacity-80"
                >
                  <Card className="flex-row items-center justify-between p-4">
                    <View className="flex-1 flex-row items-center gap-3 pr-2">
                      <AvatarBadge name={m.salons.name} size="sm" tone="success" />
                      <View className="flex-1">
                        <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                          {m.salons.name}
                        </Text>
                        <Text style={{ color: p.muted }} className="mt-1 text-xs" numberOfLines={1}>
                          {m.granted_features && m.granted_features.length > 0
                            ? `Allowed: ${m.granted_features.join(", ")}`
                            : `Role: ${m.role.replace("salon_", "")}`}
                        </Text>
                      </View>
                    </View>
                    <Badge label="Open" tone="accent" />
                  </Card>
                </Pressable>
              );
            })
          )}
        </View>

        {/* Preview of Modules an Owner Can Enable */}
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Available salon modules
              </Text>
              <Text style={{ color: p.muted }} className="mt-1 text-xs">
                Your owner chooses which tools appear in your workspace
              </Text>
            </View>
            <Badge label={`${SALON_FEATURE_OPTIONS.length} modules`} tone="accent" />
          </View>
          <View className="flex-row flex-wrap gap-2">
            {SALON_FEATURE_OPTIONS.map((feat) => {
              const isUnlocked = unlockedSet.has(feat.key);
              return (
                <View
                  key={feat.key}
                  style={{
                    backgroundColor: isUnlocked ? p.successSoft : p.surfaceAlt,
                    borderColor: isUnlocked ? p.success : p.border,
                    width: "48%",
                  }}
                  className="rounded-xl border p-3"
                >
                  <View className="mb-2 flex-row items-center justify-between">
                    <View
                      style={{ backgroundColor: p.surface }}
                      className="h-7 w-7 items-center justify-center rounded-lg"
                    >
                      <Icon
                        name={FEATURE_ICONS[feat.key]}
                        size={14}
                        color={isUnlocked ? p.success : p.secondary}
                      />
                    </View>
                    <Icon
                      name={isUnlocked ? "check" : "lock"}
                      size={12}
                      color={isUnlocked ? p.success : p.muted}
                    />
                  </View>
                  <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>
                    {feat.label}
                  </Text>
                  <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs leading-4" numberOfLines={2}>
                    {feat.description}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>

        {/* Quick switch to Owner Access */}
        <Pressable
          onPress={() => router.replace("/(app)/owner-access" as Href)}
          className="active:opacity-80"
        >
          <Card className="flex-row items-center justify-between p-4">
            <View className="flex-1 pr-2">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Are you a salon owner?
              </Text>
              <Text style={{ color: p.muted }} className="mt-1 text-xs">
                Set up your salon and generate employee access codes
              </Text>
            </View>
            <View className="flex-row items-center gap-1">
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                Owner access
              </Text>
              <Icon name="chevronRight" size={14} color={p.accentText} />
            </View>
          </Card>
        </Pressable>
      </View>
    </ScreenShell>
  );
}
