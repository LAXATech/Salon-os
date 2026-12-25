import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { seriesPalette, tabularStyle } from "@/theme/tokens";
import { formatShortDate } from "@/lib/math";
import { Campaign, CustomerCategory, RecallReminder, ReminderSetting } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/StatCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ModalSheet } from "@/components/ui/ModalSheet";

export default function MarketingScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();
  const qc = useQueryClient();

  const [campModal, setCampModal] = useState(false);
  const [title, setTitle] = useState("");
  const [campType, setCampType] = useState<"promotional" | "birthday" | "festival">("promotional");
  const [scope, setScope] = useState<"all" | "category">("all");
  const [catId, setCatId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState("salon_offer_general");
  const [messageBody, setMessageBody] = useState("Hi {{name}}, enjoy 20% off your next visit this week!");
  const [posterUrl, setPosterUrl] = useState("");
  const [sending, setSending] = useState(false);

  const [ruleModal, setRuleModal] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [days, setDays] = useState("30");

  const { data: categories = [] } = useQuery({
    queryKey: ["customer_categories", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from("customer_categories").select("*").eq("salon_id", activeSalon!.id);
      if (error) throw error;
      return data as CustomerCategory[];
    },
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["campaigns", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Campaign[];
    },
  });

  const { data: rules = [] } = useQuery({
    queryKey: ["reminder_settings", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminder_settings")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("reminder_days");
      if (error) throw error;
      return data as ReminderSetting[];
    },
  });

  const { data: reminders = [] } = useQuery({
    queryKey: ["reminders", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminders")
        .select("*, customers(full_name, phone)")
        .eq("salon_id", activeSalon!.id)
        .order("due_date", { ascending: true })
        .limit(30);
      if (error) throw error;
      return data as RecallReminder[];
    },
  });

  const totalSent = campaigns.reduce((sum, c) => sum + (c.sent_count || 0), 0);
  const totalDelivered = campaigns.reduce((sum, c) => sum + (c.delivered_count || 0), 0);
  const deliveryRate = totalSent > 0 ? `${((totalDelivered / totalSent) * 100).toFixed(1)}%` : "—";

  async function launchCampaign() {
    if (!activeSalon || !title.trim() || !messageBody.trim()) {
      showToast("error", "Title and message are required");
      return;
    }
    setSending(true);
    const { data, error } = await supabase.rpc("create_whatsapp_campaign", {
      p_salon_id: activeSalon.id,
      p_title: title.trim(),
      p_campaign_type: campType,
      p_target_scope: scope,
      p_target_category_id: scope === "category" ? catId : null,
      p_customer_ids: null,
      p_template_name: templateName.trim(),
      p_message_body: messageBody.trim(),
      p_poster_url: posterUrl.trim(),
    });
    if (error) {
      setSending(false);
      showToast("error", error.message);
      return;
    }
    await supabase.functions.invoke("whatsapp-send", {
      body: { salon_id: activeSalon.id, campaign_id: (data as Campaign).id },
    });
    setSending(false);
    setCampModal(false);
    setTitle("");
    showToast("success", `Campaign queued for ${(data as Campaign).total_recipients} opted-in customers`);
    await qc.invalidateQueries({ queryKey: ["campaigns", activeSalon.id] });
  }

  async function saveRecallRule() {
    if (!activeSalon || !keyword.trim()) return;
    const { error } = await supabase.from("reminder_settings").insert({
      salon_id: activeSalon.id,
      service_keyword: keyword.trim(),
      reminder_days: Math.max(1, Number(days) || 30),
    });
    if (error) {
      showToast("error", error.message);
      return;
    }
    setRuleModal(false);
    setKeyword("");
    showToast("success", "Recall reminder rule saved");
    await qc.invalidateQueries({ queryKey: ["reminder_settings", activeSalon.id] });
  }

  return (
    <ScreenShell title="WhatsApp marketing" subtitle={activeSalon?.name} showBack>
      <View className="gap-4">
        <View className="flex-row gap-3">
          <StatCard label="Messages sent" value={String(totalSent)} hint={`${campaigns.length} campaigns`} />
          <StatCard label="Delivered" value={deliveryRate} hint={`${totalDelivered} delivered`} tone="success" />
        </View>

        <Button title="Create campaign" size="lg" onPress={() => setCampModal(true)} />

        {/* Recent Campaigns */}
        <View className="gap-2">
          <Text style={{ color: p.ink }} className="px-1 text-sm font-medium">
            Recent campaigns
          </Text>
          {campaigns.length === 0 ? (
            <Card>
              <Text style={{ color: p.muted }} className="text-xs">
                No campaigns sent yet
              </Text>
            </Card>
          ) : (
            campaigns.map((c) => {
              const typeColor =
                c.campaign_type === "birthday"
                  ? seriesPalette[4]!
                  : c.campaign_type === "festival"
                    ? seriesPalette[3]!
                    : seriesPalette[5]!;
              return (
                <Card
                  key={c.id}
                  style={{ borderLeftColor: typeColor.main, borderLeftWidth: 3 }}
                  className="gap-2 p-4"
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="min-w-0 flex-1 pr-1">
                      <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>{c.title}</Text>
                      <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs capitalize">
                        {c.target_scope} · {c.sent_count} sent · {c.delivered_count} delivered
                      </Text>
                    </View>
                    <Badge
                      label={c.status}
                      tone={c.status === "completed" ? "success" : c.campaign_type === "birthday" ? "plum" : c.campaign_type === "festival" ? "warning" : "teal"}
                    />
                  </View>
                  {!!c.message_body && (
                    <View style={{ backgroundColor: typeColor.soft }} className="rounded-lg px-3 py-2">
                      <Text style={{ color: typeColor.ink }} className="text-xs leading-4" numberOfLines={2}>
                        {c.message_body}
                      </Text>
                    </View>
                  )}
                </Card>
              );
            })
          )}
        </View>

        {/* Service Reminders */}
        <Card className="gap-3">
          <View className="flex-row items-center justify-between">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Service reminders
            </Text>
            <Pressable onPress={() => setRuleModal(true)} className="active:opacity-70">
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                + Add rule
              </Text>
            </Pressable>
          </View>

          <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
            Upcoming recalls: {reminders.filter((r) => r.status === "pending").length} customers
          </Text>

          {rules.map((r) => (
            <View key={r.id} className="flex-row items-center justify-between gap-2">
              <Text style={{ color: p.ink }} className="min-w-0 flex-1 pr-1 text-xs font-medium" numberOfLines={1}>
                {r.service_keyword || "Service"} recall
              </Text>
              <Badge label={`Every ${r.reminder_days} days`} tone="success" />
            </View>
          ))}

          {reminders.slice(0, 5).map((rem) => (
            <View key={rem.id} style={{ borderTopColor: p.border }} className="flex-row items-center justify-between gap-2 border-t pt-2">
              <View className="min-w-0 flex-1 pr-1">
                <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>
                  {rem.customers?.full_name ?? "Customer"} · {rem.service_name}
                </Text>
                <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">Due {formatShortDate(rem.due_date)}</Text>
              </View>
              <Badge label={rem.status} tone={rem.status === "sent" ? "success" : "warning"} />
            </View>
          ))}
        </Card>
      </View>

      {/* Screen 25: WhatsApp Campaign Modal */}
      <ModalSheet visible={campModal} title="WhatsApp campaign" onClose={() => setCampModal(false)}>
        <View className="gap-3 pb-4">
          <Input label="Campaign name" required value={title} onChangeText={setTitle} placeholder="e.g. December offers" />
          <View className="flex-row gap-2">
            {(["promotional", "birthday", "festival"] as const).map((ct) => (
              <Pressable
                key={ct}
                onPress={() => setCampType(ct)}
                style={{ backgroundColor: campType === ct ? p.accent : p.surfaceAlt }}
                className="flex-1 rounded-lg py-2 active:opacity-80"
              >
                <Text style={{ color: campType === ct ? p.onAccent : p.ink }} className="text-center text-xs font-medium capitalize">
                  {ct}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input label="Message template" value={templateName} onChangeText={setTemplateName} placeholder="Approved WhatsApp template" />
          <Input label="Message body" required value={messageBody} onChangeText={setMessageBody} multiline />
          <Input label="Poster URL (optional)" value={posterUrl} onChangeText={setPosterUrl} placeholder="https://..." />

          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="text-xs font-medium">
              Target audience
            </Text>
            <View className="flex-row gap-2">
              {(["all", "category"] as const).map((sc) => (
                <Pressable
                  key={sc}
                  onPress={() => setScope(sc)}
                  style={{
                    backgroundColor: scope === sc ? p.accentSoft : p.surface,
                    borderColor: scope === sc ? p.accent : p.border,
                  }}
                  className="flex-1 rounded-lg border py-2 active:opacity-80"
                >
                  <Text style={{ color: scope === sc ? p.accentText : p.ink }} className="text-center text-xs font-medium">
                    {sc === "all" ? "All customers" : "By category"}
                  </Text>
                </Pressable>
              ))}
            </View>
            {scope === "category" && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-2">
                  {categories.map((cat) => (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCatId(cat.id)}
                      style={{
                        backgroundColor: catId === cat.id ? p.accentSoft : p.surface,
                        borderColor: catId === cat.id ? p.accent : p.border,
                      }}
                      className="rounded-lg border px-3 py-2 active:opacity-80"
                    >
                      <Text style={{ color: catId === cat.id ? p.accentText : p.ink }} className="text-xs font-medium">{cat.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            )}
          </View>

          <Button title="Save & send campaign" onPress={() => void launchCampaign()} loading={sending} />
        </View>
      </ModalSheet>

      <ModalSheet visible={ruleModal} title="Add recall reminder rule" onClose={() => setRuleModal(false)}>
        <View className="gap-3 pb-4">
          <Input label="Service keyword" required value={keyword} onChangeText={setKeyword} placeholder="e.g. Haircut, Facial, De-Tan" />
          <Input label="Remind after (days)" value={days} onChangeText={setDays} keyboardType="number-pad" />
          <Button title="Save recall rule" onPress={() => void saveRecallRule()} disabled={!keyword.trim()} />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
