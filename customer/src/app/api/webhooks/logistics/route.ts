import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { updateOrderStatus, upsertDelivery } from "@/lib/db";
import type { DispatchStatus, OrderStatus } from "@/lib/types";

const STATUS_MAP: Record<
  string,
  { order: OrderStatus; dispatch: DispatchStatus }
> = {
  RIDER_ASSIGNED: { order: "RIDER_ASSIGNED", dispatch: "rider_assigned" },
  PICKED_UP: { order: "PICKED_UP", dispatch: "picked_up" },
  DELIVERED: { order: "DELIVERED", dispatch: "delivered" },
  CANCELLED: { order: "CANCELLED", dispatch: "cancelled" },
};

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.LOGISTICS_WEBHOOK_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "Webhook is not configured" }, { status: 503 });
    }
    const header = req.headers.get("x-webhook-secret") ?? "";
    const headerBytes = Buffer.from(header);
    const secretBytes = Buffer.from(secret);
    if (
      headerBytes.length !== secretBytes.length ||
      !timingSafeEqual(headerBytes, secretBytes)
    ) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const {
      orderId,
      status,
      riderName,
      riderPhone,
      trackingUrl,
      externalTrackingId,
      provider = "mock",
    } = body as {
      orderId: string;
      status: string;
      riderName?: string;
      riderPhone?: string;
      trackingUrl?: string;
      externalTrackingId?: string;
      provider?: "mock" | "porter" | "shiprocket_quick" | "rapido" | "pidge";
    };

    if (!orderId || !status) {
      return NextResponse.json({ error: "orderId and status required" }, { status: 400 });
    }

    const mapped = STATUS_MAP[status.toUpperCase()];
    if (!mapped) {
      return NextResponse.json({ error: `Unknown status: ${status}` }, { status: 400 });
    }

    await upsertDelivery({
      order_id: orderId,
      provider,
      dispatch_status: mapped.dispatch,
      rider_name: riderName,
      rider_phone: riderPhone,
      tracking_url: trackingUrl,
      external_tracking_id: externalTrackingId,
    });

    await updateOrderStatus(orderId, { order_status: mapped.order });

    return NextResponse.json({ ok: true, orderStatus: mapped.order });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
