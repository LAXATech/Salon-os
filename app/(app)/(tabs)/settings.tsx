import { useEffect, useState } from "react";
import { Href, router } from "expo-router";
import { Alert, Image, Platform, Pressable, Switch, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { supabase } from "@/lib/supabase";
import { salonSettingsSchema } from "@/lib/validation";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useDeviceLockStore } from "@/stores/deviceLock";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { CustomerFieldConfig, CustomerFieldMode, EnabledModulesConfig, Salon } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { createLocalBackup, restoreLocalBackup, validateLocalBackup } from "@/lib/localBackup";

const DEFAULT_FIELD_CONFIG: CustomerFieldConfig = {
  date_of_birth: "off",
  address: "off",
  gender: "off",
  email: "off",
  notes: "optional",
};

const DEFAULT_MODULES: EnabledModulesConfig = {
  staff: false,
  inventory: false,
  marketing: false,
  gps_attendance: false,
};

const FIELD_LABELS: Array<{ key: keyof CustomerFieldConfig; label: string }> = [
  { key: "date_of_birth", label: "Date of Birth" },
  { key: "address", label: "Address" },
  { key: "gender", label: "Gender" },
  { key: "email", label: "Email" },
  { key: "notes", label: "Customer Notes" },
];

export default function SettingsScreen() {
  const session = useAuthStore((s) => s.session);
  const {
    activeSalon,
    activeRole,
    allowedFeatures,
    inspectReadOnly,
    isPlatformAdmin,
    language,
    setLanguage,
    setActiveSalon,
    showToast,
  } = useAppStore();
  const clearLock = useDeviceLockStore((s) => s.clearLock);
  const signOut = useAuthStore((s) => s.signOut);
  const p = useTheme();

  const canEditSalon =
    !inspectReadOnly &&
    (activeRole === "salon_owner" ||
      (allowedFeatures !== null && allowedFeatures.includes("settings")));

  const [editSheet, setEditSheet] = useState<"details" | "tax" | "fields" | "modules" | "gps" | null>(null);

  const [name, setName] = useState(activeSalon?.name ?? "");
  const [phone, setPhone] = useState(activeSalon?.phone ?? "");
  const [address, setAddress] = useState(activeSalon?.address ?? "");
  const [gstNumber, setGstNumber] = useState(activeSalon?.gst_number ?? "");
  const [upiId, setUpiId] = useState(activeSalon?.upi_id ?? "");
  const [counterName, setCounterName] = useState(activeSalon?.counter_name ?? "");
  const [businessLogoUrl, setBusinessLogoUrl] = useState(activeSalon?.business_logo_url ?? "");
  const [instagramUrl, setInstagramUrl] = useState(activeSalon?.instagram_url ?? "");
  const [facebookUrl, setFacebookUrl] = useState(activeSalon?.facebook_url ?? "");
  const [youtubeUrl, setYoutubeUrl] = useState(activeSalon?.youtube_url ?? "");
  const [taxEnabled, setTaxEnabled] = useState(Boolean(activeSalon?.default_tax_enabled ?? false));
  const [taxRate, setTaxRate] = useState(String(activeSalon?.default_tax_rate ?? 18));
  const [radius, setRadius] = useState(String(activeSalon?.geofence_radius_m ?? 50));
  const [fieldConfig, setFieldConfig] = useState<CustomerFieldConfig>({
    ...DEFAULT_FIELD_CONFIG,
    ...(activeSalon?.customer_field_config ?? {}),
  });
  const [enabledModules, setEnabledModules] = useState<EnabledModulesConfig>({
    ...DEFAULT_MODULES,
    ...(activeSalon?.enabled_modules ?? {}),
  });
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(activeSalon?.name ?? "");
    setPhone(activeSalon?.phone ?? "");
    setAddress(activeSalon?.address ?? "");
    setGstNumber(activeSalon?.gst_number ?? "");
    setUpiId(activeSalon?.upi_id ?? "");
    setCounterName(activeSalon?.counter_name ?? "");
    setBusinessLogoUrl(activeSalon?.business_logo_url ?? "");
    setInstagramUrl(activeSalon?.instagram_url ?? "");
    setFacebookUrl(activeSalon?.facebook_url ?? "");
    setYoutubeUrl(activeSalon?.youtube_url ?? "");
    setTaxEnabled(Boolean(activeSalon?.default_tax_enabled ?? false));
    setTaxRate(String(activeSalon?.default_tax_rate ?? 18));
    setRadius(String(activeSalon?.geofence_radius_m ?? 50));
    setFieldConfig({
      ...DEFAULT_FIELD_CONFIG,
      ...(activeSalon?.customer_field_config ?? {}),
    });
    setEnabledModules({
      ...DEFAULT_MODULES,
      ...(activeSalon?.enabled_modules ?? {}),
    });
  }, [activeSalon?.id]);

  async function toggleLanguage() {
    const next = language === "en" ? "ta" : "en";
    setLanguage(next);
    if (session) {
      await supabase.from("profiles").update({ preferred_language: next }).eq("id", session.user.id);
    }
  }

  async function uploadLogo() {
    if (!activeSalon) {
      showToast("error", "Save to a live salon first to upload a logo");
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/png", "image/jpeg", "image/webp"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if ((asset.size ?? 0) > 2 * 1024 * 1024) {
        showToast("error", "Logo must be smaller than 2 MB");
        return;
      }
      setUploadingLogo(true);
      const ext = (asset.name.split(".").pop() || "png").toLowerCase();
      const path = `${activeSalon.id}/logo-${Date.now()}.${ext}`;
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const { error } = await supabase.storage
        .from("salon-logos")
        .upload(path, blob, { upsert: true, contentType: asset.mimeType ?? `image/${ext}` });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("salon-logos").getPublicUrl(path);
      setBusinessLogoUrl(pub.publicUrl);
      showToast("success", "Logo uploaded — tap Save changes to apply");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Logo upload failed (paste URL instead)");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function saveSalonSettings(extra?: Partial<Salon>) {
    if (!activeSalon) return;
    const parsed = salonSettingsSchema.safeParse({
      name,
      phone,
      email: activeSalon.email,
      address,
      gst_number: gstNumber,
      upi_id: upiId,
      counter_name: counterName,
      business_logo_url: businessLogoUrl,
      instagram_url: instagramUrl,
      facebook_url: facebookUrl,
      youtube_url: youtubeUrl,
      currency: activeSalon.currency,
      default_tax_rate: taxRate,
      geofence_radius_m: radius,
      opening_time: activeSalon.opening_time,
      closing_time: activeSalon.closing_time,
    });
    if (!parsed.success) {
      showToast("error", parsed.error.issues[0]?.message ?? "Invalid settings");
      return;
    }
    setSaving(true);
    const { data, error } = await supabase
      .from("salons")
      .update({
        ...parsed.data,
        default_tax_enabled: taxEnabled,
        customer_field_config: fieldConfig,
        enabled_modules: enabledModules,
        ...extra,
      })
      .eq("id", activeSalon.id)
      .select("*")
      .single();
    setSaving(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setActiveSalon(data as Salon, activeRole, { allowedFeatures });
    setEditSheet(null);
    showToast("success", "Bill settings saved");
  }

  async function captureSalonGps() {
    if (!activeSalon) return;
    try {
      let lat = 0;
      let lng = 0;
      if (Platform.OS === "web" && navigator.geolocation) {
        const pos = await new Promise<GeolocationPosition>((res, rej) =>
          navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true }),
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        const Location = await import("expo-location");
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") throw new Error("Location permission denied");
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
      }
      const { data, error } = await supabase
        .from("salons")
        .update({ latitude: lat, longitude: lng })
        .eq("id", activeSalon.id)
        .select("*")
        .single();
      if (error) throw error;
      setActiveSalon(data as Salon, activeRole, { allowedFeatures });
      showToast("success", "Salon GPS saved");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not capture GPS");
    }
  }

  async function exportLocalBackup() {
    try {
      const contents = await createLocalBackup();
      const filename = `salon-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
        showToast("success", "Local backup downloaded");
        return;
      }
      const file = new File(Paths.cache, filename);
      file.write(contents);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
      } else {
        showToast("success", `Backup saved to ${file.uri}`);
      }
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not export local backup");
    }
  }

  async function pickLocalBackup() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/json"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const contents = await new File(result.assets[0].uri).text();
      validateLocalBackup(contents);
      const confirm = () => {
        void restoreLocalBackup(contents)
          .then(() => showToast("success", "Local backup restored"))
          .catch((error: unknown) =>
            showToast("error", error instanceof Error ? error.message : "Could not restore local backup"),
          );
      };
      if (Platform.OS === "web") {
        if (window.confirm("Restore this backup? This replaces locally stored data on this device.")) {
          confirm();
        }
        return;
      }
      Alert.alert(
        "Replace local data?",
        "This replaces locally stored salon, billing, and inventory data on this device.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Restore backup", style: "destructive", onPress: confirm },
        ],
      );
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not restore local backup");
    }
  }

  function RowItem({
    label,
    value,
    onPress,
    danger = false,
  }: {
    label: string;
    value?: string;
    onPress: () => void;
    danger?: boolean;
  }) {
    return (
      <Pressable
        onPress={onPress}
        style={{ borderBottomColor: p.border }}
        className="flex-row items-center justify-between border-b py-3 last:border-b-0 active:opacity-70"
      >
        <Text style={{ color: danger ? p.danger : p.ink }} className="min-w-0 flex-1 pr-2 text-sm font-medium">
          {label}
        </Text>
        <View className="shrink-0 flex-row items-center gap-2">
          {!!value && (
            <Text style={[tabularStyle, { color: p.muted }]} className="text-xs font-medium">
              {value}
            </Text>
          )}
          <Icon name="chevronRight" size={14} color={p.muted} />
        </View>
      </Pressable>
    );
  }

  return (
    <ScreenShell title="Bill settings" showBack>
      <View className="gap-4">
        {activeSalon && (
          <Pressable onPress={() => canEditSalon && setEditSheet("details")} className="active:opacity-80">
            <Card className="flex-row items-center justify-between p-4">
              <View className="flex-1 flex-row items-center gap-3">
                {activeSalon.business_logo_url ? (
                  <Image
                    source={{ uri: activeSalon.business_logo_url }}
                    style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: p.surfaceAlt }}
                  />
                ) : (
                  <AvatarBadge name={activeSalon.name} size="md" tone="auto" />
                )}
                <View className="flex-1">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    {activeSalon.name}
                  </Text>
                  <Text style={{ color: p.muted }} className="mt-1 text-xs">
                    Logo, phone & social footer branding
                  </Text>
                </View>
              </View>
              <Icon name="chevronRight" size={14} color={p.muted} />
            </Card>
          </Pressable>
        )}

        {canEditSalon && (
          <Card className="px-4 py-1">
            <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
              Salon & bill branding
            </Text>
            <RowItem label="Logo, contact & social links" onPress={() => setEditSheet("details")} />
            <RowItem
              label="Tax settings"
              value={taxEnabled ? `ON · ${activeSalon?.default_tax_rate ?? 18}%` : "OFF"}
              onPress={() => setEditSheet("tax")}
            />
            <RowItem label="Customer checkout fields" onPress={() => setEditSheet("fields")} />
            <RowItem label="Optional modules" onPress={() => setEditSheet("modules")} />
            {enabledModules.gps_attendance && (
              <RowItem label="GPS geofence" value={`${activeSalon?.geofence_radius_m ?? 50}m`} onPress={() => setEditSheet("gps")} />
            )}
          </Card>
        )}

        <Card className="px-4 py-1">
          <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
            Preferences
          </Text>
          <RowItem
            label="Language"
            value={language === "en" ? "English" : "தமிழ்"}
            onPress={() => void toggleLanguage()}
          />
          <RowItem
            label="Pattern / PIN lock"
            onPress={() => router.push("/lock?mode=setup" as unknown as Href)}
          />
        </Card>

        {!activeSalon && (
          <Card className="px-4 py-1">
            <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
              Local backup
            </Text>
            <RowItem label="Export local backup" onPress={() => void exportLocalBackup()} />
            <RowItem label="Restore local backup" onPress={() => void pickLocalBackup()} danger />
          </Card>
        )}

        <Card className="px-4 py-1">
          <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
            Account
          </Text>
          {activeRole === "salon_owner" && (
            <RowItem
              label="Staff logins & permissions"
              onPress={() => router.push("/(app)/staff-logins" as unknown as Href)}
            />
          )}
          {isPlatformAdmin && (
            <RowItem
              label="VN Company Console"
              onPress={() => router.push("/(app)/admin" as unknown as Href)}
            />
          )}
          <RowItem
            label="Switch user / Sign out"
            danger
            onPress={() => {
              void (async () => {
                await clearLock();
                await signOut();
                router.replace("/login");
              })();
            }}
          />
        </Card>
      </View>

      {/* Bill Branding Sheet */}
      <ModalSheet visible={editSheet === "details"} title="Bill branding" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Input label="Salon name" required value={name} onChangeText={setName} />
          <Input label="Contact number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Input label="Address" value={address} onChangeText={setAddress} multiline />
          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="text-xs font-medium">
              Salon logo
            </Text>
            <View className="flex-row items-center gap-3">
              {businessLogoUrl ? (
                <Image
                  source={{ uri: businessLogoUrl }}
                  style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: p.surfaceAlt }}
                />
              ) : (
                <AvatarBadge name={name || "Salon"} size="lg" tone="auto" />
              )}
              <Button
                title={uploadingLogo ? "Uploading…" : "Upload logo"}
                size="sm"
                variant="outline"
                loading={uploadingLogo}
                onPress={() => void uploadLogo()}
              />
            </View>
            <Input
              label="Or paste logo image URL"
              value={businessLogoUrl}
              onChangeText={setBusinessLogoUrl}
              autoCapitalize="none"
              placeholder="https://..."
            />
          </View>
          <Input label="UPI ID" value={upiId} onChangeText={setUpiId} autoCapitalize="none" placeholder="name@upi" />
          <Input label="Counter name" value={counterName} onChangeText={setCounterName} placeholder="Desk 1" />
          <Input label="Instagram URL" value={instagramUrl} onChangeText={setInstagramUrl} autoCapitalize="none" placeholder="https://instagram.com/..." />
          <Input label="Facebook URL" value={facebookUrl} onChangeText={setFacebookUrl} autoCapitalize="none" placeholder="https://facebook.com/..." />
          <Input label="YouTube URL" value={youtubeUrl} onChangeText={setYoutubeUrl} autoCapitalize="none" placeholder="https://youtube.com/..." />
          <Button title="Save changes" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* Tax Sheet */}
      <ModalSheet visible={editSheet === "tax"} title="Tax settings" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <View className="flex-row items-center justify-between py-2">
            <View className="flex-1 pr-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Enable tax by default
              </Text>
              <Text style={{ color: p.muted }} className="text-xs">
                Staff can still toggle tax on or off on each bill
              </Text>
            </View>
            <Switch value={taxEnabled} onValueChange={setTaxEnabled} trackColor={{ true: p.accent }} />
          </View>
          <Input label="GST number (optional)" value={gstNumber} onChangeText={setGstNumber} />
          <Input label="Default tax rate (%)" value={taxRate} onChangeText={setTaxRate} keyboardType="decimal-pad" />
          <Button title="Save tax settings" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* Customer Fields Config Sheet */}
      <ModalSheet visible={editSheet === "fields"} title="Customer checkout fields" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Text style={{ color: p.muted }} className="text-xs leading-5">
            Name and Mobile Number are always required. Choose which extra fields appear when adding a customer
          </Text>
          {FIELD_LABELS.map((item) => {
            const current = fieldConfig[item.key];
            return (
              <View key={item.key} style={{ borderBottomColor: p.border }} className="gap-2 border-b pb-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  {item.label}
                </Text>
                <View className="flex-row gap-2">
                  {(["off", "optional", "required"] as CustomerFieldMode[]).map((mode) => {
                    const active = current === mode;
                    return (
                      <Pressable
                        key={mode}
                        onPress={() => setFieldConfig((prev) => ({ ...prev, [item.key]: mode }))}
                        style={{
                          backgroundColor: active ? p.accent : p.surfaceAlt,
                        }}
                        className="flex-1 rounded-lg py-2 active:opacity-80"
                      >
                        <Text
                          style={{ color: active ? p.onAccent : p.ink }}
                          className="text-center text-xs font-medium capitalize"
                        >
                          {mode}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
          <Button title="Save fields" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* Optional Modules Sheet */}
      <ModalSheet visible={editSheet === "modules"} title="Optional modules" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Text style={{ color: p.muted }} className="text-xs leading-5">
            Keep these off for a simple billing & customer setup, or turn on only what your salon uses
          </Text>
          {(
            [
              { key: "inventory", label: "Products & inventory", desc: "Retail stock, purchases & barcode scanning" },
              { key: "gps_attendance", label: "GPS attendance", desc: "Staff check-in/out & leave tracking" },
              { key: "marketing", label: "WhatsApp campaigns", desc: "Bulk offers & recall reminders" },
            ] as const
          ).map((mod) => (
            <View key={mod.key} className="flex-row items-center justify-between gap-3 py-1">
              <View className="flex-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  {mod.label}
                </Text>
                <Text style={{ color: p.muted }} className="text-xs">
                  {mod.desc}
                </Text>
              </View>
              <Switch
                value={enabledModules[mod.key]}
                onValueChange={(val) =>
                  setEnabledModules((prev) => ({
                    ...prev,
                    [mod.key]: val,
                    ...(mod.key === "gps_attendance" ? { staff: val } : {}),
                  }))
                }
                trackColor={{ true: p.accent }}
              />
            </View>
          ))}
          <Button title="Save modules" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* GPS Geofence Sheet */}
      <ModalSheet visible={editSheet === "gps"} title="GPS geofence" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Input label="Geofence radius (5–100m)" value={radius} onChangeText={setRadius} keyboardType="number-pad" />
          <Text style={{ color: p.muted }} className="text-xs">
            Coordinates:{" "}
            {activeSalon?.latitude != null
              ? `${activeSalon.latitude.toFixed(5)}, ${activeSalon.longitude?.toFixed(5)}`
              : "Not configured"}
          </Text>
          <Button title="Use current location" variant="outline" onPress={() => void captureSalonGps()} />
          <Button title="Save radius" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
