/**
 * POST /api/webhooks/zoho
 *
 * Receives Zoho CRM workflow webhook notifications (Deal stage changed, Case status changed)
 * and reverse-syncs status back into NetBite's Supabase orders, restaurants, and support_tickets.
 *
 * Configure in Zoho CRM (or run `node --use-system-ca scripts/setup-zoho-webhooks.mjs <PUBLIC_URL>`):
 *   URL: https://your-domain.com/api/webhooks/zoho
 *   Method: POST, Body Type: JSON
 *   Header: x-zoho-webhook-secret: <ZOHO_WEBHOOK_SECRET>
 */
import { NextRequest, NextResponse } from "next/server";
import {
  zohoKitchenStageToUpdates,
  zohoStageToNetBiteStatus,
} from "@/lib/zoho-crm";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.ZOHO_WEBHOOK_SECRET;
  if (webhookSecret) {
    const incoming = req.headers.get("x-zoho-webhook-secret");
    if (incoming !== webhookSecret) {
      console.warn("[zoho-webhook] Invalid webhook secret");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const moduleName = (body.module as string) ?? "";
  const supabase = getServiceClient();

  // ── Deal stage changed → update NetBite order OR partner kitchen ──────────
  if (moduleName === "Deals" || (!moduleName && (body.Stage || body.stage || body.Deal_Stage))) {
    const stage = (body.Stage ?? body.stage ?? body.Deal_Stage) as string;
    const pipeline = (body.Pipeline ?? body.pipeline ?? "") as string;
    const netbiteOrderId = (
      body.NetBite_Order_ID ??
      body.netbite_order_id ??
      body.order_id
    ) as string;
    const netbiteRestaurantId = (
      body.NetBite_Restaurant_ID ??
      body.netbite_restaurant_id ??
      body.restaurant_id
    ) as string;

    if (stage && netbiteOrderId && supabase && pipeline !== "NetBite Kitchen Onboarding") {
      const newStatus = zohoStageToNetBiteStatus(stage);
      if (newStatus) {
        const { error } = await supabase
          .from("orders")
          .update({ status: newStatus })
          .eq("id", netbiteOrderId);

        if (error) {
          console.error("[zoho-webhook] Failed to update order status:", error);
        } else {
          console.log(`[zoho-webhook] Order ${netbiteOrderId} → status: ${newStatus}`);
        }
      }
    } else if (stage && netbiteRestaurantId && supabase) {
      const updates = zohoKitchenStageToUpdates(stage);
      if (updates) {
        const { error } = await supabase
          .from("restaurants")
          .update(updates)
          .eq("id", netbiteRestaurantId);

        if (error) {
          console.error("[zoho-webhook] Failed to update restaurant:", error);
        } else {
          console.log(
            `[zoho-webhook] Restaurant ${netbiteRestaurantId} → ${JSON.stringify(updates)}`
          );
        }
      }
    }
  }

  // ── Case status changed → update NetBite support ticket status ───────────
  if (moduleName === "Cases" || (!moduleName && (body.Case_Status || body.Status || body.status))) {
    const caseStatus = (body.Case_Status ?? body.Status ?? body.status) as string;
    const ticketId = (
      body.NetBite_Ticket_ID ??
      body.netbite_ticket_id ??
      body.ticket_id
    ) as string;

    if (caseStatus && ticketId && supabase) {
      const netbiteStatus = mapCaseStatusToNetBite(caseStatus);
      if (netbiteStatus) {
        const { error } = await supabase
          .from("support_tickets")
          .update({ status: netbiteStatus })
          .eq("id", ticketId);

        if (error) {
          console.error("[zoho-webhook] Failed to update ticket status:", error);
        } else {
          console.log(`[zoho-webhook] Ticket ${ticketId} → status: ${netbiteStatus}`);
        }
      }
    }
  }

  return NextResponse.json({ ok: true });
}

function mapCaseStatusToNetBite(zohoStatus: string): string | null {
  const map: Record<string, string> = {
    New: "open",
    "On Hold": "open",
    "In Progress": "in_progress",
    Escalated: "in_progress",
    Closed: "resolved",
  };
  return map[zohoStatus] ?? null;
}
