import { NextRequest, NextResponse } from "next/server";
import {
  createDemoPaymentOrder,
  getRazorpay,
  isRazorpayConfigured,
  verifyPaymentSignature,
} from "@/lib/payments/razorpay";
import { getOrder, updateOrderStatus } from "@/lib/db";
import { hasOrderAccess, isSameOriginMutation } from "@/lib/order-access";
import { isDemoMode } from "@/lib/demo/data";

export async function GET() {
  return NextResponse.json(
    { configured: isRazorpayConfigured() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }
    const body = await req.json();
    const { action } = body as { action: "create" | "verify" };

    if (action === "create") {
      const { orderId } = body as {
        orderId: string;
      };

      if (!orderId || !hasOrderAccess(req, orderId)) {
        return NextResponse.json(
          { error: "Order authorization required" },
          { status: 403 }
        );
      }

      const order = await getOrder(orderId);
      if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
      if (order.payment_status !== "pending" || order.order_status === "CANCELLED") {
        return NextResponse.json({ error: "Order is not payable" }, { status: 409 });
      }
      const amountPaise = Math.round(Number(order.grand_total) * 100);
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
        return NextResponse.json({ error: "Invalid order total" }, { status: 400 });
      }
      const rzp = getRazorpay();

      if (isDemoMode() && process.env.NODE_ENV !== "production") {
        const demo = createDemoPaymentOrder(amountPaise, orderId);
        await updateOrderStatus(orderId, { razorpay_order_id: demo.id });
        return NextResponse.json({
          razorpayOrderId: demo.id,
          amount: amountPaise,
          currency: "INR",
          keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "rzp_test_demo",
          demo: true,
        });
      }
      if (!rzp || !isRazorpayConfigured()) {
        return NextResponse.json({ error: "Razorpay is not configured" }, { status: 503 });
      }

      const rzOrder = await rzp.orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: orderId.slice(0, 40),
        notes: { localplate_order_id: orderId },
      });

      await updateOrderStatus(orderId, { razorpay_order_id: rzOrder.id });

      return NextResponse.json({
        razorpayOrderId: rzOrder.id,
        amount: rzOrder.amount,
        currency: rzOrder.currency,
        keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? process.env.RAZORPAY_KEY_ID,
        demo: false,
      });
    }

    if (action === "verify") {
      const {
        orderId,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      } = body as {
        orderId: string;
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature?: string;
      };

      if (
        !orderId ||
        !hasOrderAccess(req, orderId) ||
        !razorpay_order_id ||
        !razorpay_payment_id
      ) {
        return NextResponse.json({ error: "Order authorization or payment fields missing" }, { status: 403 });
      }
      const order = await getOrder(orderId);
      if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
      if (order.payment_status === "paid") {
        if (order.razorpay_payment_id === razorpay_payment_id) {
          return NextResponse.json({ ok: true });
        }
        return NextResponse.json({ error: "Order is already paid" }, { status: 409 });
      }
      if (
        order.payment_status !== "pending" ||
        order.razorpay_order_id !== razorpay_order_id
      ) {
        return NextResponse.json({ error: "Payment does not match this order" }, { status: 409 });
      }

      if (
        isDemoMode() &&
        process.env.NODE_ENV !== "production" &&
        razorpay_order_id.startsWith("order_demo_") &&
        razorpay_payment_id.startsWith("pay_demo_")
      ) {
        await updateOrderStatus(orderId, {
          payment_status: "paid",
          razorpay_payment_id,
          order_status: "ORDER_PLACED",
        });
        return NextResponse.json({ ok: true, demo: true });
      }

      if (!razorpay_signature) {
        return NextResponse.json({ error: "Payment signature required" }, { status: 400 });
      }

      const valid = verifyPaymentSignature({
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        signature: razorpay_signature,
      });

      if (!valid) {
        return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
      }

      const rzp = getRazorpay();
      if (!rzp) {
        return NextResponse.json({ error: "Razorpay is not configured" }, { status: 503 });
      }
      const payment = await rzp.payments.fetch(razorpay_payment_id);
      if (
        payment.order_id !== razorpay_order_id ||
        payment.amount !== Math.round(Number(order.grand_total) * 100) ||
        payment.currency !== "INR" ||
        payment.status !== "captured"
      ) {
        return NextResponse.json({ error: "Payment is not captured for this order" }, { status: 409 });
      }

      await updateOrderStatus(orderId, {
        payment_status: "paid",
        razorpay_order_id,
        razorpay_payment_id,
        order_status: "ORDER_PLACED",
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Payment error" }, { status: 500 });
  }
}
