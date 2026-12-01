import Link from "next/link";
import { Clock, Leaf, MapPin, Star, Tag } from "lucide-react";
import type { Restaurant } from "@/lib/types";
import { formatINR } from "@/lib/utils";
import { Badge } from "./ui";

const ACCENTS = [
  "from-amber-600/90 to-orange-900/90",
  "from-emerald-700/90 to-teal-950/90",
  "from-rose-700/90 to-stone-900/90",
  "from-sky-700/90 to-slate-900/90",
];

export function RestaurantCard({
  restaurant,
  index = 0,
}: {
  restaurant: Restaurant;
  index?: number;
}) {
  const accent = ACCENTS[index % ACCENTS.length];
  const isOsm = restaurant.source === "osm_nearby";
  const hasMenu = restaurant.min_price != null;

  return (
    <Link
      href={`/restaurant/${restaurant.id}`}
      className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div
        className={`relative flex h-40 flex-col justify-between overflow-hidden bg-gradient-to-br ${accent} p-3.5`}
      >
        {restaurant.image_url && (
          <img
            src={restaurant.image_url}
            alt={restaurant.name}
            className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        )}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to top, rgba(15,23,42,0.92) 0%, rgba(15,23,42,0.35) 55%, rgba(15,23,42,0.28) 100%)",
          }}
        />

        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {restaurant.is_pure_veg ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                <Leaf className="h-2.5 w-2.5" />
                PURE VEG
              </span>
            ) : null}
            {restaurant.offer_tag && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
                <Tag className="h-2.5 w-2.5" />
                {restaurant.offer_tag}
              </span>
            )}
          </div>
          {restaurant.rating != null && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold text-white shadow-sm">
              {restaurant.rating.toFixed(1)}
              <Star className="h-2.5 w-2.5 fill-white" />
            </span>
          )}
        </div>

        <div className="relative flex w-full items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-[family-name:var(--font-display)] text-lg font-bold leading-tight text-white">
              {restaurant.name}
            </p>
            <p className="mt-0.5 truncate text-xs text-white/85">
              {restaurant.cuisine_tags.slice(0, 3).join(" · ")}
            </p>
          </div>
          {isOsm && (
            <span className="shrink-0 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              OpenStreetMap
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
            <Clock className="h-3.5 w-3.5 text-emerald-600" />
            {restaurant.avg_prep_mins}–{restaurant.avg_prep_mins + 8} mins
          </span>
          <span className="text-slate-300">·</span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            {restaurant.distance_km != null
              ? `${restaurant.distance_km} km`
              : restaurant.address.split(",")[0]}
          </span>
          {hasMenu && (
            <>
              <span className="text-slate-300">·</span>
              <span className="font-semibold text-slate-800">
                From {formatINR(restaurant.min_price!)}
              </span>
            </>
          )}
        </div>
        <Badge tone={hasMenu ? "emerald" : "slate"}>
          {hasMenu ? "Dine-in prices" : "Add menu"}
        </Badge>
      </div>
    </Link>
  );
}
