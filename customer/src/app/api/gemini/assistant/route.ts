import { NextRequest, NextResponse } from "next/server";
import {
  GEMINI_MODEL,
  isGeminiConfigured,
  runGeminiJson,
} from "@/lib/gemini";

interface MenuCandidate {
  id: string;
  name: string;
  offline_price: number;
  is_veg: boolean;
}

interface ShopCandidate {
  id: string;
  name: string;
  category: string;
  zone: string;
  items: MenuCandidate[];
}

interface AssistantPayload {
  reply: string;
  suggestedSearch: string;
  recommendations: Array<{
    restaurantId: string;
    restaurantName: string;
    itemId: string;
    itemName: string;
    offlinePrice: number;
    reason: string;
  }>;
}

export async function GET() {
  return NextResponse.json({
    configured: isGeminiConfigured(),
    model: GEMINI_MODEL,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      query?: string;
      zoneLabel?: string;
      restaurants?: ShopCandidate[];
    };
    const query = (body.query ?? "").trim();
    if (!query || query.length > 500) {
      return NextResponse.json(
        { error: "Enter a craving or pricing question (under 500 characters)." },
        { status: 400 }
      );
    }

    const restaurants = Array.isArray(body.restaurants)
      ? body.restaurants.slice(0, 40)
      : [];
    const zoneLabel = (body.zoneLabel ?? "Chennai").trim();

    const catalogText =
      restaurants.length === 0
        ? "NO SHOPS LIVE YET (0 restaurants published on storefront right now)."
        : restaurants
            .map(
              (r) =>
                `Shop [${r.id}] "${r.name}" (${r.category}, ${r.zone}): ` +
                r.items
                  .slice(0, 25)
                  .map(
                    (it) =>
                      `[${it.id}] ${it.name} - Rs ${it.offline_price} (${it.is_veg ? "Veg" : "Non-Veg"})`
                  )
                  .join("; ")
            )
            .join("\n");

    const result = await runGeminiJson<AssistantPayload>({
      systemInstruction:
        "You are NetBite Chennai's concise zero-markup food concierge. " +
        "NetBite rules: exact dine-in counter prices (0% markup), flat Rs 15 platform fee, at-cost bike courier from Rs 25, Rs 0 forced tips. " +
        "CRITICAL: ONLY recommend shops and items that appear verbatim in the provided Live Catalog below. " +
        "If the catalog says NO SHOPS LIVE YET, state clearly that no shops are published in this Chennai zone yet and return recommendations: []. " +
        "Return at most three recommendations and a brief reply. Never invent restaurants, prices, or IDs.",
      input: `Customer Zone: ${zoneLabel}\nCustomer Question: ${query}\n\nLive Catalog:\n${catalogText}`,
      schema: {
        type: "object",
        properties: {
          reply: { type: "string" },
          suggestedSearch: { type: "string" },
          recommendations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                restaurantId: { type: "string" },
                restaurantName: { type: "string" },
                itemId: { type: "string" },
                itemName: { type: "string" },
                offlinePrice: { type: "number" },
                reason: { type: "string" },
              },
              required: [
                "restaurantId",
                "restaurantName",
                "itemId",
                "itemName",
                "offlinePrice",
                "reason",
              ],
            },
          },
        },
        required: ["reply", "suggestedSearch", "recommendations"],
      },
    });

    if (!result.ok) {
      return NextResponse.json(
        { configured: result.configured, error: result.error },
        { status: result.configured ? 502 : 503 }
      );
    }

    // Cross-verify every recommended dish against the real input catalog to eliminate hallucinations
    const validMap = new Map<string, { rest: ShopCandidate; item: MenuCandidate }>();
    for (const r of restaurants) {
      for (const it of r.items) {
        validMap.set(`${r.id}:${it.id}`, { rest: r, item: it });
      }
    }

    const verifiedRecs = (result.data.recommendations ?? [])
      .map((rec) => {
        const match = validMap.get(`${rec.restaurantId}:${rec.itemId}`);
        if (!match) return null;
        return {
          restaurantId: match.rest.id,
          restaurantName: match.rest.name,
          itemId: match.item.id,
          itemName: match.item.name,
          offlinePrice: match.item.offline_price,
          reason: rec.reason,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 6);

    return NextResponse.json({
      configured: true,
      model: GEMINI_MODEL,
      reply: result.data.reply,
      suggestedSearch: result.data.suggestedSearch ?? "",
      recommendations: verifiedRecs,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }
}
