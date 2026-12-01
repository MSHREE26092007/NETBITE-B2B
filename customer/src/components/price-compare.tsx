import { estimateDishPrices } from "@/lib/pricing";
import { formatINR } from "@/lib/utils";
import { Badge } from "./ui";

export function PriceCompare({ offlinePrice }: { offlinePrice: number }) {
  const est = estimateDishPrices(offlinePrice);

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-bold text-slate-900">
          {formatINR(offlinePrice)}
        </span>
        <Badge tone="emerald">
          Save {formatINR(est.minSavings)}–{formatINR(est.maxSavings)}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
        <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-orange-700 ring-1 ring-orange-200/70">
          Swiggy est. ~{formatINR(est.swiggy)}
        </span>
        <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700 ring-1 ring-rose-200/70">
          Zomato est. ~{formatINR(est.zomato)}
        </span>
      </div>
    </div>
  );
}
