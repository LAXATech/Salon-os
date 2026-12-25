import { useState } from "react";
import { Linking, Platform, Pressable, Share, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { CORE_FEATURE_OPTIONS, SALON_FEATURE_OPTIONS } from "@/lib/accessGrants";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { AppFeatureKey, StaffCredential } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

function slugifyPrefix(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 6) || "salon"
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

export default function StaffLoginsScreen() {
  const { activeSalon, activeRole, inspectReadOnly, showToast } = useAppStore();
  const p = useTheme();
  const qc = useQueryClient();
  const canManage = (activeRole === "salon_owner" || activeRole === null) && !inspectReadOnly;

  const [createOpen, setCreateOpen] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [selectedFeatures, setSelectedFeatures] = useState<AppFeatureKey[]>(["billing"]);
  const [saving, setSaving] = useState(false);

  const [handoff, setHandoff] = useState<{
    displayName: string;
    loginId: string;
    password: string;
    features: AppFeatureKey[];
  } | null>(null);

  const [editing, setEditing] = useState<StaffCredential | null>(null);
  const [editFeatures, setEditFeatures] = useState<AppFeatureKey[]>([]);
  const [newPassword, setNewPassword] = useState("");

  const enabledModules = activeSalon?.enabled_modules;
  const availableFeatures = [
    ...CORE_FEATURE_OPTIONS,
    ...SALON_FEATURE_OPTIONS.filter((opt) => {
      if (opt.core) return false;
      if (opt.key === "inventory") return Boolean(enabledModules?.inventory);
      if (opt.key === "staff") return Boolean(enabledModules?.gps_attendance || enabledModules?.staff);
      if (opt.key === "marketing") return Boolean(enabledModules?.marketing);
      return false;
    }),
  ];

  const { data: credentials = [], isLoading } = useQuery({
    queryKey: ["staff_credentials", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salon_staff_credentials")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as StaffCredential[];
    },
  });

  function openCreate() {
    setDisplayName("");
    const prefix = slugifyPrefix(activeSalon?.name ?? "salon");
    const suffix = Math.floor(10 + Math.random() * 89);
    setLoginId(`${prefix}_staff${suffix}`);
    setPassword("");
    setSelectedFeatures(["billing"]);
    setCreateOpen(true);
  }

  function suggestLoginId(name: string) {
    setDisplayName(name);
    const prefix = slugifyPrefix(activeSalon?.name ?? "salon");
    const clean = name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 10);
    if (clean) {
      setLoginId(`${prefix}_${clean}`);
    }
  }

  function toggleFeature(list: AppFeatureKey[], setter: (next: AppFeatureKey[]) => void, key: AppFeatureKey) {
    setter(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);
  }

  async function invokeStaffFn(body: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke("staff-credentials", { body });
    if (error) throw error;
    const payload = data as { error?: string; credential?: StaffCredential } | null;
    if (payload?.error) throw new Error(payload.error);
    return payload;
  }

  async function handleCreate() {
    if (!activeSalon) {
      showToast("error", "Connect to a live salon to create staff logins");
      return;
    }
    const cleanId = loginId.trim().toLowerCase();
    if (!displayName.trim() || cleanId.length < 3 || password.length < 6) {
      showToast("error", "Enter name, User ID (3+ chars), and password (6+ chars)");
      return;
    }
    if (selectedFeatures.length === 0) {
      showToast("error", "Select at least one allowed feature");
      return;
    }
    setSaving(true);
    try {
      await invokeStaffFn({
        action: "create",
        salon_id: activeSalon.id,
        display_name: displayName.trim(),
        login_id: cleanId,
        password,
        allowed_features: selectedFeatures,
      });
      setCreateOpen(false);
      setHandoff({
        displayName: displayName.trim(),
        loginId: cleanId,
        password,
        features: selectedFeatures,
      });
      await qc.invalidateQueries({ queryKey: ["staff_credentials", activeSalon.id] });
      showToast("success", "Staff login created");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not create staff login");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdatePermissions() {
    if (!activeSalon || !editing) return;
    if (editFeatures.length === 0) {
      showToast("error", "Keep at least one feature enabled");
      return;
    }
    setSaving(true);
    try {
      await invokeStaffFn({
        action: "update_permissions",
        salon_id: activeSalon.id,
        credential_id: editing.id,
        allowed_features: editFeatures,
      });
      await qc.invalidateQueries({ queryKey: ["staff_credentials", activeSalon.id] });
      setEditing(null);
      showToast("success", "Permissions updated");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword() {
    if (!activeSalon || !editing) return;
    if (newPassword.length < 6) {
      showToast("error", "New password must be at least 6 characters");
      return;
    }
    setSaving(true);
    try {
      await invokeStaffFn({
        action: "reset_password",
        salon_id: activeSalon.id,
        credential_id: editing.id,
        password: newPassword,
      });
      setNewPassword("");
      showToast("success", "Password reset");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Reset failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(cred: StaffCredential) {
    if (!activeSalon) return;
    try {
      await invokeStaffFn({
        action: "toggle_active",
        salon_id: activeSalon.id,
        credential_id: cred.id,
        is_active: !cred.is_active,
      });
      await qc.invalidateQueries({ queryKey: ["staff_credentials", activeSalon.id] });
      showToast("success", cred.is_active ? "Login disabled" : "Login enabled");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Action failed");
    }
  }

  const shareText = handoff
    ? [
        `*${activeSalon?.name ?? "Salon"} Staff Login*`,
        `Name: ${handoff.displayName}`,
        `User ID: ${handoff.loginId}`,
        `Password: ${handoff.password}`,
        `Allowed: ${handoff.features.join(", ")}`,
        "Sign in once, then set your quick pattern lock",
      ].join("\n")
    : "";

  return (
    <ScreenShell
      title="Staff logins"
      subtitle="Create User ID & password accounts with custom permissions"
      showBack
      rightSlot={
        canManage ? <Button title="Add staff" size="sm" onPress={openCreate} /> : undefined
      }
    >
      <View className="gap-4">
        {handoff && (
          <Card style={{ borderColor: p.success, backgroundColor: p.successSoft }} className="gap-3">
            <View className="flex-row items-center justify-between">
              <Badge label="One-time credentials" tone="success" />
              <Pressable onPress={() => setHandoff(null)} className="active:opacity-70">
                <Text style={{ color: p.secondary }} className="text-xs font-medium">
                  Dismiss
                </Text>
              </Pressable>
            </View>
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Share these details with {handoff.displayName} now (passwords are never stored)
            </Text>
            <View style={{ backgroundColor: p.surface, borderColor: p.border }} className="gap-1 rounded-lg border p-3">
              <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium" selectable>
                User ID: {handoff.loginId}
              </Text>
              <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium" selectable>
                Password: {handoff.password}
              </Text>
            </View>
            <View className="flex-row gap-2">
              <Button
                title="Copy"
                size="sm"
                variant="outline"
                className="flex-1"
                onPress={() => void copyText(shareText).then((ok) => showToast(ok ? "success" : "info", ok ? "Copied" : "Copy manually"))}
              />
              <Button
                title="Share on WhatsApp"
                size="sm"
                className="flex-1"
                onPress={() => void Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText)}`)}
              />
            </View>
          </Card>
        )}

        {isLoading ? (
          <View className="gap-3">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </View>
        ) : credentials.length === 0 ? (
          <Card className="gap-2">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              No staff logins yet
            </Text>
            <Text style={{ color: p.muted }} className="text-xs leading-5">
              Tap Add staff to create a User ID and password. Choose exactly which screens they can open (for example, Billing only)
            </Text>
          </Card>
        ) : (
          <View className="gap-2">
            {credentials.map((cred) => (
              <Card key={cred.id} className="gap-3">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                      {cred.display_name}
                    </Text>
                    <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                      User ID: {cred.login_id}
                    </Text>
                  </View>
                  <Badge label={cred.is_active ? "Active" : "Disabled"} tone={cred.is_active ? "success" : "danger"} />
                </View>

                <View className="flex-row flex-wrap gap-2">
                  {cred.allowed_features.map((feat) => (
                    <Badge key={feat} label={feat} tone="accent" />
                  ))}
                </View>

                {canManage && (
                  <View className="flex-row gap-2">
                    <Button
                      title="Edit access"
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onPress={() => {
                        setEditing(cred);
                        setEditFeatures(cred.allowed_features);
                        setNewPassword("");
                      }}
                    />
                    <Button
                      title={cred.is_active ? "Disable" : "Enable"}
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      onPress={() => void handleToggleActive(cred)}
                    />
                  </View>
                )}
              </Card>
            ))}
          </View>
        )}
      </View>

      <ModalSheet visible={createOpen} title="Create staff login" onClose={() => setCreateOpen(false)}>
        <View className="gap-3 pb-4">
          <Input
            label="Staff name"
            required
            value={displayName}
            onChangeText={suggestLoginId}
            placeholder="e.g. Kumar"
          />
          <Input
            label="User ID (unique across system)"
            required
            value={loginId}
            onChangeText={setLoginId}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="e.g. aura_kumar01"
          />
          <Input
            label="Password (6+ characters)"
            required
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Set initial password"
          />

          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="text-xs font-medium">
              Allowed features ({selectedFeatures.length})
            </Text>
            {availableFeatures.map((feat) => {
              const checked = selectedFeatures.includes(feat.key);
              return (
                <Pressable
                  key={feat.key}
                  onPress={() => toggleFeature(selectedFeatures, setSelectedFeatures, feat.key)}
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
                    <Text style={{ color: p.muted }} className="text-xs">
                      {feat.description}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Button title="Create login" loading={saving} onPress={() => void handleCreate()} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={Boolean(editing)}
        title={`Manage · ${editing?.display_name ?? ""}`}
        onClose={() => setEditing(null)}
      >
        <View className="gap-4 pb-4">
          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="text-xs font-medium">
              Allowed features
            </Text>
            {availableFeatures.map((feat) => {
              const checked = editFeatures.includes(feat.key);
              return (
                <Pressable
                  key={feat.key}
                  onPress={() => toggleFeature(editFeatures, setEditFeatures, feat.key)}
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
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    {feat.label}
                  </Text>
                </Pressable>
              );
            })}
            <Button title="Save permissions" loading={saving} onPress={() => void handleUpdatePermissions()} />
          </View>

          <View style={{ borderTopColor: p.border }} className="gap-2 border-t pt-3">
            <Input
              label="Reset password"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry
              placeholder="New password (6+ chars)"
            />
            <Button
              title="Update password"
              variant="outline"
              loading={saving}
              disabled={newPassword.length < 6}
              onPress={() => void handleResetPassword()}
            />
          </View>
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
