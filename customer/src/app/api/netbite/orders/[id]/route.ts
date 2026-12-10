import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import {
  hasOrderAccess,
  isOrderCustomerOwner,
  isSameOriginMutation,
} from "@/lib/order-access";
import {
  NETBITE_COOLING_WINDOW_SECS,
  NETBITE_FLAT_PLATFORM_FEE,
} from "@/lib/netbite-data";
import { resolveBuilderCatalogItem } from "@/lib/snack-builder-data";
import {
  isSchemaColumnError,
  type ServerPricedOrderItem,
} from "@/lib/netbite-order-server";
import { packItemsWithOrderMeta, unpackOrderRowMetadata } from "@/lib/order-meta";
import {
  syncOrderCancellationToZoho,
  syncOrderModificationToZoho,
} from "@/lib/zoho-crm";

const COOLING_WINDOW_MS = NETBITE_COOLING_WINDOW_SECS * 1000;

function computeCoolingExpiryIso(createdAt: unknown): string | null {
  if (typeof createdAt !== "string") return null;
  const createdMs = Date.parse(createdAt);
  if (Number.isNaN(createdMs)) return null;
  return new Date(createdMs + COOLING_WINDOW_MS).toISOString();
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const cookieAuthorized = hasOrderAccess(req, id);

  try {
    const service = createServiceClient();
    let { data, error } = await service
      .from("orders")
      .select(
        "id, customer_id, status, items, food_total, platform_fee, grand_total, payment_method, payment_status, prep_mins, created_at"
      )
      .eq("id", id)
      .maybeSingle();
    if (error && isSchemaColumnError(error)) {
      const fallback = await service
        .from("orders")
        .select(
          "id, customer_id, status, items, food_total, platform_fee, grand_total, created_at"
        )
        .eq("id", id)
        .maybeSingle();
      data = fallback.data as typeof data;
      error = fallback.error;
    }
    if (error) throw error;

    const ownerAuthorized =
      !cookieAuthorized && data
        ? await isOrderCustomerOwner(
            (data as { customer_id?: string | null }).customer_id
          )
        : false;
    if (!cookieAuthorized && !ownerAuthorized) {
      return NextResponse.json(
        { error: "Order authorization required" },
        { status: 403 }
      );
    }
    if (!data) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const unpacked = unpackOrderRowMetadata(data);
    const isCancelled =
      data.status === "cancelled" ||
      unpacked.meta.order_status?.toUpperCase() === "CANCELLED";
    const safeRow = { ...(data as Record<string, unknown>) };
    delete safeRow.customer_id;

    return NextResponse.json(
      {
        order: {
          ...safeRow,
          status: isCancelled ? "cancelled" : data.status,
          order_status: isCancelled
            ? "CANCELLED"
            : unpacked.meta.order_status ?? "ORDER_PLACED",
          items: unpacked.items,
          cooling_window_secs: NETBITE_COOLING_WINDOW_SECS,
          cooling_expires_at: computeCoolingExpiryIso(data.created_at),
          ...(unpacked.meta.payment_method
            ? { payment_method: unpacked.meta.payment_method }
            : {}),
          ...(unpacked.meta.payment_status
            ? { payment_status: unpacked.meta.payment_status }
            : {}),
          ...(typeof unpacked.meta.prep_mins === "number"
            ? { prep_mins: unpacked.meta.prep_mins }
            : {}),
          ...(unpacked.meta.accepted_at
            ? { accepted_at: unpacked.meta.accepted_at }
            : {}),
          ...(unpacked.meta.cancelled_at
            ? { cancelled_at: unpacked.meta.cancelled_at }
            : {}),
          ...(unpacked.meta.cancel_reason
            ? { cancel_reason: unpacked.meta.cancel_reason }
            : {}),
          ...(typeof unpacked.meta.delivery_fee === "number"
            ? { delivery_fee: unpacked.meta.delivery_fee }
            : {}),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[netbite/orders] failed to read order status:", error);
    return NextResponse.json(
      { error: "Could not load order status" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected" },
      { status: 403 }
    );
  }
  const { id } = await params;
  const cookieAuthorized = hasOrderAccess(req, id);

  try {
    const body = (await req.json()) as {
      action?: unknown;
      cancel?: unknown;
      reason?: unknown;
      menu_item_id?: unknown;
      prep_mode?: unknown;
      prep_mins?: unknown;
    };

    const isCancelAction = body.action === "cancel" || body.cancel === true;
    const hasMenuItemId =
      typeof body.menu_item_id === "string" &&
      body.menu_item_id.trim().length > 0;
    const hasPrepPatch =
      body.prep_mode === "instant" ||
      body.prep_mode === "standard" ||
      typeof body.prep_mins === "number";

    if (!isCancelAction && !hasMenuItemId && !hasPrepPatch) {
      return NextResponse.json(
        { error: "Provide action='cancel', a valid menu_item_id, or prep_mode" },
        { status: 400 }
      );
    }

    const service = createServiceClient();
    const { data: existing, error: fetchError } = await service
      .from("orders")
      .select(
        "id, customer_id, restaurant_id, status, items, food_total, platform_fee, grand_total, created_at"
      )
      .eq("id", id)
      .maybeSingle();
    if (fetchError) throw fetchError;

    const ownerAuthorized =
      !cookieAuthorized && existing
        ? await isOrderCustomerOwner(existing.customer_id)
        : false;
    if (!cookieAuthorized && !ownerAuthorized) {
      return NextResponse.json(
        { error: "Order authorization required" },
        { status: 403 }
      );
    }
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const { items: prevItems, meta: prevMeta } =
      unpackOrderRowMetadata<ServerPricedOrderItem>(existing);

    const alreadyCancelled =
      existing.status === "cancelled" ||
      prevMeta.order_status?.toUpperCase() === "CANCELLED";
    if (alreadyCancelled) {
      return NextResponse.json(
        { error: "This order has already been cancelled" },
        { status: 409 }
      );
    }

    // Allow missed-item / cancel during the 2-minute cooling window before rider picks up
    if (!["new", "accepted", "preparing", "ready"].includes(existing.status)) {
      return NextResponse.json(
        {
          error: isCancelAction
            ? "Order can no longer be cancelled once rider has picked up the order"
            : "Items can no longer be added once rider has picked up the order",
        },
        { status: 409 }
      );
    }

    const createdAtMs = Date.parse(String(existing.created_at ?? ""));
    const elapsedMs = Number.isNaN(createdAtMs)
      ? 0
      : Math.max(0, Date.now() - createdAtMs);
    if ((isCancelAction || hasMenuItemId) && elapsedMs > COOLING_WINDOW_MS) {
      return NextResponse.json(
        {
          error: isCancelAction
            ? "2-minute free cancellation window has expired. Contact support for help."
            : "2-minute cooling window has expired. Items can no longer be added to this order.",
          code: "COOLING_WINDOW_EXPIRED",
        },
        { status: 409 }
      );
    }

    const prevFood = Number(existing.food_total ?? 0);
    const prevGrand = Number(
      existing.grand_total ?? prevFood + NETBITE_FLAT_PLATFORM_FEE
    );
    const preservedDeliveryFee =
      typeof prevMeta.delivery_fee === "number"
        ? prevMeta.delivery_fee
        : Math.max(0, Math.round(prevGrand - prevFood - NETBITE_FLAT_PLATFORM_FEE));
    const selectCols =
      "id, status, items, food_total, platform_fee, grand_total, created_at";

    if (isCancelAction) {
      const cancelledAt = new Date().toISOString();
      const cancelReason =
        typeof body.reason === "string" && body.reason.trim().length > 0
          ? body.reason.trim().slice(0, 180)
          : "Cancelled by customer within 2-minute cooling window";
      const nextPaymentStatus =
        prevMeta.payment_status === "paid"
          ? ("refunded" as const)
          : (prevMeta.payment_status ?? ("pending" as const));

      const nextMeta = {
        ...prevMeta,
        delivery_fee: preservedDeliveryFee,
        payment_status: nextPaymentStatus,
        order_status: "CANCELLED",
        cancelled_at: cancelledAt,
        cancel_reason: cancelReason,
      };
      const packedItems = packItemsWithOrderMeta(prevItems, nextMeta);

      let { data: updated, error: updateError } = await service
        .from("orders")
        .update({
          status: "cancelled",
          items: packedItems,
          order_status: "CANCELLED",
          payment_status: nextPaymentStatus,
        })
        .eq("id", id)
        .select(selectCols)
        .single();

      const updateErrCode = String(
        (updateError as { code?: unknown } | null)?.code ?? ""
      );
      if (
        updateError &&
        (isSchemaColumnError(updateError) || updateErrCode === "23514")
      ) {
        const retry = await service
          .from("orders")
          .update({ items: packedItems })
          .eq("id", id)
          .select(selectCols)
          .single();
        updated = retry.data;
        updateError = retry.error;
      }

      if (updateError || !updated) {
        throw updateError ?? new Error("Failed to cancel order");
      }

      syncOrderCancellationToZoho(id, cancelReason).catch(() => {});

      return NextResponse.json({
        order: {
          ...updated,
          status: "cancelled",
          order_status: "CANCELLED",
          items: prevItems,
          delivery_fee: preservedDeliveryFee,
          payment_status: nextPaymentStatus,
          cancelled_at: cancelledAt,
          cancel_reason: cancelReason,
          cooling_window_secs: NETBITE_COOLING_WINDOW_SECS,
          cooling_expires_at: computeCoolingExpiryIso(updated.created_at),
          ...(nextMeta.payment_method
            ? { payment_method: nextMeta.payment_method }
            : {}),
          ...(nextMeta.accepted_at ? { accepted_at: nextMeta.accepted_at } : {}),
          ...(typeof nextMeta.prep_mins === "number"
            ? { prep_mins: nextMeta.prep_mins, prep_mode: "standard" as const }
            : {}),
        },
      });
    }

    let nextItems = prevItems;
    if (hasMenuItemId) {
      const targetId = String(body.menu_item_id).trim();
      let resolvedItem: ServerPricedOrderItem | null = null;

      const builderMatch = resolveBuilderCatalogItem(targetId);
      if (builderMatch) {
        resolvedItem = {
          menu_item_id: builderMatch.menu_item_id,
          name: builderMatch.name,
          offline_price: builderMatch.offline_price,
          quantity: 1,
          is_veg: builderMatch.is_veg,
        };
      } else {
        const { data: dbItem } = await service
          .from("menu_items")
          .select("id, name, offline_price, is_veg, is_available")
          .eq("id", targetId)
          .eq("restaurant_id", existing.restaurant_id)
          .maybeSingle();
        if (dbItem && dbItem.is_available !== false) {
          resolvedItem = {
            menu_item_id: dbItem.id,
            name: dbItem.name,
            offline_price: Number(dbItem.offline_price),
            quantity: 1,
            is_veg: Boolean(dbItem.is_veg),
          };
        }
      }

      if (!resolvedItem) {
        return NextResponse.json(
          { error: "Quick-add item not recognized" },
          { status: 400 }
        );
      }

      const idx = prevItems.findIndex(
        (i) => i.menu_item_id === resolvedItem.menu_item_id
      );
      nextItems =
        idx >= 0
          ? prevItems.map((i, k) =>
              k === idx ? { ...i, quantity: i.quantity + 1 } : i
            )
          : [...prevItems, resolvedItem];
    }

    const nextFoodTotal = nextItems.reduce(
      (s, i) => s + Number(i.offline_price) * Number(i.quantity),
      0
    );
    const nextGrandTotal =
      nextFoodTotal + NETBITE_FLAT_PLATFORM_FEE + preservedDeliveryFee;

    const resolvedPrepMins = hasPrepPatch
      ? typeof body.prep_mins === "number" &&
        Number.isFinite(body.prep_mins) &&
        body.prep_mins > 0
        ? Math.max(1, Math.min(90, Math.round(body.prep_mins)))
        : prevMeta.prep_mins ?? 15
      : undefined;

    const nextMeta = {
      ...prevMeta,
      ...(resolvedPrepMins !== undefined ? { prep_mins: resolvedPrepMins } : {}),
      delivery_fee: preservedDeliveryFee,
    };
    const packedItems = packItemsWithOrderMeta(nextItems, nextMeta);

    const fullUpdatePayload: Record<string, unknown> = {
      items: packedItems,
      food_total: nextFoodTotal,
      item_total: nextFoodTotal,
      grand_total: nextGrandTotal,
    };
    if (resolvedPrepMins !== undefined) {
      fullUpdatePayload.prep_mins = resolvedPrepMins;
    }

    let { data: updated, error: updateError } = await service
      .from("orders")
      .update(fullUpdatePayload)
      .eq("id", id)
      .select(selectCols)
      .single();

    if (updateError && isSchemaColumnError(updateError)) {
      const retry = await service
        .from("orders")
        .update({
          items: packedItems,
          food_total: nextFoodTotal,
          grand_total: nextGrandTotal,
        })
        .eq("id", id)
        .select(selectCols)
        .single();
      updated = retry.data;
      updateError = retry.error;
    }

    if (updateError || !updated) {
      throw updateError ?? new Error("Failed to update order");
    }

    if (hasMenuItemId) {
      const itemsSummary = nextItems
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(", ");
      syncOrderModificationToZoho({
        orderId: id,
        foodTotal: nextFoodTotal,
        platformFee: NETBITE_FLAT_PLATFORM_FEE,
        grandTotal: nextGrandTotal,
        itemsSummary,
      }).catch(() => {});
    }

    return NextResponse.json({
      order: {
        ...updated,
        items: nextItems,
        delivery_fee: preservedDeliveryFee,
        cooling_window_secs: NETBITE_COOLING_WINDOW_SECS,
        cooling_expires_at: computeCoolingExpiryIso(updated.created_at),
        ...(nextMeta.payment_method
          ? { payment_method: nextMeta.payment_method }
          : {}),
        ...(nextMeta.payment_status
          ? { payment_status: nextMeta.payment_status }
          : {}),
        ...(nextMeta.accepted_at ? { accepted_at: nextMeta.accepted_at } : {}),
        ...(typeof nextMeta.prep_mins === "number"
          ? { prep_mins: nextMeta.prep_mins, prep_mode: "standard" as const }
          : {}),
      },
    });
  } catch (error) {
    console.error("[netbite/orders] failed to update cooling-window order:", error);
    return NextResponse.json(
      { error: "Could not update order during cooling window" },
      { status: 500 }
    );
  }
}
