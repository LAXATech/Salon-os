export interface BillLineInput {
  quantity: number;
  unitPrice: number;
  taxRate: number;
}

export interface BillTotals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Mirrors the server-side `create_bill` calculation so UI previews match persisted totals.
 */
export function calculateBillTotals(
  items: BillLineInput[],
  discountType: "fixed" | "percent",
  discountValue: number,
): BillTotals {
  const subtotal = round2(
    items.reduce((acc, item) => acc + Math.max(1, item.quantity) * Math.max(0, item.unitPrice), 0),
  );

  const safeDiscount = Math.max(0, discountValue || 0);
  const discountAmount =
    discountType === "percent"
      ? round2((subtotal * Math.min(100, safeDiscount)) / 100)
      : round2(Math.min(subtotal, safeDiscount));

  const ratio = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 1;

  const taxAmount = round2(
    items.reduce((acc, item) => {
      const lineSub = round2(Math.max(1, item.quantity) * Math.max(0, item.unitPrice) * ratio);
      const rate = Math.max(0, Math.min(100, item.taxRate || 0));
      return acc + round2((lineSub * rate) / 100);
    }, 0),
  );

  const totalAmount = round2(subtotal - discountAmount + taxAmount);
  return { subtotal, discountAmount, taxAmount, totalAmount };
}

/**
 * Haversine distance between two WGS84 coordinates in meters.
 */
export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function formatCurrency(amount: number, currency = "INR"): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const symbol = currency === "INR" ? "₹" : currency === "USD" ? "$" : `${currency} `;
  return `${symbol}${num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
