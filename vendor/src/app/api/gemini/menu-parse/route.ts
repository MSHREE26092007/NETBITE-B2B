import { NextRequest, NextResponse } from "next/server";
import {
  GEMINI_MODEL,
  type GeminiInputBlock,
  isGeminiConfigured,
  runGeminiJson,
} from "@/lib/gemini";

const ALLOWED_IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

interface ParsedMenuPayload {
  items: Array<{
    name: string;
    category: string;
    offline_price: number;
    is_veg: boolean;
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
      rawText?: string;
      imageBase64?: string;
      mimeType?: string;
    };

    const rawText = (body.rawText ?? "").trim();
    const imageBase64 = (body.imageBase64 ?? "").trim();
    const mimeType = (body.mimeType ?? "").trim().toLowerCase();

    if (!rawText && !imageBase64) {
      return NextResponse.json(
        { error: "Upload a menu card image or paste menu text to extract." },
        { status: 400 }
      );
    }

    if (imageBase64) {
      if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
        return NextResponse.json(
          { error: "Only PNG, JPEG, or WEBP menu images are supported." },
          { status: 400 }
        );
      }
      if (imageBase64.length > 5_500_000) {
        return NextResponse.json(
          { error: "Menu photo is too large (max ~4 MB)." },
          { status: 400 }
        );
      }
    }

    const blocks: GeminiInputBlock[] = [
      {
        type: "text",
        text:
          "Extract every food/beverage menu item and its exact dine-in price in INR from the provided shop menu.\n" +
          (rawText ? `Additional menu text:\n${rawText}` : "Read all visible items & prices from the attached menu image."),
      },
    ];
    if (imageBase64) {
      blocks.push({
        type: "image",
        data: imageBase64,
        mime_type: mimeType,
      });
    }

    const result = await runGeminiJson<ParsedMenuPayload>({
      systemInstruction:
        "You digitize restaurant dine-in menu cards into clean structured JSON. " +
        "Return exact dish names, sensible short categories (e.g. Biryani, Tiffin, Starters, Beverages, Mains), " +
        "exact numeric INR offline_price (> 0, no currency symbols), and boolean is_veg (true for vegetarian dishes like paneer, veg, idli, dosa, kaapi; false for chicken, mutton, fish, egg, prawn). " +
        "Skip headers or items without a valid price.",
      input: blocks,
      schema: {
        type: "object",
        properties: {
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                category: { type: "string" },
                offline_price: { type: "number" },
                is_veg: { type: "boolean" },
              },
              required: ["name", "category", "offline_price", "is_veg"],
            },
          },
        },
        required: ["items"],
      },
    });

    if (!result.ok) {
      return NextResponse.json(
        { configured: result.configured, error: result.error },
        { status: result.configured ? 502 : 503 }
      );
    }

    const cleaned = (result.data.items ?? [])
      .filter((it) => it?.name?.trim() && Number(it.offline_price) > 0)
      .map((it) => ({
        name: it.name.trim(),
        category: it.category?.trim() || "Mains",
        offline_price: Math.round(Number(it.offline_price) * 100) / 100,
        is_veg: Boolean(it.is_veg),
      }));

    if (cleaned.length === 0) {
      return NextResponse.json(
        { error: "No priced dishes found. Ensure dish names and ₹ prices are readable." },
        { status: 422 }
      );
    }

    return NextResponse.json({
      configured: true,
      model: GEMINI_MODEL,
      items: cleaned,
    });
  } catch {
    return NextResponse.json({ error: "Invalid menu extraction payload." }, { status: 400 });
  }
}
