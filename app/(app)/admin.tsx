import { useState } from "react";
import { Href, router } from "expo-router";
import { Pressable, Switch, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useDeviceLockStore } from "@/stores/deviceLock";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { Salon, SubscriptionPlan } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { Icon } from "@/components/ui/Icon";

interface AdminSalonRow {
  id: string;
  name: string;
  status: "active" | "suspended" | "archived";
  plan_name: string | null;
  expires_at: string | null;
  feature_flags?: Record<string, boolean> | null;
}

interface PlatformOverview {
  total_salons: number;
  active_salons: number;
  platform_revenue: number;
  active_subscriptions: number;
  salons: AdminSalonRow[];
  activity_logs: Array<{
    id: string;
    action: string;
    salon_name: string;
    created_at: string;
  }>;
}

const FEATURE_FLAG_KEYS = [
  { key: "whatsapp_campaigns", label: "WhatsApp campaigns" },
  { key: "advanced_reports", label: "Advanced reports" },
  { key: "staff_commissions", label: "Staff commissions" },
  { key: "multi_branch", label: "Multi-branch support" },
];

export default function SuperAdminScreen() {
  const showToast = useAppStore((s) => s.showToast);
  const setActiveSalon = useAppStore((s) => s.setActiveSalon);
  const signOut = useAuthStore((s) => s.signOut);
  const clearLock = useDeviceLockStore((s) => s.clearLock);
  const p = useTheme();
  const qc = useQueryClient();

  const [selectedSalon, setSelectedSalon] = useState<AdminSalonRow | null>(null);
  const [cycle, setCycle] = useState<"trial" | "monthly" | "yearly">("monthly");
  const [planId, setPlanId] = useState<string | null>(null);
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [showPlans, setShowPlans] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<AdminSalonRow | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newSalonName, setNewSalonName] = useState("");
  const [newSalonPhone, setNewSalonPhone] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [newTaxEnabled, setNewTaxEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["platform_overview"],
    queryFn: async () => {
      const { data: rpcData, error } = await supabase.rpc("get_platform_overview");
      if (error) throw error;
      return rpcData as PlatformOverview;
    },
  });

  const { data: plans = [] } = useQuery({
    queryKey: ["subscription_plans"],
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("subscription_plans").select("*").order("monthly_price");
      if (error) throw error;
      return rows as SubscriptionPlan[];
    },
  });

  function openControls(salon: AdminSalonRow) {
    setSelectedSalon(salon);
    setFlags(salon.feature_flags ?? {});
    setShowPlans(false);
  }

  async function inspectSalon(salon: AdminSalonRow) {
    setBusy(true);
    const { data: fullSalon, error } = await supabase
      .from("salons")
      .select("*")
      .eq("id", salon.id)
      .single();
    setBusy(false);
    if (error || !fullSalon) {
      showToast("error", error?.message ?? "Could not load salon");
      return;
    }
    setActiveSalon(fullSalon as Salon, "salon_owner", {
      allowedFeatures: null,
      accessMode: "inspect",
      inspectReadOnly: true,
    });
    router.replace("/(app)/(tabs)/dashboard" as unknown as Href);
  }

  async function createSalonAndOwner() {
    if (!newSalonName.trim() || !ownerEmail.trim() || ownerPassword.length < 8) {
      showToast("error", "Enter salon name, owner email, and password (8+ chars)");
      return;
    }
    setBusy(true);
    try {
      const { data: res, error } = await supabase.functions.invoke("staff-credentials", {
        body: {
          action: "create_salon_owner",
          salon_name: newSalonName.trim(),
          salon_phone: newSalonPhone.trim(),
          owner_name: ownerName.trim() || newSalonName.trim(),
          owner_email: ownerEmail.trim().toLowerCase(),
          owner_password: ownerPassword,
          default_tax_enabled: newTaxEnabled,
        },
      });
      if (error) throw error;
      const payload = res as { error?: string; salon?: Salon } | null;
      if (payload?.error) throw new Error(payload.error);
      setCreateOpen(false);
      setNewSalonName("");
      setNewSalonPhone("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPassword("");
      setNewTaxEnabled(false);
      showToast("success", "Salon & owner account created");
      await qc.invalidateQueries({ queryKey: ["platform_overview"] });
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not create salon");
    } finally {
      setBusy(false);
    }
  }

  async function confirmStatusChange() {
    if (!confirmToggle) return;
    const next = confirmToggle.status === "active" ? "suspended" : "active";
    setBusy(true);
    const { error } = await supabase.rpc("set_salon_status", { p_salon_id: confirmToggle.id, p_status: next });
    setBusy(false);
    setConfirmToggle(null);
    if (error) {
      showToast("error", error.message);
      return;
    }
    showToast("success", `Salon marked ${next}`);
    await qc.invalidateQueries({ queryKey: ["platform_overview"] });
  }

  async function assignPlan() {
    if (!selectedSalon || !planId) return;
    const plan = plans.find((pl) => pl.id === planId);
    const amount = cycle === "trial" ? 0 : cycle === "yearly" ? plan?.yearly_price ?? 0 : plan?.monthly_price ?? 0;
    setBusy(true);
    const { error } = await supabase.rpc("assign_salon_subscription", {
      p_salon_id: selectedSalon.id,
      p_plan_id: planId,
      p_billing_cycle: cycle,
      p_amount_paid: amount,
    });
    setBusy(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setSelectedSalon(null);
    showToast("success", "Subscription updated");
    await qc.invalidateQueries({ queryKey: ["platform_overview"] });
  }

  async function saveFeatureFlags() {
    if (!selectedSalon) return;
    setBusy(true);
    const { error } = await supabase
      .from("salons")
      .update({ feature_flags: flags })
      .eq("id", selectedSalon.id);
    setBusy(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    showToast("success", "Feature flags updated");
    await qc.invalidateQueries({ queryKey: ["platform_overview"] });
  }

  const suspendedCount = data?.salons.filter((s) => s.status === "suspended").length ?? 0;
  const trialCount = data?.salons.filter((s) => (s.plan_name ?? "").toLowerCase() === "basic").length ?? 0;

  return (
    <ScreenShell
      title="VN Company Console"
      subtitle="Full A-to-Z salon & owner oversight"
      rightSlot={
        <View className="flex-row items-center gap-2">
          <Button title="+ Salon" size="sm" onPress={() => setCreateOpen(true)} />
          <Pressable
            onPress={() => {
              void (async () => {
                await clearLock();
                await signOut();
                router.replace("/login");
              })();
            }}
            style={{ backgroundColor: p.surfaceAlt }}
            className="h-9 items-center justify-center rounded-lg px-3 active:opacity-75"
          >
            <Icon name="logout" size={16} color={p.ink} />
          </Pressable>
        </View>
      }
    >
      {isLoading || !data ? (
        <View className="gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      ) : (
        <View className="gap-4">
          <View className="flex-row gap-3">
            <StatCard label="Total salons" value={String(data.total_salons)} hint={formatCurrency(data.platform_revenue)} />
            <StatCard label="Active salons" value={String(data.active_salons)} tone="success" />
          </View>
          <View className="flex-row gap-3">
            <StatCard label="Active plans" value={String(data.active_subscriptions)} hint={`${trialCount} on basic`} tone="accent" />
            <StatCard label="Suspended" value={String(suspendedCount)} tone={suspendedCount > 0 ? "danger" : "default"} />
          </View>

          <Card className="gap-3">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Salon management
            </Text>
            {data.salons.map((s) => (
              <View
                key={s.id}
                style={{ borderBottomColor: p.border }}
                className="flex-row items-center justify-between border-b pb-3 last:border-b-0 last:pb-0"
              >
                <View className="flex-1 pr-2">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">{s.name}</Text>
                  <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                    {s.plan_name ?? "No plan"} · Expires {formatShortDate(s.expires_at)}
                  </Text>
                  <View className="mt-2 flex-row flex-wrap gap-3">
                    <Pressable
                      onPress={() => router.push(`/(app)/salon-inspect/${s.id}` as unknown as Href)}
                      className="active:opacity-70"
                    >
                      <Text style={{ color: p.accentText }} className="text-xs font-medium">
                        Inspect (Back view)
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => void inspectSalon(s)} className="active:opacity-70">
                      <Text style={{ color: p.ink }} className="text-xs font-medium">
                        Front view
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => openControls(s)} className="active:opacity-70">
                      <Text style={{ color: p.secondary }} className="text-xs font-medium">
                        Controls
                      </Text>
                    </Pressable>
                    <Pressable onPress={() => setConfirmToggle(s)} className="active:opacity-70">
                      <Text style={{ color: s.status === "active" ? p.danger : p.success }} className="text-xs font-medium">
                        {s.status === "active" ? "Suspend" : "Activate"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
                <Badge label={s.status} tone={s.status === "active" ? "success" : "danger"} />
              </View>
            ))}
          </Card>

          <Card className="gap-2">
            <Text style={{ color: p.ink }} className="text-sm font-medium">Activity logs</Text>
            {data.activity_logs.slice(0, 12).map((log) => (
              <Text key={log.id} style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                {log.salon_name}: {log.action} ({formatShortDate(log.created_at)})
              </Text>
            ))}
          </Card>
        </View>
      )}

      {/* Screen 26: Super Admin Controls Modal */}
      <ModalSheet
        visible={Boolean(selectedSalon)}
        title={`Controls · ${selectedSalon?.name ?? ""}`}
        onClose={() => setSelectedSalon(null)}
      >
        <View className="gap-4 pb-4">
          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="text-xs font-medium">
              Feature flags
            </Text>
            {FEATURE_FLAG_KEYS.map((ff) => {
              const checked = Boolean(flags[ff.key]);
              return (
                <Pressable
                  key={ff.key}
                  onPress={() => setFlags((prev) => ({ ...prev, [ff.key]: !prev[ff.key] }))}
                  style={{
                    backgroundColor: checked ? p.accentSoft : p.surface,
                    borderColor: checked ? p.accent : p.border,
                  }}
                  className="flex-row items-center gap-3 rounded-lg border px-3 py-3 active:opacity-80"
                >
                  <View
                    style={{
                      backgroundColor: checked ? p.accent : "transparent",
                      borderColor: checked ? p.accent : p.border,
                    }}
                    className="h-5 w-5 items-center justify-center rounded-md border"
                  >
                    {checked && <Icon name="check" size={12} color={p.onAccent} />}
                  </View>
                  <Text style={{ color: p.ink }} className="text-sm font-medium">{ff.label}</Text>
                </Pressable>
              );
            })}
            <Button title="Save feature flags" variant="outline" onPress={() => void saveFeatureFlags()} loading={busy} />
          </View>

          <View style={{ borderTopColor: p.border }} className="gap-2 border-t pt-3">
            <Pressable
              onPress={() => setShowPlans((v) => !v)}
              className="flex-row items-center justify-between py-1 active:opacity-70"
            >
              <Text style={{ color: p.secondary }} className="text-xs font-medium">
                Subscription plan (optional)
              </Text>
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                {showPlans ? "Hide" : "Manage"}
              </Text>
            </Pressable>
            {showPlans && (
              <View className="gap-2">
                <View className="flex-row gap-2">
                  {(["trial", "monthly", "yearly"] as const).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCycle(c)}
                      style={{ backgroundColor: cycle === c ? p.accent : p.surfaceAlt }}
                      className="flex-1 rounded-lg py-2 active:opacity-80"
                    >
                      <Text style={{ color: cycle === c ? p.onAccent : p.ink }} className="text-center text-xs font-medium capitalize">
                        {c}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {plans.map((pl) => (
                  <Pressable
                    key={pl.id}
                    onPress={() => setPlanId(pl.id)}
                    style={{
                      backgroundColor: planId === pl.id ? p.accentSoft : p.surface,
                      borderColor: planId === pl.id ? p.accent : p.border,
                    }}
                    className="rounded-xl border p-3 active:opacity-80"
                  >
                    <Text style={{ color: p.ink }} className="text-sm font-medium">{pl.name}</Text>
                    <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                      {formatCurrency(pl.monthly_price)}/mo · {formatCurrency(pl.yearly_price)}/yr · Up to {pl.max_staff} staff
                    </Text>
                  </Pressable>
                ))}
                <Button title="Assign plan" onPress={() => void assignPlan()} disabled={!planId} loading={busy} />
              </View>
            )}
          </View>
        </View>
      </ModalSheet>

      <ConfirmDialog
        visible={Boolean(confirmToggle)}
        title={confirmToggle?.status === "active" ? "Suspend salon?" : "Activate salon?"}
        message={
          confirmToggle?.status === "active"
            ? `${confirmToggle.name} will lose workspace access until reactivated.`
            : `${confirmToggle?.name ?? "Salon"} will regain workspace access.`
        }
        confirmLabel={confirmToggle?.status === "active" ? "Suspend" : "Activate"}
        tone={confirmToggle?.status === "active" ? "danger" : "primary"}
        loading={busy}
        onConfirm={() => void confirmStatusChange()}
        onCancel={() => setConfirmToggle(null)}
      />

      <ModalSheet visible={createOpen} title="Create salon & owner" onClose={() => setCreateOpen(false)}>
        <View className="gap-3 pb-4">
          <Input label="Salon name" required value={newSalonName} onChangeText={setNewSalonName} placeholder="e.g. Aura Studio" />
          <Input label="Salon phone" value={newSalonPhone} onChangeText={setNewSalonPhone} keyboardType="phone-pad" placeholder="+91 98765 43210" />
          <Input label="Owner name" value={ownerName} onChangeText={setOwnerName} placeholder="Owner full name" />
          <Input label="Owner email" required value={ownerEmail} onChangeText={setOwnerEmail} autoCapitalize="none" keyboardType="email-address" placeholder="owner@salon.com" />
          <Input label="Owner password (8+ chars)" required value={ownerPassword} onChangeText={setOwnerPassword} secureTextEntry placeholder="Initial password" />
          <View className="flex-row items-center justify-between py-1">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Enable tax by default
            </Text>
            <Switch value={newTaxEnabled} onValueChange={setNewTaxEnabled} trackColor={{ true: p.accent }} />
          </View>
          <Button title="Create salon & owner" loading={busy} onPress={() => void createSalonAndOwner()} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
