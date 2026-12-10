import {
  NETBITE_FLAT_PLATFORM_FEE,
  type NetBiteOrder,
} from "@/lib/netbite-data";
import type { DbOrder, DbRestaurant, PartnerOrderStatus } from "@/lib/supabase";

export interface InvoiceLineItem {
  menu_item_id: string;
  name: string;
  offline_price: number;
  quantity: number;
  is_veg: boolean;
}

export interface InvoiceData {
  orderId: string;
  invoiceNumber: string;
  createdAt: string;
  status: PartnerOrderStatus | string;
  restaurantName: string;
  restaurantArea: string;
  restaurantAddress?: string;
  restaurantFssai?: string | null;
  restaurantUpi?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paymentMethod: "upi_delivery" | "cod" | "razorpay";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  items: InvoiceLineItem[];
  foodTotal: number;
  platformFee: number;
  deliveryFee: number;
  grandTotal: number;
  otherAppsTotal: number;
  savings: number;
}

export function formatInvoiceNumber(orderId: string, createdAtIso: string): string {
  const dt = new Date(createdAtIso);
  const y = Number.isNaN(dt.getTime()) ? "2026" : String(dt.getFullYear());
  const m = Number.isNaN(dt.getTime())
    ? "01"
    : String(dt.getMonth() + 1).padStart(2, "0");
  const d = Number.isNaN(dt.getTime())
    ? "01"
    : String(dt.getDate()).padStart(2, "0");
  const suffix = orderId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "000001";
  return `INV-NB-${y}${m}${d}-${suffix}`;
}

export function buildInvoiceFromNetBiteOrder(order: NetBiteOrder): InvoiceData {
  return {
    orderId: order.id,
    invoiceNumber: formatInvoiceNumber(order.id, order.created_at),
    createdAt: order.created_at,
    status: order.live_status ?? order.status,
    restaurantName: order.restaurant_name,
    restaurantArea: order.zone_label,
    customerName: order.customer_name?.trim() || "NetBite Customer",
    customerPhone: order.customer_phone?.trim() || "—",
    deliveryAddress: order.delivery_address?.trim() || `${order.zone_label}, Chennai`,
    paymentMethod: order.payment_method ?? "upi_delivery",
    paymentStatus: order.payment_status ?? "pending",
    items: order.items.map((it) => ({
      menu_item_id: it.menu_item_id,
      name: it.name,
      offline_price: Number(it.offline_price),
      quantity: Number(it.quantity),
      is_veg: Boolean(it.is_veg),
    })),
    foodTotal: Number(order.item_total),
    platformFee: Number(order.platform_fee ?? NETBITE_FLAT_PLATFORM_FEE),
    deliveryFee: Number(order.delivery_fee ?? 0),
    grandTotal: Number(order.grand_total),
    otherAppsTotal: Number(order.other_apps_total),
    savings: Number(order.savings),
  };
}

export function buildInvoiceFromDbOrder(
  order: DbOrder,
  restaurant?: DbRestaurant | null
): InvoiceData {
  const items = (order.items ?? []).map((it) => ({
    menu_item_id: it.menu_item_id,
    name: it.name,
    offline_price: Number(it.offline_price),
    quantity: Number(it.quantity),
    is_veg: Boolean(it.is_veg),
  }));
  const foodTotal = Number(order.food_total);
  const platformFee = Number(order.platform_fee ?? NETBITE_FLAT_PLATFORM_FEE);
  const grandTotal = Number(order.grand_total);
  const deliveryFee = Math.max(0, grandTotal - foodTotal - platformFee);
  const qtyCount = items.reduce((s, it) => s + it.quantity, 0);
  const otherAppsTotal = Math.round(foodTotal * 1.32) + qtyCount * 12 + 45 + deliveryFee;

  return {
    orderId: order.id,
    invoiceNumber: formatInvoiceNumber(order.id, order.created_at),
    createdAt: order.created_at,
    status: order.status,
    restaurantName: restaurant?.name ?? "NetBite Partner Kitchen",
    restaurantArea: restaurant?.area ?? "Chennai",
    restaurantAddress: restaurant ? `${restaurant.area}, Chennai` : undefined,
    restaurantFssai: restaurant?.fssai_number ?? null,
    restaurantUpi: restaurant?.upi_id,
    customerName: order.customer_name,
    customerPhone: order.customer_phone,
    deliveryAddress: order.delivery_address,
    paymentMethod: order.payment_method ?? "upi_delivery",
    paymentStatus: order.payment_status ?? "pending",
    items,
    foodTotal,
    platformFee,
    deliveryFee,
    grandTotal,
    otherAppsTotal,
    savings: Math.max(0, otherAppsTotal - grandTotal),
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatInvoicePlainText(inv: InvoiceData): string {
  const dateStr = new Date(inv.createdAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const lines = [
    `========================================`,
    `NETBITE CHENNAI — ZERO-MARKUP INVOICE`,
    `========================================`,
    `Invoice No : ${inv.invoiceNumber}`,
    `Order ID   : #${inv.orderId.slice(0, 8).toUpperCase()}`,
    `Date/Time  : ${dateStr}`,
    `Status     : ${String(inv.status).toUpperCase()}`,
    `----------------------------------------`,
    `KITCHEN / SELLER:`,
    `${inv.restaurantName} (${inv.restaurantArea}, Chennai)`,
    inv.restaurantFssai ? `FSSAI      : ${inv.restaurantFssai}` : null,
    inv.restaurantUpi ? `Direct UPI : ${inv.restaurantUpi}` : null,
    `----------------------------------------`,
    `DELIVER TO:`,
    `${inv.customerName} (${inv.customerPhone})`,
    `${inv.deliveryAddress}`,
    `Payment    : ${
      inv.paymentMethod === "cod"
        ? "Cash on Delivery"
        : inv.paymentMethod === "razorpay"
          ? "Online (Razorpay)"
          : "UPI QR on Delivery (0% Fee)"
    }`,
    `Pay Status : ${
      String(inv.status).toUpperCase() === "CANCELLED"
        ? inv.paymentStatus === "refunded"
          ? "CANCELLED — FULL REFUND INITIATED"
          : "CANCELLED FREE (2-MIN WINDOW) — RS.0 DUE"
        : inv.paymentStatus === "paid"
          ? "PAID"
          : inv.paymentMethod === "cod"
            ? "PENDING — COLLECT CASH ON DELIVERY"
            : "PENDING — PAY ON DELIVERY"
    }`,
    `----------------------------------------`,
    `ITEMS (EXACT COUNTER MENU RATES):`,
    ...inv.items.map(
      (it) =>
        `  ${it.quantity}x ${it.name} @ Rs.${it.offline_price} = Rs.${it.offline_price * it.quantity}`
    ),
    `----------------------------------------`,
    `Item Total (Counter Price) : Rs.${inv.foodTotal}`,
    `Menu Markup                : Rs.0`,
    `Flat NetBite Platform Fee  : Rs.${inv.platformFee}`,
    `Direct Bike Dispatch       : Rs.${inv.deliveryFee}`,
    `Forced Tip / Packaging Tax : Rs.0`,
    `----------------------------------------`,
    `GRAND TOTAL                : Rs.${inv.grandTotal}`,
    `Saved vs Other Apps        : Rs.${inv.savings}`,
    `========================================`,
  ].filter(Boolean);

  return lines.join("\n");
}

export function buildPrintableInvoiceHtml(inv: InvoiceData): string {
  const dateStr = new Date(inv.createdAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const payLabel =
    inv.paymentMethod === "cod"
      ? "Cash on Delivery"
      : inv.paymentMethod === "razorpay"
        ? "Online (Razorpay)"
        : "UPI QR on Delivery (0% Commission)";
  const payStatusLabel =
    String(inv.status).toUpperCase() === "CANCELLED"
      ? inv.paymentStatus === "refunded"
        ? "CANCELLED (REFUND INITIATED)"
        : "CANCELLED FREE (₹0 DUE)"
      : inv.paymentStatus === "paid"
        ? "PAID"
        : inv.paymentMethod === "cod"
          ? "PENDING (Cash on Delivery)"
          : "PENDING (Pay on Delivery)";

  const itemRows = inv.items
    .map(
      (it, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#6b7280;font-family:monospace;">0${idx + 1}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#111827;">
          <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;margin-right:6px;background:${it.is_veg ? "#16a34a" : "#ea580c"};"></span>
          ${escapeHtml(it.name)}
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:center;font-family:monospace;">${it.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;font-family:monospace;">₹${it.offline_price.toFixed(2)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;font-family:monospace;color:#111827;">₹${(it.offline_price * it.quantity).toFixed(2)}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(inv.invoiceNumber)} · NetBite Invoice</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; color: #111827; background: #fff; margin: 0; padding: 24px; }
  .sheet { max-width: 720px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 14px; padding: 28px; }
</style>
</head>
<body>
  <div class="sheet">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;border-bottom:2px solid #111827;padding-bottom:16px;">
      <div>
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">Net<span style="color:#4d7c0f;">Bite</span> Chennai</div>
        <div style="margin-top:4px;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#4d7c0f;">Zero-Commission Counter Rate Invoice</div>
      </div>
      <div style="text-align:right;font-family:monospace;font-size:12px;">
        <div style="font-weight:700;font-size:13px;">${escapeHtml(inv.invoiceNumber)}</div>
        <div style="color:#4b5563;margin-top:2px;">Order #${escapeHtml(inv.orderId.slice(0, 8).toUpperCase())}</div>
        <div style="color:#4b5563;margin-top:2px;">${escapeHtml(dateStr)}</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px;font-size:12px;">
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:12px;">
        <div style="font-family:monospace;font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;">Restaurant Partner (0% Commission)</div>
        <div style="margin-top:4px;font-size:14px;font-weight:700;">${escapeHtml(inv.restaurantName)}</div>
        <div style="color:#4b5563;margin-top:2px;">${escapeHtml(inv.restaurantAddress ?? `${inv.restaurantArea}, Chennai`)}</div>
        ${inv.restaurantFssai ? `<div style="margin-top:4px;font-family:monospace;color:#374151;">FSSAI: ${escapeHtml(inv.restaurantFssai)}</div>` : ""}
        ${inv.restaurantUpi ? `<div style="margin-top:2px;font-family:monospace;color:#374151;">Direct UPI: ${escapeHtml(inv.restaurantUpi)}</div>` : ""}
      </div>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:12px;">
        <div style="font-family:monospace;font-size:10px;font-weight:700;text-transform:uppercase;color:#6b7280;">Billed & Delivered To</div>
        <div style="margin-top:4px;font-size:14px;font-weight:700;">${escapeHtml(inv.customerName)}</div>
        <div style="color:#4b5563;margin-top:2px;">${escapeHtml(inv.deliveryAddress)}</div>
        <div style="margin-top:4px;font-family:monospace;color:#374151;">Phone: ${escapeHtml(inv.customerPhone)}</div>
        <div style="margin-top:2px;font-family:monospace;color:#374151;">Payment: ${escapeHtml(payLabel)}</div>
        <div style="margin-top:2px;font-family:monospace;font-weight:700;color:${inv.paymentStatus === "paid" ? "#15803d" : "#b45309"};">Bill Status: ${escapeHtml(payStatusLabel)}</div>
      </div>
    </div>

    <table style="width:100%;border-collapse:collapse;margin-top:20px;font-size:13px;">
      <thead>
        <tr style="background:#111827;color:#fff;font-family:monospace;font-size:11px;text-transform:uppercase;">
          <th style="padding:10px 8px;text-align:left;border-radius:6px 0 0 6px;">#</th>
          <th style="padding:10px 8px;text-align:left;">Dish (Exact Offline Rate)</th>
          <th style="padding:10px 8px;text-align:center;">Qty</th>
          <th style="padding:10px 8px;text-align:right;">Rate</th>
          <th style="padding:10px 8px;text-align:right;border-radius:0 6px 6px 0;">Amount</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div style="margin-top:20px;margin-left:auto;max-width:340px;font-family:monospace;font-size:12px;">
      <div style="display:flex;justify-content:space-between;padding:5px 0;color:#374151;">
        <span>Item Total (Offline Counter Price)</span>
        <span>₹${inv.foodTotal.toFixed(2)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:5px 0;color:#15803d;">
        <span>Menu Markup Over Dine-In</span>
        <span>₹0.00</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:5px 0;color:#374151;">
        <span>Flat NetBite Platform Fee</span>
        <span>₹${inv.platformFee.toFixed(2)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:5px 0;color:#374151;">
        <span>Direct Bike Dispatch (At Cost)</span>
        <span>₹${inv.deliveryFee.toFixed(2)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:5px 0;color:#15803d;">
        <span>Forced Tip / Packaging Tax</span>
        <span>₹0.00</span>
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:8px;padding-top:10px;border-top:2px dashed #111827;font-size:16px;font-weight:800;color:#111827;">
        <span>Grand Total</span>
        <span>₹${inv.grandTotal.toFixed(2)}</span>
      </div>
    </div>

    <div style="margin-top:20px;background:#ecfccb;border:1px solid #bef264;border-radius:10px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;">
      <span style="font-weight:700;color:#365314;">You saved approx. ₹${inv.savings} vs 30%-markup delivery apps (~₹${inv.otherAppsTotal})</span>
      <span style="font-family:monospace;font-weight:700;color:#3f6212;">0% COMMISSION</span>
    </div>

    <div style="margin-top:18px;text-align:center;font-size:11px;color:#6b7280;">
      System-generated instant counter invoice from NetBite Chennai · No physical signature required.
    </div>
  </div>
</body>
</html>`;
}
