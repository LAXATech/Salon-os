import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractAccessCode } from "../accessGrants.ts";
import { buildInvoiceHtml } from "../invoiceHtml.ts";
import { lightPalette } from "../../theme/tokens.ts";
import type { Bill, BillItem, Salon } from "../../types/database.ts";

function lum(hex: string): number {
  const h = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const ch = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * ch(rgb[0]!) + 0.7152 * ch(rgb[1]!) + 0.0722 * ch(rgb[2]!);
}

function contrastRatio(fg: string, bg: string): number {
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("Access code malformed input resilience", () => {
  it("does not throw on invalid percent-encoding in deep links", () => {
    assert.equal(extractAccessCode("premiumsalonos://access?code=%E0%A4%A"), "%E0%A4%A");
  });
});

describe("Invoice HTML security contract", () => {
  it("blocks javascript: URLs and sets noopener noreferrer on social links", () => {
    const salon = {
      name: "<Salon>",
      currency: "INR",
      business_logo_url: "javascript:alert(1)",
      instagram_url: "https://instagram.com/salonpro",
      facebook_url: "http://insecure.example/fb",
      youtube_url: "",
    } as Salon;
    const bill = {
      id: "b1",
      salon_id: "s1",
      customer_id: "c1",
      invoice_number: "INV-1",
      subtotal: 100,
      discount_type: "fixed",
      discount_value: 0,
      discount_amount: 0,
      tax_amount: 0,
      total_amount: 100,
      paid_amount: 100,
      due_amount: 0,
      refunded_amount: 0,
      payment_status: "paid",
      status: "completed",
      notes: "",
      created_at: "2026-12-01T10:00:00Z",
      customers: { full_name: "A & B", phone: "9876543210" },
    } as Bill;
    const items: BillItem[] = [];
    const html = buildInvoiceHtml(salon, bill, items);
    assert.ok(!html.includes("javascript:alert"));
    assert.ok(!html.includes("insecure.example"));
    assert.ok(html.includes('rel="noopener noreferrer"'));
    assert.ok(html.includes("&lt;Salon&gt;"));
    assert.ok(html.includes("A &amp; B"));
  });
});

describe("WCAG 2.2 AA contrast contract", () => {
  it("maintains >= 4.5:1 contrast for core lightPalette text pairings", () => {
    const pairs: Array<[string, string, string]> = [
      ["ink on bg", lightPalette.ink, lightPalette.bg],
      ["ink on surface", lightPalette.ink, lightPalette.surface],
      ["secondary on surface", lightPalette.secondary, lightPalette.surface],
      ["secondary on surfaceAlt", lightPalette.secondary, lightPalette.surfaceAlt],
      ["muted on surface", lightPalette.muted, lightPalette.surface],
      ["muted on bg", lightPalette.muted, lightPalette.bg],
      ["muted on surfaceAlt", lightPalette.muted, lightPalette.surfaceAlt],
      ["onAccent on accent", lightPalette.onAccent, lightPalette.accent],
      ["accentText on accentSoft", lightPalette.accentText, lightPalette.accentSoft],
      ["success on successSoft", lightPalette.success, lightPalette.successSoft],
      ["warning on warningSoft", lightPalette.warning, lightPalette.warningSoft],
      ["danger on dangerSoft", lightPalette.danger, lightPalette.dangerSoft],
    ];
    for (const [label, fg, bg] of pairs) {
      const r = contrastRatio(fg, bg);
      assert.ok(r >= 4.5, `${label} (${fg} on ${bg}) contrast ${r.toFixed(2)}:1 < 4.5:1`);
    }
  });
});

describe("Security & backup static contracts", () => {
  it("hardens localBackup schemas without .passthrough() and with size cap", () => {
    const src = readFileSync(resolve("src/lib/localBackup.ts"), "utf8");
    assert.ok(!src.includes(".passthrough()"), "localBackup.ts must not use .passthrough()");
    assert.ok(src.includes("MAX_BACKUP_BYTES"), "localBackup.ts must enforce a max file size");
    assert.ok(src.includes("nonnegative()"), "localBackup.ts must reject negative monetary values");
  });

  it("blocks unauthenticated access to all app/(app) routes and clears state on sign-out", () => {
    const appLayout = readFileSync(resolve("app/(app)/_layout.tsx"), "utf8");
    assert.ok(appLayout.includes("if (!ready)"), "app/(app)/_layout.tsx must wait for auth bootstrap");
    assert.ok(appLayout.includes("if (!session)"), "app/(app)/_layout.tsx must check session");
    assert.ok(appLayout.includes('<Redirect href="/login" />'), "app/(app)/_layout.tsx must redirect unauthenticated users to /login");
    assert.ok(appLayout.includes("if (!workspaceReady)"), "app/(app)/_layout.tsx must wait for workspace hydration");
    assert.ok(appLayout.includes("if (!activeSalon && !isPlatformAdmin)"), "app/(app)/_layout.tsx must block accounts without active salon access");

    const authStore = readFileSync(resolve("src/stores/auth.ts"), "utf8");
    assert.ok(authStore.includes("clearWorkspaceState()"), "auth store must clear workspace state when session disappears");
  });

  it("keeps security invariants in Edge Functions", () => {
    const webhook = readFileSync(resolve("supabase/functions/whatsapp-webhook/index.ts"), "utf8");
    assert.ok(webhook.includes("verifySignature"));
    assert.ok(webhook.includes("timingSafeEqual"));

    const reminders = readFileSync(resolve("supabase/functions/process-reminders/index.ts"), "utf8");
    assert.ok(reminders.includes("CRON_SECRET"));
    assert.ok(reminders.includes("timingSafeEqual"));
    assert.ok(reminders.includes("getIstToday"));

    const waSend = readFileSync(resolve("supabase/functions/whatsapp-send/index.ts"), "utf8");
    assert.ok(waSend.includes('.eq("salon_id", salon_id)'));

    const creds = readFileSync(resolve("supabase/functions/staff-credentials/index.ts"), "utf8");
    assert.ok(creds.includes("VALID_FEATURES"));
    assert.ok(creds.includes("platform_admins"));
  });
});
