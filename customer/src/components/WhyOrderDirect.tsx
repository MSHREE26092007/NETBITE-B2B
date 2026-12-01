import Link from "next/link";
import { Bike, CirclePercent, ReceiptText, Store } from "lucide-react";

const BENEFITS = [
  {
    title: "No NetBite food markup",
    description:
      "Participating kitchens' listed menu prices are used at checkout—NetBite does not add a percentage to food items.",
    icon: ReceiptText,
  },
  {
    title: "One flat ₹15 platform fee",
    description:
      "The platform fee stays ₹15 per order instead of increasing with the value of your food.",
    icon: CirclePercent,
  },
  {
    title: "Support local kitchens",
    description:
      "Partner restaurants pay NetBite 0% commission, keeping the model direct between diners and kitchens.",
    icon: Store,
  },
  {
    title: "See delivery before paying",
    description:
      "Your distance-based courier fare and applicable GST are shown in the bill before checkout.",
    icon: Bike,
  },
];

export function WhyOrderDirect() {
  return (
    <section
      aria-labelledby="why-order-direct-title"
      className="border-b border-[#262626] bg-[#111111] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center rounded-full border border-[#B8FF3B]/30 bg-[#B8FF3B]/10 px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest text-[#B8FF3B]">
            A clearer way to order
          </span>
          <h2
            id="why-order-direct-title"
            className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl"
          >
            Why order direct with NetBite?
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
            Keep the food price clear, know the fees before checkout, and order
            from participating neighborhood kitchens.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="rounded-2xl border border-[#262626] bg-[#161616] p-5"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#B8FF3B]/25 bg-[#B8FF3B]/10 text-[#B8FF3B]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-bold text-white">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                {description}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-5 text-center sm:flex-row sm:text-left">
          <p className="max-w-3xl text-xs leading-relaxed text-[#A1A1AA]">
            Savings depend on your basket, delivery distance, taxes, and current
            offers. Other apps&apos; prices and promotions can change, so compare
            the actual checkout totals.
          </p>
          <Link
            href="#explore"
            className="shrink-0 rounded-xl bg-[#B8FF3B] px-4 py-2.5 text-sm font-bold text-[#0D0D0D] transition hover:brightness-110"
          >
            Check nearby kitchens
          </Link>
        </div>
      </div>
    </section>
  );
}
