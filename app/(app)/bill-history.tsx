import { useState } from "react";
import { Href, router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { Bill } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { EmptyState } from "@/components/ui/EmptyState";

const FILTERS = ["all", "paid", "due", "partial", "refunded"] as const;

export default function BillHistoryScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const p = useTheme();
  const currency = activeSalon?.currency ?? "INR";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof FILTERS)[number]>("all");

  const { data: bills = [], isLoading } = useQuery({
    queryKey: ["bills", activeSalon?.id, "history"],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bills")
        .select("*, customers(full_name, phone)")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Bill[];
    },
  });

  const filtered = bills.filter((b) => {
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "refunded"
        ? b.payment_status === "refunded" || b.payment_status === "partially_refunded"
        : b.payment_status === statusFilter);
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.invoice_number.toLowerCase().includes(q) ||
      (b.customers?.full_name ?? "").toLowerCase().includes(q) ||
      (b.customers?.phone ?? "").includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <ScreenShell
      title="Bill history"
      subtitle="Search bills, settle dues, and open invoices"
      showBack
    >
      <View className="gap-4">
        <Input
          value={search}
          onChangeText={setSearch}
          placeholder="Search bill number or customer name"
          leftIcon="search"
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-2">
            {FILTERS.map((f) => {
              const active = statusFilter === f;
              return (
                <Pressable
                  key={f}
                  onPress={() => setStatusFilter(f)}
                  style={{
                    backgroundColor: active ? p.accent : p.surface,
                    borderColor: active ? p.accent : p.border,
                  }}
                  className="rounded-lg border px-3 py-2 active:opacity-80"
                >
                  <Text style={{ color: active ? p.onAccent : p.ink }} className="text-xs font-medium capitalize">
                    {f}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <Text style={[tabularStyle, { color: p.secondary }]} className="px-1 text-xs font-medium">
          Recent bills ({filtered.length})
        </Text>

        {isLoading ? (
          <View className="gap-3">
            <SkeletonCard lines={1} />
            <SkeletonCard lines={1} />
            <SkeletonCard lines={1} />
          </View>
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching bills" subtitle="Try adjusting your search or status filter" />
        ) : (
          <View className="gap-2">
            {filtered.map((bill) => (
              <Pressable
                key={bill.id}
                onPress={() => router.push(`/(app)/invoice/${bill.id}` as unknown as Href)}
                className="active:opacity-80"
              >
                <Card className="flex-row items-center justify-between p-4">
                  <View className="flex-1 pr-3">
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium" numberOfLines={1}>
                      {bill.invoice_number} · {bill.customers?.full_name || "Walk-in"}
                    </Text>
                    <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                      {formatShortDate(bill.created_at)}
                      {bill.due_amount > 0 ? ` · Due ${formatCurrency(bill.due_amount, currency)}` : ""}
                    </Text>
                  </View>
                  <View className="items-end gap-1">
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                      {formatCurrency(bill.total_amount, currency)}
                    </Text>
                    <Badge
                      label={bill.payment_status.replace("_", " ")}
                      tone={
                        bill.payment_status === "paid"
                          ? "success"
                          : bill.payment_status === "due"
                            ? "danger"
                            : "warning"
                      }
                    />
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </ScreenShell>
  );
}
