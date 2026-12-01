"use client";

interface DietBadgeProps {
  isVeg: boolean;
  showLabel?: boolean;
  size?: "xs" | "sm";
  className?: string;
}

/** Authentic Indian FSSAI Veg (green dot) / Non-Veg (red triangle) square indicator. */
export function DietBadge({
  isVeg,
  showLabel = false,
  size = "xs",
  className = "",
}: DietBadgeProps) {
  const boxClass = size === "sm" ? "h-4 w-4 rounded-[4px]" : "h-3.5 w-3.5 rounded-[3px]";
  const innerClass = size === "sm" ? "h-2 w-2" : "h-1.5 w-1.5";

  return (
    <span className={`inline-flex shrink-0 items-center gap-1 ${className}`}>
      <span
        aria-label={isVeg ? "Vegetarian" : "Non-Vegetarian"}
        title={isVeg ? "Veg" : "Non-Veg"}
        className={`grid place-items-center border bg-[#0D0D0D]/95 ${boxClass} ${
          isVeg ? "border-emerald-400" : "border-rose-500"
        }`}
      >
        {isVeg ? (
          <span className={`rounded-full bg-emerald-400 ${innerClass}`} />
        ) : (
          <span
            className={`block bg-rose-500 ${innerClass}`}
            style={{ clipPath: "polygon(50% 10%, 92% 88%, 8% 88%)" }}
          />
        )}
      </span>
      {showLabel && (
        <span
          className={`font-mono text-[10px] font-bold uppercase tracking-wider ${
            isVeg ? "text-emerald-400" : "text-rose-400"
          }`}
        >
          {isVeg ? "Veg" : "Non-Veg"}
        </span>
      )}
    </span>
  );
}
