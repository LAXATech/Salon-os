import { useMemo, useState } from "react";
import { Href, router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useTheme } from "@/theme/useTheme";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { StatCard } from "@/components/ui/StatCard";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Icon, IconName } from "@/components/ui/Icon";
import { VerticalBarChart } from "@/components/ui/VerticalBarChart";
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

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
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

  const allQuickActions: Array<{ label: string; icon: IconName; route: string; primary?: boolean; show: boolean }> = [
    {
      label: "New bill",
      icon: "plus",
      route: "/(app)/(tabs)/billing",
      primary: true,
      show: !allowedFeatures || allowedFeatures.includes("billing"),
    },
    {
      label: "Customer",
      icon: "customers",
      route: "/(app)/(tabs)/customers",
      show: !allowedFeatures || allowedFeatures.includes("customers"),
    },
    {
      label: "Service",
      icon: "sparkles",
      route: "/(app)/services",
      show: !allowedFeatures || allowedFeatures.includes("services"),
    },
    {
      label: "Attendance",
      icon: "pin",
      route: "/(app)/(tabs)/staff",
      show: !allowedFeatures || allowedFeatures.includes("staff"),
    },
  ];
  const quickActions = allQuickActions.filter((a) => a.show);

  return (
    <ScreenShell
      title={getGreetingPrefix()}
      subtitle={activeSalon?.name}
      rightSlot={
        <Pressable
          onPress={cyclePreset}
          style={{ backgroundColor: p.surface, borderColor: p.border }}
          className="h-9 flex-row items-center gap-1 rounded-full border px-3"
        >
          <Text style={{ color: p.accent }} className="text-xs font-semibold">
            {presetLabel}
          </Text>
          <Icon name="chevronDown" size={12} color={p.accent} />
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
              className="flex-row items-center justify-between rounded-xl border px-3.5 py-2.5"
            >
              <Text style={{ color: p.muted }} className="flex-1 pr-3 text-xs font-medium">
                Live data unavailable right now.
              </Text>
              <Text style={{ color: p.accent }} className="text-xs font-semibold">
                Retry
              </Text>
            </Pressable>
          )}

          {isLocal && localServices.length === 0 && (
            <Card className="gap-3 p-4">
              <View className="gap-1">
                <Text style={{ color: p.ink }} className="text-sm font-bold">
                  Set up your services
                </Text>
                <Text style={{ color: p.muted }} className="text-xs leading-4">
                  Add services manually or upload a CSV / JSON file from your earlier list. Billing and reports use these services automatically.
                </Text>
              </View>
              <View className="flex-row gap-2.5">
                <Button
                  title="Add service"
                  size="sm"
                  className="flex-1"
                  onPress={() => router.push("/(app)/services?open=add" as unknown as Href)}
                />
                <Button
                  title="Upload file"
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onPress={() => router.push("/(app)/services?open=upload" as unknown as Href)}
                />
              </View>
            </Card>
          )}

          {/* 2x2 KPI Grid */}
          <View className="gap-2.5">
            <View className="flex-row gap-2.5">
              <StatCard
                label="Today's sales"
                value={formatCurrency(dashboard.today_sales, currency)}
                hint={`${dashboard.today_bills} bills today`}
              />
              <StatCard
                label="Monthly sales"
                value={formatCurrency(dashboard.month_sales, currency)}
                hint={`Selected: ${formatCurrency(dashboard.period_sales, currency)}`}
              />
            </View>
            <View className="flex-row gap-2.5">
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

          {/* Quick Actions Row */}
          {quickActions.length > 0 && (
            <View className="gap-2">
              <Text style={{ color: p.ink }} className="px-0.5 text-sm font-bold">
                Quick actions
              </Text>
              <View className="flex-row gap-2.5">
                {quickActions.map((act) => (
                  <Pressable
                    key={act.label}
                    onPress={() => router.push(act.route as unknown as Href)}
                    style={{
                      backgroundColor: p.surface,
                      borderColor: act.primary ? p.accent : p.border,
                      borderWidth: 1,
                    }}
                    className="flex-1 items-center rounded-2xl py-3 active:opacity-80"
                  >
                    <View
                      style={{ backgroundColor: act.primary ? p.accentSoft : p.surfaceAlt }}
                      className="mb-1.5 h-8 w-8 items-center justify-center rounded-xl"
                    >
                      <Icon name={act.icon} size={15} color={act.primary ? p.accent : p.ink} />
                    </View>
                    <Text
                      style={{ color: p.ink }}
                      className="px-1 text-[11px] font-semibold"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >
                      {act.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Sales Overview Vertical Bar Chart */}
          <Card className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text style={{ color: p.ink }} className="text-sm font-bold">
                Sales overview
              </Text>
              <Text style={{ color: p.accent }} className="text-xs font-semibold">
                7 days
              </Text>
            </View>
            <VerticalBarChart
              currency={currency}
              data={(dashboard.daily_series ?? []).slice(-7).map((d) => ({
                label: d.day.slice(8),
                value: Number(d.sales || 0),
              }))}
            />
          </Card>

          {/* Recent Transactions */}
          <Card className="gap-3">
            <View className="flex-row items-center justify-between">
              <Text style={{ color: p.ink }} className="text-sm font-bold">
                Recent transactions
              </Text>
              <Pressable onPress={() => router.push("/(app)/bill-history" as Href)}>
                <Text style={{ color: p.accent }} className="text-xs font-semibold">
                  {isRefetching ? "Updating..." : "See all"}
                </Text>
              </Pressable>
            </View>

            {dashboard.recent_bills.length === 0 ? (
              <Text style={{ color: p.muted }} className="py-2 text-xs">
                No transactions yet. Create your first bill to see live sales.
              </Text>
            ) : (
              <View className="gap-2.5">
                {dashboard.recent_bills.slice(0, 6).map((bill) => (
                  <Pressable
                    key={bill.id}
                    onPress={() => router.push(`/(app)/invoice/${bill.id}` as unknown as Href)}
                    style={{ borderBottomColor: p.border }}
                    className="flex-row items-center justify-between border-b pb-2.5 last:border-b-0 last:pb-0"
                  >
                    <View className="flex-1 pr-2">
                      <Text style={{ color: p.ink }} className="text-sm font-semibold" numberOfLines={1}>
                        {bill.customer_name}
                      </Text>
                      <Text style={{ color: p.muted }} className="mt-0.5 text-[11px]">
                        {bill.invoice_number} · {formatShortDate(bill.created_at)}
                      </Text>
                    </View>
                    <View className="items-end gap-1">
                      <Text style={{ color: p.ink }} className="text-sm font-bold">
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
            <Card className="gap-2.5">
              <Text style={{ color: p.ink }} className="text-sm font-bold">
                Popular services
              </Text>
              {dashboard.popular_services.slice(0, 5).map((svc) => (
                <View key={svc.item_name} className="flex-row items-center justify-between">
                  <View className="flex-1 pr-2">
                    <Text style={{ color: p.ink }} className="text-xs font-semibold">
                      {svc.item_name}
                    </Text>
                    <Text style={{ color: p.muted }} className="text-[11px]">
                      {svc.count} bookings
                    </Text>
                  </View>
                  <Text style={{ color: p.ink }} className="text-xs font-bold">
                    {formatCurrency(svc.revenue, currency)}
                  </Text>
                </View>
              ))}
            </Card>
          )}
        </View>
      )}
    </ScreenShell>
  );
}
