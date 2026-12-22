import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Platform, Pressable, Share, Text, View } from "react-native";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

async function copyOrShare(text: string): Promise<boolean> {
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

export default function AccessCodeGeneratedScreen() {
  const params = useLocalSearchParams<{
    id?: string;
    code?: string;
    url?: string;
    employee?: string;
    features?: string;
    salon?: string;
    active?: string;
  }>();
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();

  const [isActive, setIsActive] = useState(params.active !== "0");
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const code = params.code ?? "";
  const url = params.url ?? `premiumsalonos://access?code=${code}`;
  const features = (params.features ?? "")
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);

  async function handleRevoke() {
    if (!params.id) return;
    setRevoking(true);
    const { error } = await supabase.rpc("revoke_employee_access_grant", {
      p_grant_id: params.id,
    });
    setRevoking(false);
    setConfirmRevoke(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setIsActive(false);
    showToast("success", "Access code revoked");
  }

  return (
    <ScreenShell
      title="Access code generated"
      subtitle={params.salon ? `${params.salon} · ${params.employee || "Employee"}` : "Share with your employee"}
      showBack
    >
      <View className="gap-4">
        {/* Unique Access Code Card (Screen 15) */}
        <Card>
          <Badge label={isActive ? "Active code" : "Revoked"} tone={isActive ? "accent" : "danger"} />
          <Text style={{ color: p.muted }} className="mt-3 text-xs font-medium">
            Unique access code
          </Text>
          <View className="mt-1 flex-row items-center justify-between gap-2">
            <Text
              style={[tabularStyle, { color: p.ink }]}
              className="min-w-0 flex-1 text-2xl font-medium"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
              selectable
            >
              {code}
            </Text>
            <Pressable
              onPress={() =>
                void copyOrShare(code).then((ok) =>
                  showToast(ok ? "success" : "info", ok ? "Code copied" : code),
                )
              }
              style={{ backgroundColor: p.accentSoft }}
              className="shrink-0 rounded-lg px-3 py-2 active:opacity-80"
            >
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                Copy code
              </Text>
            </Pressable>
          </View>
        </Card>

        {/* Invitation URL */}
        <Card className="gap-3">
          <Text style={{ color: p.muted }} className="text-xs font-medium">
            Invitation URL
          </Text>
          <View
            style={{ backgroundColor: p.surfaceAlt, borderColor: p.border }}
            className="rounded-lg border px-3 py-2"
          >
            <Text style={{ color: p.ink }} className="text-xs" selectable>
              {url}
            </Text>
          </View>
          <Button
            title="Copy invitation URL"
            variant="outline"
            onPress={() =>
              void copyOrShare(url).then((ok) =>
                showToast(ok ? "success" : "info", ok ? "Invitation URL copied" : url),
              )
            }
          />
        </Card>

        {/* Permissions Granted */}
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Permissions granted
            </Text>
            <Text style={[tabularStyle, { color: p.muted }]} className="text-xs font-medium">
              {features.length}
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {features.map((feat) => (
              <Badge key={feat} label={feat} tone="accent" />
            ))}
          </View>
        </Card>

        {/* Access Management */}
        <Card className="gap-3">
          <Text style={{ color: p.ink }} className="text-sm font-medium">
            Access management
          </Text>
          <Text style={{ color: p.secondary }} className="text-xs leading-5">
            Revoking disables this code immediately and removes access for the assigned employee
          </Text>
          {params.id && isActive && (
            <Button
              title="Revoke access"
              variant="danger"
              size="sm"
              onPress={() => setConfirmRevoke(true)}
            />
          )}
        </Card>

        <Button title="Back to owner access" onPress={() => router.back()} />
      </View>

      <ConfirmDialog
        visible={confirmRevoke}
        title="Revoke this access code?"
        message={`Code ${code} will immediately stop working.`}
        confirmLabel="Revoke"
        tone="danger"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
        onCancel={() => setConfirmRevoke(false)}
      />
    </ScreenShell>
  );
}
