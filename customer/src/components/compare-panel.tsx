"use client";

import type { BillBreakdown } from "@/lib/types";
import { formatINR, formatINRPrecise } from "@/lib/utils";

interface Props {
  bill: BillBreakdown;
}

export function ComparePanel({ bill }: Props) {
  if (!bill.comparisons) return null;

  const { swiggy, zomato } = bill.comparisons;
  const nb = {
    name: "NetBite",
    itemTotal: bill.itemTotal,
    deliveryFee: bill.deliveryFee,
    packagingFee: 0,
    platformFee: bill.platformFee,
    gst: bill.gstAmount,
    total: bill.grandTotal,
  };

  const cols = [nb, swiggy, zomato];
  const minTotal = Math.min(swiggy.total, zomato.total);
  const maxSaving = Math.max(0, Math.round(minTotal - nb.total));
  const isNetBiteCheapest = nb.total <= minTotal;

  const rows: { label: string; key: keyof typeof nb }[] = [
    { label: "Food subtotal", key: "itemTotal" },
    { label: "GST (5%)", key: "gst" },
    { label: "Delivery fee", key: "deliveryFee" },
    { label: "Packaging", key: "packagingFee" },
    { label: "Platform fee", key: "platformFee" },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
              Price comparison
            </h3>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              Estimated
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Same dishes side-by-side vs typical Swiggy &amp; Zomato totals
          </p>
        </div>
        {maxSaving > 0 && (
          <span className="shrink-0 rounded-xl bg-emerald-500 px-2.5 py-1 text-xs font-bold text-white">
            Save {formatINR(maxSaving)}+
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-100">
              <th className="pb-2 text-left font-semibold text-slate-500">
                Charges
              </th>
              {cols.map((c) => (
                <th
                  key={c.name}
                  className={`pb-2 text-right font-bold ${
                    c.name === "NetBite"
                      ? "text-emerald-700"
                      : "text-slate-400"
                  }`}
                >
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="py-1.5 pr-4 text-slate-600">{r.label}</td>
                {cols.map((c) => (
                  <td
                    key={c.name}
                    className={`py-1.5 text-right font-medium ${
                      c.name === "NetBite"
                        ? "text-slate-900"
                        : "text-slate-400"
                    }`}
                  >
                    {c[r.key] === 0 ? (
                      <span className="text-slate-300">—</span>
                    ) : (
                      formatINRPrecise(c[r.key] as number)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200">
              <td className="pt-2.5 font-bold text-slate-900">
                You pay
              </td>
              {cols.map((c) => (
                <td
                  key={c.name}
                  className={`pt-2.5 text-right font-bold ${
                    c.name === "NetBite"
                      ? "text-emerald-700 text-sm"
                      : c.total === minTotal && !isNetBiteCheapest
                        ? "text-emerald-600"
                        : c.total === minTotal
                          ? "text-rose-500"
                          : "text-slate-400"
                  }`}
                >
                  {formatINR(c.total)}
                </td>
              ))}
            </tr>
            <tr>
              <td className="pt-1 text-[11px] text-slate-400">vs NetBite</td>
              {cols.map((c) => {
                const diff = Math.round(c.total - nb.total);
                return (
                  <td
                    key={c.name}
                    className="pt-1 text-right text-[11px] font-semibold"
                  >
                    {c.name === "NetBite" ? (
                      isNetBiteCheapest ? (
                        <span className="text-emerald-600">Best price ✓</span>
                      ) : (
                        <span className="text-slate-500">₹0 markup</span>
                      )
                    ) : diff > 0 ? (
                      <span className="text-rose-500">+{formatINR(diff)} more</span>
                    ) : diff < 0 ? (
                      <span className="text-slate-500">-{formatINR(Math.abs(diff))} less</span>
                    ) : (
                      <span className="text-slate-400">same</span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-3 text-[10px] leading-relaxed text-slate-400">
        Swiggy &amp; Zomato figures are estimated based on their known pricing
        structure (~25–30% food markup, per-km delivery slabs, packaging &amp;
        platform charges). Actual amounts may vary with surge pricing, coupons
        &amp; restaurant-specific rates.
      </p>
    </div>
  );
}
