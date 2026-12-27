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

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns the YYYY-MM-DD calendar date in India Standard Time (UTC+05:30).
 * Deterministic across browsers, servers, and device time zones (India has no DST).
 */
export function getIstDateKey(date: Date = new Date()): string {
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Shifts a YYYY-MM-DD date key by a whole number of calendar days.
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Returns the YYYY-MM-01 start of the current IST calendar month.
 */
export function getIstMonthStartKey(date: Date = new Date()): string {
  const key = getIstDateKey(date);
  return key ? `${key.slice(0, 7)}-01` : "";
}

/**
 * Returns the YYYY-01-01 start of the current IST calendar year.
 */
export function getIstYearStartKey(date: Date = new Date()): string {
  const key = getIstDateKey(date);
  return key ? `${key.slice(0, 4)}-01-01` : "";
}

/**
 * Sanitizes a user-typed discount input string to digits and at most one decimal point (2 decimals).
 */
export function sanitizeDiscountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, dotIdx);
  const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decPart}`;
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
    items.reduce((acc, item) => {
      const qty = Number.isFinite(item.quantity) ? Math.max(1, item.quantity) : 1;
      const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
      return acc + qty * price;
    }, 0),
  );

  const safeDiscount = Number.isFinite(discountValue) ? Math.max(0, discountValue) : 0;
  const discountAmount =
    discountType === "percent"
      ? round2((subtotal * Math.min(100, safeDiscount)) / 100)
      : round2(Math.min(subtotal, safeDiscount));

  const ratio = subtotal > 0 ? (subtotal - discountAmount) / subtotal : 1;

  const taxAmount = round2(
    items.reduce((acc, item) => {
      const qty = Number.isFinite(item.quantity) ? Math.max(1, item.quantity) : 1;
      const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
      const lineSub = round2(qty * price * ratio);
      const rate = Number.isFinite(item.taxRate) ? Math.max(0, Math.min(100, item.taxRate)) : 0;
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
