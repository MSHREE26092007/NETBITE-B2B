import { NextRequest, NextResponse } from "next/server";
import { receiptIds, setOrderAccessCookie } from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  createSupportTicketServer,
  lookupSupportTicketsServer,
} from "@/lib/support-ticket-store";
import {
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_RESOLUTIONS,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketResolution,
} from "@/lib/support-ticket-types";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const ticketCode = searchParams.get("ticketCode") ?? undefined;
    const phone = searchParams.get("phone") ?? undefined;

    const tickets = await lookupSupportTicketsServer({ ticketCode, phone, ids: receiptIds(req, "ticket") });
    return NextResponse.json({ tickets }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch support tickets." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      orderId?: string;
      customerName?: string;
      customerPhone?: string;
      category?: string;
      preferredResolution?: string;
      priority?: string;
      language?: string;
      summary?: string;
      transcriptExcerpt?: string;
    };

    const customerName = (body.customerName ?? "").trim();
    if (customerName.length < 2) {
      return NextResponse.json(
        { error: "Please provide the caller's name (at least 2 characters)." },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeIndianPhone(body.customerPhone ?? "");
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error:
            "Please provide a valid 10-digit Indian mobile number so our team can follow up.",
        },
        { status: 400 }
      );
    }

    const summary = (body.summary ?? "").trim();
    if (summary.length < 4) {
      return NextResponse.json(
        { error: "Please provide a brief issue summary (at least 4 characters)." },
        { status: 400 }
      );
    }

    const category: SupportTicketCategory = SUPPORT_TICKET_CATEGORIES.includes(
      body.category as SupportTicketCategory
    )
      ? (body.category as SupportTicketCategory)
      : "other";

    const preferredResolution: SupportTicketResolution =
      SUPPORT_TICKET_RESOLUTIONS.includes(
        body.preferredResolution as SupportTicketResolution
      )
        ? (body.preferredResolution as SupportTicketResolution)
        : "callback";

    const priority: SupportTicketPriority = SUPPORT_TICKET_PRIORITIES.includes(
      body.priority as SupportTicketPriority
    )
      ? (body.priority as SupportTicketPriority)
      : "normal";

    const result = await createSupportTicketServer({
      orderId: body.orderId ?? null,
      customerName,
      customerPhone: normalizedPhone,
      category,
      preferredResolution,
      priority,
      language: body.language ?? "en",
      summary: summary.slice(0, 600),
      transcriptExcerpt: body.transcriptExcerpt?.slice(0, 1200) ?? null,
    });

    if (process.env.NODE_ENV === "production" && result.persisted !== "supabase") {
      return NextResponse.json({ error: "Support is unavailable. Please retry shortly." }, { status: 503 });
    }
    await setOrderAccessCookie("ticket-" + result.ticket.id);
    return NextResponse.json({
      ok: true,
      persisted: result.persisted,
      ticket: result.ticket,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid support ticket payload." },
      { status: 400 }
    );
  }
}
