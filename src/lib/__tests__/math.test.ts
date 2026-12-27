import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToDateKey,
  calculateBillTotals,
  formatCurrency,
  formatShortDate,
  getIstDateKey,
  getIstMonthStartKey,
  getIstYearStartKey,
  round2,
  sanitizeDiscountInput,
} from "../math.ts";

describe("IST date boundary helpers", () => {
  it("converts UTC timestamps around IST midnight (+05:30) without off-by-one drift", () => {
    assert.equal(getIstDateKey(new Date("2026-12-01T18:29:59Z")), "2026-12-01");
    assert.equal(getIstDateKey(new Date("2026-12-01T18:30:00Z")), "2026-12-02");
    assert.equal(getIstDateKey(new Date("2025-12-31T18:30:00Z")), "2026-01-01");
    assert.equal(getIstDateKey(new Date("2024-02-28T18:30:00Z")), "2024-02-29");
    assert.equal(getIstDateKey(new Date("invalid")), "");
  });

  it("computes IST month and year start keys accurately", () => {
    assert.equal(getIstMonthStartKey(new Date("2026-11-30T18:30:00Z")), "2026-12-01");
    assert.equal(getIstMonthStartKey(new Date("2026-12-31T18:29:59Z")), "2026-12-01");
    assert.equal(getIstYearStartKey(new Date("2025-12-31T18:30:00Z")), "2026-01-01");
    assert.equal(getIstYearStartKey(new Date("2026-01-01T00:00:00Z")), "2026-01-01");
  });

  it("shifts date keys across month ends, year ends, and leap years", () => {
    assert.equal(addDaysToDateKey("2026-12-02", -6), "2026-11-26");
    assert.equal(addDaysToDateKey("2024-02-28", 1), "2024-02-29");
    assert.equal(addDaysToDateKey("2023-02-28", 1), "2023-03-01");
    assert.equal(addDaysToDateKey("2025-12-31", 1), "2026-01-01");
  });
});

describe("Discount input sanitization", () => {
  it("strips non-numeric chars, collapses extra dots, and caps to 2 decimals", () => {
    assert.equal(sanitizeDiscountInput(""), "");
    assert.equal(sanitizeDiscountInput("₹50"), "50");
    assert.equal(sanitizeDiscountInput("25.567"), "25.56");
    assert.equal(sanitizeDiscountInput("12.3.4"), "12.34");
    assert.equal(sanitizeDiscountInput("-10abc"), "10");
    assert.equal(sanitizeDiscountInput("."), ".");
  });
});

describe("Billing calculation boundaries", () => {
  it("handles NaN, negative, and Infinity inputs safely without poisoning totals", () => {
    const res = calculateBillTotals(
      [
        { quantity: Number.NaN, unitPrice: 100, taxRate: 18 },
        { quantity: 1, unitPrice: -50, taxRate: Number.NaN },
      ],
      "fixed",
      Number.NaN,
    );
    assert.equal(res.subtotal, 100);
    assert.equal(res.discountAmount, 0);
    assert.equal(res.taxAmount, 18);
    assert.equal(res.totalAmount, 118);

    const capped = calculateBillTotals([{ quantity: 1, unitPrice: 200, taxRate: 0 }], "fixed", Number.POSITIVE_INFINITY);
    assert.equal(capped.discountAmount, 0);
    assert.equal(capped.totalAmount, 200);
  });

  it("handles empty cart and negative discount values", () => {
    const empty = calculateBillTotals([], "fixed", 50);
    assert.deepEqual(empty, { subtotal: 0, discountAmount: 0, taxAmount: 0, totalAmount: 0 });

    const neg = calculateBillTotals([{ quantity: 1, unitPrice: 300, taxRate: 0 }], "percent", -10);
    assert.equal(neg.discountAmount, 0);
    assert.equal(neg.taxAmount, 0);
    assert.equal(neg.totalAmount, 300);
  });

  it("rounds floating-point edge values to 2 decimal places", () => {
    assert.equal(round2(1.005), 1.01);
    assert.equal(formatCurrency(Number.NaN, "INR"), "₹0.00");
    assert.equal(formatShortDate(null), "—");
    assert.equal(formatShortDate("not-a-date"), "—");
  });
});
