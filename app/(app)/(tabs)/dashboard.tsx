import { useMemo, useState } from "react";
import { Href, router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useTheme } from "@/theme/useTheme";
import { seriesPalette, tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { StatCard } from "@/components/ui/StatCard";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon, IconName } from "@/components/ui/Icon";
import { VerticalBarChart } from "@/components/ui/VerticalBarChart";
import { SimpleBarChart } from "@/components/ui/SimpleBarChart";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

type DatePreset = "today" | "7d" | "month";

interface DashboardPayload {
  today_sales: number;
  month_sales: number;
  period_sales: number;
  today_bills: number;
  pending_dues: number;
  total_customers: number;
  present_today: number;
  total_staff: number;
  recent_bills: Array<{
    id: string;
    invoice_number: string;
    total_amount: number;
    paid_amount: number;
    due_amount: number;
    payment_status: string;
    created_at: string;
    customer_name: string;
  }>;
  popular_services: Array<{ item_name: string; count: number; revenue: number }>;
  daily_series: Array<{ day: string; sales: number; bills: number }>;
}

const EMPTY_DASHBOARD: DashboardPayload = {
  today_sales: 0,
  month_sales: 0,
  period_sales: 0,
  today_bills: 0,
  pending_dues: 0,
  total_customers: 0,
  present_today: 0,
  total_staff: 0,
  recent_bills: [],
  popular_services: [],
  daily_series: [],
};

function getDateRange(preset: DatePreset): { start: string; end: string } {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  if (preset === "today") return { start: end, end };
  if (preset === "7d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return { start: d.toISOString().slice(0, 10), end };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  return { start, end };
}

export default function DashboardScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const allowedFeatures = useAppStore((s) => s.allowedFeatures);
  const localServices = useLocalCatalogStore((s) => s.services);
  const localCustomers = useLocalCatalogStore((s) => s.customers);
  const localBills = useLocalCatalogStore((s) => s.bills);
  const p = useTheme();
  const [preset, setPreset] = useState<DatePreset>("today");

  const isLocal = !activeSalon;
  const { start, end } = getDateRange(preset);
  const currency = activeSalon?.currency ?? "INR";

  const { data, isLoading, isError, isRefetching, refetch } = useQuery({
    queryKey: ["dashboard", activeSalon?.id, start, end],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data: rpcData, error } = await supabase.rpc("get_salon_dashboard", {
        p_salon_id: activeSalon!.id,
        p_start_date: start,
        p_end_date: end,
      });
      if (error) throw error;
      return rpcData as DashboardPayload;
    },
  });

  const localDashboard = useMemo<DashboardPayload>(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayKey.slice(0, 7);
    let today_sales = 0;
    let month_sales = 0;
    let period_sales = 0;
    let today_bills = 0;
    let pending_dues = 0;

    const serviceStats = new Map<string, { item_name: string; count: number; revenue: number }>();
    const dayTotals = new Map<string, { sales: number; bills: number }>();

    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dayTotals.set(d.toISOString().slice(0, 10), { sales: 0, bills: 0 });
    }

    for (const bill of localBills) {
      const day = bill.created_at.slice(0, 10);
      const total = Number(bill.total_amount || 0);
      if (day === todayKey) {
        today_sales += total;
        today_bills += 1;
      }
      if (day.startsWith(monthPrefix)) month_sales += total;
      if (day >= start && day <= end) period_sales += total;
      pending_dues += Number(bill.due_amount || 0);

      const bucket = dayTotals.get(day);
      if (bucket) {
        bucket.sales += total;
        bucket.bills += 1;
      }

      for (const item of bill.items) {
        const existing = serviceStats.get(item.item_name) ?? {
          item_name: item.item_name,
          count: 0,
          revenue: 0,
        };
        existing.count += item.quantity;
        existing.revenue += item.quantity * item.unit_price;
        serviceStats.set(item.item_name, existing);
      }
    }

    return {
      today_sales,
      month_sales,
      period_sales,
      today_bills,
      pending_dues,
      total_customers: localCustomers.length,
      present_today: 0,
      total_staff: 0,
      recent_bills: localBills.slice(0, 6).map((b) => ({
        id: b.id,
        invoice_number: b.invoice_number,
        total_amount: b.total_amount,
        paid_amount: b.paid_amount,
        due_amount: b.due_amount,
        payment_status: b.payment_status,
        created_at: b.created_at,
        customer_name: b.customer_name,
      })),
      popular_services: Array.from(serviceStats.values()).sort((a, b) => b.revenue - a.revenue),
      daily_series: Array.from(dayTotals.entries()).map(([day, val]) => ({
        day,
        sales: val.sales,
        bills: val.bills,
      })),
    };
  }, [localBills, localCustomers.length, start, end]);

  const dashboard = isLocal ? localDashboard : (data ?? EMPTY_DASHBOARD);

  const cyclePreset = () => {
    setPreset((prev) => (prev === "today" ? "7d" : prev === "7d" ? "month" : "today"));
  };

  const presetLabel = preset === "today" ? "Today" : preset === "7d" ? "7 days" : "This month";

  const allQuickActions: Array<{
    label: string;
    icon: IconName;
    route: string;
    primary?: boolean;
    tintBg: string;
    tintFg: string;
    show: boolean;
  }> = [
    {
      label: "New bill",
      icon: "plus",
      route: "/(app)/(tabs)/billing",
      primary: true,
      tintBg: seriesPalette[0]!.soft,
      tintFg: seriesPalette[0]!.ink,
      show: !allowedFeatures || allowedFeatures.includes("billing"),
    },
    {
      label: "Customer",
      icon: "customers",
      route: "/(app)/(tabs)/customers",
      tintBg: seriesPalette[2]!.soft,
      tintFg: seriesPalette[2]!.ink,
      show: !allowedFeatures || allowedFeatures.includes("customers"),
    },
    {
      label: "Service",
      icon: "sparkles",
      route: "/(app)/services",
      tintBg: seriesPalette[4]!.soft,
      tintFg: seriesPalette[4]!.ink,
      show: !allowedFeatures || allowedFeatures.includes("services"),
    },
    {
      label: "Attendance",
      icon: "pin",
      route: "/(app)/(tabs)/staff",
      tintBg: seriesPalette[1]!.soft,
      tintFg: seriesPalette[1]!.ink,
      show: !allowedFeatures || allowedFeatures.includes("staff"),
    },
  ];
  const quickActions = allQuickActions.filter((a) => a.show);

  return (
    <ScreenShell
      title="Overview"
      subtitle={activeSalon?.name}
      rightSlot={
        <Pressable
          onPress={cyclePreset}
          style={{ backgroundColor: p.surface, borderColor: p.border }}
          className="h-9 flex-row items-center gap-1 rounded-lg border px-3 active:opacity-80"
        >
          <Text style={{ color: p.ink }} className="text-xs font-medium">
            {presetLabel}
          </Text>
          <Icon name="chevronDown" size={14} color={p.secondary} />
        </Pressable>
      }
    >
      {isLoading ? (
        <View className="gap-3">
          <View className="flex-row gap-3">
            <View className="flex-1"><SkeletonCard lines={1} /></View>
            <View className="flex-1"><SkeletonCard lines={1} /></View>
          </View>
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </View>
      ) : (
        <View className="gap-4">
          {isError && (
            <Pressable
              onPress={() => void refetch()}
              style={{ backgroundColor: p.surface, borderColor: p.border }}
              className="flex-row items-center justify-between rounded-xl border px-4 py-3 active:opacity-80"
            >
              <Text style={{ color: p.secondary }} className="flex-1 pr-3 text-xs">
                Live data unavailable right now
              </Text>
              <Text style={{ color: p.accentText }} className="text-xs font-medium">
                Retry
              </Text>
            </Pressable>
          )}

          {isLocal && localServices.length === 0 && (
            <Card className="gap-3 p-4">
              <View className="gap-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  Set up your services
                </Text>
                <Text style={{ color: p.secondary }} className="text-xs leading-5">
                  Add services manually or import a CSV or JSON file so billing and reports stay in sync
                </Text>
              </View>
              <View className="flex-row gap-2">
                <Button
                  title="Add service"
                  size="sm"
                  className="flex-1"
                  onPress={() => router.push("/(app)/services?open=add" as unknown as Href)}
                />
                <Button
                  title="Import file"
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onPress={() => router.push("/(app)/services?open=upload" as unknown as Href)}
                />
              </View>
            </Card>
          )}

          {/* 2x2 KPI Grid */}
          <View className="gap-3">
            <View className="flex-row gap-3">
              <StatCard
                label="Today's sales"
                value={formatCurrency(dashboard.today_sales, currency)}
                hint={`${dashboard.today_bills} bills`}
              />
              <StatCard
                label="Monthly sales"
                value={formatCurrency(dashboard.month_sales, currency)}
                hint={`${presetLabel}: ${formatCurrency(dashboard.period_sales, currency)}`}
              />
            </View>
            <View className="flex-row gap-3">
              <StatCard
                label="Customers"
                value={String(dashboard.total_customers)}
                hint="Total CRM records"
              />
              <StatCard
                label="Bills today"
                value={String(dashboard.today_bills)}
                hint={`${dashboard.present_today}/${dashboard.total_staff} staff in`}
              />
            </View>
            <StatCard
              label="Pending dues"
              value={formatCurrency(dashboard.pending_dues, currency)}
              tone={dashboard.pending_dues > 0 ? "warning" : "default"}
              rightPill={
                dashboard.pending_dues > 0
                  ? { label: "Due", tone: "warning" }
                  : { label: "Clear", tone: "success" }
              }
            />
          </View>

          {/* Sales Overview Vertical Bar Chart */}
          <Card className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Sales overview
              </Text>
              <Text style={{ color: p.muted }} className="text-xs">
                Last 7 days
              </Text>
            </View>
            <VerticalBarChart
              currency={currency}
              multiColor
              showShareBar
              data={(dashboard.daily_series ?? []).slice(-7).map((d) => ({
                label: d.day.slice(8),
                value: Number(d.sales || 0),
              }))}
            />
          </Card>

          {/* Quick Actions Row */}
          {quickActions.length > 0 && (
            <View className="gap-2">
              <Text style={{ color: p.ink }} className="px-1 text-sm font-medium">
                Quick actions
              </Text>
              <View className="flex-row gap-2">
                {quickActions.map((act) => (
                  <Pressable
                    key={act.label}
                    onPress={() => router.push(act.route as unknown as Href)}
                    style={{
                      backgroundColor: p.surface,
                      borderColor: act.primary ? p.accent : p.border,
                      borderWidth: 1,
                    }}
                    className="flex-1 items-center rounded-xl py-3 active:opacity-80"
                  >
                    <View
                      style={{ backgroundColor: act.tintBg }}
                      className="mb-2 h-8 w-8 items-center justify-center rounded-lg"
                    >
                      <Icon name={act.icon} size={16} color={act.tintFg} />
                    </View>
                    <Text
                      style={{ color: p.ink }}
                      className="px-1 text-xs font-medium"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {act.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Recent Transactions */}
          <Card className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Recent transactions
              </Text>
              <Pressable onPress={() => router.push("/(app)/bill-history" as Href)} className="active:opacity-70">
                <Text style={{ color: p.accentText }} className="text-xs font-medium">
                  {isRefetching ? "Updating…" : "See all"}
                </Text>
              </Pressable>
            </View>

            {dashboard.recent_bills.length === 0 ? (
              <Text style={{ color: p.muted }} className="py-2 text-xs">
                No transactions yet
              </Text>
            ) : (
              <View className="gap-3">
                {dashboard.recent_bills.slice(0, 6).map((bill) => (
                  <Pressable
                    key={bill.id}
                    onPress={() => router.push(`/(app)/invoice/${bill.id}` as unknown as Href)}
                    style={{ borderBottomColor: p.border }}
                    className="flex-row items-center justify-between border-b pb-3 last:border-b-0 last:pb-0 active:opacity-75"
                  >
                    <View className="flex-1 pr-3">
                      <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                        {bill.customer_name}
                      </Text>
                      <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                        {bill.invoice_number} · {formatShortDate(bill.created_at)}
                      </Text>
                    </View>
                    <View className="items-end gap-1">
                      <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                        {formatCurrency(bill.total_amount, currency)}
                      </Text>
                      <Badge
                        label={bill.payment_status}
                        tone={
                          bill.payment_status === "paid"
                            ? "success"
                            : bill.payment_status === "due"
                              ? "danger"
                              : "warning"
                        }
                      />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </Card>

          {/* Popular Services */}
          {dashboard.popular_services.length > 0 && (
            <Card className="gap-3">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Popular services
              </Text>
              <SimpleBarChart
                currency={currency}
                multiColor
                data={dashboard.popular_services.slice(0, 5).map((svc) => ({
                  label: svc.item_name,
                  sublabel: `${svc.count}×`,
                  value: Number(svc.revenue || 0),
                }))}
              />
            </Card>
          )}
        </View>
      )}
    </ScreenShell>
  );
}
