import { NextRequest, NextResponse } from "next/server";
import { getRestaurant, listMenu } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const restaurant = await getRestaurant(id);
    if (!restaurant) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const menu = await listMenu(id);
    return NextResponse.json({ restaurant, menu });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Failed to fetch restaurant" }, { status: 500 });
  }
}
