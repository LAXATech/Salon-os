import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { DaybookEntry, StaffPayout } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { StatCard } from "@/components/ui/StatCard";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { Badge } from "@/components/ui/Badge";
import { LiquidTabs } from "@/components/ui/LiquidTabs";

export default function DaybookScreen() {
  const { activeSalon, showToast } = useAppStore();
  const p = useTheme();
  const qc = useQueryClient();
  const currency = activeSalon?.currency ?? "INR";

  const [tab, setTab] = useState<"history" | "payouts">("history");
  const [payoutModal, setPayoutModal] = useState(false);
  const [staffName, setStaffName] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "upi" | "card" | "bank">("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: daybook = [], isLoading: loadingDaybook } = useQuery({
    queryKey: ["daily_daybook", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_daily_daybook", {
        p_salon_id: activeSalon!.id,
        p_days: 30,
      });
      if (error) throw error;
      return (data ?? []) as DaybookEntry[];
    },
  });

  const { data: payouts = [], isLoading: loadingPayouts } = useQuery({
    queryKey: ["staff_payouts", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_payouts")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("payout_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []) as StaffPayout[];
    },
  });

  const totalCollected = daybook.reduce((acc, d) => acc + Number(d.total_collected || 0), 0);
  const totalPayouts = daybook.reduce((acc, d) => acc + Number(d.payout_total || 0), 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayEntry = daybook.find((d) => d.day === todayStr);

  async function savePayout() {
    if (!activeSalon) return;
    const numeric = Number(amount);
    if (!staffName.trim() || !Number.isFinite(numeric) || numeric <= 0) {
      showToast("error", "Enter staff name and valid payout amount");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("staff_payouts").insert({
      salon_id: activeSalon.id,
      staff_name: staffName.trim(),
      payout_date: todayStr,
      amount: numeric,
      method,
      notes: notes.trim(),
    });
    setSaving(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setStaffName("");
    setAmount("");
    setNotes("");
    setPayoutModal(false);
    showToast("success", "Daily payout recorded");
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["staff_payouts", activeSalon.id] }),
      qc.invalidateQueries({ queryKey: ["daily_daybook", activeSalon.id] }),
    ]);
  }

  return (
    <ScreenShell
      title="Daybook & payouts"
      subtitle={activeSalon?.name ?? "Daily history"}
      showBack
      rightSlot={
        <Button title="+ Payout" variant="outline" size="sm" onPress={() => setPayoutModal(true)} />
      }
    >
      <View className="gap-4">
        <View className="flex-row gap-3">
          <StatCard
            label="Collections (in)"
            value={formatCurrency(todayEntry?.total_collected ?? 0, currency)}
            hint={`Today · ${todayEntry?.bill_count ?? 0} bills`}
            icon="chart"
            tone="success"
          />
          <StatCard
            label="Staff payouts (out)"
            value={formatCurrency(todayEntry?.payout_total ?? 0, currency)}
            hint={`Net ${formatCurrency(todayEntry?.net_cash_flow ?? 0, currency)}`}
            icon="billing"
            tone="warning"
          />
        </View>

        <LiquidTabs
          value={tab}
          onChange={(next) => setTab(next)}
          options={[
            { id: "history", label: "Daily history" },
            { id: "payouts", label: "Staff payouts (out)" },
          ]}
        />

        {tab === "history" ? (
          loadingDaybook ? (
            <SkeletonCard lines={4} />
          ) : daybook.length === 0 ? (
            <Card>
              <Text style={{ color: p.muted }} className="text-xs">
                No daily collection history yet. Complete a bill to see it here.
              </Text>
            </Card>
          ) : (
            <View className="gap-3">
              <Card className="flex-row items-center justify-between gap-2 p-3.5">
                <View className="min-w-0 flex-1 items-center">
                  <Text style={{ color: p.muted }} className="text-[11px]">30d Collected</Text>
                  <Text style={[tabularStyle, { color: p.ink, fontWeight: "600" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrency(totalCollected, currency)}
                  </Text>
                </View>
                <View style={{ backgroundColor: p.border, width: 1, height: 28 }} />
                <View className="min-w-0 flex-1 items-center">
                  <Text style={{ color: p.muted }} className="text-[11px]">30d Payouts</Text>
                  <Text style={[tabularStyle, { color: p.warning, fontWeight: "600" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrency(totalPayouts, currency)}
                  </Text>
                </View>
                <View style={{ backgroundColor: p.border, width: 1, height: 28 }} />
                <View className="min-w-0 flex-1 items-center">
                  <Text style={{ color: p.muted }} className="text-[11px]">Net flow</Text>
                  <Text style={[tabularStyle, { color: p.success, fontWeight: "600" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                    {formatCurrency(totalCollected - totalPayouts, currency)}
                  </Text>
                </View>
              </Card>
              {daybook.map((row) => (
                <Card key={row.day} className="gap-2.5 p-4">
                  <View className="flex-row items-center justify-between">
                    <Text style={{ color: p.ink, fontWeight: "600" }} className="text-sm">
                      {formatShortDate(row.day)}
                    </Text>
                    <Badge label={`${row.bill_count} bills`} tone="accent" />
                  </View>
                  <View className="flex-row gap-2">
                    <View style={{ backgroundColor: p.surfaceAlt }} className="min-w-0 flex-1 rounded-xl px-2.5 py-2">
                      <Text style={{ color: p.muted }} className="text-[11px]">Cash</Text>
                      <Text style={[tabularStyle, { color: p.ink, fontWeight: "500" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                        {formatCurrency(row.cash_collected, currency)}
                      </Text>
                    </View>
                    <View style={{ backgroundColor: p.surfaceAlt }} className="min-w-0 flex-1 rounded-xl px-2.5 py-2">
                      <Text style={{ color: p.muted }} className="text-[11px]">UPI</Text>
                      <Text style={[tabularStyle, { color: p.ink, fontWeight: "500" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                        {formatCurrency(row.upi_collected, currency)}
                      </Text>
                    </View>
                    <View style={{ backgroundColor: p.surfaceAlt }} className="min-w-0 flex-1 rounded-xl px-2.5 py-2">
                      <Text style={{ color: p.muted }} className="text-[11px]">Card</Text>
                      <Text style={[tabularStyle, { color: p.ink, fontWeight: "500" }]} className="mt-0.5 text-xs" numberOfLines={1} adjustsFontSizeToFit>
                        {formatCurrency(row.card_collected, currency)}
                      </Text>
                    </View>
                  </View>
                  <View
                    style={{ borderTopColor: p.border }}
                    className="flex-row items-center justify-between border-t pt-2.5"
                  >
                    <Text style={[tabularStyle, { color: p.warning, fontWeight: "500" }]} className="text-xs">
                      Payouts: -{formatCurrency(row.payout_total, currency)}
                    </Text>
                    <Text style={[tabularStyle, { color: p.success, fontWeight: "600" }]} className="text-xs">
                      Net: {formatCurrency(row.net_cash_flow, currency)}
                    </Text>
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : loadingPayouts ? (
          <SkeletonCard lines={4} />
        ) : payouts.length === 0 ? (
          <Card>
            <Text style={{ color: p.muted }} className="text-xs">
              No staff payouts recorded yet. Tap "+ Payout" to log wages or commissions.
            </Text>
          </Card>
        ) : (
          <View className="gap-2">
            {payouts.map((row) => (
              <Card key={row.id} className="flex-row items-center justify-between p-3">
                <View className="flex-1 pr-2">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    {row.staff_name}
                  </Text>
                  <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                    {formatShortDate(row.payout_date)} · {row.method.toUpperCase()}
                    {row.notes ? ` · ${row.notes}` : ""}
                  </Text>
                </View>
                <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                  {formatCurrency(row.amount, currency)}
                </Text>
              </Card>
            ))}
          </View>
        )}
      </View>

      <ModalSheet
        visible={payoutModal}
        title="Record daily staff payout"
        onClose={() => setPayoutModal(false)}
      >
        <View className="gap-3 pb-4">
          <Input
            label="Staff name"
            required
            placeholder="e.g. Kumar"
            value={staffName}
            onChangeText={setStaffName}
          />
          <Input
            label="Amount"
            required
            keyboardType="decimal-pad"
            placeholder="0"
            value={amount}
            onChangeText={setAmount}
          />
          <View className="flex-row gap-2">
            {(["cash", "upi", "card", "bank"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMethod(m)}
                style={{
                  backgroundColor: method === m ? p.accent : p.surfaceAlt,
                }}
                className="flex-1 rounded-lg py-2"
              >
                <Text
                  style={{ color: method === m ? p.onAccent : p.ink }}
                  className="text-center text-xs font-medium uppercase"
                >
                  {m}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input
            label="Notes"
            placeholder="Daily wage, advance, commission..."
            value={notes}
            onChangeText={setNotes}
          />
          <Button
            title="Save payout"
            onPress={() => void savePayout()}
            loading={saving}
          />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
