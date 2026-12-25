import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { useLocalInventoryStore } from "@/stores/localInventory";
import { useTheme } from "@/theme/useTheme";
import { tabularStyle } from "@/theme/tokens";
import { formatCurrency } from "@/lib/math";
import { getStockStatus } from "@/lib/inventory";
import { Product, ProductCategory, Purchase, PurchaseItem, StockMovement, Supplier } from "@/types/database";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { isFeatureAllowed } from "@/lib/accessGrants";
import { ScreenShell } from "@/components/ui/ScreenShell";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ModalSheet } from "@/components/ui/ModalSheet";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { StatCard } from "@/components/ui/StatCard";

type InventoryTab = "products" | "purchases" | "suppliers" | "movements";
type PurchaseDraftItem = {
  product_id: string;
  quantity: string;
  unit_cost: string;
  tax_rate: string;
};

const TABS: Array<{ key: InventoryTab; label: string }> = [
  { key: "products", label: "Products" },
  { key: "purchases", label: "Purchases" },
  { key: "suppliers", label: "Suppliers" },
  { key: "movements", label: "Stock history" },
];

export default function InventoryScreen() {
  const activeSalon = useAppStore((state) => state.activeSalon);
  const activeRole = useAppStore((state) => state.activeRole);
  const allowedFeatures = useAppStore((state) => state.allowedFeatures);
  const showToast = useAppStore((state) => state.showToast);
  const p = useTheme();
  const qc = useQueryClient();
  const isLocal = !activeSalon;
  const canManage = isLocal || activeRole === "salon_owner" || activeRole === "salon_manager";
  const canView = isFeatureAllowed(allowedFeatures, "inventory");
  const currency = activeSalon?.currency ?? "INR";

  const localProducts = useLocalInventoryStore((state) => state.products);
  const localCategories = useLocalInventoryStore((state) => state.categories);
  const localSuppliers = useLocalInventoryStore((state) => state.suppliers);
  const localPurchases = useLocalInventoryStore((state) => state.purchases);
  const localPurchaseItems = useLocalInventoryStore((state) => state.purchaseItems);
  const localMovements = useLocalInventoryStore((state) => state.movements);
  const addLocalCategory = useLocalInventoryStore((state) => state.addCategory);
  const addLocalProduct = useLocalInventoryStore((state) => state.addProduct);
  const updateLocalProduct = useLocalInventoryStore((state) => state.updateProduct);
  const addLocalSupplier = useLocalInventoryStore((state) => state.addSupplier);
  const receiveLocalPurchase = useLocalInventoryStore((state) => state.receivePurchase);
  const adjustLocalStock = useLocalInventoryStore((state) => state.adjustStock);
  const returnLocalPurchase = useLocalInventoryStore((state) => state.returnPurchase);

  const [tab, setTab] = useState<InventoryTab>("products");
  const [search, setSearch] = useState("");
  const [productSheet, setProductSheet] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productName, setProductName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [costPrice, setCostPrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [taxRate, setTaxRate] = useState(String(activeSalon?.default_tax_rate ?? 18));
  const [reorderLevel, setReorderLevel] = useState("0");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustment, setAdjustment] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");

  const [supplierSheet, setSupplierSheet] = useState(false);
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");

  const [purchaseSheet, setPurchaseSheet] = useState(false);
  const [purchaseSupplierId, setPurchaseSupplierId] = useState<string | null>(null);
  const [purchaseInvoice, setPurchaseInvoice] = useState("");
  const [purchaseItemsDraft, setPurchaseItemsDraft] = useState<PurchaseDraftItem[]>([]);
  const [draftProductId, setDraftProductId] = useState("");
  const [draftQuantity, setDraftQuantity] = useState("1");
  const [draftUnitCost, setDraftUnitCost] = useState("");
  const [draftTaxRate, setDraftTaxRate] = useState(String(activeSalon?.default_tax_rate ?? 18));
  const [purchasePaid, setPurchasePaid] = useState("0");
  const [purchaseNotes, setPurchaseNotes] = useState("");

  const [returnPurchaseTarget, setReturnPurchaseTarget] = useState<Purchase | null>(null);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState("");

  const remoteProductsQuery = useQuery({
    queryKey: ["inventory_products", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("name")
        .limit(500);
      if (error) throw error;
      return data as Product[];
    },
  });
  const remoteCategoriesQuery = useQuery({
    queryKey: ["inventory_categories", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("product_categories")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("name");
      if (error) throw error;
      return data as ProductCategory[];
    },
  });
  const remoteSuppliersQuery = useQuery({
    queryKey: ["inventory_suppliers", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("suppliers")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("name");
      if (error) throw error;
      return data as Supplier[];
    },
  });
  const remotePurchasesQuery = useQuery({
    queryKey: ["inventory_purchases", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchases")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as Purchase[];
    },
  });
  const remotePurchaseItemsQuery = useQuery({
    queryKey: ["inventory_purchase_items", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_items")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .limit(500);
      if (error) throw error;
      return data as PurchaseItem[];
    },
  });
  const remoteMovementsQuery = useQuery({
    queryKey: ["inventory_movements", activeSalon?.id],
    enabled: Boolean(activeSalon?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stock_movements")
        .select("*")
        .eq("salon_id", activeSalon!.id)
        .order("created_at", { ascending: false })
        .limit(150);
      if (error) throw error;
      return data as StockMovement[];
    },
  });

  const products = isLocal ? localProducts : remoteProductsQuery.data ?? [];
  const categories = isLocal ? localCategories : remoteCategoriesQuery.data ?? [];
  const suppliers = isLocal ? localSuppliers : remoteSuppliersQuery.data ?? [];
  const purchases = isLocal ? localPurchases : remotePurchasesQuery.data ?? [];
  const purchaseItems = isLocal ? localPurchaseItems : remotePurchaseItemsQuery.data ?? [];
  const movements = isLocal ? localMovements : remoteMovementsQuery.data ?? [];
  const productLoading = !isLocal && remoteProductsQuery.isLoading;
  const remoteLoadError = [
    remoteProductsQuery.error,
    remoteCategoriesQuery.error,
    remoteSuppliersQuery.error,
    remotePurchasesQuery.error,
    remotePurchaseItemsQuery.error,
    remoteMovementsQuery.error,
  ].find((error) => error !== null);
  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return products.filter((product) => {
      if (!product.is_active) return false;
      return (
        !query ||
        product.name.toLocaleLowerCase().includes(query) ||
        product.sku.toLocaleLowerCase().includes(query) ||
        product.barcode.includes(query)
      );
    });
  }, [products, search]);

  function invalidateInventory() {
    if (activeSalon) {
      void Promise.all([
        qc.invalidateQueries({ queryKey: ["inventory_products", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["inventory_categories", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["inventory_suppliers", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["inventory_purchases", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["inventory_purchase_items", activeSalon.id] }),
        qc.invalidateQueries({ queryKey: ["inventory_movements", activeSalon.id] }),
      ]);
    }
  }

  function openNewProduct() {
    setEditingProduct(null);
    setProductName("");
    setSku("");
    setBarcode("");
    setUnit("pcs");
    setCostPrice("");
    setSalePrice("");
    setTaxRate(String(activeSalon?.default_tax_rate ?? 18));
    setReorderLevel("0");
    setCategoryId(null);
    setNewCategory("");
    setProductSheet(true);
  }

  function openEditProduct(product: Product) {
    setEditingProduct(product);
    setProductName(product.name);
    setSku(product.sku);
    setBarcode(product.barcode);
    setUnit(product.unit);
    setCostPrice(String(product.cost_price));
    setSalePrice(String(product.sale_price));
    setTaxRate(String(product.tax_rate));
    setReorderLevel(String(product.reorder_level));
    setCategoryId(product.category_id);
    setNewCategory("");
    setProductSheet(true);
  }

  async function saveProduct() {
    const cleanName = productName.trim();
    const parsedCost = Number(costPrice);
    const parsedSale = Number(salePrice);
    const parsedTax = Number(taxRate);
    const parsedReorder = Number(reorderLevel);
    if (cleanName.length < 2) {
      showToast("error", "Product name must be at least 2 characters.");
      return;
    }
    if (
      !Number.isFinite(parsedCost) ||
      parsedCost < 0 ||
      !Number.isFinite(parsedSale) ||
      parsedSale < 0 ||
      !Number.isFinite(parsedTax) ||
      parsedTax < 0 ||
      parsedTax > 100 ||
      !Number.isFinite(parsedReorder) ||
      parsedReorder < 0
    ) {
      showToast("error", "Enter valid prices, tax, and reorder quantity.");
      return;
    }

    setSaving(true);
    try {
      let resolvedCategoryId = categoryId;
      const categoryName = newCategory.trim();
      if (categoryName) {
        if (isLocal) {
          resolvedCategoryId = addLocalCategory(categoryName).id;
        } else {
          const existing = categories.find(
            (category) => category.name.toLocaleLowerCase() === categoryName.toLocaleLowerCase(),
          );
          if (existing) {
            resolvedCategoryId = existing.id;
          } else {
            const { data, error } = await supabase
              .from("product_categories")
              .insert({ salon_id: activeSalon!.id, name: categoryName })
              .select("*")
              .single();
            if (error) throw error;
            resolvedCategoryId = (data as ProductCategory).id;
          }
        }
      }

      const payload = {
        category_id: resolvedCategoryId,
        name: cleanName,
        description: "",
        sku: sku.trim(),
        barcode: barcode.trim(),
        unit: unit.trim() || "pcs",
        cost_price: parsedCost,
        sale_price: parsedSale,
        tax_rate: parsedTax,
        reorder_level: parsedReorder,
        image_url: editingProduct?.image_url ?? "",
        is_active: true,
      };
      if (isLocal) {
        if (editingProduct) updateLocalProduct(editingProduct.id, payload);
        else addLocalProduct({ ...payload, stock_on_hand: 0 });
      } else if (editingProduct) {
        const { error } = await supabase
          .from("products")
          .update(payload)
          .eq("id", editingProduct.id)
          .eq("salon_id", activeSalon!.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("products")
          .insert({ ...payload, stock_on_hand: 0, salon_id: activeSalon!.id });
        if (error) throw error;
      }
      setProductSheet(false);
      invalidateInventory();
      showToast("success", editingProduct ? "Product updated." : "Product added.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not save product.");
    } finally {
      setSaving(false);
    }
  }

  async function saveStockAdjustment() {
    if (!adjustProduct) return;
    const change = Number(adjustment);
    if (!Number.isFinite(change) || change === 0 || adjustmentReason.trim().length < 2) {
      showToast("error", "Enter a non-zero quantity and reason.");
      return;
    }
    setSaving(true);
    try {
      if (isLocal) {
        adjustLocalStock(adjustProduct.id, change, adjustmentReason);
      } else {
        const { error } = await supabase.rpc("adjust_inventory_stock", {
          p_product_id: adjustProduct.id,
          p_quantity_change: change,
          p_reason: adjustmentReason.trim(),
        });
        if (error) throw error;
      }
      setAdjustProduct(null);
      setAdjustment("");
      setAdjustmentReason("");
      invalidateInventory();
      showToast("success", "Stock updated.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not update stock.");
    } finally {
      setSaving(false);
    }
  }

  function openNewPurchase() {
    setPurchaseSupplierId(null);
    setPurchaseInvoice("");
    setPurchaseItemsDraft([]);
    setDraftProductId("");
    setDraftQuantity("1");
    setDraftUnitCost("");
    setDraftTaxRate(String(activeSalon?.default_tax_rate ?? 18));
    setPurchasePaid("0");
    setPurchaseNotes("");
    setPurchaseSheet(true);
  }

  function addPurchaseDraftItem() {
    const product = products.find((candidate) => candidate.id === draftProductId);
    const quantity = Number(draftQuantity);
    const cost = Number(draftUnitCost || product?.cost_price);
    const tax = Number(draftTaxRate);
    if (!product || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(cost) || cost < 0 ||
      !Number.isFinite(tax) || tax < 0 || tax > 100) {
      showToast("error", "Select a product and enter valid quantity, cost, and tax.");
      return;
    }
    setPurchaseItemsDraft((items) => [
      ...items,
      {
        product_id: product.id,
        quantity: String(quantity),
        unit_cost: String(cost),
        tax_rate: String(tax),
      },
    ]);
    setDraftProductId("");
    setDraftQuantity("1");
    setDraftUnitCost("");
  }

  const purchaseTotal = purchaseItemsDraft.reduce((sum, item) => {
    const base = Number(item.quantity) * Number(item.unit_cost);
    return sum + base + base * (Number(item.tax_rate) / 100);
  }, 0);

  async function savePurchase() {
    if (purchaseItemsDraft.length === 0) {
      showToast("error", "Add at least one product to the purchase.");
      return;
    }
    setSaving(true);
    try {
      const items = purchaseItemsDraft.map((item) => ({
        product_id: item.product_id,
        quantity: Number(item.quantity),
        unit_cost: Number(item.unit_cost),
        tax_rate: Number(item.tax_rate),
      }));
      if (isLocal) {
        receiveLocalPurchase({
          supplier_id: purchaseSupplierId,
          invoice_number: purchaseInvoice,
          items,
          amount_paid: Number(purchasePaid),
          notes: purchaseNotes,
        });
      } else {
        const { error } = await supabase.rpc("receive_inventory_purchase", {
          p_salon_id: activeSalon!.id,
          p_supplier_id: purchaseSupplierId,
          p_invoice_number: purchaseInvoice.trim(),
          p_items: items,
          p_amount_paid: Number(purchasePaid),
          p_notes: purchaseNotes.trim(),
        });
        if (error) throw error;
      }
      setPurchaseSheet(false);
      invalidateInventory();
      showToast("success", "Purchase recorded and stock received.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not record purchase.");
    } finally {
      setSaving(false);
    }
  }

  async function saveSupplier() {
    if (supplierName.trim().length < 2) {
      showToast("error", "Supplier name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: supplierName.trim(),
        phone: supplierPhone.trim(),
        email: supplierEmail.trim(),
        address: supplierAddress.trim(),
        tax_number: "",
        notes: "",
        is_active: true,
      };
      if (isLocal) {
        addLocalSupplier(payload);
      } else {
        const { error } = await supabase
          .from("suppliers")
          .insert({ ...payload, salon_id: activeSalon!.id });
        if (error) throw error;
      }
      setSupplierSheet(false);
      setSupplierName("");
      setSupplierPhone("");
      setSupplierEmail("");
      setSupplierAddress("");
      invalidateInventory();
      showToast("success", "Supplier added.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not add supplier.");
    } finally {
      setSaving(false);
    }
  }

  async function savePurchaseReturn() {
    if (!returnPurchaseTarget) return;
    const items = purchaseItems
      .filter((item) => item.purchase_id === returnPurchaseTarget.id)
      .map((item) => ({
        purchase_item_id: item.id,
        quantity: Number(returnQuantities[item.id] ?? 0),
      }))
      .filter((item) => item.quantity > 0);
    if (items.length === 0 || returnReason.trim().length < 2) {
      showToast("error", "Select return quantities and enter a reason.");
      return;
    }
    setSaving(true);
    try {
      if (isLocal) {
        returnLocalPurchase(returnPurchaseTarget.id, items, returnReason);
      } else {
        const { error } = await supabase.rpc("record_purchase_return", {
          p_purchase_id: returnPurchaseTarget.id,
          p_items: items,
          p_reason: returnReason.trim(),
        });
        if (error) throw error;
      }
      setReturnPurchaseTarget(null);
      setReturnQuantities({});
      setReturnReason("");
      invalidateInventory();
      showToast("success", "Purchase return recorded.");
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "Could not record return.");
    } finally {
      setSaving(false);
    }
  }

  const headerActions = canManage ? (
    <View className="flex-row gap-2">
      {tab === "products" && <Button title="Add product" size="sm" onPress={openNewProduct} />}
      {tab === "purchases" && <Button title="Receive stock" size="sm" onPress={openNewPurchase} />}
      {tab === "suppliers" && <Button title="Add supplier" size="sm" onPress={() => setSupplierSheet(true)} />}
    </View>
  ) : null;

  if (!canView) {
    return (
      <ScreenShell title="Products & inventory" showBack>
        <EmptyState title="Access restricted" subtitle="Your account does not have inventory access." />
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Products & inventory"
      subtitle="Retail stock, suppliers, and purchases"
      showBack
      rightSlot={headerActions}
    >
      <View className="gap-4">
        {!isLocal && remoteLoadError && (
          <Card className="gap-2">
            <Text style={{ color: p.danger }} className="text-sm font-medium">
              Inventory data could not be loaded
            </Text>
            <Text style={{ color: p.secondary }} className="text-xs">
              {remoteLoadError instanceof Error ? remoteLoadError.message : "The inventory request failed"}
            </Text>
            <Button title="Retry" size="sm" variant="outline" onPress={invalidateInventory} />
          </Card>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="flex-row gap-2">
            {TABS.map((item) => {
              const active = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setTab(item.key)}
                  style={{
                    backgroundColor: active ? p.accent : p.surface,
                    borderColor: active ? p.accent : p.border,
                  }}
                  className="rounded-lg border px-3 py-2 active:opacity-80"
                >
                  <Text style={{ color: active ? p.onAccent : p.ink }} className="text-xs font-medium">
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {tab === "products" && (
          <View className="gap-3">
            <Input
              value={search}
              onChangeText={setSearch}
              placeholder="Search or scan barcode"
              leftIcon="search"
              autoCapitalize="none"
            />
            <View className="flex-row gap-3">
              <StatCard
                label="Active products"
                value={String(products.filter((item) => item.is_active).length)}
              />
              <StatCard
                label="Low / out of stock"
                value={String(
                  products.filter((item) => item.is_active && getStockStatus(item.stock_on_hand, item.reorder_level) !== "in").length,
                )}
                tone={
                  products.some((item) => item.is_active && getStockStatus(item.stock_on_hand, item.reorder_level) !== "in")
                    ? "danger"
                    : "default"
                }
              />
            </View>
            <Button
              title="Inventory and profit reports"
              size="sm"
              variant="outline"
              onPress={() => router.push("/(app)/inventory-report")}
            />
            {productLoading ? (
              <View className="gap-2"><SkeletonCard lines={2} /><SkeletonCard lines={2} /></View>
            ) : filteredProducts.length === 0 ? (
              <EmptyState
                title="No products found"
                subtitle={search ? "Try another name, SKU, or barcode" : "Add a product to start tracking retail stock"}
              />
            ) : (
              <View className="gap-2">
                {filteredProducts.map((product) => {
                  const stockStatus = getStockStatus(product.stock_on_hand, product.reorder_level);
                  const category = categories.find((item) => item.id === product.category_id);
                  return (
                    <Card key={product.id} className="gap-3 p-4">
                      <View className="flex-row items-start justify-between gap-3">
                        <View className="min-w-0 flex-1">
                          <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>{product.name}</Text>
                          <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                            {[category?.name, product.sku && `SKU ${product.sku}`, product.barcode && `Barcode ${product.barcode}`]
                              .filter(Boolean).join(" · ") || "Uncategorized"}
                          </Text>
                        </View>
                        <Badge
                          label={stockStatus === "out" ? "Out of stock" : stockStatus === "low" ? "Low stock" : "In stock"}
                          tone={stockStatus === "out" ? "danger" : stockStatus === "low" ? "warning" : "success"}
                        />
                      </View>
                      <View className="flex-row items-center justify-between">
                        <Text style={{ color: p.muted }} className="text-xs">
                          Stock: <Text style={[tabularStyle, { color: p.ink, fontWeight: "500" }]}>{product.stock_on_hand} {product.unit}</Text>
                        </Text>
                        <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">
                          {formatCurrency(product.sale_price, currency)}
                        </Text>
                      </View>
                      {canManage && (
                        <View className="flex-row gap-2">
                          <Button title="Adjust stock" size="sm" variant="outline" className="flex-1" onPress={() => {
                            setAdjustProduct(product);
                            setAdjustment("");
                            setAdjustmentReason("");
                          }} />
                          <Button title="Edit" size="sm" variant="secondary" className="flex-1" onPress={() => openEditProduct(product)} />
                        </View>
                      )}
                    </Card>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {tab === "purchases" && (
          <View className="gap-3">
            {purchases.length === 0 ? (
              <EmptyState title="No purchases yet" subtitle="Receive a supplier delivery to increase stock" />
            ) : purchases.map((purchase) => {
              const supplier = suppliers.find((item) => item.id === purchase.supplier_id);
              return (
                <Card key={purchase.id} className="gap-3 p-4">
                  <View className="flex-row items-start justify-between gap-3">
                    <View className="flex-1">
                      <Text style={{ color: p.ink }} className="text-sm font-medium">
                        {purchase.invoice_number || "Purchase"} · {supplier?.name ?? "No supplier"}
                      </Text>
                      <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                        {new Date(purchase.created_at).toLocaleDateString()} · {purchase.payment_status}
                      </Text>
                    </View>
                    <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">{formatCurrency(purchase.total_amount, currency)}</Text>
                  </View>
                  <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                    Paid {formatCurrency(purchase.amount_paid, currency)} · Returned {formatCurrency(purchase.returned_amount, currency)}
                  </Text>
                  {canManage && (
                    <Button title="Record supplier return" size="sm" variant="outline" onPress={() => {
                      setReturnPurchaseTarget(purchase);
                      setReturnQuantities({});
                      setReturnReason("");
                    }} />
                  )}
                </Card>
              );
            })}
          </View>
        )}

        {tab === "suppliers" && (
          <View className="gap-2">
            {suppliers.length === 0 ? (
              <EmptyState title="No suppliers yet" subtitle="Add suppliers to organize stock purchases and returns" />
            ) : suppliers.map((supplier) => (
              <Card key={supplier.id} className="gap-1 p-4">
                <Text style={{ color: p.ink }} className="text-sm font-medium">{supplier.name}</Text>
                <Text style={[tabularStyle, { color: p.secondary }]} className="text-xs">
                  {[supplier.phone, supplier.email].filter(Boolean).join(" · ") || "No contact details"}
                </Text>
                {!!supplier.address && <Text style={{ color: p.muted }} className="text-xs">{supplier.address}</Text>}
              </Card>
            ))}
          </View>
        )}

        {tab === "movements" && (
          <View className="gap-2">
            {movements.length === 0 ? (
              <EmptyState title="No stock movements yet" subtitle="Purchases and manual adjustments appear here" />
            ) : movements.slice(0, 100).map((movement) => {
              const product = products.find((item) => item.id === movement.product_id);
              return (
                <Card key={movement.id} className="flex-row items-center justify-between gap-3 p-4">
                  <View className="min-w-0 flex-1">
                    <Text style={{ color: p.ink }} className="text-sm font-medium" numberOfLines={1}>{product?.name ?? "Product"}</Text>
                    <Text style={[tabularStyle, { color: p.muted }]} className="mt-1 text-xs">
                      {movement.movement_type.replace("_", " ")} · {new Date(movement.created_at).toLocaleDateString()}
                    </Text>
                    {!!movement.reason && <Text style={{ color: p.secondary }} className="mt-1 text-xs">{movement.reason}</Text>}
                  </View>
                  <Text style={[tabularStyle, { color: movement.quantity_change < 0 ? p.danger : p.success }]} className="text-sm font-medium">
                    {movement.quantity_change > 0 ? "+" : ""}{movement.quantity_change}
                  </Text>
                </Card>
              );
            })}
          </View>
        )}
      </View>

      <ModalSheet
        visible={productSheet}
        title={editingProduct ? "Edit product" : "Add product"}
        onClose={() => setProductSheet(false)}
      >
        <View className="gap-3 pb-3">
          <Input label="Product name" required value={productName} onChangeText={setProductName} maxLength={160} />
          <Input label="SKU" value={sku} onChangeText={setSku} maxLength={80} autoCapitalize="characters" />
          <View className="flex-row items-end gap-2">
            <Input label="Barcode" value={barcode} onChangeText={setBarcode} maxLength={120} keyboardType="number-pad" containerClassName="flex-1" />
            <Button title="Scan" size="sm" variant="outline" onPress={() => setScannerOpen(true)} />
          </View>
          <Input label="Unit (pcs, kg, ltr…)" value={unit} onChangeText={setUnit} maxLength={24} />
          <View className="flex-row gap-2">
            <Input label="Cost price" value={costPrice} onChangeText={setCostPrice} keyboardType="decimal-pad" containerClassName="flex-1" />
            <Input label="Sale price" value={salePrice} onChangeText={setSalePrice} keyboardType="decimal-pad" containerClassName="flex-1" />
          </View>
          <View className="flex-row gap-2">
            <Input label="Tax %" value={taxRate} onChangeText={setTaxRate} keyboardType="decimal-pad" containerClassName="flex-1" />
            <Input label="Low-stock level" value={reorderLevel} onChangeText={setReorderLevel} keyboardType="decimal-pad" containerClassName="flex-1" />
          </View>
          <Text style={{ color: p.secondary }} className="text-xs font-medium">Category</Text>
          <View className="flex-row flex-wrap gap-2">
            <Pressable
              onPress={() => setCategoryId(null)}
              style={{ backgroundColor: categoryId === null ? p.accentSoft : p.surfaceAlt }}
              className="rounded-lg px-3 py-2 active:opacity-80"
            >
              <Text style={{ color: categoryId === null ? p.accentText : p.ink }} className="text-xs font-medium">None</Text>
            </Pressable>
            {categories.map((category) => (
              <Pressable
                key={category.id}
                onPress={() => { setCategoryId(category.id); setNewCategory(""); }}
                style={{ backgroundColor: categoryId === category.id ? p.accentSoft : p.surfaceAlt }}
                className="rounded-lg px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: categoryId === category.id ? p.accentText : p.ink }} className="text-xs font-medium">{category.name}</Text>
              </Pressable>
            ))}
          </View>
          <Input label="Or create a category" value={newCategory} onChangeText={setNewCategory} maxLength={120} />
          <Text style={{ color: p.muted }} className="text-xs">
            New products start at zero stock. Receive a purchase or record an adjustment to update quantities
          </Text>
          <Button title="Save product" loading={saving} onPress={() => void saveProduct()} />
        </View>
      </ModalSheet>

      <ModalSheet visible={Boolean(adjustProduct)} title="Adjust stock" onClose={() => setAdjustProduct(null)}>
        <View className="gap-3 pb-3">
          <Text style={[tabularStyle, { color: p.secondary }]} className="text-sm">
            {adjustProduct?.name} · Current stock {adjustProduct?.stock_on_hand} {adjustProduct?.unit}
          </Text>
          <Input
            label="Quantity change"
            helperText="Positive adds stock, negative removes it"
            value={adjustment}
            onChangeText={setAdjustment}
            keyboardType="numbers-and-punctuation"
          />
          <Input label="Reason" value={adjustmentReason} onChangeText={setAdjustmentReason} maxLength={250} />
          <Button title="Save adjustment" loading={saving} onPress={() => void saveStockAdjustment()} />
        </View>
      </ModalSheet>

      <ModalSheet visible={supplierSheet} title="Add supplier" onClose={() => setSupplierSheet(false)}>
        <View className="gap-3 pb-3">
          <Input label="Supplier name" required value={supplierName} onChangeText={setSupplierName} maxLength={160} />
          <Input label="Phone" value={supplierPhone} onChangeText={setSupplierPhone} keyboardType="phone-pad" maxLength={25} />
          <Input label="Email" value={supplierEmail} onChangeText={setSupplierEmail} keyboardType="email-address" autoCapitalize="none" maxLength={160} />
          <Input label="Address" value={supplierAddress} onChangeText={setSupplierAddress} maxLength={300} />
          <Button title="Save supplier" loading={saving} onPress={() => void saveSupplier()} />
        </View>
      </ModalSheet>

      <ModalSheet visible={purchaseSheet} title="Receive purchase" onClose={() => setPurchaseSheet(false)}>
        <View className="gap-3 pb-3">
          <Input label="Supplier invoice number" value={purchaseInvoice} onChangeText={setPurchaseInvoice} maxLength={80} />
          <Text style={{ color: p.secondary }} className="text-xs font-medium">Supplier</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => setPurchaseSupplierId(null)}
                style={{ backgroundColor: purchaseSupplierId === null ? p.accentSoft : p.surfaceAlt }}
                className="rounded-lg px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: purchaseSupplierId === null ? p.accentText : p.ink }} className="text-xs font-medium">Unassigned</Text>
              </Pressable>
              {suppliers.filter((supplier) => supplier.is_active).map((supplier) => (
                <Pressable
                  key={supplier.id}
                  onPress={() => setPurchaseSupplierId(supplier.id)}
                  style={{ backgroundColor: purchaseSupplierId === supplier.id ? p.accentSoft : p.surfaceAlt }}
                  className="rounded-lg px-3 py-2 active:opacity-80"
                >
                  <Text style={{ color: purchaseSupplierId === supplier.id ? p.accentText : p.ink }} className="text-xs font-medium">{supplier.name}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <Text style={{ color: p.secondary }} className="text-xs font-medium">Add line item</Text>
          <View className="flex-row flex-wrap gap-2">
            {products.filter((product) => product.is_active).map((product) => (
              <Pressable
                key={product.id}
                onPress={() => {
                  setDraftProductId(product.id);
                  setDraftUnitCost(String(product.cost_price));
                  setDraftTaxRate(String(product.tax_rate));
                }}
                style={{
                  backgroundColor: draftProductId === product.id ? p.accentSoft : p.surfaceAlt,
                  borderColor: draftProductId === product.id ? p.accent : p.border,
                }}
                className="rounded-lg border px-3 py-2 active:opacity-80"
              >
                <Text style={{ color: draftProductId === product.id ? p.accentText : p.ink }} className="text-xs font-medium">{product.name}</Text>
              </Pressable>
            ))}
          </View>
          <View className="flex-row gap-2">
            <Input label="Quantity" value={draftQuantity} onChangeText={setDraftQuantity} keyboardType="decimal-pad" containerClassName="flex-1" />
            <Input label="Unit cost" value={draftUnitCost} onChangeText={setDraftUnitCost} keyboardType="decimal-pad" containerClassName="flex-1" />
            <Input label="Tax %" value={draftTaxRate} onChangeText={setDraftTaxRate} keyboardType="decimal-pad" containerClassName="flex-1" />
          </View>
          <Button title="Add purchase item" variant="outline" onPress={addPurchaseDraftItem} />
          {purchaseItemsDraft.map((item, index) => {
            const product = products.find((candidate) => candidate.id === item.product_id);
            return (
              <View key={`${item.product_id}-${index}`} className="flex-row items-center justify-between">
                <Text style={[tabularStyle, { color: p.ink }]} className="flex-1 text-xs">{product?.name} × {item.quantity}</Text>
                <Pressable onPress={() => setPurchaseItemsDraft((items) => items.filter((_, i) => i !== index))} className="active:opacity-70">
                  <Text style={{ color: p.danger }} className="text-xs font-medium">Remove</Text>
                </Pressable>
              </View>
            );
          })}
          <Card className="flex-row items-center justify-between p-3">
            <Text style={{ color: p.secondary }} className="text-xs">Purchase total</Text>
            <Text style={[tabularStyle, { color: p.ink }]} className="text-sm font-medium">{formatCurrency(purchaseTotal, currency)}</Text>
          </Card>
          <Input label="Amount paid" value={purchasePaid} onChangeText={setPurchasePaid} keyboardType="decimal-pad" />
          <Input label="Notes" value={purchaseNotes} onChangeText={setPurchaseNotes} maxLength={500} multiline />
          <Button title="Receive stock" loading={saving} onPress={() => void savePurchase()} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={Boolean(returnPurchaseTarget)}
        title="Return stock to supplier"
        onClose={() => setReturnPurchaseTarget(null)}
      >
        <View className="gap-3 pb-3">
          {(returnPurchaseTarget
            ? purchaseItems.filter((item) => item.purchase_id === returnPurchaseTarget.id)
            : []
          ).map((item) => {
            const remaining = item.quantity - item.returned_quantity;
            if (remaining <= 0) return null;
            return (
              <View key={item.id} className="gap-1">
                <Text style={{ color: p.ink }} className="text-sm font-medium">{item.product_name}</Text>
                <Input
                  label={`Qty to return (max ${remaining})`}
                  value={returnQuantities[item.id] ?? ""}
                  onChangeText={(value) => setReturnQuantities((current) => ({ ...current, [item.id]: value }))}
                  keyboardType="decimal-pad"
                />
              </View>
            );
          })}
          <Input label="Return reason" required value={returnReason} onChangeText={setReturnReason} maxLength={250} />
          <Button title="Record return" loading={saving} onPress={() => void savePurchaseReturn()} />
        </View>
      </ModalSheet>

      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(value) => {
          setBarcode(value);
          setScannerOpen(false);
        }}
      />
    </ScreenShell>
  );
}
