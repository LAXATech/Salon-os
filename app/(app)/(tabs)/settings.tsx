import { useState } from "react";
import { Href, router } from "expo-router";
import { Platform, Pressable, Text, View } from "react-native";
import { supabase } from "@/lib/supabase";
import { salonSettingsSchema } from "@/lib/validation";
import { useAuthStore } from "@/stores/auth";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { Salon } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";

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
    setTheme("light");
    if (session) {
      await supabase.from("profiles").update({ preferred_theme: "light" }).eq("id", session.user.id);
    }
    showToast("info", "Light theme is active across all pages");
  }

  async function saveSalonSettings() {
    if (!activeSalon) return;
    const parsed = salonSettingsSchema.safeParse({
      name,
      phone,
      email: activeSalon.email,
      address,
      gst_number: gstNumber,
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
        className="flex-row items-center justify-between border-b py-3.5 last:border-b-0 active:opacity-70"
      >
        <Text style={{ color: danger ? p.danger : p.ink }} className="min-w-0 flex-1 pr-2 text-sm font-medium">
          {label}
        </Text>
        <View className="shrink-0 flex-row items-center gap-2">
          {!!value && (
            <Text style={{ color: p.muted }} className="text-xs font-medium">
              {value}
            </Text>
          )}
          <Icon name="chevronRight" size={13} color={p.muted} />
        </View>
      </Pressable>
    );
  }

  return (
    <ScreenShell title="Settings" showBack>
      <View className="gap-4">
        {/* Salon Profile Header Card */}
        {activeSalon && (
          <Pressable onPress={() => canEditSalon && setEditSheet("details")}>
            <Card className="flex-row items-center justify-between p-3.5">
              <View className="flex-1 flex-row items-center gap-3">
                <AvatarBadge name={activeSalon.name} size="md" tone="accent" />
                <View className="flex-1">
                  <Text style={{ color: p.ink }} className="text-sm font-bold">
                    {activeSalon.name}
                  </Text>
                  <Text style={{ color: p.muted }} className="mt-0.5 text-xs">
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
            <Text style={{ color: p.muted }} className="pt-2.5 text-[10px] font-bold uppercase tracking-widest">
              Salon
            </Text>
            <RowItem label="Salon details" onPress={() => setEditSheet("details")} />
            <RowItem label="Tax configuration" value={`${activeSalon?.default_tax_rate ?? 18}%`} onPress={() => setEditSheet("tax")} />
            <RowItem label="GPS geofence" value={`${activeSalon?.geofence_radius_m ?? 50}m`} onPress={() => setEditSheet("gps")} />
          </Card>
        )}

        {/* PREFERENCES */}
        <Card className="px-4 py-1">
          <Text style={{ color: p.muted }} className="pt-2.5 text-[10px] font-bold uppercase tracking-widest">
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

        {/* ACCOUNT */}
        <Card className="px-4 py-1">
          <Text style={{ color: p.muted }} className="pt-2.5 text-[10px] font-bold uppercase tracking-widest">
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
