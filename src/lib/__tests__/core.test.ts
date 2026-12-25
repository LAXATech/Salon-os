import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateBillTotals, formatCurrency, haversineMeters } from "../math.ts";
import { buildInvoiceHtml, buildWhatsAppBillText } from "../invoiceHtml.ts";
import { extractAccessCode, getFirstAllowedRoute, isFeatureAllowed } from "../accessGrants.ts";
import { parseServicesFileContent } from "../serviceImport.ts";
import { buildUpiPaymentUri } from "../payments.ts";
import type { Bill, BillItem, Salon } from "../../types/database.ts";

describe("Billing calculation", () => {
  it("computes subtotal, fixed discount, tax, and total accurately", () => {
    const res = calculateBillTotals(
      [
        { quantity: 2, unitPrice: 500, taxRate: 18 },
        { quantity: 1, unitPrice: 200, taxRate: 18 },
      ],
      "fixed",
      200,
    );
    assert.equal(res.subtotal, 1200);
    assert.equal(res.discountAmount, 200);
    assert.equal(res.taxAmount, 180);
    assert.equal(res.totalAmount, 1180);
  });

  it("computes percentage discount capped at 100%", () => {
    const res = calculateBillTotals([{ quantity: 1, unitPrice: 1000, taxRate: 10 }], "percent", 150);
    assert.equal(res.discountAmount, 1000);
    assert.equal(res.taxAmount, 0);
    assert.equal(res.totalAmount, 0);
  });
});

describe("Geofence Haversine calculation", () => {
  it("returns ~0m for identical coordinates and accurate meter distance for nearby points", () => {
    assert.equal(Math.round(haversineMeters(13.0827, 80.2707, 13.0827, 80.2707)), 0);
    const dist = haversineMeters(13.0827, 80.2707, 13.0836, 80.2707);
    assert.ok(dist > 95 && dist < 105, `Expected ~100m, got ${dist}`);
  });
});

describe("Currency formatting", () => {
  it("formats INR with rupee symbol", () => {
    assert.equal(formatCurrency(1500, "INR"), "₹1,500.00");
  });
});

describe("UPI payment URI", () => {
  it("encodes the payee and amount for a dynamic QR payment", () => {
    const uri = buildUpiPaymentUri("salon@bank", "Viyan Studio", 1250.5, "Bill 42");
    assert.ok(uri);
    const params = new URLSearchParams(uri.split("?")[1]);
    assert.equal(params.get("pa"), "salon@bank");
    assert.equal(params.get("pn"), "Viyan Studio");
    assert.equal(params.get("am"), "1250.50");
    assert.equal(params.get("cu"), "INR");
    assert.equal(params.get("tn"), "Bill 42");
  });

  it("rejects malformed UPI IDs and non-positive amounts", () => {
    assert.equal(buildUpiPaymentUri("not-a-upi-id", "Salon", 100), null);
    assert.equal(buildUpiPaymentUri("salon@bank", "Salon", 0), null);
  });
});

describe("Invoice HTML & WhatsApp text", () => {
  const salon = { name: "Viyan Studio", currency: "INR", address: "Chennai", phone: "9876543210", gst_number: "33AAA" } as Salon;
  const bill = {
    id: "b1",
    salon_id: "s1",
    customer_id: "c1",
    invoice_number: "INV-202612-0001",
    subtotal: 500,
    discount_type: "fixed",
    discount_value: 0,
    discount_amount: 0,
    tax_amount: 90,
    total_amount: 590,
    paid_amount: 590,
    due_amount: 0,
    refunded_amount: 0,
    payment_status: "paid",
    status: "completed",
    notes: "",
    created_at: "2026-12-18T10:00:00Z",
    customers: { full_name: "Karthik", phone: "9876543210" },
  } as Bill;
  const items: BillItem[] = [
    { id: "i1", bill_id: "b1", service_id: "sv1", product_id: null, staff_id: null, item_name: "Haircut", item_type: "service", quantity: 1, unit_price: 500, unit_cost: 0, tax_rate: 18, tax_amount: 90, line_total: 590, returned_quantity: 0 },
  ];

  it("escapes and formats invoice HTML and WhatsApp summary", () => {
    const html = buildInvoiceHtml(salon, bill, items);
    assert.ok(html.includes("TAX INVOICE"));
    assert.ok(html.includes("GSTIN: 33AAA"));
    assert.ok(html.includes("INV-202612-0001"));
    assert.ok(html.includes("Haircut"));

    const noTaxBill = { ...bill, tax_amount: 0, total_amount: 500, paid_amount: 500 };
    const noTaxItems = [{ ...items[0]!, tax_rate: 0, tax_amount: 0, line_total: 500 }];
    const noTaxHtml = buildInvoiceHtml(salon, noTaxBill, noTaxItems);
    assert.ok(noTaxHtml.includes("BILL / INVOICE"));
    assert.ok(!noTaxHtml.includes("TAX INVOICE"));
    assert.ok(!noTaxHtml.includes("GSTIN:"));
    assert.ok(!noTaxHtml.includes(">Tax<"));

    const wa = buildWhatsAppBillText(salon, bill);
    assert.ok(wa.includes("*Viyan Studio*"));
    assert.ok(wa.includes("Status: Paid"));
  });
});

describe("Employee access code & feature gating", () => {
  it("extracts access codes from raw codes and deep-link URLs", () => {
    assert.equal(extractAccessCode("sln-ab12-cd34"), "SLN-AB12-CD34");
    assert.equal(
      extractAccessCode("premiumsalonos://access?code=SLN-9X2K-4M1P"),
      "SLN-9X2K-4M1P",
    );
    assert.equal(
      extractAccessCode("https://salon-os.app/access/sln-77aa-88bb?utm=share"),
      "SLN-77AA-88BB",
    );
    assert.equal(extractAccessCode("   "), "");
  });

  it("gates features when allowedFeatures is provided and allows all when null", () => {
    assert.equal(isFeatureAllowed(null, "billing"), true);
    assert.equal(isFeatureAllowed(["billing", "customers"], "billing"), true);
    assert.equal(isFeatureAllowed(["billing", "customers"], "reports"), false);
  });

  it("resolves the first allowed route for an employee", () => {
    assert.equal(getFirstAllowedRoute(["customers", "reports"]), "/(app)/(tabs)/customers");
    assert.equal(getFirstAllowedRoute(["services"]), "/(app)/services");
    assert.equal(getFirstAllowedRoute(null), "/(app)/(tabs)/dashboard");
  });
});

describe("Service file import parser", () => {
  it("parses CSV and JSON service lists with flexible headers", () => {
    const csv = [
      "Service Name,Category,Rate,Duration,Tax,Combo,Notes",
      '"Classic Haircut",Hair,350,30,18,false,Trim and style',
      "X,Hair,100",
    ].join("\n");
    const csvRes = parseServicesFileContent(csv);
    assert.equal(csvRes.error, undefined);
    assert.equal(csvRes.rows.length, 1);
    assert.equal(csvRes.skipped, 1);
    assert.equal(csvRes.rows[0]?.name, "Classic Haircut");
    assert.equal(csvRes.rows[0]?.price, 350);

    const jsonRes = parseServicesFileContent(
      JSON.stringify([{ name: "Hair Spa", category: "Hair", price: "₹1,200", is_combo: "true" }]),
    );
    assert.equal(jsonRes.error, undefined);
    assert.equal(jsonRes.rows.length, 1);
    assert.equal(jsonRes.rows[0]?.price, 1200);
    assert.equal(jsonRes.rows[0]?.is_combo, true);
  });
});
