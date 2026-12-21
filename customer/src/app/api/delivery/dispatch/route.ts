import { NextRequest, NextResponse } from "next/server";
import { getOrder, updateOrderStatus, upsertDelivery } from "@/lib/db";
import { getCourierAdapter } from "@/lib/logistics";
import { generateOtp } from "@/lib/utils";
import { isDemoMode } from "@/lib/demo/data";
import { isRestaurantOwner, isSameOriginMutation } from "@/lib/order-access";

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json(
        { error: "Cross-origin request rejected" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const { orderId, provider } = body as {
      orderId: string;
      provider?:
        "mock" | "borzo" | "porter" | "shiprocket_quick" | "rapido" | "pidge";
    };

    if (!orderId) {
      return NextResponse.json({ error: "orderId required" }, { status: 400 });
    }

    const order = await getOrder(orderId);
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (!order.restaurant) {
      return NextResponse.json(
        { error: "Restaurant missing" },
        { status: 400 },
      );
    }
    if (
      process.env.NODE_ENV === "production" &&
      (provider === "mock" ||
        (!provider && process.env.LOGISTICS_PROVIDER === "mock"))
    ) {
      return NextResponse.json(
        { error: "A live courier provider must be configured" },
        { status: 503 },
      );
    }
    if (
      !(isDemoMode() && process.env.NODE_ENV !== "production") &&
      !(await isRestaurantOwner(order.restaurant_id))
    ) {
      return NextResponse.json(
        { error: "Restaurant authorization required" },
        { status: 403 },
      );
    }
    const payOnDelivery = ["cod", "upi_delivery"].includes(
      order.payment_method ?? "",
    );
    if (order.payment_status !== "paid" && !payOnDelivery) {
      return NextResponse.json(
        { error: "Order payment is not complete" },
        { status: 409 },
      );
    }
    if (
      !["RESTAURANT_ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(
        order.order_status,
      )
    ) {
      return NextResponse.json(
        { error: "Order is not ready for dispatch" },
        { status: 409 },
      );
    }

    const otp = order.pickup_otp || generateOtp();
    if (!order.pickup_otp) {
      await updateOrderStatus(orderId, { pickup_otp: otp });
    }

    await upsertDelivery({
      order_id: orderId,
      provider:
        provider ??
        (process.env.LOGISTICS_PROVIDER as typeof provider) ??
        "mock",
      dispatch_status: "requested",
      estimated_fee: order.delivery_fee,
    });

    const adapter = getCourierAdapter(provider);
    const restaurant = order.restaurant;
    const drop = order.drop_address;

    try {
      const result = await adapter.dispatch({
        orderId,
        pickup: {
          lat: restaurant.lat,
          lng: restaurant.lng,
          address: restaurant.address,
          contactName: restaurant.name,
          contactPhone: restaurant.phone ?? "",
        },
        drop: {
          lat: drop.lat,
          lng: drop.lng,
          address: `${drop.line1}, ${drop.area}, ${drop.city}`,
          contactName: order.customer_name ?? "Customer",
          contactPhone: order.customer_phone ?? "",
        },
        pickupOtp: otp,
        notes: `LocalPlate order ${orderId.slice(0, 8)}`,
      });

      await upsertDelivery({
        order_id: orderId,
        provider: result.provider,
        external_tracking_id: result.externalTrackingId,
        rider_name: result.riderName ?? null,
        rider_phone: result.riderPhone ?? null,
        tracking_url: result.trackingUrl ?? null,
        dispatch_status: result.status,
      });

      if (result.status === "rider_assigned")
        await updateOrderStatus(orderId, { order_status: "RIDER_ASSIGNED" });
    } catch (err) {
      console.error("[dispatch] failed", err);
      await upsertDelivery({
        order_id: orderId,
        provider: adapter.id,
        dispatch_status: "failed",
      });
      throw err;
    }

    return NextResponse.json({
      ok: true,
      message: "Courier request submitted.",
      provider: adapter.id,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Dispatch failed" }, { status: 500 });
  }
}
