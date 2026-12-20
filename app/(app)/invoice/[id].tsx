import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useTheme } from "@/theme/useTheme";
import { formatCurrency, formatShortDate } from "@/lib/math";
import { buildInvoiceHtml, buildWhatsAppBillText } from "@/lib/invoiceHtml";
import { Bill, BillItem } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SkeletonCard } from "@/components/ui/SkeletonCard";

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const activeSalon = useAppStore((s) => s.activeSalon);
  const activeRole = useAppStore((s) => s.activeRole);
  const showToast = useAppStore((s) => s.showToast);
  const p = useTheme();
  const qc = useQueryClient();
  const currency = activeSalon?.currency ?? "INR";

  const canRefund = activeRole === "salon_owner" || activeRole === "salon_manager";

  const [settlementOpen, setSettlementOpen] = useState(false);
  const [dueAmount, setDueAmount] = useState("");
  const [dueMethod, setDueMethod] = useState<"cash" | "upi" | "card">("upi");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMethod, setRefundMethod] = useState<"cash" | "upi" | "card">("cash");
  const [refundReason, setRefundReason] = useState("");
  const [confirmRefund, setConfirmRefund] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data: bill, isLoading, refetch } = useQuery({
    queryKey: ["invoice", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bills")
        .select("*, customers(full_name, phone)")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data as Bill;
    },
  });

  const { data: items = [] } = useQuery({
    queryKey: ["bill_items", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from("bill_items").select("*").eq("bill_id", id!);
      if (error) throw error;
      return data as BillItem[];
    },
  });

  async function printPdf() {
    if (!bill || !activeSalon) return;
    const html = buildInvoiceHtml(activeSalon, bill, items);
    if (Platform.OS === "web") {
      const win = window.open("", "_blank");
      if (win) {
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
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: bill.invoice_number });
      } else {
        showToast("success", `PDF saved to ${uri}`);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "PDF export failed");
    }
  }

  function shareWhatsApp() {
    if (!bill || !activeSalon) return;
    const phone = bill.customers?.phone?.replace(/[^0-9]/g, "") ?? "";
    const text = encodeURIComponent(buildWhatsAppBillText(activeSalon, bill));
    void Linking.openURL(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`);
  }

  async function settleDue() {
    if (!bill) return;
    setBusy(true);
    const { error } = await supabase.rpc("record_bill_payment", {
      p_bill_id: bill.id,
      p_method: dueMethod,
      p_amount: Number(dueAmount) || bill.due_amount,
      p_reference_no: "",
    });
    setBusy(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setDueAmount("");
    setSettlementOpen(false);
    showToast("success", "Due payment recorded");
    await Promise.all([refetch(), qc.invalidateQueries({ queryKey: ["bills", activeSalon?.id] })]);
  }

  async function processRefund() {
    if (!bill) return;
    setBusy(true);
    const { error } = await supabase.rpc("create_refund", {
      p_bill_id: bill.id,
      p_amount: Number(refundAmount) || 0,
      p_method: refundMethod,
      p_reason: refundReason.trim(),
    });
    setBusy(false);
    setConfirmRefund(false);
    if (error) {
      showToast("error", error.message);
      return;
    }
    setRefundAmount("");
    setRefundReason("");
    setSettlementOpen(false);
    showToast("success", "Refund processed");
    await Promise.all([refetch(), qc.invalidateQueries({ queryKey: ["bills", activeSalon?.id] })]);
  }

  return (
    <ScreenShell title="Invoice detail" subtitle={bill?.invoice_number} showBack>
      {isLoading || !bill ? (
        <View className="gap-3">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      ) : (
        <View className="gap-4">
          <Card className="gap-3">
            <View className="flex-row items-start justify-between gap-2">
              <View className="min-w-0 flex-1 pr-1">
                <Text style={{ color: p.ink }} className="text-base font-bold" numberOfLines={2}>
                  {activeSalon?.name}
                </Text>
                <Text style={{ color: p.muted }} className="mt-0.5 text-xs">
                  {bill.invoice_number} · {formatShortDate(bill.created_at)}
                </Text>
              </View>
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

            <View className="flex-row items-end justify-between gap-2 pt-1">
              <View className="min-w-0 flex-1 pr-1">
                <Text style={{ color: p.ink }} className="text-sm font-bold" numberOfLines={1}>
                  {bill.customers?.full_name || "Walk-in customer"}
                </Text>
                {!!bill.customers?.phone && (
                  <Text style={{ color: p.muted }} className="text-xs">
                    {bill.customers.phone}
                  </Text>
                )}
              </View>
              <Text
                style={{ color: p.ink }}
                className="max-w-[55%] shrink-0 text-right text-2xl font-extrabold"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.55}
              >
                {formatCurrency(bill.total_amount, currency)}
              </Text>
            </View>
          </Card>

          <Card className="gap-2.5">
            <Text style={{ color: p.ink }} className="text-sm font-bold">
              Bill breakdown
            </Text>
            {items.map((item) => (
              <View key={item.id} className="flex-row items-center justify-between">
                <View className="flex-1 pr-2">
                  <Text style={{ color: p.ink }} className="text-xs font-semibold">
                    {item.item_name}
                  </Text>
                  <Text style={{ color: p.muted }} className="text-[11px]">
                    {item.quantity} × {formatCurrency(item.unit_price, currency)} · Tax {item.tax_rate}%
                  </Text>
                </View>
                <Text style={{ color: p.ink }} className="text-xs font-bold">
                  {formatCurrency(item.line_total, currency)}
                </Text>
              </View>
            ))}

            <View style={{ borderTopColor: p.border }} className="mt-1 gap-1.5 border-t pt-2.5">
              <View className="flex-row justify-between">
                <Text style={{ color: p.muted }} className="text-xs">Subtotal</Text>
                <Text style={{ color: p.ink }} className="text-xs font-semibold">{formatCurrency(bill.subtotal, currency)}</Text>
              </View>
              {bill.discount_amount > 0 && (
                <View className="flex-row justify-between">
                  <Text style={{ color: p.muted }} className="text-xs">Discount</Text>
                  <Text style={{ color: p.danger }} className="text-xs font-semibold">− {formatCurrency(bill.discount_amount, currency)}</Text>
                </View>
              )}
              <View className="flex-row justify-between">
                <Text style={{ color: p.muted }} className="text-xs">Tax included</Text>
                <Text style={{ color: p.ink }} className="text-xs font-semibold">{formatCurrency(bill.tax_amount, currency)}</Text>
              </View>
              <View className="flex-row justify-between">
                <Text style={{ color: p.ink }} className="text-xs font-bold">Total paid</Text>
                <Text style={{ color: p.success }} className="text-xs font-bold">{formatCurrency(bill.paid_amount, currency)}</Text>
              </View>
              {bill.due_amount > 0 && (
                <View className="flex-row justify-between">
                  <Text style={{ color: p.warning }} className="text-xs font-bold">Due balance</Text>
                  <Text style={{ color: p.warning }} className="text-xs font-bold">{formatCurrency(bill.due_amount, currency)}</Text>
                </View>
              )}
              {bill.refunded_amount > 0 && (
                <View className="flex-row justify-between">
                  <Text style={{ color: p.danger }} className="text-xs font-bold">Refunded</Text>
                  <Text style={{ color: p.danger }} className="text-xs font-bold">{formatCurrency(bill.refunded_amount, currency)}</Text>
                </View>
              )}
            </View>
          </Card>

          <View className="flex-row gap-2.5">
            <Button title="Share on WhatsApp" onPress={shareWhatsApp} className="flex-1" />
            <Button title="PDF invoice" variant="outline" onPress={() => void printPdf()} className="flex-1" />
          </View>

          {(bill.due_amount > 0 || (canRefund && bill.paid_amount > bill.refunded_amount)) && (
            <View className="flex-row gap-2.5">
              {bill.due_amount > 0 && (
                <Button
                  title="Settle due"
                  variant="secondary"
                  onPress={() => {
                    setDueAmount(String(bill.due_amount));
                    setSettlementOpen(true);
                  }}
                  className="flex-1"
                />
              )}
              {canRefund && bill.paid_amount > bill.refunded_amount && (
                <Button
                  title="Refund"
                  variant="outline"
                  onPress={() => setSettlementOpen(true)}
                  className="flex-1"
                />
              )}
            </View>
          )}
        </View>
      )}

      {/* Screen 20: Refund & Due Settlement Modal */}
      <ModalSheet
        visible={settlementOpen}
        title="Refund & due settlement"
        onClose={() => setSettlementOpen(false)}
      >
        {bill && (
          <View className="gap-4 pb-4">
            <Card className="p-3">
              <Text style={{ color: p.ink }} className="text-xs font-bold">
                Invoice {bill.invoice_number}
              </Text>
              <Text style={{ color: p.muted }} className="mt-0.5 text-[11px]">
                Total {formatCurrency(bill.total_amount, currency)} · Paid {formatCurrency(bill.paid_amount, currency)} · Due {formatCurrency(bill.due_amount, currency)}
              </Text>
            </Card>

            {bill.due_amount > 0 && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-bold">
                  Settle outstanding due
                </Text>
                <Input
                  label="Amount received"
                  value={dueAmount}
                  onChangeText={setDueAmount}
                  keyboardType="decimal-pad"
                  placeholder={String(bill.due_amount)}
                />
                <View className="flex-row gap-2">
                  {(["cash", "upi", "card"] as const).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setDueMethod(m)}
                      style={{ backgroundColor: dueMethod === m ? p.accent : p.surfaceAlt }}
                      className="flex-1 rounded-lg py-2"
                    >
                      <Text style={{ color: dueMethod === m ? "#fff" : p.ink }} className="text-center text-xs font-semibold uppercase">
                        {m}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Button title="Confirm due payment" onPress={() => void settleDue()} loading={busy} />
              </Card>
            )}

            {canRefund && bill.paid_amount > bill.refunded_amount && (
              <Card className="gap-3">
                <Text style={{ color: p.ink }} className="text-sm font-bold">
                  Refund payment
                </Text>
                <Input
                  label="Refund amount"
                  value={refundAmount}
                  onChangeText={setRefundAmount}
                  keyboardType="decimal-pad"
                  placeholder={String(bill.paid_amount - bill.refunded_amount)}
                />
                <View className="flex-row gap-2">
                  {(["cash", "upi", "card"] as const).map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => setRefundMethod(m)}
                      style={{ backgroundColor: refundMethod === m ? p.accent : p.surfaceAlt }}
                      className="flex-1 rounded-lg py-2"
                    >
                      <Text style={{ color: refundMethod === m ? "#fff" : p.ink }} className="text-center text-xs font-semibold uppercase">
                        {m}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Input
                  label="Reason"
                  required
                  value={refundReason}
                  onChangeText={setRefundReason}
                  placeholder="Select or describe refund reason"
                />
                <Button
                  title="Review refund"
                  variant="danger"
                  disabled={!refundReason.trim() || !(Number(refundAmount) > 0)}
                  onPress={() => setConfirmRefund(true)}
                />
              </Card>
            )}
          </View>
        )}
      </ModalSheet>

      <ConfirmDialog
        visible={confirmRefund}
        title="Process refund?"
        message={`Refund ${formatCurrency(Number(refundAmount) || 0, currency)} via ${refundMethod.toUpperCase()} for "${refundReason}"?`}
        confirmLabel="Confirm refund"
        tone="danger"
        loading={busy}
        onConfirm={() => void processRefund()}
        onCancel={() => setConfirmRefund(false)}
      />
    </ScreenShell>
  );
}
