import { NextResponse } from "next/server";
import { getAdminAuthStatus } from "@/lib/admin-auth";
import { fetchAdminOverview } from "@/lib/admin-data";

export async function GET() {
  const auth = await getAdminAuthStatus();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Owner authorization required." },
      { status: auth.configured ? 403 : 401 }
    );
  }

  const overview = await fetchAdminOverview();
  return NextResponse.json({
    stats: overview.stats,
    activeOrders: overview.activeOrders,
    rlsMode: overview.rlsMode,
  });
}
