import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  generateTicketCode,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketRecord,
  type SupportTicketResolution,
} from "@/lib/support-ticket-types";
import { syncSupportTicketToZoho } from "@/lib/zoho-crm";

const GLOBAL_STORE_KEY = "__netbite_support_tickets_fallback__";

function getMemoryTicketStore(): SupportTicketRecord[] {
  const g = globalThis as unknown as Record<
    string,
    SupportTicketRecord[] | undefined
  >;
  if (!g[GLOBAL_STORE_KEY]) {
    g[globalKeySafe()] = [];
  }
  return g[GLOBAL_STORE_KEY]!;
}

function globalKeySafe(): string {
  return GLOBAL_STORE_KEY;
}

function getOptionalServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface CreateSupportTicketInput {
  orderId?: string | null;
  customerName: string;
  customerPhone: string;
  category: SupportTicketCategory;
  preferredResolution: SupportTicketResolution;
  priority: SupportTicketPriority;
  language?: string;
  summary: string;
  transcriptExcerpt?: string | null;
}

function triggerZohoTicketSync(record: SupportTicketRecord): void {
  syncSupportTicketToZoho({
    ticketCode: record.ticket_code,
    ticketId: record.id,
    customerName: record.customer_name,
    customerPhone: record.customer_phone,
    category: record.category,
    preferredResolution: record.preferred_resolution,
    priority: record.priority,
    summary: record.summary,
    orderId: record.order_id,
  }).catch((err) =>
    console.error("[support-ticket-store] Zoho sync failed:", err)
  );
}

export async function createSupportTicketServer(
  input: CreateSupportTicketInput
): Promise<{
  ticket: SupportTicketRecord;
  persisted: "supabase" | "memory";
}> {
  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();
  const ticketCode = generateTicketCode();

  let customerId: string | null = null;
  const serverSupabase = await createServerSupabase();
  if (serverSupabase) {
    try {
      const { data } = await serverSupabase.auth.getUser();
      customerId = data.user?.id ?? null;
    } catch {
      customerId = null;
    }
  }

  const record: SupportTicketRecord = {
    id,
    ticket_code: ticketCode,
    order_id: input.orderId?.trim() || null,
    customer_id: customerId,
    customer_name: input.customerName.trim(),
    customer_phone: input.customerPhone.trim(),
    category: input.category,
    preferred_resolution: input.preferredResolution,
    priority: input.priority,
    language: (input.language ?? "en").trim() || "en",
    summary: input.summary.trim(),
    transcript_excerpt: input.transcriptExcerpt?.trim() || null,
    status: "open",
    admin_notes: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  // Attempt Supabase insert via service role first, then authenticated/anon client
  const writer = getOptionalServiceClient() ?? serverSupabase;
  if (writer) {
    try {
      const { error } = await writer.from("support_tickets").insert({
        id: record.id,
        ticket_code: record.ticket_code,
        order_id: record.order_id,
        customer_id: record.customer_id,
        customer_name: record.customer_name,
        customer_phone: record.customer_phone,
        category: record.category,
        preferred_resolution: record.preferred_resolution,
        priority: record.priority,
        language: record.language,
        summary: record.summary,
        transcript_excerpt: record.transcript_excerpt,
        status: "open",
      });

      if (!error) {
        // Also keep in process memory so immediate lookups work even without service key
        const mem = getMemoryTicketStore();
        mem.unshift(record);
        triggerZohoTicketSync(record);
        return { ticket: record, persisted: "supabase" };
      }
    } catch {
      // Fall back gracefully if migration 003 hasn't been applied yet
    }
  }

  const mem = getMemoryTicketStore();
  mem.unshift(record);
  if (mem.length > 200) mem.length = 200;
  triggerZohoTicketSync(record);
  return { ticket: record, persisted: "memory" };
}

export async function lookupSupportTicketsServer(params: {
  ticketCode?: string;
  phone?: string;
}): Promise<SupportTicketRecord[]> {
  const codeQuery = params.ticketCode?.trim().toUpperCase() ?? "";
  const phoneDigits = (params.phone ?? "").replace(/\D/g, "").slice(-10);

  const mem = getMemoryTicketStore();
  const matches = new Map<string, SupportTicketRecord>();

  for (const t of mem) {
    const matchCode = codeQuery && t.ticket_code.toUpperCase() === codeQuery;
    const matchPhone =
      phoneDigits &&
      t.customer_phone.replace(/\D/g, "").slice(-10) === phoneDigits;
    if (matchCode || matchPhone) {
      matches.set(t.ticket_code, t);
    }
  }

  const serviceClient = getOptionalServiceClient();
  const serverSupabase = serviceClient ?? (await createServerSupabase());
  if (serverSupabase) {
    try {
      if (codeQuery) {
        const { data } = await serverSupabase
          .from("support_tickets")
          .select("*")
          .eq("ticket_code", codeQuery)
          .limit(5);
        for (const row of (data ?? []) as SupportTicketRecord[]) {
          matches.set(row.ticket_code, row);
        }
      } else if (phoneDigits) {
        const { data } = await serverSupabase
          .from("support_tickets")
          .select("*")
          .ilike("customer_phone", `%${phoneDigits}`)
          .order("created_at", { ascending: false })
          .limit(10);
        for (const row of (data ?? []) as SupportTicketRecord[]) {
          matches.set(row.ticket_code, row);
        }
      } else {
        const { data: userData } = await serverSupabase.auth.getUser();
        if (userData.user) {
          const { data } = await serverSupabase
            .from("support_tickets")
            .select("*")
            .eq("customer_id", userData.user.id)
            .order("created_at", { ascending: false })
            .limit(15);
          for (const row of (data ?? []) as SupportTicketRecord[]) {
            matches.set(row.ticket_code, row);
          }
        }
      }
    } catch {
      // Ignore if table doesn't exist yet
    }
  }

  return Array.from(matches.values()).sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}
