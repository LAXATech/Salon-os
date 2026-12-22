import { useMemo, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useLocalInventoryStore } from "@/stores/localInventory";
import { useTheme } from "@/theme/useTheme";
import { pickSeriesColor, tabularStyle } from "@/theme/tokens";
import { formatCurrency } from "@/lib/math";
import { isFeatureAllowed } from "@/lib/accessGrants";
import { Product, Purchase } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/StatCard";
import { VerticalBarChart } from "@/components/ui/VerticalBarChart";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

type Range = "today" | "month" | "year";

interface ProductSaleLine {
  id: string;
  item_name: string;
  quantity: number;
  unit_cost: number;
  line_total: number;
  tax_amount: number;
  tax_rate: number;
}

interface ProductReturnLine {
  bill_item_id: string;
  quantity: number;
  refund_amount: number;
  bill_items: Array<{
    item_name: string;
    unit_cost: number;
    tax_rate: number;
  }>;
}

interface PurchaseReturnAmount {
  amount: number;
}

function isInRange(value: string, startDate: string, endDate: string): boolean {
  const parsed = new Date(value);
  const date = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
  return date >= startDate && date <= endDate;
}

function dateKey(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export default function InventoryReportScreen() {
  const activeSalon = useAppStore((state) => state.activeSalon);
  const allowedFeatures = useAppStore((state) => state.allowedFeatures);
  const showToast = useAppStore((state) => state.showToast);
  const p = useTheme();
  const currency = activeSalon?.currency ?? "INR";
  const isLocal = !activeSalon;
  const localProducts = useLocalInventoryStore((state) => state.products);
  const localPurchases = useLocalInventoryStore((state) => state.purchases);
  const localPurchaseReturns = useLocalInventoryStore((state) => state.purchaseReturns);
  const localBills = useLocalCatalogStore((state) => state.bills);
  const canView = isFeatureAllowed(allowedFeatures, "inventory");
  const [range, setRange] = useState<Range>("month");

  const now = new Date();
  const start = range === "today"
    ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
    : range === "month"
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : new Date(now.getFullYear(), 0, 1);
  const startDate = dateKey(start);
  const endDate = dateKey(now);
  const startTimestamp = start.toISOString();
  const endTimestamp = now.toISOString();

  const productsQuery = useQuery({
    queryKey: ["inventory_products", activeSalon?.id],
    enabled: Boolean(activeSalon?.id) && canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("salon_id", activeSalon!.id);
      if (error) throw error;
      return data as Product[];
    },
  });
  const purchasesQuery = useQuery({
    queryKey: ["inventory_report_purchases", activeSalon?.id, startDate, endDate],
    enabled: Boolean(activeSalon?.id) && canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchases")
        .select("id, total_amount, created_at")
        .eq("salon_id", activeSalon!.id)
        .gte("created_at", startTimestamp)
        .lte("created_at", endTimestamp);
      if (error) throw error;
      return data as Pick<Purchase, "id" | "total_amount" | "created_at">[];
    },
  });
  const purchaseReturnsQuery = useQuery({
    queryKey: ["inventory_report_purchase_returns", activeSalon?.id, startDate, endDate],
    enabled: Boolean(activeSalon?.id) && canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_returns")
        .select("amount, created_at")
        .eq("salon_id", activeSalon!.id)
        .gte("created_at", startTimestamp)
        .lte("created_at", endTimestamp);
      if (error) throw error;
      return data as PurchaseReturnAmount[];
    },
  });
  const productSalesQuery = useQuery({
    queryKey: ["inventory_report_sales", activeSalon?.id, startDate, endDate],
    enabled: Boolean(activeSalon?.id) && canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bill_items")
        .select("id, item_name, quantity, unit_cost, line_total, tax_amount, tax_rate, bills!inner(created_at,status)")
        .eq("salon_id", activeSalon!.id)
        .eq("item_type", "product")
        .eq("bills.status", "completed")
        .gte("bills.created_at", startTimestamp)
        .lte("bills.created_at", endTimestamp);
      if (error) throw error;
      return data as ProductSaleLine[];
    },
  });
  const productReturnsQuery = useQuery({
    queryKey: ["inventory_report_sales_returns", activeSalon?.id, startDate, endDate],
    enabled: Boolean(activeSalon?.id) && canView,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sale_return_items")
        .select("bill_item_id, quantity, refund_amount, sale_returns!inner(created_at,salon_id), bill_items!inner(item_name,unit_cost,tax_rate)")
        .eq("sale_returns.salon_id", activeSalon!.id)
        .gte("sale_returns.created_at", startTimestamp)
        .lte("sale_returns.created_at", endTimestamp);
      if (error) throw error;
      return data as ProductReturnLine[];
    },
  });

  const products = isLocal ? localProducts : productsQuery.data ?? [];
  const report = useMemo(() => {
    const stockValue = products.reduce(
      (sum, product) => sum + Number(product.stock_on_hand) * Number(product.cost_price),
      0,
    );
    const lowStockCount = products.filter(
      (product) => product.is_active && product.stock_on_hand <= product.reorder_level,
    ).length;
    const soldLines: ProductSaleLine[] = isLocal
      ? localBills
          .filter((bill) => isInRange(bill.created_at, startDate, endDate))
          .flatMap((bill) => {
            const productItems = bill.items.filter((item) => item.item_type === "product");
            const discountRatio = bill.subtotal > 0
              ? Math.max(0, (bill.subtotal - bill.discount_amount) / bill.subtotal)
              : 1;
            return productItems.map((item, index) => {
              const discountedSubtotal = item.quantity * item.unit_price * discountRatio;
              const taxAmount = discountedSubtotal * (item.tax_rate / 100);
              return {
                id: `${bill.id}-${index}`,
                item_name: item.item_name,
                quantity: item.quantity,
                unit_cost: item.unit_cost,
                tax_rate: item.tax_rate,
                tax_amount: taxAmount,
                line_total: discountedSubtotal + taxAmount,
              };
            });
          })
      : productSalesQuery.data ?? [];
    const returns = isLocal ? [] : productReturnsQuery.data ?? [];
    const topProducts = new Map<string, { quantity: number; revenue: number; profit: number }>();
    let grossProfit = 0;
    let productRevenue = 0;
    for (const line of soldLines) {
      const grossLineRevenue = Number(line.line_total) - Number(line.tax_amount);
      const netRevenue = grossLineRevenue;
      const netQuantity = Number(line.quantity);
      const profit = netRevenue - netQuantity * Number(line.unit_cost);
      grossProfit += profit;
      productRevenue += netRevenue;
      const aggregate = topProducts.get(line.item_name) ?? { quantity: 0, revenue: 0, profit: 0 };
      topProducts.set(line.item_name, {
        quantity: aggregate.quantity + netQuantity,
        revenue: aggregate.revenue + netRevenue,
        profit: aggregate.profit + profit,
      });
    }

    const periodPurchases = isLocal
      ? localPurchases.filter((purchase) => isInRange(purchase.created_at, startDate, endDate))
      : purchasesQuery.data ?? [];
    const purchaseReturns = isLocal
      ? localPurchaseReturns.filter((item) => isInRange(item.created_at, startDate, endDate))
      : purchaseReturnsQuery.data ?? [];
    const purchaseTotal = periodPurchases.reduce((sum, purchase) => sum + Number(purchase.total_amount), 0);
    const purchaseReturnTotal = purchaseReturns.reduce((sum, item) => sum + Number(item.amount), 0);

    let returnRevenue = 0;
    for (const returned of returns) {
      const item = returned.bill_items[0];
      if (!item) continue;
      const netRefund =
        Number(returned.refund_amount) / (1 + Number(item.tax_rate) / 100);
      const returnedCost = Number(returned.quantity) * Number(item.unit_cost);
      returnRevenue += netRefund;
      grossProfit += returnedCost - netRefund;
      const aggregate = topProducts.get(item.item_name) ?? {
        quantity: 0,
        revenue: 0,
        profit: 0,
      };
      topProducts.set(item.item_name, {
        quantity: aggregate.quantity - Number(returned.quantity),
        revenue: aggregate.revenue - netRefund,
        profit: aggregate.profit + returnedCost - netRefund,
      });
    }

    return {
      stockValue,
      lowStockCount,
      productRevenue: productRevenue - returnRevenue,
      grossProfit,
      purchaseTotal,
      purchaseReturnTotal,
      topProducts: [...topProducts.entries()]
        .map(([name, value]) => ({ name, ...value }))
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 8),
    };
  }, [
    products,
    isLocal,
    localBills,
    localPurchases,
    localPurchaseReturns,
    productSalesQuery.data,
    productReturnsQuery.data,
    purchasesQuery.data,
    purchaseReturnsQuery.data,
    startDate,
    endDate,
    canView,
  ]);

  const loading =
    !isLocal &&
    (productsQuery.isLoading ||
      purchasesQuery.isLoading ||
      purchaseReturnsQuery.isLoading ||
      productSalesQuery.isLoading ||
      productReturnsQuery.isLoading);
  const queryError = [
    productsQuery.error,
    purchasesQuery.error,
    purchaseReturnsQuery.error,
    productSalesQuery.error,
    productReturnsQuery.error,
  ].find((error) => error !== null);

  if (!canView) {
    return (
      <ScreenShell title="Inventory reports" showBack>
        <EmptyState title="Access restricted" subtitle="Your account does not have inventory access." />
      </ScreenShell>
    );
  }

  async function exportCsv() {
    const rows = [
      ["Report", "Value"],
      ["Inventory valuation", report.stockValue.toFixed(2)],
      ["Low stock products", String(report.lowStockCount)],
      ["Product sales revenue", report.productRevenue.toFixed(2)],
      ["Product gross profit", report.grossProfit.toFixed(2)],
      ["Purchases", report.purchaseTotal.toFixed(2)],
      ["Purchase returns", report.purchaseReturnTotal.toFixed(2)],
      [],
      ["Product", "Quantity sold", "Net revenue", "Gross profit"],
      ...report.topProducts.map((item) => [
        item.name,
        String(item.quantity),
        item.revenue.toFixed(2),
        item.profit.toFixed(2),
      ]),
    ];
    const csv = rows.map((row) =>
      row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","),
    ).join("\n");
    if (Platform.OS === "web") {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `inventory-report-${startDate}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      return;
    }
    try {
      const { File, Paths } = await import("expo-file-system");
      const Sharing = await import("expo-sharing");
      const file = new File(Paths.cache, `inventory-report-${startDate}.csv`);
      file.write(csv);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: "text/csv" });
      } else {
        showToast("success", `CSV saved to ${file.uri}`);
      }
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "CSV export failed.");
    }
  }

  return (
    <ScreenShell title="Inventory reports" subtitle="Stock valuation, margin, and purchases" showBack>
      <View className="gap-4">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row gap-2">
            {(["today", "month", "year"] as const).map((value) => (
              <Pressable
                key={value}
                onPress={() => setRange(value)}
                style={{
                  backgroundColor: range === value ? p.accentSoft : p.surface,
                  borderColor: range === value ? p.accent : p.border,
                }}
                className="rounded-lg border px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: range === value ? p.accentText : p.secondary }} className="text-xs font-medium capitalize">
                  {value}
                </Text>
              </Pressable>
            ))}
          </View>
          <Button title="Export CSV" size="sm" onPress={() => void exportCsv()} />
        </View>

        {loading ? (
          <View className="gap-3"><SkeletonCard lines={2} /><SkeletonCard lines={3} /></View>
        ) : queryError ? (
          <Card className="gap-2">
            <Text style={{ color: p.danger }} className="text-sm font-medium">Report data could not be loaded</Text>
            <Text style={{ color: p.secondary }} className="text-xs">
              {queryError instanceof Error ? queryError.message : "The report request failed"}
            </Text>
          </Card>
        ) : (
          <>
            <View className="flex-row gap-3">
              <StatCard label="Stock valuation" value={formatCurrency(report.stockValue, currency)} />
              <StatCard label="Low / out of stock" value={String(report.lowStockCount)} tone={report.lowStockCount ? "warning" : "success"} />
            </View>
            <View className="flex-row gap-3">
              <StatCard label="Product revenue" value={formatCurrency(report.productRevenue, currency)} tone="success" />
              <StatCard label="Gross profit" value={formatCurrency(report.grossProfit, currency)} />
            </View>
            <View className="flex-row gap-3">
              <StatCard label="Purchases" value={formatCurrency(report.purchaseTotal, currency)} />
              <StatCard label="Purchase returns" value={formatCurrency(report.purchaseReturnTotal, currency)} tone="warning" />
            </View>
            {report.topProducts.length === 0 ? (
              <EmptyState title="No product sales in this period" subtitle="Product sales appear after retail items are checked out" />
            ) : (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Top products by revenue</Text>
                <VerticalBarChart
                  currency={currency}
                  multiColor
                  showShareBar
                  data={report.topProducts.map((item, idx) => ({
                    label: item.name,
                    value: item.revenue,
                    color: pickSeriesColor(idx).main,
                  }))}
                />
                {report.topProducts.map((item, idx) => (
                  <View key={item.name} className="flex-row items-center justify-between gap-2">
                    <View className="min-w-0 flex-1 flex-row items-center gap-2">
                      <View
                        style={{
                          backgroundColor: pickSeriesColor(idx).main,
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                        }}
                      />
                      <View className="min-w-0 flex-1">
                        <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>{item.name}</Text>
                        <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">{item.quantity} sold</Text>
                      </View>
                    </View>
                    <View className="items-end">
                      <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">{formatCurrency(item.revenue, currency)}</Text>
                      <Text style={[tabularStyle, { color: item.profit >= 0 ? p.success : p.danger }]} className="text-xs">
                        Margin {formatCurrency(item.profit, currency)}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            )}
          </>
        )}
      </View>
    </ScreenShell>
  );
}
