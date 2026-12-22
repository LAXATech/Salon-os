import { useState } from "react";
import { Href, router } from "expo-router";
import { Alert, Platform, Pressable, Text, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { supabase } from "@/lib/supabase";
import { salonSettingsSchema } from "@/lib/validation";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { Salon } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { createLocalBackup, restoreLocalBackup, validateLocalBackup } from "@/lib/localBackup";

export default function SettingsScreen() {
  const session = useAuthStore((s) => s.session);
  const {
    activeSalon,
    activeRole,
    allowedFeatures,
    isPlatformAdmin,
    language,
    theme,
    setLanguage,
    setTheme,
    setActiveSalon,
    showToast,
  } = useAppStore();
  const p = useTheme();

  const canEditSalon =
    activeRole === "salon_owner" ||
    (allowedFeatures !== null && allowedFeatures.includes("settings"));

  const [editSheet, setEditSheet] = useState<"details" | "tax" | "gps" | null>(null);

  const [name, setName] = useState(activeSalon?.name ?? "");
  const [phone, setPhone] = useState(activeSalon?.phone ?? "");
  const [address, setAddress] = useState(activeSalon?.address ?? "");
  const [gstNumber, setGstNumber] = useState(activeSalon?.gst_number ?? "");
  const [upiId, setUpiId] = useState(activeSalon?.upi_id ?? "");
  const [counterName, setCounterName] = useState(activeSalon?.counter_name ?? "");
  const [businessLogoUrl, setBusinessLogoUrl] = useState(activeSalon?.business_logo_url ?? "");
  const [taxRate, setTaxRate] = useState(String(activeSalon?.default_tax_rate ?? 18));
  const [radius, setRadius] = useState(String(activeSalon?.geofence_radius_m ?? 50));
  const [saving, setSaving] = useState(false);

  async function toggleLanguage() {
    const next = language === "en" ? "ta" : "en";
    setLanguage(next);
    if (session) {
      await supabase.from("profiles").update({ preferred_language: next }).eq("id", session.user.id);
    }
  }

  async function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    if (session) {
      await supabase.from("profiles").update({ preferred_theme: next }).eq("id", session.user.id);
    }
    showToast("info", `${next === "dark" ? "Dark" : "Light"} theme is active across all pages`);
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
        showToast("success", "Local backup downloaded.");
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
      showToast("error", error instanceof Error ? error.message : "Could not export local backup.");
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
          .then(() => showToast("success", "Local backup restored."))
          .catch((error: unknown) =>
            showToast("error", error instanceof Error ? error.message : "Could not restore local backup."),
          );
      };
      if (Platform.OS === "web") {
        if (window.confirm("Restore this backup? This replaces all locally stored salon, billing, and inventory data on this device.")) {
          confirm();
        }
        return;
      }
      Alert.alert(
        "Replace local data?",
        "This replaces all locally stored salon, billing, and inventory data on this device. Cloud salon data is not affected.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Restore backup", style: "destructive", onPress: confirm },
        ],
      );
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not restore local backup.");
    }
  }

  async function saveSalonSettings() {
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
      .update(parsed.data)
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
    showToast("success", "Salon settings updated");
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
      showToast("success", "Salon GPS coordinates saved");
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not capture GPS");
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
        style={{
          borderBottomColor: p.border,
        }}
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
    <ScreenShell title="Settings" showBack>
      <View className="gap-4">
        {/* Salon Profile Header Card */}
        {activeSalon && (
          <Pressable onPress={() => canEditSalon && setEditSheet("details")} className="active:opacity-80">
            <Card className="flex-row items-center justify-between p-4">
              <View className="flex-1 flex-row items-center gap-3">
                <AvatarBadge name={activeSalon.name} size="md" tone="neutral" />
                <View className="flex-1">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    {activeSalon.name}
                  </Text>
                  <Text style={{ color: p.muted }} className="mt-1 text-xs">
                    Salon profile and business details
                  </Text>
                </View>
              </View>
              <Icon name="chevronRight" size={14} color={p.muted} />
            </Card>
          </Pressable>
        )}

        {/* SALON */}
        {canEditSalon && (
          <Card className="px-4 py-1">
            <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
              Salon
            </Text>
            <RowItem label="Salon details" onPress={() => setEditSheet("details")} />
            <RowItem label="Tax configuration" value={`${activeSalon?.default_tax_rate ?? 18}%`} onPress={() => setEditSheet("tax")} />
            <RowItem label="GPS geofence" value={`${activeSalon?.geofence_radius_m ?? 50}m`} onPress={() => setEditSheet("gps")} />
          </Card>
        )}

        {/* PREFERENCES */}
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
            label="Appearance"
            value={theme === "light" ? "Light" : "Dark"}
            onPress={() => void toggleTheme()}
          />
        </Card>

        {!activeSalon && (
          <Card className="px-4 py-1">
            <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
              Local data backup
            </Text>
            <RowItem label="Export local backup" onPress={() => void exportLocalBackup()} />
            <RowItem label="Restore local backup" onPress={() => void pickLocalBackup()} danger />
            <Text style={{ color: p.muted }} className="pb-3 text-xs">
              Includes customer, billing, service, and inventory records stored on this device
            </Text>
          </Card>
        )}

        {/* ACCOUNT */}
        <Card className="px-4 py-1">
          <Text style={{ color: p.muted }} className="pt-3 text-xs font-medium">
            Account
          </Text>
          {activeRole === "salon_owner" && (
            <RowItem
              label="Employee permissions"
              onPress={() => router.push("/(app)/owner-access" as Href)}
            />
          )}
          {isPlatformAdmin && (
            <RowItem
              label="Super Admin console"
              onPress={() => router.push("/(app)/admin")}
            />
          )}
        </Card>
      </View>

      {/* Edit Salon Details Sheet */}
      <ModalSheet visible={editSheet === "details"} title="Salon details" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Input label="Salon name" required value={name} onChangeText={setName} />
          <Input label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Input label="Address" value={address} onChangeText={setAddress} multiline />
          <Input label="UPI ID" value={upiId} onChangeText={setUpiId} autoCapitalize="none" maxLength={100} />
          <Input label="Counter name" value={counterName} onChangeText={setCounterName} maxLength={80} />
          <Input label="Business logo URL" value={businessLogoUrl} onChangeText={setBusinessLogoUrl} autoCapitalize="none" maxLength={500} />
          <Button title="Save changes" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* Tax Configuration Sheet */}
      <ModalSheet visible={editSheet === "tax"} title="Tax configuration" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Input label="GST number" value={gstNumber} onChangeText={setGstNumber} />
          <Input label="Default tax rate (%)" value={taxRate} onChangeText={setTaxRate} keyboardType="decimal-pad" />
          <Button title="Save tax settings" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>

      {/* GPS Geofence Sheet */}
      <ModalSheet visible={editSheet === "gps"} title="GPS geofence" onClose={() => setEditSheet(null)}>
        <View className="gap-3 pb-4">
          <Input label="Geofence radius (5–100m)" value={radius} onChangeText={setRadius} keyboardType="number-pad" />
          <Text style={{ color: p.muted }} className="text-xs">
            Current coordinates:{" "}
            {activeSalon?.latitude != null
              ? `${activeSalon.latitude.toFixed(5)}, ${activeSalon.longitude?.toFixed(5)}`
              : "Not configured"}
          </Text>
          <Button title="Set salon GPS from current location" variant="outline" onPress={() => void captureSalonGps()} />
          <Button title="Save radius" onPress={() => void saveSalonSettings()} loading={saving} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
