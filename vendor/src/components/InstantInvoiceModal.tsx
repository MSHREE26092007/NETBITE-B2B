"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Copy,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  buildPrintableInvoiceHtml,
  formatInvoicePlainText,
  type InvoiceData,
} from "@/lib/invoice";

interface InstantInvoiceModalProps {
  invoice: InvoiceData | null;
  onClose: () => void;
}

export function InstantInvoiceModal({
  invoice,
  onClose,
}: InstantInvoiceModalProps) {
  const [copied, setCopied] = useState(false);

  if (!invoice) return null;

  const formattedDate = new Date(invoice.createdAt).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  function handlePrintPdf() {
    if (!invoice) return;
    const html = buildPrintableInvoiceHtml(invoice);
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);

    const doc = frame.contentDocument ?? frame.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(frame);
      window.print();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    window.setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      window.setTimeout(() => {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
      }, 1500);
    }, 150);
  }

  function handleDownloadHtml() {
    if (!invoice) return;
    const html = buildPrintableInvoiceHtml(invoice);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invoice.invoiceNumber}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleCopyText() {
    if (!invoice) return;
    try {
      await navigator.clipboard.writeText(formatInvoicePlainText(invoice));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-3 backdrop-blur-md sm:p-6"
      >
        <motion.div
          initial={{ y: 20, scale: 0.96, opacity: 0 }}
          animate={{ y: 0, scale: 1, opacity: 1 }}
          exit={{ y: 20, scale: 0.96, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label={`Instant invoice ${invoice.invoiceNumber}`}
          className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#262626] bg-[#161616] text-white shadow-2xl"
        >
          {/* Top Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262626] bg-[#0D0D0D] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#B8FF3B]" />
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                Instant Invoice · {invoice.invoiceNumber}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B8FF3B] px-3.5 py-2 text-xs font-bold text-[#0D0D0D] transition hover:brightness-105"
              >
                <Printer className="h-3.5 w-3.5" />
                Print / Save PDF
              </button>

              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#161616] px-3 py-2 text-xs font-bold text-white transition hover:border-[#B8FF3B]"
              >
                <Download className="h-3.5 w-3.5 text-[#B8FF3B]" />
                Download
              </button>

              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#262626] bg-[#161616] px-3 py-2 text-xs font-bold text-white transition hover:border-[#B8FF3B]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#B8FF3B]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#A1A1AA]" />
                    Copy
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close invoice"
                className="rounded-xl border border-[#262626] bg-[#161616] p-2 text-[#A1A1AA] hover:border-[#B8FF3B] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Crisp Paper-Style Invoice Sheet */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="rounded-2xl bg-white p-5 text-neutral-900 shadow-lg sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-neutral-900 pb-4">
                <div>
                  <div className="text-xl font-extrabold tracking-tight text-neutral-900 sm:text-2xl">
                    Net<span className="text-lime-700">Bite</span> Chennai
                  </div>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-lime-700">
                    <ShieldCheck className="h-3.5 w-3.5" /> Zero-Commission Counter Invoice
                  </p>
                </div>

                <div className="text-left font-mono text-xs sm:text-right">
                  <div className="font-bold text-neutral-900">
                    {invoice.invoiceNumber}
                  </div>
                  <div className="text-neutral-600">
                    Order #{invoice.orderId.slice(0, 8).toUpperCase()}
                  </div>
                  <div className="text-neutral-500">{formattedDate}</div>
                </div>
              </div>

              {/* Seller & Customer Grid */}
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    Kitchen Partner (0% Cut)
                  </p>
                  <p className="mt-1 text-sm font-bold text-neutral-900">
                    {invoice.restaurantName}
                  </p>
                  <p className="text-neutral-600">
                    {invoice.restaurantAddress ?? `${invoice.restaurantArea}, Chennai`}
                  </p>
                  {invoice.restaurantFssai && (
                    <p className="mt-1 font-mono text-[11px] text-neutral-700">
                      FSSAI: {invoice.restaurantFssai}
                    </p>
                  )}
                  {invoice.restaurantUpi && (
                    <p className="font-mono text-[11px] text-neutral-700">
                      UPI: {invoice.restaurantUpi}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                    Billed &amp; Delivered To
                  </p>
                  <p className="mt-1 text-sm font-bold text-neutral-900">
                    {invoice.customerName}
                  </p>
                  <p className="text-neutral-600">{invoice.deliveryAddress}</p>
                  <p className="mt-1 font-mono text-[11px] text-neutral-700">
                    Phone: {invoice.customerPhone}
                  </p>
                  <p className="font-mono text-[11px] text-neutral-700">
                    Payment:{" "}
                    {invoice.paymentMethod === "cod"
                      ? "Cash on Delivery"
                      : invoice.paymentMethod === "razorpay"
                        ? "Online (Razorpay)"
                        : "UPI QR on Delivery (₹0 Fee)"}
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-[11px] font-bold ${
                      invoice.paymentStatus === "paid"
                        ? "text-emerald-700"
                        : "text-amber-700"
                    }`}
                  >
                    Bill Status:{" "}
                    {invoice.paymentStatus === "paid"
                      ? "PAID"
                      : invoice.paymentMethod === "cod"
                        ? "PENDING — Pay Cash on Delivery"
                        : "PENDING — Pay on Delivery"}
                  </p>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="mt-5 overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-900 font-mono text-[11px] uppercase text-white">
                      <th className="rounded-l-lg px-2.5 py-2 text-left">#</th>
                      <th className="px-2.5 py-2 text-left">Counter Item</th>
                      <th className="px-2.5 py-2 text-center">Qty</th>
                      <th className="px-2.5 py-2 text-right">Rate</th>
                      <th className="rounded-r-lg px-2.5 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((it, idx) => (
                      <tr key={`${it.menu_item_id}-${idx}`} className="border-b border-neutral-200">
                        <td className="px-2.5 py-2.5 font-mono text-neutral-500">
                          0{idx + 1}
                        </td>
                        <td className="px-2.5 py-2.5 font-semibold text-neutral-900">
                          <span
                            className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                              it.is_veg ? "bg-emerald-600" : "bg-orange-600"
                            }`}
                          />
                          {it.name}
                        </td>
                        <td className="px-2.5 py-2.5 text-center font-mono">
                          {it.quantity}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono">
                          ₹{it.offline_price.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-mono font-bold text-neutral-900">
                          ₹{(it.offline_price * it.quantity).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals Block */}
              <div className="mt-5 ml-auto max-w-xs space-y-1.5 font-mono text-xs">
                <div className="flex justify-between text-neutral-600">
                  <span>Item Total (Offline Counter Price)</span>
                  <span className="font-semibold text-neutral-900">
                    ₹{invoice.foodTotal.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Menu Markup Over Dine-In</span>
                  <span>₹0.00</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Flat NetBite Platform Fee</span>
                  <span className="text-neutral-900">
                    ₹{invoice.platformFee.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Direct Bike Dispatch (At Cost)</span>
                  <span className="text-neutral-900">
                    ₹{invoice.deliveryFee.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Forced Tip / Packaging Tax</span>
                  <span>₹0.00</span>
                </div>
                <div className="flex justify-between border-t-2 border-dashed border-neutral-900 pt-2.5 text-base font-extrabold text-neutral-900">
                  <span>Grand Total</span>
                  <span>₹{invoice.grandTotal.toFixed(2)}</span>
                </div>
              </div>

              {/* Savings Audit Banner */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lime-400 bg-lime-100 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-lime-950">
                  Saved approx. ₹{invoice.savings} vs 30%-markup delivery apps (~₹
                  {invoice.otherAppsTotal})
                </span>
                <span className="font-mono font-bold text-lime-900">
                  0% COMMISSION VERIFIED
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
