import { useEffect, useMemo, useState } from "react";
import { Href, router } from "expo-router";
import { Linking, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-native-qrcode-svg";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useLocalInventoryStore } from "@/stores/localInventory";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { calculateBillTotals, formatCurrency } from "@/lib/math";
import { buildWhatsAppBillText } from "@/lib/invoiceHtml";
import { Bill, Customer, Product, Service, ServiceCategory } from "@/types/database";
import { getStockStatus } from "@/lib/inventory";
import { buildUpiPaymentUri } from "@/lib/payments";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { LiquidTabs } from "@/components/ui/LiquidTabs";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";

interface CartLine {
  catalog_id: string;
  service_id: string | null;
  product_id: string | null;
  item_name: string;
  item_type: "service" | "combo" | "product";
  quantity: number;
  unit_price: number;
  unit_cost: number;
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

function sanitizeDiscountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, dotIdx);
  const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decPart}`;
}

export default function BillingScreen() {
  const activeSalon = useAppStore((s) => s.activeSalon);
  const inspectReadOnly = useAppStore((s) => s.inspectReadOnly);
  const showToast = useAppStore((s) => s.showToast);
  const localServices = useLocalCatalogStore((s) => s.services);
  const localProducts = useLocalInventoryStore((s) => s.products);
  const localCustomers = useLocalCatalogStore((s) => s.customers);
  const addLocalCustomer = useLocalCatalogStore((s) => s.addCustomer);
  const createLocalBill = useLocalCatalogStore((s) => s.createBill);
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = width >= 1024;
  const isTablet = width >= 768;
  const qc = useQueryClient();
  const isLocal = !activeSalon;
  const currency = activeSalon?.currency ?? "INR";

  const [step, setStep] = useState<"pos" | "payment" | "recorded">("pos");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [catalogTab, setCatalogTab] = useState<"services" | "products">("services");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [taxEnabled, setTaxEnabled] = useState<boolean>(activeSalon?.default_tax_enabled ?? false);
  useEffect(() => {
    setTaxEnabled(Boolean(activeSalon?.default_tax_enabled ?? false));
  }, [activeSalon?.id, activeSalon?.default_tax_enabled]);
  const showProductsTab = isLocal || Boolean(activeSalon?.enabled_modules?.inventory);
  const fieldCfg = activeSalon?.customer_field_config;
  const [customerModal, setCustomerModal] = useState(false);
  const [billSummaryModal, setBillSummaryModal] = useState(false);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState("");
  const [quickCustPhone, setQuickCustPhone] = useState("");
  const [quickCustDob, setQuickCustDob] = useState("");
  const [quickCustAddress, setQuickCustAddress] = useState("");
  const [quickCustGender, setQuickCustGender] = useState("");
  const [quickCustEmail, setQuickCustEmail] = useState("");
  const [quickCustNotes, setQuickCustNotes] = useState("");

  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed");
  const [discountValue, setDiscountValue] = useState("");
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

  const { data: serviceCategories = [] } = useQuery({
    queryKey: ["service_categories", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_categories")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("sort_order");
      if (error) throw error;
      return data as ServiceCategory[];
    },
  });

  const { data: remoteProducts = [] } = useQuery({
    queryKey: ["inventory_products", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Product[];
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
  const visibleServices = useMemo(
    () =>
      selectedCategoryId === "all"
        ? services
        : services.filter((s) => s.category_id === selectedCategoryId),
    [services, selectedCategoryId],
  );
  const products = isLocal ? localProducts.filter((product) => product.is_active) : remoteProducts;
  const filteredProducts = products.filter((product) => {
    const query = productSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      product.name.toLocaleLowerCase().includes(query) ||
      product.sku.toLocaleLowerCase().includes(query) ||
      product.barcode.includes(productSearch.trim())
    );
  });
  const customers = isLocal ? localCustomers : remoteCustomers;

  const parsedDiscountInput = useMemo(() => {
    const num = parseFloat(discountValue);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [discountValue]);

  const totals = useMemo(
    () =>
      calculateBillTotals(
        cart.map((c) => ({
          quantity: c.quantity,
          unitPrice: c.unit_price,
          taxRate: taxEnabled ? c.tax_rate : 0,
        })),
        discountType,
        parsedDiscountInput,
      ),
    [cart, discountType, parsedDiscountInput, taxEnabled],
  );

  const discountWasCapped =
    parsedDiscountInput > 0 &&
    ((discountType === "percent" && parsedDiscountInput > 100) ||
      (discountType === "fixed" && totals.subtotal > 0 && parsedDiscountInput > totals.subtotal));

  const amountReceived = useMemo(() => {
    if (!splitMode && payments.length === 1 && payments[0]!.amount === "") {
      return totals.totalAmount;
    }
    return payments.reduce((sum, pay) => sum + (Number(pay.amount) || 0), 0);
  }, [payments, splitMode, totals.totalAmount]);

  const balanceDue = Math.max(0, Number((totals.totalAmount - amountReceived).toFixed(2)));

  function getQty(catalogId: string): number {
    return cart.find((c) => c.catalog_id === catalogId)?.quantity ?? 0;
  }

  function addService(svc: Service) {
    setCart((prev) => {
      const catalogId = `service:${svc.id}`;
      const idx = prev.findIndex((i) => i.catalog_id === catalogId);
      if (idx >= 0) {
        return prev.map((item, i) => (i === idx ? { ...item, quantity: item.quantity + 1 } : item));
      }
      return [
        ...prev,
        {
          catalog_id: catalogId,
          service_id: svc.id,
          product_id: null,
          item_name: svc.name,
          item_type: svc.is_combo ? "combo" : "service",
          quantity: 1,
          unit_price: Number(svc.price),
          unit_cost: 0,
          tax_rate: Number(svc.tax_rate),
        },
      ];
    });
  }

  function addProduct(product: Product) {
    if (product.stock_on_hand <= getQty(`product:${product.id}`)) {
      showToast("error", `No more ${product.name} available in stock.`);
      return;
    }
    setCart((prev) => {
      const catalogId = `product:${product.id}`;
      const idx = prev.findIndex((item) => item.catalog_id === catalogId);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...prev,
        {
          catalog_id: catalogId,
          service_id: null,
          product_id: product.id,
          item_name: product.name,
          item_type: "product",
          quantity: 1,
          unit_price: Number(product.sale_price),
          unit_cost: Number(product.cost_price),
          tax_rate: Number(product.tax_rate),
        },
      ];
    });
  }

  function handleScannedBarcode(value: string) {
    setBarcodeScannerOpen(false);
    setProductSearch(value);
    const match = products.find(
      (product) =>
        product.barcode === value ||
        product.sku.toLocaleLowerCase() === value.toLocaleLowerCase(),
    );
    if (match) {
      addProduct(match);
      setProductSearch("");
    } else {
      showToast("error", "No product matches that barcode or SKU.");
    }
  }

  function updateQty(catalogId: string, delta: number) {
    if (delta > 0 && catalogId.startsWith("product:")) {
      const productId = catalogId.slice("product:".length);
      const product = products.find((candidate) => candidate.id === productId);
      if (product && getQty(catalogId) + delta > product.stock_on_hand) {
        showToast("error", `Only ${product.stock_on_hand} ${product.unit} in stock.`);
        return;
      }
    }
    setCart((prev) =>
      prev
        .map((item) => (item.catalog_id === catalogId ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  async function quickAddCustomer() {
    if (inspectReadOnly) {
      showToast("info", "Read-only inspect mode — tap Allow edits to modify");
      return;
    }
    const cleanName = quickCustName.trim();
    const cleanPhone = quickCustPhone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, "");
    if (!cleanName || phoneDigits.length < 6) {
      showToast("error", "Enter customer name and valid mobile number");
      return;
    }
    const duplicate = customers.find((c) => c.phone.replace(/\D/g, "") === phoneDigits);
    if (duplicate) {
      setSelectedCustomer(duplicate);
      setCustomerModal(false);
      setSearchTerm("");
      showToast("info", `Selected existing customer: ${duplicate.full_name}`);
      return;
    }
    if (fieldCfg?.date_of_birth === "required" && !quickCustDob.trim()) {
      showToast("error", "Date of birth is required");
      return;
    }
    if (fieldCfg?.address === "required" && !quickCustAddress.trim()) {
      showToast("error", "Address is required");
      return;
    }
    if (fieldCfg?.gender === "required" && !quickCustGender.trim()) {
      showToast("error", "Gender is required");
      return;
    }
    if (fieldCfg?.email === "required" && !quickCustEmail.trim()) {
      showToast("error", "Email is required");
      return;
    }
    if (fieldCfg?.notes === "required" && !quickCustNotes.trim()) {
      showToast("error", "Notes are required");
      return;
    }

    const extraPayload = {
      date_of_birth: quickCustDob.trim() || null,
      address: quickCustAddress.trim(),
      gender: quickCustGender.trim(),
      email: quickCustEmail.trim(),
      notes: quickCustNotes.trim(),
    };

    if (isLocal) {
      const created = addLocalCustomer({
        full_name: cleanName,
        phone: cleanPhone,
        ...extraPayload,
        marketing_consent: true,
      });
      setSelectedCustomer(created);
      setQuickCustName("");
      setQuickCustPhone("");
      setQuickCustDob("");
      setQuickCustAddress("");
      setQuickCustGender("");
      setQuickCustEmail("");
      setQuickCustNotes("");
      setCustomerModal(false);
      setSearchTerm("");
      showToast("success", "Customer added & selected");
      return;
    }
    const { data, error } = await supabase
      .from("customers")
      .insert({
        salon_id: activeSalon.id,
        full_name: cleanName,
        phone: cleanPhone,
        ...extraPayload,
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
    setQuickCustDob("");
    setQuickCustAddress("");
    setQuickCustGender("");
    setQuickCustEmail("");
    setQuickCustNotes("");
    setCustomerModal(false);
    setSearchTerm("");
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

  function handleProceedToCheckout() {
    if (inspectReadOnly) {
      showToast("info", "Read-only inspect mode — tap Allow edits to create bills");
      return;
    }
    if (cart.length === 0) {
      showToast("error", "Add at least one service or product");
      return;
    }
    if (!selectedCustomer) {
      if (trimmedSearch.length >= 3) {
        if (isPhoneSearch) {
          setQuickCustPhone(searchDigits);
          setQuickCustName("");
        } else {
          setQuickCustName(trimmedSearch);
          setQuickCustPhone("");
        }
      }
      setCustomerModal(true);
      showToast("error", "Select or add a customer before checkout");
      return;
    }
    setBillSummaryModal(false);
    setStep("payment");
  }

  async function confirmPayment() {
    if (inspectReadOnly) {
      showToast("info", "Read-only inspect mode — tap Allow edits to create bills");
      return;
    }
    if (!selectedCustomer) {
      setStep("pos");
      setCustomerModal(true);
      showToast("error", "Customer name and mobile are required");
      return;
    }
    if (cart.length === 0) return;
    setSubmitting(true);
    const itemsForSave = cart.map((item) => ({
      ...item,
      tax_rate: taxEnabled ? item.tax_rate : 0,
    }));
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
        items: itemsForSave,
        payments: paymentPayload,
        discount_type: discountType,
        discount_value: parsedDiscountInput,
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
      setDiscountValue("");
      setNotes("");
      setSelectedCustomer(null);
      setSplitMode(false);
      setPayments([{ method: "upi", amount: "", reference_no: "" }]);
      setIdempotencyKey(`bill_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      showToast("success", `Bill ${localBill.invoice_number} saved`);
      return;
    }

    const { data, error } = await supabase.rpc("create_catalog_bill", {
      p_salon_id: activeSalon.id,
      p_customer_id: selectedCustomer?.id ?? null,
      p_items: itemsForSave,
      p_payments: paymentPayload,
      p_discount_type: discountType,
      p_discount_value: parsedDiscountInput,
      p_notes: notes,
      p_idempotency_key: idempotencyKey,
      p_apply_tax: taxEnabled,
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
    setDiscountValue("");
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

  const trimmedSearch = searchTerm.trim();
  const searchDigits = trimmedSearch.replace(/\D/g, "");
  const isPhoneSearch = searchDigits.length >= 3 && searchDigits.length >= trimmedSearch.length - 2;
  const filteredCustomers = customers.filter(
    (c) =>
      !trimmedSearch ||
      c.full_name.toLowerCase().includes(trimmedSearch.toLowerCase()) ||
      c.phone.includes(trimmedSearch) ||
      (searchDigits.length >= 3 && c.phone.replace(/\D/g, "").includes(searchDigits)),
  );
  const hasExactCustomerMatch =
    trimmedSearch.length >= 3 &&
    customers.some(
      (c) =>
        (searchDigits.length >= 5 && c.phone.replace(/\D/g, "") === searchDigits) ||
        c.full_name.toLowerCase() === trimmedSearch.toLowerCase(),
    );
  const upiSelected = payments.some((payment) => payment.method === "upi");
  const upiAmount = splitMode
    ? payments
      .filter((payment) => payment.method === "upi")
      .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
    : payments[0]?.method === "upi"
      ? payments[0].amount === ""
        ? totals.totalAmount
        : Number(payments[0].amount) || 0
      : 0;
  const upiPaymentUri = activeSalon?.upi_id
    ? buildUpiPaymentUri(activeSalon.upi_id, activeSalon.name, upiAmount, "Salon bill")
    : null;

  // STEP 3: Payment Recorded Success View
  if (step === "recorded" && recordedBill) {
    return (
      <ScreenShell title="Payment recorded" subtitle={activeSalon?.name}>
        <View className={isDesktop ? "mx-auto mt-4 w-full max-w-xl gap-4" : "mt-4 gap-4"}>
          <Card className="gap-4 p-4">
            <Badge
              label={recordedBill.payment_status === "paid" ? "Paid" : recordedBill.payment_status}
              tone={recordedBill.payment_status === "paid" ? "success" : "warning"}
            />
            <View className="gap-1">
              <Text style={{ color: p.secondary }} className="text-sm font-medium">
                Payment recorded
              </Text>
              <Text style={[tabularStyle, { color: p.ink }]} className="text-3xl font-medium tracking-tight">
                {formatCurrency(recordedBill.total_amount, currency)}
              </Text>
              <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                {recordedBill.invoice_number} · Paid {formatCurrency(recordedBill.paid_amount, currency)}
                {recordedBill.due_amount > 0 ? ` · Due ${formatCurrency(recordedBill.due_amount, currency)}` : ""}
              </Text>
            </View>

            <View className="mt-2 gap-2">
              <Button
                title="View invoice detail"
                onPress={() => {
                  const id = recordedBill.id;
                  setStep("pos");
                  router.push(`/(app)/invoice/${id}` as unknown as Href);
                }}
              />
              <Button
                title={
                  activeSalon?.whatsapp_cloud_enabled
                    ? "Send bill on WhatsApp (Cloud API)"
                    : "Send bill on WhatsApp"
                }
                variant="outline"
                onPress={() => {
                  if (!activeSalon) return;
                  const phone = recordedBill.customers?.phone?.replace(/[^0-9]/g, "") ?? "";
                  const bodyText = buildWhatsAppBillText(activeSalon, recordedBill);
                  if (activeSalon.whatsapp_cloud_enabled && phone) {
                    void supabase.functions
                      .invoke("whatsapp-send", {
                        body: {
                          salon_id: activeSalon.id,
                          to: phone,
                          message: bodyText,
                          bill_id: recordedBill.id,
                        },
                      })
                      .then(({ error: waErr }) => {
                        if (waErr) {
                          const text = encodeURIComponent(bodyText);
                          void Linking.openURL(`https://wa.me/${phone}?text=${text}`);
                        } else {
                          showToast("success", "Bill sent via WhatsApp Cloud API");
                        }
                      });
                    return;
                  }
                  const text = encodeURIComponent(bodyText);
                  void Linking.openURL(
                    phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`,
                  );
                }}
              />
              <Button
                title="New bill"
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
        <View className={isDesktop ? "mx-auto w-full max-w-2xl gap-4" : "gap-4"}>
          {/* Amount To Collect Hero Card */}
          <Card>
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.muted }} className="text-xs font-medium">
                  Amount to collect
                </Text>
                <Text
                  style={[tabularStyle, { color: p.ink }]}
                  className="mt-1 text-3xl font-medium tracking-tight"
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
            {selectedCustomer && (
              <View style={{ borderTopColor: p.border }} className="mt-3 flex-row items-center justify-between border-t pt-3">
                <Text style={{ color: p.secondary }} className="text-xs font-medium" numberOfLines={1}>
                  {selectedCustomer.full_name}
                </Text>
                <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                  {selectedCustomer.phone}
                </Text>
              </View>
            )}
            {(totals.discountAmount > 0 || totals.taxAmount > 0) && (
              <View style={{ borderTopColor: p.border }} className="mt-2 flex-row flex-wrap justify-between gap-x-4 gap-y-1 border-t pt-2">
                <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                  Subtotal {formatCurrency(totals.subtotal, currency)}
                </Text>
                {totals.discountAmount > 0 && (
                  <Text style={[tabularStyle, { color: p.danger }]} className="text-xs font-medium">
                    Discount -{formatCurrency(totals.discountAmount, currency)}
                  </Text>
                )}
                {totals.taxAmount > 0 && (
                  <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                    Tax {formatCurrency(totals.taxAmount, currency)}
                  </Text>
                )}
              </View>
            )}
          </Card>

          {/* Payment Method Selectors */}
          <View className="gap-2">
            <Text style={{ color: p.secondary }} className="px-1 text-xs font-medium">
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
                    borderWidth: 1,
                  }}
                  className="flex-row items-center justify-between gap-2 rounded-xl px-4 py-3 active:opacity-80"
                >
                  <View className="min-w-0 flex-1">
                    <Text style={{ color: p.ink }} className="text-sm font-medium">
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
                borderWidth: 1,
              }}
              className="flex-row items-center justify-between gap-2 rounded-xl px-4 py-3 active:opacity-80"
            >
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">
                  Split
                </Text>
                <Text style={{ color: p.muted }} className="text-xs">
                  Multiple methods
                </Text>
              </View>
              {splitMode && <Badge label="Selected" tone="accent" />}
            </Pressable>
          </View>

          {upiSelected && (
            <Card className="items-center gap-3">
              {upiPaymentUri ? (
                <>
                  <QRCode value={upiPaymentUri} size={190} backgroundColor={p.surface} color={p.ink} />
                  <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                    Scan to pay {formatCurrency(upiAmount, currency)}
                  </Text>
                  <Text style={{ color: p.muted }} className="text-center text-xs">
                    Confirm the payment in your UPI app before recording the bill
                  </Text>
                </>
              ) : (
                <Text style={{ color: p.muted }} className="text-center text-xs">
                  Set a valid UPI ID in Settings to show a payment QR code
                </Text>
              )}
            </Card>
          )}

          {/* Amount Input(s) */}
          <Card className="gap-3">
            {payments.map((pay, idx) => (
              <View key={idx} className="gap-2">
                {splitMode && (
                  <View className="flex-row items-center justify-between">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View className="flex-row gap-2">
                        {PAY_METHODS.map((pm) => (
                          <Pressable
                            key={pm.key}
                            onPress={() =>
                              setPayments((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, method: pm.key } : row)),
                              )
                            }
                            style={{ backgroundColor: pay.method === pm.key ? p.accentSoft : p.surfaceAlt }}
                            className="rounded-md px-3 py-1 active:opacity-80"
                          >
                            <Text style={{ color: pay.method === pm.key ? p.accentText : p.secondary }} className="text-xs font-medium">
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
                  helperText={!splitMode ? "Leave blank for full amount, or enter 0 for due bill" : undefined}
                />
              </View>
            ))}

            <View style={{ borderTopColor: p.border }} className="flex-row justify-between border-t pt-3">
              <Text style={{ color: p.secondary }} className="text-xs">
                Amount received
              </Text>
              <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                {formatCurrency(amountReceived, currency)}
              </Text>
            </View>
            <View className="flex-row justify-between">
              <Text style={{ color: p.secondary }} className="text-xs">
                Balance due
              </Text>
              <Text style={[tabularStyle, { color: balanceDue > 0 ? p.warning : p.success }]} className="text-sm font-medium">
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
          <Text style={{ color: p.muted }} className="text-center text-xs">
            Payment is recorded after confirmation
          </Text>
        </View>
      </ScreenShell>
    );
  }

  const itemCount = cart.reduce((s, c) => s + c.quantity, 0);

  const customerCard = (
    <Card
      style={{
        borderColor: selectedCustomer ? p.border : p.accentSoft,
        backgroundColor: p.surface,
      }}
      className="p-3.5"
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text style={{ color: p.muted, fontWeight: "500" }} className="text-xs">
              Customer
            </Text>
            {!selectedCustomer && <Badge label="Required" tone="accent" />}
          </View>
          <Text
            style={{ color: p.ink, fontWeight: "600" }}
            className="mt-1 text-sm"
            numberOfLines={1}
          >
            {selectedCustomer ? selectedCustomer.full_name : "Select or add customer"}
          </Text>
          {selectedCustomer && (
            <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
              {selectedCustomer.phone}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => setCustomerModal(true)}
          style={{
            backgroundColor: selectedCustomer ? p.accentSoft : p.accent,
            borderRadius: 999,
          }}
          className="shrink-0 px-4 py-2.5 active:opacity-80"
        >
          <Text
            style={{ color: selectedCustomer ? p.accentText : p.onAccent, fontWeight: "600" }}
            className="text-xs"
          >
            {selectedCustomer ? "Change" : "Select / Add"}
          </Text>
        </Pressable>
      </View>
    </Card>
  );

  const summaryControls = (
    <View className="gap-2">
      <View className="flex-row justify-between">
        <Text style={{ color: p.secondary }} className="text-xs">
          Subtotal
        </Text>
        <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
          {formatCurrency(totals.subtotal, currency)}
        </Text>
      </View>
      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text style={{ color: p.secondary }} className="text-xs">
            Manual discount
          </Text>
          <View className="flex-row items-center gap-2">
            {discountValue !== "" && (
              <Pressable onPress={() => setDiscountValue("")} className="active:opacity-70">
                <Text style={{ color: p.muted }} className="text-xs font-medium">
                  Clear
                </Text>
              </Pressable>
            )}
            <Text
              style={[tabularStyle, { color: totals.discountAmount > 0 ? p.danger : p.muted }]}
              className="text-xs font-medium"
            >
              {totals.discountAmount > 0 ? `-${formatCurrency(totals.discountAmount, currency)}` : formatCurrency(0, currency)}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-2">
          {(["fixed", "percent"] as const).map((dt) => (
            <Pressable
              key={dt}
              onPress={() => {
                if (discountType !== dt) {
                  setDiscountType(dt);
                  setDiscountValue("");
                }
              }}
              style={{ backgroundColor: discountType === dt ? p.accent : p.surfaceAlt }}
              className="shrink-0 rounded-lg px-3 py-2.5 active:opacity-80"
            >
              <Text style={{ color: discountType === dt ? p.onAccent : p.ink }} className="text-xs font-medium">
                {dt === "fixed" ? "₹" : "%"}
              </Text>
            </Pressable>
          ))}
          <Input
            value={discountValue}
            onChangeText={(text) => setDiscountValue(sanitizeDiscountInput(text))}
            keyboardType="decimal-pad"
            placeholder={discountType === "fixed" ? "Amount (e.g. 20)" : "Percent (e.g. 10)"}
            containerClassName="min-w-0 flex-1"
          />
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          {(discountType === "fixed" ? ["20", "30", "50", "100"] : ["5", "10", "15", "20"]).map((preset) => {
            const active = discountValue === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => setDiscountValue(active ? "" : preset)}
                style={{
                  backgroundColor: active ? p.accentSoft : p.surfaceAlt,
                  borderColor: active ? p.accent : p.border,
                  borderWidth: 1,
                }}
                className="rounded-md px-2.5 py-1 active:opacity-80"
              >
                <Text
                  style={[tabularStyle, { color: active ? p.accentText : p.secondary }]}
                  className="text-xs font-medium"
                >
                  {discountType === "fixed" ? `₹${preset}` : `${preset}%`}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {discountWasCapped && (
          <Text style={{ color: p.warning }} className="text-xs">
            {discountType === "percent"
              ? "Percent discount capped at 100%"
              : `Discount capped at subtotal (${formatCurrency(totals.subtotal, currency)})`}
          </Text>
        )}
      </View>
      <View className="flex-row items-center justify-between">
        <Pressable
          onPress={() => setTaxEnabled((v) => !v)}
          className="flex-row items-center gap-2 active:opacity-70"
        >
          <Text style={{ color: p.secondary }} className="text-xs">
            Tax
          </Text>
          <View
            style={{ backgroundColor: taxEnabled ? p.accentSoft : p.surfaceAlt }}
            className="rounded-md px-2 py-1"
          >
            <Text style={{ color: taxEnabled ? p.accentText : p.muted }} className="text-xs font-medium">
              {taxEnabled ? "ON" : "OFF"}
            </Text>
          </View>
        </Pressable>
        <Text style={[tabularStyle, { color: p.ink }]} className="text-xs font-medium">
          {formatCurrency(totals.taxAmount, currency)}
        </Text>
      </View>
      <View style={{ borderTopColor: p.border }} className="mt-1 flex-row justify-between border-t pt-2.5">
        <Text style={{ color: p.ink }} className="text-sm font-medium">
          Total ({itemCount} {itemCount === 1 ? "item" : "items"})
        </Text>
        <Text style={[tabularStyle, { color: p.ink }]} className="text-base font-medium">
          {formatCurrency(totals.totalAmount, currency)}
        </Text>
      </View>
    </View>
  );

  // STEP 1: New Bill POS Screen
  return (
    <ScreenShell
      title="New bill"
      subtitle="Billing"
      scroll={false}
      rightSlot={
        <Pressable
          onPress={() => router.push("/(app)/bill-history" as Href)}
          style={{
            backgroundColor: isDesktop ? p.accentSoft : p.surface,
            borderRadius: 999,
          }}
          className="h-9 flex-row items-center gap-1.5 px-3.5 active:opacity-80"
        >
          <Icon name="receipt" size={14} color={p.accent} />
          <Text style={{ color: p.accentText, fontWeight: "600" }} className="text-xs">
            History
          </Text>
        </Pressable>
      }
    >
      <View className={isDesktop ? "flex-1 flex-row gap-6" : "flex-1"}>
        {/* Left POS catalog column (independently scrollable so Checkout stays pinned) */}
        <View className={isDesktop ? "min-w-0 flex-1" : "flex-1"}>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ gap: isDesktop ? 14 : 10, paddingBottom: 16 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {!isDesktop && customerCard}

            <View className="gap-1">
              <Input
                value={searchTerm}
                onChangeText={setSearchTerm}
                placeholder="Search customer or type 5 digits of phone"
                leftIcon="search"
              />
              {trimmedSearch.length >= 3 && (filteredCustomers.length > 0 || !hasExactCustomerMatch) && (
                <Card className="p-2">
                  {filteredCustomers.slice(0, 5).map((cust) => {
                    const phoneMatch =
                      searchDigits.length >= 5 && cust.phone.replace(/\D/g, "").includes(searchDigits);
                    return (
                      <Pressable
                        key={cust.id}
                        onPress={() => {
                          setSelectedCustomer(cust);
                          setSearchTerm("");
                        }}
                        style={{
                          borderBottomColor: p.border,
                          backgroundColor: phoneMatch ? p.accentSoft : "transparent",
                        }}
                        className="flex-row items-center justify-between rounded-lg border-b px-2 py-2.5 last:border-b-0 active:opacity-75"
                      >
                        <View className="min-w-0 flex-1 pr-2">
                          <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                            {cust.full_name}
                          </Text>
                          <Text style={[tabularStyle, { color: phoneMatch ? p.accentText : p.muted }]} className="text-xs">
                            {cust.phone}
                          </Text>
                        </View>
                        <Text style={{ color: p.accentText }} className="text-xs font-medium">
                          {phoneMatch ? "Mobile match" : "Auto-fill"}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {!hasExactCustomerMatch && (
                    <Pressable
                      onPress={() => {
                        if (isPhoneSearch) {
                          setQuickCustPhone(searchDigits);
                          setQuickCustName("");
                        } else {
                          setQuickCustName(trimmedSearch);
                          setQuickCustPhone("");
                        }
                        setCustomerModal(true);
                      }}
                      className="flex-row items-center justify-between px-2 py-2.5 active:opacity-75"
                    >
                      <View className="flex-row items-center gap-2">
                        <Icon name="plus" size={14} color={p.accentText} />
                        <Text style={{ color: p.accentText }} className="text-xs font-medium">
                          Add new customer{isPhoneSearch ? ` (${searchDigits})` : ` "${trimmedSearch}"`}
                        </Text>
                      </View>
                      <Icon name="chevronRight" size={14} color={p.accentText} />
                    </Pressable>
                  )}
                </Card>
              )}
            </View>

            <View className="gap-2">
          {showProductsTab && (
            <LiquidTabs
              value={catalogTab}
              onChange={(next) => setCatalogTab(next)}
              options={[
                { id: "services", label: "Services" },
                { id: "products", label: "Products" },
              ]}
            />
          )}

          {catalogTab === "services" ? (
            <>
              <View className="flex-row items-center justify-between px-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">Services</Text>
                <Pressable onPress={() => router.push("/(app)/services")} className="active:opacity-70">
                  <Text style={{ color: p.accentText }} className="text-xs font-medium">Browse all</Text>
                </Pressable>
              </View>
              {serviceCategories.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                >
                  <Pressable
                    onPress={() => setSelectedCategoryId("all")}
                    style={{
                      backgroundColor: selectedCategoryId === "all" ? p.accent : p.surface,
                      borderColor: selectedCategoryId === "all" ? p.accent : p.border,
                    }}
                    className="rounded-full border px-3.5 py-1.5"
                  >
                    <Text
                      style={{ color: selectedCategoryId === "all" ? p.onAccent : p.ink }}
                      className="text-xs font-medium"
                    >
                      All Services
                    </Text>
                  </Pressable>
                  {serviceCategories.map((cat) => {
                    const active = selectedCategoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        onPress={() => setSelectedCategoryId(cat.id)}
                        style={{
                          backgroundColor: active ? p.accent : p.surface,
                          borderColor: active ? p.accent : p.border,
                        }}
                        className="rounded-full border px-3.5 py-1.5"
                      >
                        <Text
                          style={{ color: active ? p.onAccent : p.ink }}
                          className="text-xs font-medium"
                        >
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {visibleServices.length === 0 ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No active services in this category. Add services in Services &amp; pricing first
                  </Text>
                </Card>
              ) : (
                <View className={isDesktop ? "flex-row flex-wrap gap-3" : "gap-2"}>
                  {visibleServices.map((svc) => {
                    const catalogId = `service:${svc.id}`;
                    const qty = getQty(catalogId);
                    return (
                      <Card
                        key={svc.id}
                        style={isDesktop ? { width: "48.5%" } : undefined}
                        className="p-3"
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <View className="flex-1 flex-row items-center gap-3">
                            <View style={{ backgroundColor: p.surfaceAlt }} className="h-9 w-9 items-center justify-center rounded-lg">
                              <Icon name="sparkles" size={16} color={p.secondary} />
                            </View>
                            <View className="flex-1">
                              <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>{svc.name}</Text>
                              <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">{svc.duration_minutes} min · Tax {svc.tax_rate}%</Text>
                            </View>
                          </View>
                          <View className="shrink-0 flex-row items-center gap-3">
                            <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">{formatCurrency(svc.price, currency)}</Text>
                            {qty === 0 ? (
                              <Pressable onPress={() => addService(svc)} style={{ backgroundColor: p.accentSoft }} className="h-8 w-8 items-center justify-center rounded-lg active:opacity-80">
                                <Icon name="plus" size={14} color={p.accentText} />
                              </Pressable>
                            ) : (
                              <View style={{ backgroundColor: p.accentSoft }} className="flex-row items-center gap-1 rounded-lg px-1 py-1">
                                <Pressable onPress={() => updateQty(catalogId, -1)} className="px-1 active:opacity-70"><Icon name="minus" size={12} color={p.accentText} /></Pressable>
                                <Text style={[tabularStyle, { color: p.accentText }]} className="min-w-[16px] text-center text-xs font-medium">{qty}</Text>
                                <Pressable onPress={() => updateQty(catalogId, 1)} className="px-1 active:opacity-70"><Icon name="plus" size={12} color={p.accentText} /></Pressable>
                              </View>
                            )}
                          </View>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              )}
            </>
          ) : (
            <>
              <View className="flex-row items-center gap-2">
                <View className="min-w-0 flex-1">
                  <Input
                    value={productSearch}
                    onChangeText={setProductSearch}
                    placeholder="Search or scan barcode"
                    leftIcon="search"
                    autoCapitalize="none"
                    onSubmitEditing={() => {
                      const scanned = productSearch.trim();
                      const match = products.find((product) => product.barcode === scanned || product.sku.toLocaleLowerCase() === scanned.toLocaleLowerCase());
                      if (match) {
                        addProduct(match);
                        setProductSearch("");
                      } else {
                        showToast("error", "No product matches that barcode or SKU");
                      }
                    }}
                    returnKeyType="search"
                  />
                </View>
                <Button
                  title="Scan"
                  size="sm"
                  variant="outline"
                  onPress={() => setBarcodeScannerOpen(true)}
                />
              </View>
              {filteredProducts.length === 0 ? (
                <Card>
                  <Text style={{ color: p.muted }} className="text-xs">
                    No products available. Add products in Products &amp; inventory first
                  </Text>
                </Card>
              ) : filteredProducts.map((product) => {
                const catalogId = `product:${product.id}`;
                const qty = getQty(catalogId);
                const stock = Number(product.stock_on_hand);
                const status = getStockStatus(stock, Number(product.reorder_level));
                const soldOut = status === "out";
                return (
                  <Card key={product.id} className="p-3">
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="min-w-0 flex-1">
                        <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>{product.name}</Text>
                        <Text style={[tabularStyle, { color: status === "out" ? p.danger : status === "low" ? p.warning : p.muted }]} className="text-xs">
                          {stock} {product.unit} · {status === "out" ? "Out of stock" : status === "low" ? "Low stock" : "In stock"}
                        </Text>
                      </View>
                      <View className="shrink-0 flex-row items-center gap-3">
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">{formatCurrency(product.sale_price, currency)}</Text>
                        {qty === 0 ? (
                          <Pressable
                            disabled={soldOut}
                            onPress={() => addProduct(product)}
                            style={{ backgroundColor: soldOut ? p.surfaceAlt : p.accentSoft, opacity: soldOut ? 0.5 : 1 }}
                            className="h-8 w-8 items-center justify-center rounded-lg active:opacity-80"
                          >
                            <Icon name="plus" size={14} color={soldOut ? p.muted : p.accentText} />
                          </Pressable>
                        ) : (
                          <View style={{ backgroundColor: p.accentSoft }} className="flex-row items-center gap-1 rounded-lg px-1 py-1">
                            <Pressable onPress={() => updateQty(catalogId, -1)} className="px-1 active:opacity-70"><Icon name="minus" size={12} color={p.accentText} /></Pressable>
                            <Text style={[tabularStyle, { color: p.accentText }]} className="min-w-[16px] text-center text-xs font-medium">{qty}</Text>
                            <Pressable onPress={() => updateQty(catalogId, 1)} className="px-1 active:opacity-70"><Icon name="plus" size={12} color={p.accentText} /></Pressable>
                          </View>
                        )}
                      </View>
                    </View>
                  </Card>
                );
              })}
            </>
          )}
            </View>
          </ScrollView>
        </View>

        {/* Right pinned checkout panel on desktop */}
        {isDesktop && (
          <View className="w-[390px] shrink-0 gap-3">
            {customerCard}

            <Card className="flex-1 gap-2 p-4">
              <Text style={{ color: p.ink }} className="text-sm font-medium">
                Selected items ({itemCount})
              </Text>
              {cart.length === 0 ? (
                <View className="flex-1 items-center justify-center py-8">
                  <Text style={{ color: p.muted }} className="text-xs">
                    Tap a service on the left to add it to this bill
                  </Text>
                </View>
              ) : (
                <ScrollView
                  className="flex-1"
                  contentContainerStyle={{ gap: 8 }}
                  showsVerticalScrollIndicator={false}
                >
                  {cart.map((item) => (
                    <View
                      key={item.catalog_id}
                      style={{ borderBottomColor: p.border }}
                      className="flex-row items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0"
                    >
                      <View className="min-w-0 flex-1">
                        <Text style={{ color: p.ink }} className="text-xs font-medium" numberOfLines={1}>
                          {item.item_name}
                        </Text>
                        <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                          {formatCurrency(item.unit_price, currency)} × {item.quantity}
                        </Text>
                      </View>
                      <View className="shrink-0 flex-row items-center gap-2">
                        <View style={{ backgroundColor: p.surfaceAlt }} className="flex-row items-center gap-1 rounded-lg px-1 py-1">
                          <Pressable onPress={() => updateQty(item.catalog_id, -1)} className="px-1 active:opacity-70">
                            <Icon name="minus" size={12} color={p.ink} />
                          </Pressable>
                          <Text style={[tabularStyle, { color: p.ink }]} className="min-w-[14px] text-center text-xs font-medium">
                            {item.quantity}
                          </Text>
                          <Pressable onPress={() => updateQty(item.catalog_id, 1)} className="px-1 active:opacity-70">
                            <Icon name="plus" size={12} color={p.ink} />
                          </Pressable>
                        </View>
                        <Text style={[tabularStyle, { color: p.ink }]} className="min-w-[64px] text-right text-xs font-medium">
                          {formatCurrency(item.unit_price * item.quantity, currency)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </ScrollView>
              )}
            </Card>

            <Card className="gap-3 p-4">
              {summaryControls}
              <Button
                title={
                  inspectReadOnly
                    ? "Read-only inspect mode"
                    : !selectedCustomer
                      ? "Select customer & checkout"
                      : `Checkout · ${formatCurrency(totals.totalAmount, currency)}`
                }
                size="lg"
                disabled={cart.length === 0 || inspectReadOnly}
                onPress={handleProceedToCheckout}
              />
            </Card>
          </View>
        )}
      </View>

      {/* Floating checkout bar resting cleanly above the mobile pill navbar */}
      {!isDesktop && (
        <View
          style={{
            backgroundColor: p.surface,
            borderColor: p.border,
            borderRadius: 24,
            marginBottom: Math.max(insets.bottom, 12) + 80,
            marginTop: 8,
            shadowColor: p.ink,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.08,
            shadowRadius: 16,
            elevation: 6,
          }}
          className="flex-row items-center justify-between gap-3 border px-4 py-3"
        >
          <Pressable
            onPress={() => setBillSummaryModal(true)}
            className="min-w-0 flex-1 active:opacity-75"
          >
            <View className="flex-row items-center gap-2">
              <Text style={[tabularStyle, { color: p.ink }]} className="text-base font-medium">
                {formatCurrency(totals.totalAmount, currency)}
              </Text>
              <Text style={{ color: p.muted }} className="text-xs">
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </Text>
            </View>
            <Text style={{ color: p.accentText }} className="text-xs font-medium" numberOfLines={1}>
              {selectedCustomer
                ? `${selectedCustomer.full_name} · Edit discount / tax`
                : "Tap to review · Customer required"}
            </Text>
          </Pressable>
          <Button
            title={
              inspectReadOnly
                ? "Read-only"
                : !selectedCustomer && cart.length > 0
                  ? "Next: Customer"
                  : "Checkout"
            }
            size="md"
            disabled={cart.length === 0 || inspectReadOnly}
            onPress={handleProceedToCheckout}
          />
        </View>
      )}

      {/* Mobile Bill Summary & Discount/Tax Modal */}
      <ModalSheet
        visible={billSummaryModal}
        title="Bill summary"
        onClose={() => setBillSummaryModal(false)}
      >
        <View className="gap-4 pb-4">
          {customerCard}
          {cart.length > 0 && (
            <View className="gap-2">
              {cart.map((item) => (
                <View
                  key={item.catalog_id}
                  style={{ borderBottomColor: p.border }}
                  className="flex-row items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0"
                >
                  <Text style={{ color: p.ink }} className="min-w-0 flex-1 text-sm font-medium" numberOfLines={1}>
                    {item.item_name}
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <View style={{ backgroundColor: p.surfaceAlt }} className="flex-row items-center gap-1 rounded-lg px-1 py-1">
                      <Pressable onPress={() => updateQty(item.catalog_id, -1)} className="px-1 active:opacity-70">
                        <Icon name="minus" size={12} color={p.ink} />
                      </Pressable>
                      <Text style={[tabularStyle, { color: p.ink }]} className="min-w-[14px] text-center text-xs font-medium">
                        {item.quantity}
                      </Text>
                      <Pressable onPress={() => updateQty(item.catalog_id, 1)} className="px-1 active:opacity-70">
                        <Icon name="plus" size={12} color={p.ink} />
                      </Pressable>
                    </View>
                    <Text style={[tabularStyle, { color: p.ink }]} className="min-w-[64px] text-right text-xs font-medium">
                      {formatCurrency(item.unit_price * item.quantity, currency)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}
          <Card className="p-3">{summaryControls}</Card>
          <Button
            title={
              !selectedCustomer
                ? "Select customer & checkout"
                : `Checkout · ${formatCurrency(totals.totalAmount, currency)}`
            }
            size="lg"
            disabled={cart.length === 0 || inspectReadOnly}
            onPress={handleProceedToCheckout}
          />
        </View>
      </ModalSheet>

      {/* Customer Picker & Quick Add Modal */}
      <ModalSheet visible={customerModal} title="Select customer (required)" onClose={() => setCustomerModal(false)}>
        <View className="gap-3 pb-4">
          {filteredCustomers.slice(0, 15).map((c) => (
            <Pressable
              key={c.id}
              onPress={() => {
                setSelectedCustomer(c);
                setCustomerModal(false);
              }}
              style={{ borderColor: p.border }}
              className="flex-row items-center justify-between gap-2 rounded-xl border p-3 active:opacity-80"
            >
              <View className="min-w-0 flex-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>
                  {c.full_name}
                </Text>
                <Text style={[tabularStyle, { color: p.muted }]} className="text-xs">
                  {c.phone}
                </Text>
              </View>
              {selectedCustomer?.id === c.id && <Badge label="Selected" tone="accent" />}
            </Pressable>
          ))}

          <View style={{ borderTopColor: p.border }} className="mt-2 gap-3 border-t pt-3">
            <Text style={{ color: p.ink }} className="text-sm font-medium">
              Quick add new customer
            </Text>
            <Input value={quickCustName} onChangeText={setQuickCustName} placeholder="Full name *" />
            <Input value={quickCustPhone} onChangeText={setQuickCustPhone} placeholder="Mobile number *" keyboardType="phone-pad" />
            {fieldCfg?.gender && fieldCfg.gender !== "off" && (
              <Input
                value={quickCustGender}
                onChangeText={setQuickCustGender}
                placeholder={`Gender${fieldCfg.gender === "required" ? " *" : ""}`}
              />
            )}
            {fieldCfg?.date_of_birth && fieldCfg.date_of_birth !== "off" && (
              <Input
                value={quickCustDob}
                onChangeText={setQuickCustDob}
                placeholder={`Date of birth (YYYY-MM-DD)${fieldCfg.date_of_birth === "required" ? " *" : ""}`}
              />
            )}
            {fieldCfg?.address && fieldCfg.address !== "off" && (
              <Input
                value={quickCustAddress}
                onChangeText={setQuickCustAddress}
                placeholder={`Address${fieldCfg.address === "required" ? " *" : ""}`}
              />
            )}
            {fieldCfg?.email && fieldCfg.email !== "off" && (
              <Input
                value={quickCustEmail}
                onChangeText={setQuickCustEmail}
                placeholder={`Email${fieldCfg.email === "required" ? " *" : ""}`}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            )}
            {fieldCfg?.notes && fieldCfg.notes !== "off" && (
              <Input
                value={quickCustNotes}
                onChangeText={setQuickCustNotes}
                placeholder={`Notes${fieldCfg.notes === "required" ? " *" : ""}`}
              />
            )}
            <Button title="Add & select" size="sm" onPress={() => void quickAddCustomer()} />
          </View>
        </View>
      </ModalSheet>
      <BarcodeScannerModal
        visible={barcodeScannerOpen}
        onClose={() => setBarcodeScannerOpen(false)}
        onScanned={handleScannedBarcode}
      />
    </ScreenShell>
  );
}
