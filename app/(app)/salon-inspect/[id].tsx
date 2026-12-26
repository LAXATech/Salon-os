import { useMemo, useState } from "react";
import { Href, router, useLocalSearchParams } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { DaybookEntry, Salon, StaffPayout } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { SimpleBarChart } from "@/components/ui/SimpleBarChart";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

interface InspectCustomer {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  total_visits: number;
  total_spent: number;
  last_visit_at: string | null;
}

interface InspectBill {
  id: string;
  customer_id: string | null;
  invoice_number: string;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  payment_status: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  items_summary: string;
}

interface InspectionPayload {
  salon: Salon;
  owner?: {
    user_id: string;
    full_name: string;
    email: string;
    phone: string;
  } | null;
  customer_count: number;
  bill_count: number;
  total_revenue: number;
  total_payouts: number;
  customers: InspectCustomer[];
  services: Array<{ item_name: string; count: number; revenue: number }>;
  recent_bills: InspectBill[];
  staff_logins: Array<{
    id: string;
    display_name: string;
    login_id: string;
    allowed_features: string[];
    is_active: boolean;
  }>;
  daybook?: DaybookEntry[];
  payouts?: StaffPayout[];
}

export default function SalonInspectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const setActiveSalon = useAppStore((s) => s.setActiveSalon);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();

  const [tab, setTab] = useState<"customers" | "services" | "history" | "daybook" | "staff">("customers");
  const [search, setSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<InspectCustomer | null>(null);
  const [resetTarget, setResetTarget] = useState<
    | { kind: "owner"; label: string }
    | { kind: "staff"; credentialId: string; label: string }
    | null
  >(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["salon_inspection", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data: res, error: rpcErr } = await supabase.rpc("get_salon_inspection", {
        p_salon_id: id!,
      });
      if (rpcErr) throw rpcErr;
      return res as InspectionPayload;
    },
  });

  const currency = data?.salon?.currency ?? "INR";

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = data?.customers ?? [];
    if (!q) return list;
    return list.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [data?.customers, search]);

  const customerBills = useMemo(() => {
    if (!selectedCustomer || !data?.recent_bills) return [];
    return data.recent_bills.filter((b) => b.customer_id === selectedCustomer.id);
  }, [data?.recent_bills, selectedCustomer]);

  async function handleResetPassword() {
    if (!data?.salon || !resetTarget) return;
    const minLen = resetTarget.kind === "owner" ? 8 : 6;
    if (resetPassword.length < minLen) {
      showToast("error", `New password must be at least ${minLen} characters`);
      return;
    }
    setResetBusy(true);
    try {
      const body =
        resetTarget.kind === "owner"
          ? {
              action: "reset_owner_password",
              salon_id: data.salon.id,
              password: resetPassword,
            }
          : {
              action: "reset_password",
              salon_id: data.salon.id,
              credential_id: resetTarget.credentialId,
              password: resetPassword,
            };
      const { data: res, error: fnErr } = await supabase.functions.invoke("staff-credentials", { body });
      if (fnErr) throw fnErr;
      const payload = res as { error?: string } | null;
      if (payload?.error) throw new Error(payload.error);
      setResetTarget(null);
      setResetPassword("");
      showToast("success", `Password reset for ${resetTarget.label}`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Could not reset password");
    } finally {
      setResetBusy(false);
    }
  }

  function openFrontView() {
    if (!data?.salon) return;
    setActiveSalon(data.salon, "salon_owner", {
      allowedFeatures: null,
      accessMode: "inspect",
      inspectReadOnly: true,
    });
    router.replace("/(app)/(tabs)/dashboard" as unknown as Href);
  }

  return (
    <ScreenShell
      title={data?.salon?.name ?? "Salon back view"}
      subtitle="VN Company inspection · Customers, services & history"
      showBack
      rightSlot={
        data?.salon ? (
          <Button title="Front view" variant="outline" size="sm" onPress={openFrontView} />
        ) : undefined
      }
    >
      {isLoading ? (
        <View className="gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      ) : error || !data ? (
        <Card className="gap-2">
          <Text style={{ color: p.danger }} className="text-sm font-medium">
            Could not load salon inspection
          </Text>
          <Text style={{ color: p.muted }} className="text-xs">
            {error instanceof Error ? error.message : "Make sure migration 202612250002 is applied"}
          </Text>
        </Card>
      ) : (
        <View className="gap-4">
          <View className="flex-row gap-3">
            <StatCard label="Customers" value={String(data.customer_count)} tone="accent" />
            <StatCard label="Total bills" value={String(data.bill_count)} />
          </View>
          <View className="flex-row gap-3">
            <StatCard label="Revenue" value={formatCurrency(data.total_revenue, currency)} tone="success" />
            <StatCard label="Payouts" value={formatCurrency(data.total_payouts, currency)} />
          </View>

          <View className="flex-row gap-1.5">
            {(
              [
                { id: "customers", label: "Clients" },
                { id: "services", label: "Services" },
                { id: "history", label: "Bills" },
                { id: "daybook", label: "Daybook" },
                { id: "staff", label: "Access" },
              ] as const
            ).map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={{
                  backgroundColor: tab === item.id ? p.accent : p.surface,
                  borderColor: tab === item.id ? p.accent : p.border,
                }}
                className="flex-1 items-center rounded-lg border py-2 active:opacity-80"
              >
                <Text
                  style={{ color: tab === item.id ? p.onAccent : p.ink }}
                  className="text-xs font-medium"
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {tab === "customers" && (
            <View className="gap-3">
              <Input
                value={search}
                onChangeText={setSearch}
                placeholder="Search customer name or phone"
                leftIcon="search"
              />
              {filteredCustomers.length === 0 ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No customers recorded yet
                  </Text>
                </Card>
              ) : (
                <View className="gap-2">
                  {filteredCustomers.map((c) => (
                    <Pressable key={c.id} onPress={() => setSelectedCustomer(c)} className="active:opacity-80">
                      <Card className="flex-row items-center justify-between gap-2 p-3">
                        <View className="min-w-0 flex-1 flex-row items-center gap-3">
                          <AvatarBadge name={c.full_name} size="sm" tone="auto" />
                          <View className="min-w-0 flex-1">
                            <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                              {c.full_name}
                            </Text>
                            <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                              {c.phone} · {c.total_visits} visits
                            </Text>
                          </View>
                        </View>
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                          {formatCurrency(c.total_spent, currency)}
                        </Text>
                      </Card>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === "services" && (
            <Card className="gap-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Services taken at {data.salon.name}
              </Text>
              <SimpleBarChart
                currency={currency}
                multiColor
                data={data.services.map((s) => ({
                  label: s.item_name,
                  sublabel: `${s.count}×`,
                  value: Number(s.revenue),
                }))}
              />
            </Card>
          )}

          {tab === "history" && (
            <View className="gap-2">
              {data.recent_bills.length === 0 ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No completed bills yet
                  </Text>
                </Card>
              ) : (
                data.recent_bills.map((b) => (
                  <Card key={b.id} className="gap-1 p-3">
                    <View className="flex-row items-center justify-between gap-2">
                      <Text style={[tabularStyle, { color: p.ink }]} className="min-w-0 flex-1 text-sm font-medium" numberOfLines={1}>
                        {b.invoice_number} · {b.customer_name}
                      </Text>
                      <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                        {formatCurrency(b.total_amount, currency)}
                      </Text>
                    </View>
                    {!!b.items_summary && (
                      <Text style={{ color: p.secondary }} className="text-xs" numberOfLines={2}>
                        {b.items_summary}
                      </Text>
                    )}
                    <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                      {formatShortDate(b.created_at)} · {b.payment_status}
                    </Text>
                  </Card>
                ))
              )}
            </View>
          )}

          {tab === "daybook" && (
            <View className="gap-3">
              {(!data.daybook || data.daybook.length === 0) ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No daily collections or payouts recorded in the last 30 days
                  </Text>
                </Card>
              ) : (
                data.daybook.map((row) => (
                  <Card key={row.day} className="gap-2 p-3">
                    <View className="flex-row items-center justify-between">
                      <Text style={{ color: p.ink }} className="text-sm font-medium">
                        {formatShortDate(row.day)}
                      </Text>
                      <Badge label={`${row.bill_count} bills`} tone="neutral" />
                    </View>
                    <View className="flex-row flex-wrap gap-x-4 gap-y-1">
                      <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                        Cash: {formatCurrency(row.cash_collected, currency)}
                      </Text>
                      <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                        UPI: {formatCurrency(row.upi_collected, currency)}
                      </Text>
                      <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                        Card: {formatCurrency(row.card_collected, currency)}
                      </Text>
                    </View>
                    <View
                      style={{ borderTopColor: p.border }}
                      className="flex-row items-center justify-between border-t pt-2"
                    >
                      <Text style={[tabularStyle, { color: p.danger }]} className="text-xs">
                        Staff payouts: -{formatCurrency(row.payout_total, currency)}
                      </Text>
                      <Text style={[tabularStyle, { color: p.success }]} className="text-xs font-medium">
                        Net cash flow: {formatCurrency(row.net_cash_flow, currency)}
                      </Text>
                    </View>
                  </Card>
                ))
              )}

              {data.payouts && data.payouts.length > 0 && (
                <Card className="gap-2">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    Recent staff payouts
                  </Text>
                  {data.payouts.slice(0, 15).map((po) => (
                    <View
                      key={po.id}
                      style={{ borderBottomColor: p.border }}
                      className="flex-row items-center justify-between border-b pb-2 last:border-b-0 last:pb-0"
                    >
                      <View className="min-w-0 flex-1 pr-2">
                        <Text style={{ color: p.ink }} className="text-xs font-medium">
                          {po.staff_name}
                        </Text>
                        <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                          {formatShortDate(po.payout_date)} · {po.method.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                        {formatCurrency(po.amount, currency)}
                      </Text>
                    </View>
                  ))}
                </Card>
              )}
            </View>
          )}

          {tab === "staff" && (
            <View className="gap-2">
              {data.owner && (
                <Card className="gap-2 p-3">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="min-w-0 flex-1">
                      <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                        {data.owner.full_name || "Salon Owner"}
                      </Text>
                      <Text style={{ color: p.muted }} className="text-xs" numberOfLines={1}>
                        {data.owner.email}
                      </Text>
                    </View>
                    <Badge label="Owner" tone="accent" />
                  </View>
                  <Button
                    title="Reset owner password"
                    size="sm"
                    variant="outline"
                    onPress={() => {
                      setResetPassword("");
                      setResetTarget({
                        kind: "owner",
                        label: data.owner?.full_name || data.salon.name,
                      });
                    }}
                  />
                </Card>
              )}

              {data.staff_logins.length === 0 ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No staff logins created for this salon yet
                  </Text>
                </Card>
              ) : (
                data.staff_logins.map((st) => (
                  <Card key={st.id} className="gap-2 p-3">
                    <View className="flex-row items-center justify-between">
                      <View>
                        <Text style={{ color: p.ink }} className="text-sm font-medium">
                          {st.display_name}
                        </Text>
                        <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                          User ID: {st.login_id}
                        </Text>
                      </View>
                      <Badge label={st.is_active ? "Active" : "Disabled"} tone={st.is_active ? "success" : "danger"} />
                    </View>
                    <View className="flex-row flex-wrap gap-2">
                      {st.allowed_features.map((f) => (
                        <Badge key={f} label={f} tone="neutral" />
                      ))}
                    </View>
                    <Button
                      title="Reset password"
                      size="sm"
                      variant="outline"
                      onPress={() => {
                        setResetPassword("");
                        setResetTarget({
                          kind: "staff",
                          credentialId: st.id,
                          label: st.display_name,
                        });
                      }}
                    />
                  </Card>
                ))
              )}
            </View>
          )}
        </View>
      )}

      <ModalSheet
        visible={Boolean(selectedCustomer)}
        title={selectedCustomer?.full_name ?? "Customer history"}
        onClose={() => setSelectedCustomer(null)}
      >
        {selectedCustomer && (
          <View className="gap-3 pb-4">
            <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
              {selectedCustomer.phone} · {selectedCustomer.total_visits} visits · Total{" "}
              {formatCurrency(selectedCustomer.total_spent, currency)}
            </Text>
            {customerBills.length === 0 ? (
              <Text style={{ color: p.muted }} className="text-xs">
                No recent bills found for this customer
              </Text>
            ) : (
              customerBills.map((b) => (
                <Card key={b.id} className="gap-1 p-3">
                  <View className="flex-row items-center justify-between">
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                      {b.invoice_number} · {formatShortDate(b.created_at)}
                    </Text>
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
                      {formatCurrency(b.total_amount, currency)}
                    </Text>
                  </View>
                  {!!b.items_summary && (
                    <Text style={{ color: p.secondary }} className="text-xs">
                      {b.items_summary}
                    </Text>
                  )}
                </Card>
              ))
            )}
          </View>
        )}
      </ModalSheet>
      <ModalSheet
        visible={Boolean(resetTarget)}
        title={`Reset password · ${resetTarget?.label ?? ""}`}
        onClose={() => setResetTarget(null)}
      >
        <View className="gap-3 pb-4">
          <Input
            label={`New password (${resetTarget?.kind === "owner" ? "8+" : "6+"} characters)`}
            required
            secureTextEntry
            value={resetPassword}
            onChangeText={setResetPassword}
            placeholder="Enter new password"
          />
          <Button
            title="Update password"
            loading={resetBusy}
            disabled={resetPassword.length < (resetTarget?.kind === "owner" ? 8 : 6)}
            onPress={() => void handleResetPassword()}
          />
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
