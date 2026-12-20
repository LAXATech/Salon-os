import { useMemo, useState } from "react";
import { Href, router } from "expo-router";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useTheme } from "@/theme/useTheme";
import { calculateBillTotals, formatCurrency } from "@/lib/math";
import { buildWhatsAppBillText } from "@/lib/invoiceHtml";
import { Bill, Customer, Service } from "@/types/database";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";

interface CartLine {
  service_id: string;
  item_name: string;
  item_type: "service" | "combo";
  quantity: number;
  unit_price: number;
  tax_rate: number;
}

type PayMethod = "cash" | "upi" | "card" | "advance";

interface PaymentLine {
  method: PayMethod;
  amount: string;
  reference_no: string;
}

const PAY_METHODS: Array<{ key: PayMethod; title: string; subtitle: string }> = [
  { key: "cash", title: "Cash", subtitle: "Notes / coins" },
  { key: "upi", title: "UPI", subtitle: "QR or UPI ID" },
  { key: "card", title: "Card", subtitle: "Credit / debit" },
  { key: "advance", title: "Advance", subtitle: "Prepaid balance" },
];

export default function BillingScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const showToast = useAppStore((s) => s.showToast);
  const localServices = useLocalCatalogStore((s) => s.services);
  const localCustomers = useLocalCatalogStore((s) => s.customers);
  const addLocalCustomer = useLocalCatalogStore((s) => s.addCustomer);
  const createLocalBill = useLocalCatalogStore((s) => s.createBill);
  const p = useTheme();
  const qc = useQueryClient();
  const isLocal = !activeSalon;
  const currency = activeSalon?.currency ?? "INR";

  const [step, setStep] = useState<"pos" | "payment" | "recorded">("pos");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [customerModal, setCustomerModal] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");

  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed");
  const [discountValue, setDiscountValue] = useState("0");
  const [notes, setNotes] = useState("");

  const [splitMode, setSplitMode] = useState(false);
  const [payments, setPayments] = useState<PaymentLine[]>([{ method: "upi", amount: "", reference_no: "" }]);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const [submitting, setSubmitting] = useState(false);
  const [recordedBill, setRecordedBill] = useState<Bill | null>(null);

  const { data: remoteServices = [] } = useQuery({
    queryKey: ["services", activeSalon?.id, "active"],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Service[];
    },
  });

  const { data: remoteCustomers = [] } = useQuery({
    queryKey: ["customers", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customers")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("full_name");
      if (error) throw error;
      return data as Customer[];
    },
  });

  const services = isLocal ? localServices.filter((s) => s.is_active) : remoteServices;
  const customers = isLocal ? localCustomers : remoteCustomers;

  const totals = useMemo(
    () =>
      calculateBillTotals(
        cart.map((c) => ({ quantity: c.quantity, unitPrice: c.unit_price, taxRate: c.tax_rate })),
        discountType,
        Number(discountValue) || 0,
      ),
    [cart, discountType, discountValue],
  );

  const amountReceived = useMemo(() => {
    if (!splitMode && payments.length === 1 && payments[0]!.amount === "") {
      return totals.totalAmount;
    }
    return payments.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0);
  }, [payments, splitMode, totals.totalAmount]);

  const balanceDue = Math.max(0, Number((totals.totalAmount - amountReceived).toFixed(2)));

  function getQty(serviceId: string): number {
    return cart.find((c) => c.service_id === serviceId)?.quantity ?? 0;
  }

  function addService(svc: Service) {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.service_id === svc.id);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, quantity: item.quantity + 1 } : item));
      }
      return [
        ...prev,
        {
          service_id: svc.id,
          item_name: svc.name,
          item_type: svc.is_combo ? "combo" : "service",
          quantity: 1,
          unit_price: Number(svc.price),
          tax_rate: Number(svc.tax_rate),
        },
      ];
    });
  }

  function updateQty(serviceId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => (item.service_id === serviceId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  async function quickAddCustomer() {
    if (!quickCustName.trim() || !quickCustPhone.trim()) {
      showToast("error", "Enter customer name and phone");
      return;
    }
    if (isLocal) {
      const created = addLocalCustomer({
        full_name: quickCustName.trim(),
        phone: quickCustPhone.trim(),
        marketing_consent: true,
      });
      setSelectedCustomer(created);
      setQuickCustName("");
      setQuickCustPhone("");
      setCustomerModal(false);
      showToast("success", "Customer added & selected");
      return;
    }
    const { data, error } = await supabase
      .from("customers")
      .insert({
        salon_id: activeSalon.id,
        full_name: quickCustName.trim(),
        phone: quickCustPhone.trim(),
        marketing_consent: true,
      })
      .select("*")
      .single();
    if (error) {
      showToast("error", error.message);
      return;
    }
    setSelectedCustomer(data as Customer);
    setQuickCustName("");
    setQuickCustPhone("");
    setCustomerModal(false);
    showToast("success", "Customer added & selected");
    await qc.invalidateQueries({ queryKey: ["customers", activeSalon.id] });
  }

  function selectSingleMethod(method: PayMethod) {
    setSplitMode(false);
    setPayments([{ method, amount: payments[0]?.amount ?? "", reference_no: "" }]);
  }

  function enableSplitMode() {
    setSplitMode(true);
    const half = (totals.totalAmount / 2).toFixed(2);
    setPayments([
      { method: "cash", amount: half, reference_no: "" },
      { method: "upi", amount: (totals.totalAmount - Number(half)).toFixed(2), reference_no: "" },
    ]);
  }

  async function confirmPayment() {
    if (cart.length === 0) return;
    setSubmitting(true);
    const paymentPayload = payments
      .map((pay) => ({
        method: pay.method,
        amount:
          !splitMode && payments.length === 1 && pay.amount === ""
            ? totals.totalAmount
            : Number(pay.amount) || 0,
        reference_no: pay.reference_no,
        is_advance: pay.method === "advance",
      }))
      .filter((pay) => pay.amount > 0);

    if (isLocal) {
      const localBill = createLocalBill({
        customer_id: selectedCustomer?.id ?? null,
        items: cart,
        payments: paymentPayload,
        discount_type: discountType,
        discount_value: Number(discountValue) || 0,
        subtotal: totals.subtotal,
        discount_amount: totals.discountAmount,
        tax_amount: totals.taxAmount,
        total_amount: totals.totalAmount,
        notes,
      });
      setSubmitting(false);
      setRecordedBill(localBill);
      setStep("recorded");
      setCart([]);
      setDiscountValue("0");
      setDiscountOpen(false);
      setNotes("");
      setSelectedCustomer(null);
      setSplitMode(false);
      setPayments([{ method: "upi", amount: "", reference_no: "" }]);
      setIdempotencyKey(`bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      showToast("success", `Bill ${localBill.invoice_number} saved`);
      return;
    }

    const { data, error } = await supabase.rpc("create_bill", {
      p_salon_id: activeSalon.id,
      p_customer_id: selectedCustomer?.id ?? null,
      p_items: cart,
      p_payments: paymentPayload,
      p_discount_type: discountType,
      p_discount_value: Number(discountValue) || 0,
      p_notes: notes,
      p_idempotency_key: idempotencyKey,
    });
    setSubmitting(false);
    if (error) {
      showToast("error", error.message);
      return;
    }

    const bill = data as Bill;
    setRecordedBill(bill);
    setStep("recorded");
    setCart([]);
    setDiscountValue("0");
    setDiscountOpen(false);
    setNotes("");
    setSelectedCustomer(null);
    setSplitMode(false);
    setPayments([{ method: "upi", amount: "", reference_no: "" }]);
    setIdempotencyKey(`bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["bills", activeSalon.id] }),
      qc.invalidateQueries({ queryKey: ["dashboard", activeSalon.id] }),
      qc.invalidateQueries({ queryKey: ["customers", activeSalon.id] }),
    ]);
  }

  const filteredCustomers = customers.filter(
    (c) =>
      !searchTerm.trim() ||
      c.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm.trim()),
  );

  // STEP 3: Payment Recorded Success View
  if (step === "recorded" && recordedBill) {
    return (
      <ScreenShell title="Payment recorded" subtitle={activeSalon?.name}>
        <View className="mt-4 gap-4">
          <Card className="gap-3 p-5">
            <Badge
              label={recordedBill.payment_status === "paid" ? "Paid" : recordedBill.payment_status}
              tone={recordedBill.payment_status === "paid" ? "success" : "warning"}
            />
            <View>
              <Text style={{ color: p.ink }} className="text-xl font-bold">
                Payment recorded
              </Text>
              <Text style={{ color: p.ink }} className="mt-1 text-3xl font-extrabold tracking-tight">
                {formatCurrency(recordedBill.total_amount, currency)}
              </Text>
              <Text style={{ color: p.muted }} className="mt-1 text-xs">
                {recordedBill.invoice_number} · Paid {formatCurrency(recordedBill.paid_amount, currency)}
                {recordedBill.due_amount > 0 ? ` · Due ${formatCurrency(recordedBill.due_amount, currency)}` : ""}
              </Text>
            </View>

            <View className="mt-2 gap-2.5">
              <Button
                title="View invoice detail"
                onPress={() => {
                  const id = recordedBill.id;
                  setStep("pos");
                  router.push(`/(app)/invoice/${id}` as unknown as Href);
                }}
              />
              <Button
                title="Share on WhatsApp"
                variant="outline"
                onPress={() => {
                  if (!activeSalon) return;
                  const phone = recordedBill.customers?.phone?.replace(/[^0-9]/g, "") ?? "";
                  const text = encodeURIComponent(buildWhatsAppBillText(activeSalon, recordedBill));
                  void Linking.openURL(phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`);
                }}
              />
              <Button
                title="Done · New bill"
                variant="ghost"
                onPress={() => setStep("pos")}
              />
            </View>
          </Card>
        </View>
      </ScreenShell>
    );
  }

  // STEP 2: Take Payment Screen
  if (step === "payment") {
    return (
      <ScreenShell
        title="Take payment"
        subtitle="Billing"
        showBack
        onBack={() => setStep("pos")}
      >
        <View className="gap-4">
          {/* Amount To Collect Hero Card */}
          <Card>
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.muted }} className="text-[10px] font-bold uppercase tracking-widest">
                  Amount to collect
                </Text>
                <Text
                  style={{ color: p.ink }}
                  className="mt-1 text-3xl font-extrabold tracking-tight"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.55}
                >
                  {formatCurrency(totals.totalAmount, currency)}
                </Text>
              </View>
              <Badge
                label={balanceDue === 0 ? "Paid" : amountReceived > 0 ? "Partial" : "Unpaid"}
                tone={balanceDue === 0 ? "success" : "warning"}
              />
            </View>
          </Card>

          {/* Payment Method Selectors */}
          <View className="gap-2">
            <Text style={{ color: p.muted }} className="px-0.5 text-[11px] font-bold uppercase tracking-wider">
              Payment method
            </Text>

            {PAY_METHODS.map((pm) => {
              const selected = !splitMode && payments[0]?.method === pm.key;
              return (
                <Pressable
                  key={pm.key}
                  onPress={() => selectSingleMethod(pm.key)}
                  style={{
                    backgroundColor: p.surface,
                    borderColor: selected ? p.accent : p.border,
                    borderWidth: selected ? 1.5 : 1,
                  }}
                  className="flex-row items-center justify-between gap-2 rounded-2xl px-4 py-3"
                >
                  <View className="min-w-0 flex-1">
                    <Text style={{ color: p.ink }} className="text-sm font-bold">
                      {pm.title}
                    </Text>
                    <Text style={{ color: p.muted }} className="text-xs">
                      {pm.subtitle}
                    </Text>
                  </View>
                  {selected && <Badge label="Selected" tone="accent" />}
                </Pressable>
              );
            })}

            <Pressable
              onPress={enableSplitMode}
              style={{
                backgroundColor: p.surface,
                borderColor: splitMode ? p.accent : p.border,
                borderWidth: splitMode ? 1.5 : 1,
              }}
              className="flex-row items-center justify-between gap-2 rounded-2xl px-4 py-3"
            >
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.ink }} className="text-sm font-bold">
                  Split
                </Text>
                <Text style={{ color: p.muted }} className="text-xs">
                  Multiple methods
                </Text>
              </View>
              {splitMode && <Badge label="Selected" tone="accent" />}
            </Pressable>
          </View>

          {/* Amount Input(s) */}
          <Card className="gap-3">
            {payments.map((pay, idx) => (
              <View key={idx} className="gap-2">
                {splitMode && (
                  <View className="flex-row items-center justify-between">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View className="flex-row gap-1.5">
                        {PAY_METHODS.map((pm) => (
                          <Pressable
                            key={pm.key}
                            onPress={() =>
                              setPayments((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, method: pm.key } : row)),
                              )
                            }
                            style={{ backgroundColor: pay.method === pm.key ? p.accentSoft : p.surfaceAlt }}
                            className="rounded-full px-2.5 py-1"
                          >
                            <Text style={{ color: pay.method === pm.key ? p.accent : p.muted }} className="text-[11px] font-semibold">
                              {pm.title}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </ScrollView>
                  </View>
                )}
                <Input
                  label={splitMode ? `Amount (${pay.method.toUpperCase()})` : "Amount received"}
                  value={pay.amount}
                  onChangeText={(val) =>
                    setPayments((prev) => prev.map((row, i) => (i === idx ? { ...row, amount: val } : row)))
                  }
                  keyboardType="decimal-pad"
                  placeholder={String(totals.totalAmount)}
                  helperText={!splitMode ? "Leave blank for full amount, or enter 0 for full due bill." : undefined}
                />
              </View>
            ))}

            <View style={{ borderTopColor: p.border }} className="flex-row justify-between border-t pt-3">
              <Text style={{ color: p.muted }} className="text-xs">
                Amount received
              </Text>
              <Text style={{ color: p.ink }} className="text-sm font-bold">
                {formatCurrency(amountReceived, currency)}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text style={{ color: p.muted }} className="text-xs">
                Balance due
              </Text>
              <Text style={{ color: balanceDue > 0 ? p.warning : p.success }} className="text-sm font-bold">
                {formatCurrency(balanceDue, currency)}
              </Text>
            </View>
          </Card>

          <Button
            title="Confirm payment"
            size="lg"
            onPress={() => void confirmPayment()}
            loading={submitting}
          />
          <Text style={{ color: p.muted }} className="text-center text-[11px]">
            Payment is recorded securely after confirmation.
          </Text>
        </View>
      </ScreenShell>
    );
  }

  // STEP 1: New Bill POS Screen
  return (
    <ScreenShell
      title="New bill"
      subtitle="Billing"
      rightSlot={
        <Pressable
          onPress={() => router.push("/(app)/bill-history" as Href)}
          style={{ backgroundColor: p.surface, borderColor: p.border }}
          className="h-9 flex-row items-center gap-1.5 rounded-xl border px-3"
        >
          <Icon name="receipt" size={13} color={p.accent} />
          <Text style={{ color: p.accent }} className="text-xs font-semibold">
            History
          </Text>
        </Pressable>
      }
    >
      <View className="gap-4">
        <Input
          value={searchTerm}
          onChangeText={setSearchTerm}
          placeholder="Search customer or phone..."
          leftIcon="search"
        />

        {/* Selected Customer Card */}
        <Card className="p-3.5">
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1">
              <Text style={{ color: p.muted }} className="text-[10px] font-bold uppercase tracking-wider">
                Selected customer
              </Text>
              <Text style={{ color: p.ink }} className="mt-0.5 text-sm font-bold">
                {selectedCustomer ? selectedCustomer.full_name : "Walk-in customer"}
              </Text>
              {selectedCustomer && (
                <Text style={{ color: p.muted }} className="text-[11px]">
                  {selectedCustomer.phone}
                </Text>
              )}
            </View>
            <Pressable
              onPress={() => setCustomerModal(true)}
              style={{ backgroundColor: p.accentSoft }}
              className="shrink-0 rounded-lg px-3 py-1.5"
            >
              <Text style={{ color: p.accent }} className="text-xs font-semibold">
                Change
              </Text>
            </Pressable>
          </View>
        </Card>

        {/* Services List */}
        <View className="gap-2">
          <View className="flex-row items-center justify-between px-0.5">
            <Text style={{ color: p.ink }} className="text-sm font-bold">
              Services
            </Text>
            <Pressable onPress={() => router.push("/(app)/services")}>
              <Text style={{ color: p.accent }} className="text-xs font-semibold">
                Browse all
              </Text>
            </Pressable>
          </View>

          {services.length === 0 ? (
            <Card>
              <Text style={{ color: p.muted }} className="text-xs">
                No active services yet. Add services in Services &amp; pricing first.
              </Text>
            </Card>
          ) : (
            services.map((svc) => {
              const qty = getQty(svc.id);
              return (
                <Card key={svc.id} className="p-3">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-1 flex-row items-center gap-3">
                      <View
                        style={{ backgroundColor: p.surfaceAlt }}
                        className="h-9 w-9 items-center justify-center rounded-xl"
                      >
                        <Icon name="sparkles" size={14} color={p.accent} />
                      </View>
                      <View className="flex-1">
                        <Text style={{ color: p.ink }} className="text-sm font-semibold" numberOfLines={1}>
                          {svc.name}
                        </Text>
                        <Text style={{ color: p.muted }} className="text-[11px]">
                          {svc.duration_minutes} min · Tax {svc.tax_rate}%
                        </Text>
                      </View>
                    </View>
                    <View className="shrink-0 flex-row items-center gap-2.5">
                      <Text style={{ color: p.ink }} className="text-sm font-bold">
                        {formatCurrency(svc.price, currency)}
                      </Text>
                      {qty === 0 ? (
                        <Pressable
                          onPress={() => addService(svc)}
                          style={{ backgroundColor: p.accentSoft }}
                          className="h-8 w-8 items-center justify-center rounded-lg"
                        >
                          <Icon name="plus" size={14} color={p.accent} />
                        </Pressable>
                      ) : (
                        <View
                          style={{ backgroundColor: p.accentSoft }}
                          className="flex-row items-center gap-1.5 rounded-lg px-1.5 py-1"
                        >
                          <Pressable onPress={() => updateQty(svc.id, -1)} className="px-1">
                            <Icon name="minus" size={12} color={p.accent} />
                          </Pressable>
                          <Text style={{ color: p.accent }} className="min-w-[16px] text-center text-xs font-bold">
                            {qty}
                          </Text>
                          <Pressable onPress={() => updateQty(svc.id, 1)} className="px-1">
                            <Icon name="plus" size={12} color={p.accent} />
                          </Pressable>
                        </View>
                      )}
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </View>

        {/* Bill Summary */}
        <Card className="gap-2">
          <Text style={{ color: p.ink }} className="mb-1 text-sm font-bold">
            Bill summary
          </Text>
          <View className="flex-row justify-between">
            <Text style={{ color: p.muted }} className="text-xs">
              Subtotal
            </Text>
            <Text style={{ color: p.ink }} className="text-xs font-semibold">
              {formatCurrency(totals.subtotal, currency)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text style={{ color: p.muted }} className="text-xs">
              Discount
            </Text>
            <Pressable onPress={() => setDiscountOpen((v) => !v)}>
              <Text style={{ color: p.accent }} className="text-xs font-semibold">
                {totals.discountAmount > 0
                  ? `− ${formatCurrency(totals.discountAmount, currency)}`
                  : "Add discount"}
              </Text>
            </Pressable>
          </View>
          {discountOpen && (
            <View className="my-1 flex-row items-center gap-2">
              {(["fixed", "percent"] as const).map((dt) => (
                <Pressable
                  key={dt}
                  onPress={() => setDiscountType(dt)}
                  style={{ backgroundColor: discountType === dt ? p.accent : p.surfaceAlt }}
                  className="rounded-lg px-2.5 py-1.5"
                >
                  <Text style={{ color: discountType === dt ? "#fff" : p.ink }} className="text-xs font-semibold">
                    {dt === "fixed" ? "₹" : "%"}
                  </Text>
                </Pressable>
              ))}
              <Input
                value={discountValue}
                onChangeText={setDiscountValue}
                keyboardType="decimal-pad"
                placeholder="0"
                containerClassName="flex-1"
              />
            </View>
          )}
          <View className="flex-row justify-between">
            <Text style={{ color: p.muted }} className="text-xs">
              Tax
            </Text>
            <Text style={{ color: p.ink }} className="text-xs font-semibold">
              {formatCurrency(totals.taxAmount, currency)}
            </Text>
          </View>
          <View style={{ borderTopColor: p.border }} className="mt-1 flex-row justify-between border-t pt-2.5">
            <Text style={{ color: p.ink }} className="text-sm font-bold">
              Total
            </Text>
            <Text style={{ color: p.ink }} className="text-base font-extrabold">
              {formatCurrency(totals.totalAmount, currency)}
            </Text>
          </View>
        </Card>

        <Button
          title={`Continue to payment · ${formatCurrency(totals.totalAmount, currency)}`}
          size="lg"
          disabled={cart.length === 0}
          onPress={() => setStep("payment")}
        />
      </View>

      {/* Customer Picker & Quick Add Modal */}
      <ModalSheet visible={customerModal} title="Select customer" onClose={() => setCustomerModal(false)}>
        <View className="gap-3 pb-4">
          <Pressable
            onPress={() => {
              setSelectedCustomer(null);
              setCustomerModal(false);
            }}
            style={{ backgroundColor: p.surfaceAlt }}
            className="rounded-xl p-3"
          >
            <Text style={{ color: p.ink }} className="text-sm font-semibold">
              Walk-in customer
            </Text>
          </Pressable>
          {filteredCustomers.slice(0, 15).map((c) => (
            <Pressable
              key={c.id}
              onPress={() => {
                setSelectedCustomer(c);
                setCustomerModal(false);
              }}
              style={{ borderColor: p.border }}
              className="flex-row items-center justify-between gap-2 rounded-xl border p-3"
            >
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.ink }} className="text-sm font-semibold" numberOfLines={1}>
                  {c.full_name}
                </Text>
                <Text style={{ color: p.muted }} className="text-xs">
                  {c.phone}
                </Text>
              </View>
              {selectedCustomer?.id === c.id && <Badge label="Selected" tone="accent" />}
            </Pressable>
          ))}

          <View style={{ borderTopColor: p.border }} className="mt-2 gap-2.5 border-t pt-3">
            <Text style={{ color: p.ink }} className="text-sm font-bold">
              Quick add new customer
            </Text>
            <Input value={quickCustName} onChangeText={setQuickCustName} placeholder="Full name" />
            <Input value={quickCustPhone} onChangeText={setQuickCustPhone} placeholder="Phone number" keyboardType="phone-pad" />
            <Button title="Add & select" size="sm" onPress={() => void quickAddCustomer()} />
          </View>
        </View>
      </ModalSheet>
    </ScreenShell>
  );
}
