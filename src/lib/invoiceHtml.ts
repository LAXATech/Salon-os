import type { Bill, BillItem, Salon } from "@/types/database";
import { formatCurrency, formatShortDate } from "./math.ts";

export function buildInvoiceHtml(salon: Salon, bill: Bill, items: BillItem[]): string {
  const currency = salon.currency || "INR";
  const logoUrl = getHttpsUrl(salon.business_logo_url);
  const rows = items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #eee;">${escapeHtml(item.item_name)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:center;">${item.quantity}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">${formatCurrency(item.unit_price, currency)}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">${item.tax_rate}%</td>
        <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">${formatCurrency(item.line_total, currency)}</td>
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
      <body style="font-family:Helvetica,Arial,sans-serif;color:#201B19;padding:24px;max-width:720px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #A75F48;padding-bottom:16px;">
          <div>
            ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(salon.name)} logo" style="display:block;max-width:140px;max-height:64px;object-fit:contain;margin-bottom:8px;" />` : ""}
            <h1 style="margin:0;font-size:22px;color:#201B19;">${escapeHtml(salon.name)}</h1>
            ${salon.address ? `<p style="margin:4px 0;font-size:12px;color:#766D68;">${escapeHtml(salon.address)}</p>` : ""}
            ${salon.phone ? `<p style="margin:2px 0;font-size:12px;color:#766D68;">Ph: ${escapeHtml(salon.phone)}</p>` : ""}
            ${salon.gst_number ? `<p style="margin:2px 0;font-size:12px;color:#766D68;">GSTIN: ${escapeHtml(salon.gst_number)}</p>` : ""}
            ${salon.counter_name ? `<p style="margin:2px 0;font-size:12px;color:#766D68;">Counter: ${escapeHtml(salon.counter_name)}</p>` : ""}
          </div>
          <div style="text-align:right;">
            <div style="font-size:12px;color:#A75F48;font-weight:bold;">TAX INVOICE</div>
            <div style="font-size:16px;font-weight:bold;margin-top:4px;">${escapeHtml(bill.invoice_number)}</div>
            <div style="font-size:12px;color:#766D68;margin-top:2px;">${formatShortDate(bill.created_at)}</div>
          </div>
        </div>

        <div style="margin:16px 0;font-size:13px;">
          <strong>Customer:</strong> ${escapeHtml(bill.customers?.full_name ?? "Walk-in Customer")}
          ${bill.customers?.phone ? ` (${escapeHtml(bill.customers.phone)})` : ""}
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px;">
          <thead>
            <tr style="background:#FAF7F4;text-align:left;">
              <th style="padding:8px;">Service / Item</th>
              <th style="padding:8px;text-align:center;">Qty</th>
              <th style="padding:8px;text-align:right;">Rate</th>
              <th style="padding:8px;text-align:right;">Tax</th>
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
          <div style="display:flex;justify-content:space-between;padding:4px 0;">
            <span>Tax</span><span>${formatCurrency(bill.tax_amount, currency)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:8px 0;border-top:1px solid #ddd;font-weight:bold;font-size:15px;">
            <span>Grand Total</span><span>${formatCurrency(bill.total_amount, currency)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;padding:4px 0;color:#1F7A4C;">
            <span>Paid</span><span>${formatCurrency(bill.paid_amount, currency)}</span>
          </div>
          ${
            bill.due_amount > 0
              ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#B91C1C;"><span>Balance Due</span><span>${formatCurrency(bill.due_amount, currency)}</span></div>`
              : ""
          }
        </div>

        <p style="margin-top:32px;text-align:center;font-size:11px;color:#766D68;">
          Thank you for visiting ${escapeHtml(salon.name)} · Powered by Premium Salon OS
        </p>
        ${salon.upi_id ? `<p style="text-align:center;font-size:11px;color:#766D68;">UPI payments: ${escapeHtml(salon.upi_id)}</p>` : ""}
      </body>
    </html>
  `;
}

export function buildWhatsAppBillText(salon: Salon, bill: Bill): string {
  const currency = salon.currency || "INR";
  return [
    `*${salon.name}*`,
    `Invoice: ${bill.invoice_number}`,
    `Date: ${formatShortDate(bill.created_at)}`,
    `Total: ${formatCurrency(bill.total_amount, currency)}`,
    `Paid: ${formatCurrency(bill.paid_amount, currency)}`,
    bill.due_amount > 0 ? `Due: ${formatCurrency(bill.due_amount, currency)}` : "Status: Paid",
    `Thank you for visiting us!`,
  ].join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getHttpsUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
