import type { BillBreakdown } from "@/lib/types";
import { formatINR, formatINRPrecise } from "@/lib/utils";

export function BillPanel({ bill }: { bill: BillBreakdown }) {
  const rows = [
    { label: "Item total (offline prices)", value: bill.itemTotal },
    { label: "Restaurant GST (5%)", value: bill.gstAmount },
    {
      label: `Delivery — best rate (${bill.distanceKm} km)`,
      value: bill.deliveryFee,
    },
    { label: "Platform fee", value: bill.platformFee },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
        Itemized bill
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Zero hidden packaging charges. Best available delivery rate applied automatically.
      </p>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="flex justify-between text-sm text-slate-700">
            <span>{r.label}</span>
            <span className="font-medium">{formatINRPrecise(r.value)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-between border-t border-dashed border-slate-200 pt-3">
        <span className="font-bold text-slate-900">Grand total</span>
        <span className="font-bold text-slate-900">
          {formatINRPrecise(bill.grandTotal)}
        </span>
      </div>
      {bill.estimatedSavings > 0 && (
        <div className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-100">
          You save ~{formatINR(bill.estimatedSavings)} vs ordering the same on
          Swiggy or Zomato.
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">
        ETA ~{bill.etaMins} mins · best available delivery rate auto-calculated from pickup to your location
      </p>
    </div>
  );
}
