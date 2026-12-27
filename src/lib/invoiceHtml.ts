import type { Bill, BillItem, Salon } from "@/types/database";
import { formatCurrency, formatShortDate } from "./math.ts";
import { lightPalette } from "../theme/tokens.ts";
import { escapeHtml } from "./sanitize.ts";

export function buildInvoiceHtml(salon: Salon, bill: Bill, items: BillItem[]): string {
  const currency = salon.currency || "INR";
  const logoUrl = getHttpsUrl(salon.business_logo_url);
  const hasTax = Number(bill.tax_amount) > 0;
  const rows = items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid ${lightPalette.border};">${escapeHtml(item.item_name)}</td>
        <td style="padding:8px;border-bottom:1px solid ${lightPalette.border};text-align:center;">${item.quantity}</td>
        <td style="padding:8px;border-bottom:1px solid ${lightPalette.border};text-align:right;">${formatCurrency(item.unit_price, currency)}</td>
        ${hasTax ? `<td style="padding:8px;border-bottom:1px solid ${lightPalette.border};text-align:right;">${item.tax_rate}%</td>` : ""}
        <td style="padding:8px;border-bottom:1px solid ${lightPalette.border};text-align:right;">${formatCurrency(item.line_total, currency)}</td>
      </tr>`,
    )
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(bill.invoice_number)}</title>
      </head>
      <body style="font-family:Helvetica,Arial,sans-serif;color:${lightPalette.ink};padding:24px;max-width:720px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${lightPalette.accent};padding-bottom:16px;">
          <div>
            ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(salon.name)} logo" style="display:block;max-width:140px;max-height:64px;object-fit:contain;margin-bottom:8px;" />` : ""}
            <h1 style="margin:0;font-size:22px;color:${lightPalette.ink};">${escapeHtml(salon.name)}</h1>
            ${salon.address ? `<p style="margin:4px 0;font-size:12px;color:${lightPalette.muted};">${escapeHtml(salon.address)}</p>` : ""}
            ${salon.phone ? `<p style="margin:2px 0;font-size:12px;color:${lightPalette.muted};">Ph: ${escapeHtml(salon.phone)}</p>` : ""}
            ${hasTax && salon.gst_number ? `<p style="margin:2px 0;font-size:12px;color:${lightPalette.muted};">GSTIN: ${escapeHtml(salon.gst_number)}</p>` : ""}
            ${salon.counter_name ? `<p style="margin:2px 0;font-size:12px;color:${lightPalette.muted};">Counter: ${escapeHtml(salon.counter_name)}</p>` : ""}
          </div>
          <div style="text-align:right;">
            <div style="font-size:12px;color:${lightPalette.accent};font-weight:bold;">${hasTax ? "TAX INVOICE" : "BILL / INVOICE"}</div>
            <div style="font-size:16px;font-weight:bold;margin-top:4px;">${escapeHtml(bill.invoice_number)}</div>
            <div style="font-size:12px;color:${lightPalette.muted};margin-top:2px;">${formatShortDate(bill.created_at)}</div>
          </div>
        </div>

        <div style="margin:16px 0;font-size:13px;">
          <strong>Customer:</strong> ${escapeHtml(bill.customers?.full_name ?? "Walk-in Customer")}
          ${bill.customers?.phone ? ` (${escapeHtml(bill.customers.phone)})` : ""}
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
          <thead>
            <tr style="background:${lightPalette.bg};text-align:left;">
              <th style="padding:8px;">Service / Item</th>
              <th style="padding:8px;text-align:center;">Qty</th>
              <th style="padding:8px;text-align:right;">Rate</th>
              ${hasTax ? `<th style="padding:8px;text-align:right;">Tax</th>` : ""}
              <th style="padding:8px;text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>

        <div style="margin-top:20px;margin-left:auto;width:260px;font-size:13px;">
          <div style="display:flex;justify-content:space-between;padding:4px 0;">
            <span>Subtotal</span><span>${formatCurrency(bill.subtotal, currency)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:4px 0;">
            <span>Discount</span><span>-${formatCurrency(bill.discount_amount, currency)}</span>
          </div>
          ${
            hasTax
              ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Tax</span><span>${formatCurrency(bill.tax_amount, currency)}</span></div>`
              : ""
          }
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid ${lightPalette.border};font-weight:bold;font-size:15px;">
            <span>Grand Total</span><span>${formatCurrency(bill.total_amount, currency)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:4px 0;color:${lightPalette.success};">
            <span>Paid</span><span>${formatCurrency(bill.paid_amount, currency)}</span>
          </div>
          ${
            bill.due_amount > 0
              ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:${lightPalette.danger};"><span>Balance Due</span><span>${formatCurrency(bill.due_amount, currency)}</span></div>`
              : ""
          }
        </div>

        <p style="margin-top:32px;text-align:center;font-size:11px;color:${lightPalette.muted};">
          Thank you for visiting ${escapeHtml(salon.name)} · Powered by Premium Salon OS
        </p>
        ${salon.upi_id ? `<p style="text-align:center;font-size:11px;color:${lightPalette.muted};">UPI payments: ${escapeHtml(salon.upi_id)}</p>` : ""}
        ${renderSocialLinksHtml(salon)}
      </body>
    </html>
  `;
}

export function buildWhatsAppBillText(salon: Salon, bill: Bill, items?: BillItem[]): string {
  const currency = salon.currency || "INR";
  const socials = [
    salon.instagram_url ? `Instagram: ${salon.instagram_url}` : "",
    salon.facebook_url ? `Facebook: ${salon.facebook_url}` : "",
    salon.youtube_url ? `YouTube: ${salon.youtube_url}` : "",
  ].filter(Boolean);

  const itemLines =
    items && items.length > 0
      ? [
          "",
          ...items.map(
            (i) =>
              `- ${i.item_name}${i.quantity > 1 ? ` x${i.quantity}` : ""}: ${formatCurrency(i.line_total, currency)}`,
          ),
        ]
      : [];

  return [
    `*${salon.name}*`,
    salon.phone ? `Ph: ${salon.phone}` : "",
    `Invoice: ${bill.invoice_number}`,
    `Date: ${formatShortDate(bill.created_at)}`,
    ...itemLines,
    "",
    bill.discount_amount > 0 ? `Discount: -${formatCurrency(bill.discount_amount, currency)}` : "",
    bill.tax_amount > 0 ? `Tax: ${formatCurrency(bill.tax_amount, currency)}` : "",
    `Total: ${formatCurrency(bill.total_amount, currency)}`,
    `Paid: ${formatCurrency(bill.paid_amount, currency)}`,
    bill.due_amount > 0 ? `Due: ${formatCurrency(bill.due_amount, currency)}` : "Status: Paid",
    "",
    `Thank you for visiting ${salon.name}`,
    ...(socials.length > 0 ? ["", ...socials] : []),
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");
}

function renderSocialLinksHtml(salon: Salon): string {
  const links: Array<{ label: string; url: string }> = [];
  const ig = getHttpsUrl(salon.instagram_url ?? "");
  const fb = getHttpsUrl(salon.facebook_url ?? "");
  const yt = getHttpsUrl(salon.youtube_url ?? "");
  if (ig) links.push({ label: "Instagram", url: ig });
  if (fb) links.push({ label: "Facebook", url: fb });
  if (yt) links.push({ label: "YouTube", url: yt });
  if (links.length === 0) return "";
  const anchors = links
    .map(
      (l) =>
        `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" style="color:${lightPalette.accent};text-decoration:none;margin:0 8px;">${l.label}</a>`,
    )
    .join("·");
  return `<p style="text-align:center;font-size:11px;color:${lightPalette.muted};margin-top:6px;">Follow us: ${anchors}</p>`;
}

function getHttpsUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
