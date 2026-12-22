import { z } from "zod";
import { useLocalCatalogStore } from "@/stores/localCatalog";
import { useLocalInventoryStore } from "@/stores/localInventory";

const serviceCategorySchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  name: z.string(),
  sort_order: z.number(),
}).passthrough();

const serviceSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  category_id: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  tax_rate: z.number(),
  duration_minutes: z.number(),
  is_combo: z.boolean(),
  combo_service_ids: z.array(z.string()),
  is_active: z.boolean(),
}).passthrough();

const customerCategorySchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  slug: z.string(),
  name: z.string(),
  is_system: z.boolean(),
}).passthrough();

const customerSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  full_name: z.string(),
  phone: z.string(),
  email: z.string(),
  address: z.string(),
  date_of_birth: z.string().nullable(),
  notes: z.string(),
  marketing_consent: z.boolean(),
  opted_out: z.boolean(),
  last_visit_at: z.string().nullable(),
  total_visits: z.number(),
  total_spent: z.number(),
  created_at: z.string(),
  categories: z.array(customerCategorySchema).optional(),
}).passthrough();

const localBillSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  customer_id: z.string().nullable(),
  customer_name: z.string(),
  invoice_number: z.string(),
  subtotal: z.number(),
  discount_type: z.enum(["fixed", "percent"]),
  discount_value: z.number(),
  discount_amount: z.number(),
  tax_amount: z.number(),
  total_amount: z.number(),
  paid_amount: z.number(),
  due_amount: z.number(),
  refunded_amount: z.number(),
  payment_status: z.enum(["paid", "partial", "due", "refunded", "partially_refunded"]),
  status: z.enum(["completed", "void"]),
  notes: z.string(),
  created_at: z.string(),
  items: z.array(z.object({
    service_id: z.string().nullable(),
    product_id: z.string().nullable(),
    item_type: z.enum(["service", "combo", "product"]),
    item_name: z.string(),
    quantity: z.number(),
    unit_price: z.number(),
    unit_cost: z.number(),
    tax_rate: z.number(),
  })),
  payments: z.array(z.object({
    method: z.string(),
    amount: z.number(),
    reference_no: z.string().optional(),
    is_advance: z.boolean().optional(),
  })),
}).passthrough();

const productCategorySchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  name: z.string(),
  color: z.string(),
  created_at: z.string(),
}).passthrough();

const productSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  category_id: z.string().nullable(),
  name: z.string(),
  description: z.string(),
  sku: z.string(),
  barcode: z.string(),
  unit: z.string(),
  cost_price: z.number(),
  sale_price: z.number(),
  tax_rate: z.number(),
  stock_on_hand: z.number(),
  reorder_level: z.number(),
  image_url: z.string(),
  is_active: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
}).passthrough();

const supplierSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  address: z.string(),
  tax_number: z.string(),
  notes: z.string(),
  is_active: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
}).passthrough();

const purchaseSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  supplier_id: z.string().nullable(),
  invoice_number: z.string(),
  subtotal: z.number(),
  tax_amount: z.number(),
  total_amount: z.number(),
  amount_paid: z.number(),
  returned_amount: z.number(),
  payment_status: z.enum(["paid", "partial", "due"]),
  notes: z.string(),
  created_by: z.string(),
  created_at: z.string(),
}).passthrough();

const purchaseItemSchema = z.object({
  id: z.string(),
  purchase_id: z.string(),
  salon_id: z.string(),
  product_id: z.string(),
  product_name: z.string(),
  quantity: z.number(),
  returned_quantity: z.number(),
  unit_cost: z.number(),
  tax_rate: z.number(),
  line_total: z.number(),
  created_at: z.string(),
}).passthrough();

const purchaseReturnSchema = z.object({
  id: z.string(),
  purchase_id: z.string(),
  amount: z.number(),
  reason: z.string(),
  created_at: z.string(),
}).passthrough();

const stockMovementSchema = z.object({
  id: z.string(),
  salon_id: z.string(),
  product_id: z.string(),
  movement_type: z.enum(["purchase", "purchase_return", "adjustment", "sale", "sale_return"]),
  quantity_change: z.number(),
  unit_cost: z.number(),
  reference_type: z.string(),
  reference_id: z.string().nullable(),
  reason: z.string(),
  created_by: z.string().nullable(),
  created_at: z.string(),
}).passthrough();

const localBackupSchema = z.object({
  format: z.literal("premium-salon-os-local-backup"),
  version: z.literal(1),
  created_at: z.string(),
  catalog: z.object({
    categories: z.array(serviceCategorySchema),
    services: z.array(serviceSchema),
    customers: z.array(customerSchema),
    bills: z.array(localBillSchema),
  }),
  inventory: z.object({
    categories: z.array(productCategorySchema),
    products: z.array(productSchema),
    suppliers: z.array(supplierSchema),
    purchases: z.array(purchaseSchema),
    purchaseItems: z.array(purchaseItemSchema),
    purchaseReturns: z.array(purchaseReturnSchema),
    movements: z.array(stockMovementSchema),
  }),
});

async function hydrateLocalStores(): Promise<void> {
  await Promise.all([
    useLocalCatalogStore.persist.rehydrate(),
    useLocalInventoryStore.persist.rehydrate(),
  ]);
}

export async function createLocalBackup(): Promise<string> {
  await hydrateLocalStores();
  const catalog = useLocalCatalogStore.getState();
  const inventory = useLocalInventoryStore.getState();
  return JSON.stringify({
    format: "premium-salon-os-local-backup",
    version: 1,
    created_at: new Date().toISOString(),
    catalog: {
      categories: catalog.categories,
      services: catalog.services,
      customers: catalog.customers,
      bills: catalog.bills,
    },
    inventory: {
      categories: inventory.categories,
      products: inventory.products,
      suppliers: inventory.suppliers,
      purchases: inventory.purchases,
      purchaseItems: inventory.purchaseItems,
      purchaseReturns: inventory.purchaseReturns,
      movements: inventory.movements,
    },
  }, null, 2);
}

function parseLocalBackup(contents: string) {
  let decoded: unknown;
  try {
    decoded = JSON.parse(contents);
  } catch {
    throw new Error("The selected file is not valid JSON.");
  }
  const backup = localBackupSchema.safeParse(decoded);
  if (!backup.success) {
    throw new Error("The file is not a supported local backup or contains invalid data.");
  }
  return backup.data;
}

export function validateLocalBackup(contents: string): void {
  parseLocalBackup(contents);
}

export async function restoreLocalBackup(contents: string): Promise<void> {
  const backup = parseLocalBackup(contents);
  await hydrateLocalStores();
  useLocalCatalogStore.setState(backup.catalog);
  useLocalInventoryStore.setState(backup.inventory);
}
