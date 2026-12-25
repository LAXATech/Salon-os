import { useCallback, useEffect, useState } from "react";
import { Href, router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { supabase } from "@/lib/supabase";
import { salonSchema } from "@/lib/validation";
import { SALON_FEATURE_OPTIONS } from "@/lib/accessGrants";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import {
  AppFeatureKey,
  EmployeeAccessGrant,
  Salon,
  SalonMembership,
} from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

interface StaffOption {
  user_id: string;
  role: string;
  profiles?: { full_name?: string; email?: string } | null;
}

export default function OwnerAccessPage() {
  const session = useAuthStore((s) => s.session);
  const { activeSalon, setActiveSalon, showToast } = useAppStore();
  const p = useTheme();

  const [memberships, setMemberships] = useState<SalonMembership[]>([]);
  const [selectedSalon, setSelectedSalon] = useState<Salon | null>(activeSalon);
  const [grants, setGrants] = useState<EmployeeAccessGrant[]>([]);
  const [staffOptions, setStaffOptions] = useState<StaffOption[]>([]);
  const [busy, setBusy] = useState(true);

  const [employeeName, setEmployeeName] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedFeatures, setSelectedFeatures] = useState<AppFeatureKey[]>([
    "dashboard",
    "billing",
    "customers",
  ]);
  const [savingGrant, setSavingGrant] = useState(false);

  const [newSalonName, setNewSalonName] = useState("");
  const [creatingSalon, setCreatingSalon] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<EmployeeAccessGrant | null>(null);
  const [revoking, setRevoking] = useState(false);

  async function handleCreateSalon() {
    const parsed = salonSchema.safeParse({ name: newSalonName });
    if (!parsed.success) {
      showToast("error", parsed.error.issues[0]?.message ?? "Enter a valid salon name");
      return;
    }
    setCreatingSalon(true);
    const { data, error } = await supabase.rpc("create_salon", {
      salon_name: parsed.data.name,
    });
    setCreatingSalon(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setNewSalonName("");
    showToast("success", "Salon workspace created");
    if (data) {
      const created = data as Salon;
      setSelectedSalon(created);
      setActiveSalon(created, "salon_owner", { allowedFeatures: null, accessMode: "owner" });
    }
    await load();
  }

  const loadGrantsAndStaff = useCallback(async (salonId: string) => {
    const [grantsRes, staffRes] = await Promise.all([
      supabase
        .from("employee_access_grants")
        .select("*")
        .eq("salon_id", salonId)
        .order("created_at", { ascending: false }),
      supabase
        .from("salon_users")
        .select("user_id, role, profiles(full_name, email)")
        .eq("salon_id", salonId)
        .eq("is_active", true),
    ]);
    if (!grantsRes.error) setGrants((grantsRes.data ?? []) as EmployeeAccessGrant[]);
    if (!staffRes.error) setStaffOptions((staffRes.data ?? []) as unknown as StaffOption[]);
  }, []);

  const load = useCallback(async () => {
    if (!session) {
      setBusy(false);
      return;
    }
    setBusy(true);
    const { data, error } = await supabase
      .from("salon_users")
      .select("salon_id, role, is_active, salons(*)")
      .eq("user_id", session.user.id)
      .eq("is_active", true)
      .eq("role", "salon_owner");

    if (error) {
      showToast("error", error.message);
      setBusy(false);
      return;
    }
    const list = (data ?? []) as unknown as SalonMembership[];
    setMemberships(list);
    const preferred =
      list.find((m) => m.salons?.id === selectedSalon?.id)?.salons ??
      list.find((m) => m.salons?.status === "active")?.salons ??
      list[0]?.salons ??
      null;
    setSelectedSalon(preferred);
    if (preferred) {
      await loadGrantsAndStaff(preferred.id);
    }
    setBusy(false);
  }, [session, loadGrantsAndStaff, showToast, selectedSalon?.id]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  async function selectSalon(salon: Salon) {
    setSelectedSalon(salon);
    await loadGrantsAndStaff(salon.id);
  }

  function toggleFeature(key: AppFeatureKey) {
    setSelectedFeatures((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  async function handleGenerateCode() {
    if (!selectedSalon) {
      showToast("error", "Create or select a salon first");
      return;
    }
    if (selectedFeatures.length === 0) {
      showToast("error", "Select at least one allowed feature");
      return;
    }
    setSavingGrant(true);
    const { data, error } = await supabase.rpc("create_employee_access_grant", {
      p_salon_id: selectedSalon.id,
      p_employee_name: employeeName.trim() || "Employee",
      p_target_user_id: selectedUserId,
      p_granted_features: selectedFeatures,
    });
    setSavingGrant(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    const created = data as EmployeeAccessGrant;
    setEmployeeName("");
    setSelectedUserId(null);
    await loadGrantsAndStaff(selectedSalon.id);
    router.push({
      pathname: "/(app)/access-code-generated",
      params: {
        id: created.id,
        code: created.access_code,
        url: created.access_url,
        employee: created.employee_name,
        features: created.granted_features.join(","),
        salon: selectedSalon.name,
      },
    } as unknown as Href);
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    setRevoking(true);
    const { error } = await supabase.rpc("revoke_employee_access_grant", {
      p_grant_id: revokeTarget.id,
    });
    setRevoking(false);
    setRevokeTarget(null);
    if (error) {
      showToast("error", error.message);
      return;
    }
    showToast("success", "Access code revoked");
    if (selectedSalon) await loadGrantsAndStaff(selectedSalon.id);
  }

  function openProcess(route: string) {
    if (!selectedSalon) return;
    setActiveSalon(selectedSalon, "salon_owner", { allowedFeatures: null, accessMode: "owner" });
    router.push(route as unknown as Href);
  }

  return (
    <ScreenShell
      title="Owner access & permissions"
      subtitle="Select staff and grant exact feature access"
      showBack
      onBack={() => router.back()}
    >
      {busy ? (
        <View className="gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={5} />
        </View>
      ) : (
        <View className="gap-4">
          <View
            style={{ backgroundColor: p.accentSoft, borderColor: p.border }}
            className="rounded-xl border p-4"
          >
            <Text style={{ color: p.accentText }} className="text-xs font-medium">
              Owner access control
            </Text>
            <Text style={{ color: p.ink }} className="mt-1 text-lg font-medium">
              Access is controlled by you
            </Text>
            <Text style={{ color: p.secondary }} className="mt-1 text-xs leading-5">
              Choose which salon functions each employee can see and use. Permissions are bound to a unique code and URL
            </Text>
          </View>

          {memberships.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2">
                {memberships.map((m) => {
                  if (!m.salons) return null;
                  const active = selectedSalon?.id === m.salons.id;
                  return (
                    <Pressable
                      key={m.salon_id}
                      onPress={() => void selectSalon(m.salons!)}
                      style={{
                        backgroundColor: active ? p.accent : p.surface,
                        borderColor: active ? p.accent : p.border,
                      }}
                      className="rounded-lg border px-3 py-2 active:opacity-80"
                    >
                      <Text style={{ color: active ? p.onAccent : p.ink }} className="text-xs font-medium">
                        {m.salons.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {!selectedSalon ? (
            <View className="gap-4">
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-base font-medium">
                  Create your first salon
                </Text>
                <Text style={{ color: p.secondary }} className="text-xs leading-5">
                  Set up your salon workspace to access all modules and generate employee codes
                </Text>
                <Input
                  label="Salon name"
                  required
                  value={newSalonName}
                  onChangeText={setNewSalonName}
                  placeholder="e.g. Aura Studio"
                  helperText="Starts with a 14-day Basic trial"
                />
                <Button
                  title="Create salon"
                  onPress={() => void handleCreateSalon()}
                  loading={creatingSalon}
                  disabled={!newSalonName.trim()}
                />
              </Card>

              <Card className="gap-3">
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    Included in owner access
                  </Text>
                  <Badge label={`${SALON_FEATURE_OPTIONS.length} modules`} tone="accent" />
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {SALON_FEATURE_OPTIONS.map((feat) => (
                    <View
                      key={feat.key}
                      style={{ backgroundColor: p.surfaceAlt, borderColor: p.border, width: "48%" }}
                      className="rounded-xl border p-3"
                    >
                      <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>
                        {feat.label}
                      </Text>
                      <Text style={{ color: p.muted }} className="mt-1 text-xs leading-4" numberOfLines={2}>
                        {feat.description}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            </View>
          ) : (
            <>
              <Card className="gap-4">
                <View className="flex-row items-center justify-between">
                  <Text style={{ color: p.ink }} className="text-base font-medium">
                    Give access to
                  </Text>
                  <Text style={[tabularStyle, { color: p.muted }]} className="text-xs font-medium">
                    {grants.filter((g) => g.is_active).length} active
                  </Text>
                </View>

                <Input
                  label="Employee / Label"
                  value={employeeName}
                  onChangeText={setEmployeeName}
                  placeholder="e.g. Priya · Front desk"
                />

                {staffOptions.filter((s) => s.user_id !== session?.user.id).length > 0 && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View className="flex-row gap-2">
                      <Pressable
                        onPress={() => setSelectedUserId(null)}
                        style={{
                          backgroundColor: selectedUserId === null ? p.accentSoft : p.surfaceAlt,
                          borderColor: selectedUserId === null ? p.accent : p.border,
                        }}
                        className="rounded-lg border px-3 py-2 active:opacity-80"
                      >
                        <Text
                          style={{ color: selectedUserId === null ? p.accentText : p.secondary }}
                          className="text-xs font-medium"
                        >
                          Anyone with code
                        </Text>
                      </Pressable>
                      {staffOptions
                        .filter((s) => s.user_id !== session?.user.id)
                        .map((s) => {
                          const active = selectedUserId === s.user_id;
                          const label = s.profiles?.full_name || s.profiles?.email || "Staff";
                          return (
                            <Pressable
                              key={s.user_id}
                              onPress={() => {
                                setSelectedUserId(s.user_id);
                                if (!employeeName.trim()) setEmployeeName(label);
                              }}
                              style={{
                                backgroundColor: active ? p.accentSoft : p.surfaceAlt,
                                borderColor: active ? p.accent : p.border,
                              }}
                              className="rounded-lg border px-3 py-2 active:opacity-80"
                            >
                              <Text
                                style={{ color: active ? p.accentText : p.ink }}
                                className="text-xs font-medium"
                              >
                                {label}
                              </Text>
                            </Pressable>
                          );
                        })}
                    </View>
                  </ScrollView>
                )}

                <View className="gap-2">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text style={[tabularStyle, { color: p.secondary }]} className="min-w-0 flex-1 pr-1 text-xs font-medium">
                      Allowed features ({selectedFeatures.length}/{SALON_FEATURE_OPTIONS.length})
                    </Text>
                    <Pressable
                      hitSlop={6}
                      className="active:opacity-70"
                      onPress={() =>
                        setSelectedFeatures(
                          selectedFeatures.length === SALON_FEATURE_OPTIONS.length
                            ? []
                            : SALON_FEATURE_OPTIONS.map((f) => f.key),
                        )
                      }
                    >
                      <Text style={{ color: p.accentText }} className="text-xs font-medium">
                        {selectedFeatures.length === SALON_FEATURE_OPTIONS.length ? "Clear all" : "Select all"}
                      </Text>
                    </Pressable>
                  </View>

                  <View className="gap-2">
                    {SALON_FEATURE_OPTIONS.map((feat) => {
                      const checked = selectedFeatures.includes(feat.key);
                      return (
                        <Pressable
                          key={feat.key}
                          onPress={() => toggleFeature(feat.key)}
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
                          <View className="flex-1">
                            <Text style={{ color: p.ink }} className="text-sm font-medium">
                              {feat.label}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <Button
                  title="Generate code"
                  onPress={() => void handleGenerateCode()}
                  loading={savingGrant}
                  disabled={selectedFeatures.length === 0}
                />
              </Card>

              {grants.length > 0 && (
                <Card className="gap-3">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    Issued access codes
                  </Text>
                  {grants.map((g) => (
                    <Pressable
                      key={g.id}
                      onPress={() =>
                        router.push({
                          pathname: "/(app)/access-code-generated",
                          params: {
                            id: g.id,
                            code: g.access_code,
                            url: g.access_url,
                            employee: g.employee_name,
                            features: g.granted_features.join(","),
                            salon: selectedSalon.name,
                            active: g.is_active ? "1" : "0",
                          },
                        } as unknown as Href)
                      }
                      style={{ borderBottomColor: p.border }}
                      className="flex-row items-center justify-between border-b pb-3 last:border-b-0 last:pb-0 active:opacity-75"
                    >
                      <View className="flex-1 pr-2">
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                          {g.employee_name} · {g.access_code}
                        </Text>
                        <Text style={{ color: p.muted }} className="mt-1 text-xs" numberOfLines={1}>
                          {g.granted_features.join(", ")}
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-2">
                        <Badge
                          label={g.is_active ? (g.redeemed_at ? "Active" : "Pending") : "Revoked"}
                          tone={g.is_active ? (g.redeemed_at ? "success" : "accent") : "danger"}
                        />
                        {g.is_active && (
                          <Pressable
                            className="active:opacity-70"
                            onPress={(e) => {
                              e.stopPropagation();
                              setRevokeTarget(g);
                            }}
                          >
                            <Text style={{ color: p.danger }} className="text-xs font-medium">
                              Revoke
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    </Pressable>
                  ))}
                </Card>
              )}

              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  All salon processes
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {SALON_FEATURE_OPTIONS.map((feat) => (
                    <Pressable
                      key={feat.key}
                      onPress={() => openProcess(feat.route)}
                      style={{ backgroundColor: p.surfaceAlt, borderColor: p.border }}
                      className="rounded-lg border px-3 py-2 active:opacity-80"
                    >
                      <Text style={{ color: p.ink }} className="text-xs font-medium">
                        {feat.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </Card>
            </>
          )}
        </View>
      )}

      <ConfirmDialog
        visible={Boolean(revokeTarget)}
        title="Revoke access code?"
        message={`Code ${revokeTarget?.access_code ?? ""} for ${revokeTarget?.employee_name ?? "employee"} will stop working immediately.`}
        confirmLabel="Revoke"
        tone="danger"
        loading={revoking}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />
    </ScreenShell>
  );
}
