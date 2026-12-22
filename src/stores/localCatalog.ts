import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { Bill, Customer, Service, ServiceCategory } from "@/types/database";
import { ParsedServiceRow } from "@/lib/serviceImport";
import { useLocalInventoryStore } from "@/stores/localInventory";

// Keep Metro on Zustand's CommonJS entry; its ESM middleware leaves import.meta.env in web dev bundles.
const zustandMiddleware: typeof import("zustand/middleware") = require("zustand/middleware");
const { createJSONStorage, persist } = zustandMiddleware;

export const LOCAL_SALON_ID = "local-salon";

export interface LocalBill extends Bill {
  customer_name: string;
  items: Array<{
    service_id: string | null;
    product_id: string | null;
    item_type: "service" | "combo" | "product";
    item_name: string;
    quantity: number;
    unit_price: number;
    unit_cost: number;
    tax_rate: number;
  }>;
  payments: Array<{
    method: string;
    amount: number;
    reference_no?: string;
    is_advance?: boolean;
  }>;
}

interface LocalCatalogState {
  categories: ServiceCategory[];
  services: Service[];
  customers: Customer[];
  bills: LocalBill[];
  addCategory: (name: string) => ServiceCategory;
  addService: (input: Omit<Service, "id" | "salon_id">) => Service;
  updateService: (id: string, patch: Partial<Omit<Service, "id" | "salon_id">>) => void;
  toggleServiceActive: (id: string) => void;
  importServices: (rows: ParsedServiceRow[]) => { added: number; updated: number; categoriesAdded: number };
  addCustomer: (input: {
    full_name: string;
    phone: string;
    email?: string;
    address?: string;
    date_of_birth?: string | null;
    notes?: string;
    marketing_consent?: boolean;
    opted_out?: boolean;
  }) => Customer;
  updateCustomer: (
    id: string,
    patch: Partial<{
      full_name: string;
      phone: string;
      email: string;
      address: string;
      date_of_birth: string | null;
      notes: string;
      marketing_consent: boolean;
      opted_out: boolean;
    }>,
  ) => void;
  createBill: (input: {
    customer_id: string | null;
    items: LocalBill["items"];
    payments: LocalBill["payments"];
    discount_type: "fixed" | "percent";
    discount_value: number;
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    total_amount: number;
    notes: string;
  }) => LocalBill;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const useLocalCatalogStore = create<LocalCatalogState>()(
  persist(
    (set, get) => ({
      categories: [],
      services: [],
      customers: [],
      bills: [],

      addCategory: (rawName) => {
        const name = rawName.trim();
        const existing = get().categories.find(
          (c) => c.name.toLowerCase() === name.toLowerCase(),
        );
        if (existing) return existing;
        const created: ServiceCategory = {
          id: makeId("cat"),
          salon_id: LOCAL_SALON_ID,
          name,
          sort_order: get().categories.length,
        };
        set((s) => ({ categories: [...s.categories, created] }));
        return created;
      },

      addService: (input) => {
        const created: Service = {
          ...input,
          id: makeId("svc"),
          salon_id: LOCAL_SALON_ID,
        };
        set((s) => ({ services: [...s.services, created] }));
        return created;
      },

      updateService: (id, patch) => {
        set((s) => ({
          services: s.services.map((svc) => (svc.id === id ? { ...svc, ...patch } : svc)),
        }));
      },

      toggleServiceActive: (id) => {
        set((s) => ({
          services: s.services.map((svc) =>
            svc.id === id ? { ...svc, is_active: !svc.is_active } : svc,
          ),
        }));
      },

      importServices: (rows) => {
        const state = get();
        const nextCategories = [...state.categories];
        const nextServices = [...state.services];
        let added = 0;
        let updated = 0;
        let categoriesAdded = 0;

        const findOrCreateCategory = (rawName: string): string | null => {
          const name = rawName.trim();
          if (!name) return null;
          const existing = nextCategories.find(
            (c) => c.name.toLowerCase() === name.toLowerCase(),
          );
          if (existing) return existing.id;
          const created: ServiceCategory = {
            id: makeId("cat"),
            salon_id: LOCAL_SALON_ID,
            name,
            sort_order: nextCategories.length,
          };
          nextCategories.push(created);
          categoriesAdded += 1;
          return created.id;
        };

        for (const row of rows) {
          const categoryId = findOrCreateCategory(row.category);
          const existingIdx = nextServices.findIndex(
            (s) => s.name.toLowerCase() === row.name.toLowerCase(),
          );
          if (existingIdx >= 0) {
            const current = nextServices[existingIdx]!;
            nextServices[existingIdx] = {
              ...current,
              category_id: categoryId ?? current.category_id,
              price: row.price,
              tax_rate: row.tax_rate,
              duration_minutes: row.duration_minutes,
              description: row.description || current.description,
              is_combo: row.is_combo,
              is_active: true,
            };
            updated += 1;
          } else {
            nextServices.push({
              id: makeId("svc"),
              salon_id: LOCAL_SALON_ID,
              category_id: categoryId,
              name: row.name,
              description: row.description,
              price: row.price,
              tax_rate: row.tax_rate,
              duration_minutes: row.duration_minutes,
              is_combo: row.is_combo,
              combo_service_ids: [],
              is_active: true,
            });
            added += 1;
          }
        }

        set({ categories: nextCategories, services: nextServices });
        return { added, updated, categoriesAdded };
      },

      addCustomer: (input) => {
        const created: Customer = {
          id: makeId("cust"),
          salon_id: LOCAL_SALON_ID,
          full_name: input.full_name.trim(),
          phone: input.phone.trim(),
          email: input.email?.trim() ?? "",
          address: input.address?.trim() ?? "",
          date_of_birth: input.date_of_birth ?? null,
          notes: input.notes?.trim() ?? "",
          marketing_consent: input.marketing_consent ?? true,
          opted_out: input.opted_out ?? false,
          last_visit_at: null,
          total_visits: 0,
          total_spent: 0,
          created_at: new Date().toISOString(),
        };
        set((s) => ({ customers: [created, ...s.customers] }));
        return created;
      },

      updateCustomer: (id, patch) => {
        set((s) => ({
          customers: s.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        }));
      },

      createBill: (input) => {
        const state = get();
        const newBillId = makeId("bill");
        const paidAmount = Number(
          input.payments.reduce((sum, p) => sum + Number(p.amount || 0), 0).toFixed(2),
        );
        const dueAmount = Math.max(0, Number((input.total_amount - paidAmount).toFixed(2)));
        const paymentStatus: Bill["payment_status"] =
          dueAmount <= 0 ? "paid" : paidAmount > 0 ? "partial" : "due";
        const customer = input.customer_id
          ? state.customers.find((c) => c.id === input.customer_id) ?? null
          : null;
        const seq = String(state.bills.length + 1).padStart(4, "0");
        const nowIso = new Date().toISOString();

        const created: LocalBill = {
          id: newBillId,
          salon_id: LOCAL_SALON_ID,
          customer_id: customer?.id ?? null,
          customer_name: customer?.full_name ?? "Walk-in",
          invoice_number: `INV-${seq}`,
          subtotal: input.subtotal,
          discount_type: input.discount_type,
          discount_value: input.discount_value,
          discount_amount: input.discount_amount,
          tax_amount: input.tax_amount,
          total_amount: input.total_amount,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          refunded_amount: 0,
          payment_status: paymentStatus,
          status: "completed",
          notes: input.notes,
          created_at: nowIso,
          items: input.items,
          payments: input.payments,
        };

        const nextCustomers = customer
          ? state.customers.map((c) =>
              c.id === customer.id
                ? {
                    ...c,
                    last_visit_at: nowIso,
                    total_visits: c.total_visits + 1,
                    total_spent: Number((c.total_spent + input.total_amount).toFixed(2)),
                  }
                : c,
            )
          : state.customers;

        useLocalInventoryStore.getState().sellProducts(
          input.items.flatMap((item) =>
            item.item_type === "product" && item.product_id
              ? [{ product_id: item.product_id, quantity: item.quantity }]
              : [],
          ),
          created.id,
        );
        set({ bills: [created, ...state.bills], customers: nextCustomers });
        return created;
      },
    }),
    {
      name: "premium-salon-os-local-catalog",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
