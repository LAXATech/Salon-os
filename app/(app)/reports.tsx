import { useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { paymentMethodColors, pickSeriesColor, tabularStyle } from "@/theme/tokens";
import { formatCurrency, getIstDateKey, getIstMonthStartKey, getIstYearStartKey } from "@/lib/math";
import { csvCell, escapeHtml } from "@/lib/sanitize";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { VerticalBarChart } from "@/components/ui/VerticalBarChart";
import { SimpleBarChart } from "@/components/ui/SimpleBarChart";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

interface SalesReportPayload {
  summary: {
    gross_sales: number;
    discounts: number;
    taxes: number;
    net_billed: number;
    collected: number;
    outstanding_dues: number;
    refunds: number;
    bill_count: number;
  };
  by_payment: Array<{ method: string; total: number; count: number }>;
  by_service: Array<{ item_name: string; quantity: number; revenue: number }>;
  by_staff: Array<{ staff_name: string; revenue: number; items: number }>;
  by_customer: Array<{ customer_name: string; bills: number; net_spent: number }>;
}

const TABS = ["overview", "staff", "services", "payments", "customers"] as const;

export default function ReportsScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();
  const currency = activeSalon?.currency ?? "INR";

  const [range, setRange] = useState<"today" | "month" | "year">("month");
  const [tab, setTab] = useState<(typeof TABS)[number]>("overview");

  const now = new Date();
  const endDate = getIstDateKey(now);
  const startDate =
    range === "today"
      ? endDate
      : range === "month"
        ? getIstMonthStartKey(now)
        : getIstYearStartKey(now);

  const { data, isLoading } = useQuery({
    queryKey: ["sales_report", activeSalon?.id, startDate, endDate],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data: rpcData, error } = await supabase.rpc("get_sales_report", {
        p_salon_id: activeSalon!.id,
        p_start_date: startDate,
        p_end_date: endDate,
      });
      if (error) throw error;
      return rpcData as SalesReportPayload;
    },
  });

  async function exportCsv() {
    if (!data || !activeSalon) return;
    const rows = [
      ["Metric", "Amount"],
      ["Gross Sales", String(data.summary.gross_sales)],
      ["Discounts", String(data.summary.discounts)],
      ["Taxes", String(data.summary.taxes)],
      ["Net Billed", String(data.summary.net_billed)],
      ["Collected", String(data.summary.collected)],
      ["Outstanding Dues", String(data.summary.outstanding_dues)],
      ["Refunds", String(data.summary.refunds)],
      [],
      ["Service", "Quantity", "Revenue"],
      ...data.by_service.map((s) => [s.item_name, String(s.quantity), String(s.revenue)]),
      [],
      ["Payment Method", "Count", "Total"],
      ...data.by_payment.map((pm) => [pm.method, String(pm.count), String(pm.total)]),
    ];
    const csv = rows.map((r) => r.map((v) => csvCell(v)).join(",")).join("\n");

    if (Platform.OS === "web") {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeSalon.name}-report-${startDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    try {
      const { File, Paths } = await import("expo-file-system");
      const Sharing = await import("expo-sharing");
      const file = new File(Paths.cache, `salon-report-${startDate}.csv`);
      file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv" });
      } else {
        showToast("success", `CSV saved to ${file.uri}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "CSV export failed");
    }
  }

  async function exportPdf() {
    if (!data || !activeSalon) return;
    const html = `<html><body style="font-family:sans-serif;padding:24px;">
      <h1>${escapeHtml(activeSalon.name)} — Sales Report</h1>
      <p>Period: ${escapeHtml(startDate)} to ${escapeHtml(endDate)}</p>
      <h2>Summary</h2>
      <ul>
        <li>Gross Sales: ${escapeHtml(formatCurrency(data.summary.gross_sales, currency))}</li>
        <li>Collected: ${escapeHtml(formatCurrency(data.summary.collected, currency))}</li>
        <li>Outstanding Dues: ${escapeHtml(formatCurrency(data.summary.outstanding_dues, currency))}</li>
        <li>Discounts: ${escapeHtml(formatCurrency(data.summary.discounts, currency))}</li>
        <li>Refunds: ${escapeHtml(formatCurrency(data.summary.refunds, currency))}</li>
      </ul>
      <h2>Top Services</h2>
      <table border="1" cellspacing="0" cellpadding="6" width="100%">
        <tr><th>Service</th><th>Qty</th><th>Revenue</th></tr>
        ${data.by_service.map((s) => `<tr><td>${escapeHtml(s.item_name)}</td><td>${escapeHtml(String(s.quantity))}</td><td>${escapeHtml(formatCurrency(s.revenue, currency))}</td></tr>`).join("")}
      </table>
    </body></html>`;

    if (Platform.OS === "web") {
      const win = window.open("", "_blank");
      if (win) {
        win.opener = null;
        win.document.write(html);
        win.document.close();
        win.print();
      }
      return;
    }

    try {
      const Print = await import("expo-print");
      const Sharing = await import("expo-sharing");
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf" });
      } else {
        showToast("success", `PDF saved to ${uri}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "PDF export failed");
    }
  }

  return (
    <ScreenShell title="Reports & exports" subtitle="Performance and exports" showBack>
      <View className="gap-4">
        {/* Range + Dual Export Buttons (Screen 22) */}
        <View className="flex-row flex-wrap items-center gap-2">
          <View className="flex-row gap-2">
            {(["today", "month", "year"] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRange(r)}
                accessibilityRole="button"
                accessibilityState={{ selected: range === r }}
                accessibilityLabel={r === "today" ? "Today range" : r === "month" ? "Month range" : "Year range"}
                style={{
                  backgroundColor: range === r ? p.accentSoft : p.surface,
                  borderColor: range === r ? p.accent : p.border,
                }}
                className="rounded-lg border px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: range === r ? p.accentText : p.secondary }} className="text-xs font-medium capitalize">
                  {r === "today" ? "Today" : r === "month" ? "Month" : "Year"}
                </Text>
              </Pressable>
            ))}
          </View>
          <View className="ml-auto flex-row gap-2">
            <Button title="PDF" size="sm" variant="outline" onPress={() => void exportPdf()} />
            <Button title="CSV" size="sm" onPress={() => void exportCsv()} />
          </View>
        </View>

        {/* Breakdown Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-2">
            {TABS.map((tItem) => (
              <Pressable
                key={tItem}
                onPress={() => setTab(tItem)}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === tItem }}
                accessibilityLabel={`${tItem} breakdown`}
                style={{
                  backgroundColor: tab === tItem ? p.accent : p.surface,
                  borderColor: tab === tItem ? p.accent : p.border,
                }}
                className="rounded-lg border px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: tab === tItem ? p.onAccent : p.ink }} className="text-xs font-medium capitalize">
                  {tItem}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        {isLoading || !data ? (
          <View className="gap-3">
            <SkeletonCard lines={2} />
            <SkeletonCard lines={3} />
          </View>
        ) : (
          <View className="gap-4">
            {/* Total Revenue Hero Card */}
            <Card>
              <Text style={{ color: p.muted }} className="text-xs font-medium">
                Total revenue
              </Text>
              <Text
                style={[tabularStyle, { color: p.ink }]}
                className="mt-1 text-3xl font-medium tracking-tight"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.6}
              >
                {formatCurrency(data.summary.net_billed, currency)}
              </Text>
              <Text style={[tabularStyle, { color: p.success }]} className="mt-1 text-xs font-medium">
                {data.summary.bill_count} bills · Tax {formatCurrency(data.summary.taxes, currency)}
              </Text>
            </Card>

            {tab === "overview" && (
              <>
                <View className="flex-row gap-3">
                  <StatCard label="Collected" value={formatCurrency(data.summary.collected, currency)} tone="success" />
                  <StatCard label="Outstanding" value={formatCurrency(data.summary.outstanding_dues, currency)} tone="warning" />
                </View>
                <View className="flex-row gap-3">
                  <StatCard label="Discounts" value={formatCurrency(data.summary.discounts, currency)} />
                  <StatCard label="Refunds" value={formatCurrency(data.summary.refunds, currency)} tone="danger" />
                </View>
                <Card className="gap-3">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">
                    Revenue by payment method
                  </Text>
                  <VerticalBarChart
                    currency={currency}
                    multiColor
                    showShareBar
                    data={data.by_payment.map((pm, idx) => ({
                      label: pm.method === "upi" ? "UPI" : pm.method.charAt(0).toUpperCase() + pm.method.slice(1),
                      value: Number(pm.total),
                      color: paymentMethodColors[pm.method.toLowerCase()]?.main ?? pickSeriesColor(idx).main,
                    }))}
                  />
                </Card>
                <Card className="gap-3">
                  <Text style={{ color: p.ink }} className="text-sm font-medium">Top services</Text>
                  <SimpleBarChart
                    currency={currency}
                    multiColor
                    data={data.by_service.slice(0, 6).map((s) => ({
                      label: s.item_name,
                      sublabel: `${s.quantity}×`,
                      value: Number(s.revenue || 0),
                    }))}
                  />
                </Card>
              </>
            )}

            {tab === "payments" && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Payment breakdown</Text>
                <SimpleBarChart
                  currency={currency}
                  multiColor
                  data={data.by_payment.map((pm, idx) => ({
                    label: pm.method === "upi" ? "UPI" : pm.method.charAt(0).toUpperCase() + pm.method.slice(1),
                    sublabel: `${pm.count} tx`,
                    value: Number(pm.total),
                    color: paymentMethodColors[pm.method.toLowerCase()]?.main ?? pickSeriesColor(idx).main,
                  }))}
                />
              </Card>
            )}

            {tab === "services" && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Service-wise sales</Text>
                <SimpleBarChart
                  currency={currency}
                  multiColor
                  data={data.by_service.map((s) => ({
                    label: s.item_name,
                    sublabel: `${s.quantity} sold`,
                    value: Number(s.revenue),
                  }))}
                />
              </Card>
            )}

            {tab === "staff" && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Top performing staff</Text>
                <SimpleBarChart
                  currency={currency}
                  multiColor
                  data={data.by_staff.map((st) => ({
                    label: st.staff_name,
                    sublabel: `${st.items} svcs`,
                    value: Number(st.revenue),
                  }))}
                />
              </Card>
            )}

            {tab === "customers" && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Customer-wise sales</Text>
                <SimpleBarChart
                  currency={currency}
                  multiColor
                  data={data.by_customer.map((cu) => ({
                    label: cu.customer_name,
                    sublabel: `${cu.bills} bills`,
                    value: Number(cu.net_spent),
                  }))}
                />
              </Card>
            )}
          </View>
        )}
      </View>
    </ScreenShell>
  );
}
