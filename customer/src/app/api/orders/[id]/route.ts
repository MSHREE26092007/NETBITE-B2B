import { NextRequest, NextResponse } from "next/server";
import { getOrder, updateOrderStatus } from "@/lib/db";
import {
  hasOrderAccess,
  isRestaurantOwner,
  isSameOriginMutation,
} from "@/lib/order-access";
import { isDemoMode } from "@/lib/demo/data";
import type { OrderStatus } from "@/lib/types";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const order = await getOrder(id);
    if (!order) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const owner = await isRestaurantOwner(order.restaurant_id);
    if (!owner && !hasOrderAccess(_req, id)) {
      return NextResponse.json(
        { error: "Order authorization required" },
        { status: 403 },
      );
    }
    const { pickup_otp: _pickupOtp, ...customerOrder } = order;
    return NextResponse.json({
      order:
        customerOrder.order_status === "RIDER_ASSIGNED" &&
        customerOrder.delivery?.dispatch_status !== "rider_assigned"
          ? { ...customerOrder, order_status: "READY_FOR_PICKUP" }
          : customerOrder,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: "Failed to fetch order" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json(
        { error: "Cross-origin request rejected" },
        { status: 403 },
      );
    }
    const { id } = await params;
    const currentOrder = await getOrder(id);
    if (!currentOrder) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (
      !(isDemoMode() && process.env.NODE_ENV !== "production") &&
      !(await isRestaurantOwner(currentOrder.restaurant_id))
    ) {
      return NextResponse.json(
        { error: "Restaurant authorization required" },
        { status: 403 },
      );
    }
    const body = await req.json();
    const { order_status, prep_mins } = body as {
      order_status?: OrderStatus;
      prep_mins?: number;
    };

    const validStatuses: OrderStatus[] = [
      "RESTAURANT_ACCEPTED",
      "PREPARING",
      "READY_FOR_PICKUP",
      "CANCELLED",
    ];
    if (
      (order_status !== undefined && !validStatuses.includes(order_status)) ||
      (prep_mins !== undefined &&
        (!Number.isInteger(prep_mins) || prep_mins < 5 || prep_mins > 120)) ||
      (order_status === undefined && prep_mins === undefined)
    ) {
      return NextResponse.json(
        { error: "Invalid order update" },
        { status: 400 },
      );
    }
    const payOnDelivery = ["cod", "upi_delivery"].includes(
      currentOrder.payment_method ?? "",
    );
    if (currentOrder.payment_status !== "paid" && !payOnDelivery) {
      return NextResponse.json(
        { error: "Order payment is not complete" },
        { status: 409 },
      );
    }
    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      ORDER_PLACED: ["RESTAURANT_ACCEPTED", "CANCELLED"],
      RESTAURANT_ACCEPTED: ["PREPARING", "CANCELLED"],
      PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
      READY_FOR_PICKUP: ["CANCELLED"],
      RIDER_ASSIGNED: ["CANCELLED"],
      PICKED_UP: [],
      DELIVERED: [],
      CANCELLED: [],
    };
    if (
      order_status &&
      !(isDemoMode() && process.env.NODE_ENV !== "production") &&
      !allowedTransitions[currentOrder.order_status].includes(order_status)
    ) {
      return NextResponse.json(
        { error: "Order cannot be dispatched in its current state" },
        { status: 409 },
      );
    }

    const order = await updateOrderStatus(id, {
      ...(order_status ? { order_status } : {}),
      ...(prep_mins != null ? { prep_mins } : {}),
    });

    return NextResponse.json({ order });
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      { error: "Failed to update order" },
      { status: 500 },
    );
  }
}
