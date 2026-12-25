import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import {
  Product,
  ProductCategory,
  Purchase,
  PurchaseItem,
  StockMovement,
  Supplier,
} from "@/types/database";
import { applyStockChange, validateReturnQuantity } from "@/lib/inventory";
import { seriesPalette } from "@/theme/tokens";

const zustandMiddleware: typeof import("zustand/middleware") = require("zustand/middleware");
const { createJSONStorage, persist } = zustandMiddleware;

const LOCAL_SALON_ID = "local-salon";

type NewProduct = Omit<
  Product,
  "id" | "salon_id" | "stock_on_hand" | "created_at" | "updated_at"
> & { stock_on_hand?: number };

type NewSupplier = Omit<Supplier, "id" | "salon_id" | "created_at" | "updated_at">;

interface LocalPurchaseReturn {
  id: string;
  purchase_id: string;
  amount: number;
  reason: string;
  created_at: string;
}

interface LocalInventoryState {
  categories: ProductCategory[];
  products: Product[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  purchaseReturns: LocalPurchaseReturn[];
  movements: StockMovement[];
  addCategory: (name: string, color?: string) => ProductCategory;
  addProduct: (input: NewProduct) => Product;
  updateProduct: (id: string, patch: Partial<NewProduct>) => void;
  addSupplier: (input: NewSupplier) => Supplier;
  receivePurchase: (input: {
    supplier_id: string | null;
    invoice_number: string;
    items: Array<{ product_id: string; quantity: number; unit_cost: number; tax_rate: number }>;
    amount_paid: number;
    notes: string;
  }) => Purchase;
  adjustStock: (productId: string, change: number, reason: string) => Product;
  sellProducts: (items: Array<{ product_id: string; quantity: number }>, billId: string) => void;
  returnPurchase: (
    purchaseId: string,
    items: Array<{ purchase_item_id: string; quantity: number }>,
    reason: string,
  ) => LocalPurchaseReturn;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

function assertUniqueProduct(
  products: Product[],
  input: Pick<Product, "sku" | "barcode">,
  excludingId?: string,
): void {
  const sku = input.sku.trim().toLocaleLowerCase();
  const barcode = input.barcode.trim();
  if (
    sku &&
    products.some((product) => product.id !== excludingId && product.sku.toLocaleLowerCase() === sku)
  ) {
    throw new Error("A product with this SKU already exists.");
  }
  if (
    barcode &&
    products.some((product) => product.id !== excludingId && product.barcode === barcode)
  ) {
    throw new Error("A product with this barcode already exists.");
  }
}

export const useLocalInventoryStore = create<LocalInventoryState>()(
  persist(
    (set, get) => ({
      categories: [],
      products: [],
      suppliers: [],
      purchases: [],
      purchaseItems: [],
      purchaseReturns: [],
      movements: [],

      addCategory: (rawName, color = seriesPalette[0]!.main) => {
        const name = rawName.trim();
        if (name.length < 1) throw new Error("Category name is required.");
        const existing = get().categories.find(
          (category) => category.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
        );
        if (existing) return existing;
        const category: ProductCategory = {
          id: makeId("pcat"),
          salon_id: LOCAL_SALON_ID,
          name,
          color,
          created_at: new Date().toISOString(),
        };
        set((state) => ({ categories: [...state.categories, category] }));
        return category;
      },

      addProduct: (input) => {
        const name = input.name.trim();
        if (name.length < 2) throw new Error("Product name must be at least 2 characters.");
        assertUniqueProduct(get().products, input);
        const now = new Date().toISOString();
        const product: Product = {
          ...input,
          name,
          sku: input.sku.trim(),
          barcode: input.barcode.trim(),
          stock_on_hand: Math.max(0, input.stock_on_hand ?? 0),
          id: makeId("prod"),
          salon_id: LOCAL_SALON_ID,
          created_at: now,
          updated_at: now,
        };
        set((state) => ({ products: [...state.products, product] }));
        return product;
      },

      updateProduct: (id, patch) => {
        const current = get().products.find((product) => product.id === id);
        if (!current) throw new Error("Product not found.");
        const updated = {
          ...current,
          ...patch,
          name: patch.name?.trim() ?? current.name,
          sku: patch.sku?.trim() ?? current.sku,
          barcode: patch.barcode?.trim() ?? current.barcode,
        };
        assertUniqueProduct(get().products, updated, id);
        set((state) => ({
          products: state.products.map((product) =>
            product.id === id ? { ...updated, updated_at: new Date().toISOString() } : product,
          ),
        }));
      },

      addSupplier: (input) => {
        const name = input.name.trim();
        if (name.length < 2) throw new Error("Supplier name must be at least 2 characters.");
        const now = new Date().toISOString();
        const supplier: Supplier = {
          ...input,
          name,
          id: makeId("supp"),
          salon_id: LOCAL_SALON_ID,
          created_at: now,
          updated_at: now,
        };
        set((state) => ({ suppliers: [supplier, ...state.suppliers] }));
        return supplier;
      },

      receivePurchase: (input) => {
        const state = get();
        if (input.items.length === 0) throw new Error("Add at least one product to the purchase.");
        if (input.supplier_id && !state.suppliers.some((supplier) => supplier.id === input.supplier_id)) {
          throw new Error("Supplier not found.");
        }

        const lines = input.items.map((item) => {
          const product = state.products.find((candidate) => candidate.id === item.product_id);
          if (!product || !product.is_active) throw new Error("A selected product is unavailable.");
          if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
            throw new Error("Purchase quantities must be greater than zero.");
          }
          if (!Number.isFinite(item.unit_cost) || item.unit_cost < 0) {
            throw new Error("Unit cost cannot be negative.");
          }
          if (!Number.isFinite(item.tax_rate) || item.tax_rate < 0 || item.tax_rate > 100) {
            throw new Error("Tax rate must be between 0 and 100.");
          }
          const subtotal = roundMoney(item.quantity * item.unit_cost);
          return {
            item,
            product,
            subtotal,
            total: roundMoney(subtotal * (1 + item.tax_rate / 100)),
          };
        });
        const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.subtotal, 0));
        const total = roundMoney(lines.reduce((sum, line) => sum + line.total, 0));
        const tax = roundMoney(total - subtotal);
        const paid = roundMoney(input.amount_paid);
        if (!Number.isFinite(paid) || paid < 0 || paid > total) {
          throw new Error("Amount paid must be between zero and the purchase total.");
        }
        const now = new Date().toISOString();
        const purchaseId = makeId("purchase");
        const purchase: Purchase = {
          id: purchaseId,
          salon_id: LOCAL_SALON_ID,
          supplier_id: input.supplier_id,
          invoice_number: input.invoice_number.trim(),
          subtotal,
          tax_amount: tax,
          total_amount: total,
          amount_paid: paid,
          returned_amount: 0,
          payment_status: paid === total ? "paid" : paid > 0 ? "partial" : "due",
          notes: input.notes.trim(),
          created_by: "local",
          created_at: now,
        };
        const addedItems: PurchaseItem[] = lines.map((line) => ({
          id: makeId("pitem"),
          purchase_id: purchaseId,
          salon_id: LOCAL_SALON_ID,
          product_id: line.product.id,
          product_name: line.product.name,
          quantity: line.item.quantity,
          returned_quantity: 0,
          unit_cost: line.item.unit_cost,
          tax_rate: line.item.tax_rate,
          line_total: line.total,
          created_at: now,
        }));
        const addedMovements: StockMovement[] = lines.map((line) => ({
          id: makeId("move"),
          salon_id: LOCAL_SALON_ID,
          product_id: line.product.id,
          movement_type: "purchase",
          quantity_change: line.item.quantity,
          unit_cost: line.item.unit_cost,
          reference_type: "purchase",
          reference_id: purchaseId,
          reason: "Stock received",
          created_by: "local",
          created_at: now,
        }));
        const changes = new Map(
          lines.map((line) => [
            line.product.id,
            {
              quantity: lines
                .filter((entry) => entry.product.id === line.product.id)
                .reduce((sum, entry) => sum + entry.item.quantity, 0),
              cost: line.item.unit_cost,
            },
          ]),
        );
        set((current) => ({
          purchases: [purchase, ...current.purchases],
          purchaseItems: [...addedItems, ...current.purchaseItems],
          movements: [...addedMovements, ...current.movements],
          products: current.products.map((product) => {
            const change = changes.get(product.id);
            return change
              ? {
                  ...product,
                  stock_on_hand: applyStockChange(product.stock_on_hand, change.quantity),
                  cost_price: change.cost,
                  updated_at: now,
                }
              : product;
          }),
        }));
        return purchase;
      },

      adjustStock: (productId, change, reason) => {
        const product = get().products.find((candidate) => candidate.id === productId);
        if (!product) throw new Error("Product not found.");
        const cleanReason = reason.trim();
        if (cleanReason.length < 2) throw new Error("Enter a reason for the stock adjustment.");
        const updated = {
          ...product,
          stock_on_hand: applyStockChange(product.stock_on_hand, change),
          updated_at: new Date().toISOString(),
        };
        const movement: StockMovement = {
          id: makeId("move"),
          salon_id: LOCAL_SALON_ID,
          product_id: product.id,
          movement_type: "adjustment",
          quantity_change: change,
          unit_cost: product.cost_price,
          reference_type: "manual",
          reference_id: null,
          reason: cleanReason,
          created_by: "local",
          created_at: updated.updated_at,
        };
        set((state) => ({
          products: state.products.map((candidate) =>
            candidate.id === product.id ? updated : candidate,
          ),
          movements: [movement, ...state.movements],
        }));
        return updated;
      },

      sellProducts: (items, billId) => {
        const state = get();
        const quantities = new Map<string, number>();
        for (const item of items) {
          quantities.set(item.product_id, (quantities.get(item.product_id) ?? 0) + item.quantity);
        }
        if (quantities.size === 0) return;
        const products = [...quantities].map(([id, quantity]) => {
          const product = state.products.find((candidate) => candidate.id === id && candidate.is_active);
          if (!product) throw new Error("A product is no longer available.");
          if (product.stock_on_hand < quantity) throw new Error(`Insufficient stock for ${product.name}.`);
          return { product, quantity };
        });
        const now = new Date().toISOString();
        const movements = products.map(({ product, quantity }): StockMovement => ({
          id: makeId("move"),
          salon_id: LOCAL_SALON_ID,
          product_id: product.id,
          movement_type: "sale",
          quantity_change: -quantity,
          unit_cost: product.cost_price,
          reference_type: "bill",
          reference_id: billId,
          reason: "Product sold",
          created_by: "local",
          created_at: now,
        }));
        set((current) => ({
          products: current.products.map((product) => {
            const quantity = quantities.get(product.id);
            return quantity === undefined
              ? product
              : {
                  ...product,
                  stock_on_hand: applyStockChange(product.stock_on_hand, -quantity),
                  updated_at: now,
                };
          }),
          movements: [...movements, ...current.movements],
        }));
      },

      returnPurchase: (purchaseId, requestedItems, reason) => {
        const state = get();
        const purchase = state.purchases.find((candidate) => candidate.id === purchaseId);
        if (!purchase) throw new Error("Purchase not found.");
        if (!reason.trim()) throw new Error("Enter a reason for the purchase return.");
        const grouped = new Map<string, number>();
        for (const item of requestedItems) {
          grouped.set(item.purchase_item_id, (grouped.get(item.purchase_item_id) ?? 0) + item.quantity);
        }
        if (grouped.size === 0) throw new Error("Select at least one purchase item to return.");

        const lines = [...grouped].map(([itemId, quantity]) => {
          const purchaseItem = state.purchaseItems.find(
            (item) => item.id === itemId && item.purchase_id === purchaseId,
          );
          if (!purchaseItem) throw new Error("Purchase item not found.");
          validateReturnQuantity(purchaseItem.quantity, purchaseItem.returned_quantity, quantity);
          const product = state.products.find((candidate) => candidate.id === purchaseItem.product_id);
          if (!product || product.stock_on_hand < quantity) {
            throw new Error("Cannot return more stock than is currently on hand.");
          }
          return {
            purchaseItem,
            product,
            quantity,
            amount: roundMoney(
              quantity * purchaseItem.unit_cost * (1 + purchaseItem.tax_rate / 100),
            ),
          };
        });
        const now = new Date().toISOString();
        const total = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0));
        const purchaseReturn: LocalPurchaseReturn = {
          id: makeId("pret"),
          purchase_id: purchaseId,
          amount: total,
          reason: reason.trim(),
          created_at: now,
        };
        const movements = lines.map((line): StockMovement => ({
          id: makeId("move"),
          salon_id: LOCAL_SALON_ID,
          product_id: line.product.id,
          movement_type: "purchase_return",
          quantity_change: -line.quantity,
          unit_cost: line.purchaseItem.unit_cost,
          reference_type: "purchase_return",
          reference_id: purchaseReturn.id,
          reason: reason.trim(),
          created_by: "local",
          created_at: now,
        }));
        set((current) => ({
          purchaseReturns: [purchaseReturn, ...current.purchaseReturns],
          movements: [...movements, ...current.movements],
          purchases: current.purchases.map((candidate) =>
            candidate.id === purchaseId
              ? { ...candidate, returned_amount: candidate.returned_amount + total }
              : candidate,
          ),
          purchaseItems: current.purchaseItems.map((item) => {
            const line = lines.find((candidate) => candidate.purchaseItem.id === item.id);
            return line ? { ...item, returned_quantity: item.returned_quantity + line.quantity } : item;
          }),
          products: current.products.map((product) => {
            const line = lines.find((candidate) => candidate.product.id === product.id);
            return line
              ? {
                  ...product,
                  stock_on_hand: applyStockChange(product.stock_on_hand, -line.quantity),
                  updated_at: now,
                }
              : product;
          }),
        }));
        return purchaseReturn;
      },
    }),
    {
      name: "premium-salon-os-local-inventory",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
