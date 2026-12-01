import { NextRequest, NextResponse } from "next/server";
import { listMenu, upsertMenuItem } from "@/lib/db";
import { isDemoMode } from "@/lib/demo/data";
import { isRestaurantOwner, isSameOriginMutation } from "@/lib/order-access";

export async function GET(req: NextRequest) {
  try {
    const restaurantId = new URL(req.url).searchParams.get("restaurantId");
    if (!restaurantId) {
      return NextResponse.json({ error: "restaurantId required" }, { status: 400 });
    }
    const menu = await listMenu(restaurantId);
    return NextResponse.json({ menu });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to list menu" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }
    const body = await req.json();
    if (
      typeof body.restaurant_id !== "string" ||
      typeof body.name !== "string" ||
      body.name.trim().length < 1 ||
      body.name.trim().length > 120 ||
      !Number.isFinite(Number(body.offline_price)) ||
      Number(body.offline_price) <= 0 ||
      (!(isDemoMode() && process.env.NODE_ENV !== "production") &&
        !(await isRestaurantOwner(body.restaurant_id)))
    ) {
      return NextResponse.json({ error: "Valid item and restaurant authorization required" }, { status: 403 });
    }
    if (body.id) {
      const currentItems = await listMenu(body.restaurant_id);
      if (!currentItems.some((item) => item.id === body.id)) {
        return NextResponse.json({ error: "Menu item not found for this restaurant" }, { status: 404 });
      }
    }
    const item = await upsertMenuItem({
      id: body.id,
      restaurant_id: body.restaurant_id,
      name: body.name,
      description: body.description,
      category: body.category ?? "Mains",
      offline_price: Number(body.offline_price),
      is_veg: Boolean(body.is_veg),
      is_available: body.is_available !== false,
      prep_mins: Number(body.prep_mins ?? 15),
    });
    return NextResponse.json({ item });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to save menu item" }, { status: 500 });
  }
}
