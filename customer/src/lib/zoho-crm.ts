/**
 * zoho-crm.ts — NetBite ↔ Zoho CRM v8 India sync layer
 *
 * - India endpoints: accounts.zoho.in / www.zohoapis.in/crm/v8
 * - OAuth2 refresh token flow (server-side only, never exposed to browser)
 * - Syncs Partner Kitchens (Accounts + Kitchen Onboarding Pipeline),
 *   Customer Orders (Deals -> NetBite Orders Pipeline),
 *   and Support Tickets (Cases)
 * - All sync calls are fire-and-forget; errors are logged but never thrown to callers
 */

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function getZohoConfig() {
  return {
    accountsUrl: process.env.ZOHO_ACCOUNTS_URL || "https://accounts.zoho.in",
    apiBase: process.env.ZOHO_API_BASE || "https://www.zohoapis.in/crm/v8",
    clientId: process.env.ZOHO_CLIENT_ID || "",
    clientSecret: process.env.ZOHO_CLIENT_SECRET || "",
    refreshToken: process.env.ZOHO_REFRESH_TOKEN || "",
  };
}

const VALID_AREAS = new Set(["Vandalur", "Kelambakkam", "OMR", "Velachery"]);
const VALID_ORDER_STATUSES = new Set([
  "new",
  "accepted",
  "preparing",
  "ready",
  "picked_up",
  "delivered",
  "cancelled",
]);

export const ORDER_STAGE_MAP: Record<string, string> = {
  new: "New Order",
  accepted: "Order Accepted",
  preparing: "Preparing Food",
  ready: "Ready for Pickup",
  picked_up: "Picked Up",
  delivered: "Delivered",
  cancelled: "Closed Lost",
};

const CASE_STATUS_MAP: Record<string, string> = {
  open: "New",
  in_progress: "In Progress",
  resolved: "Closed",
};

// ---------------------------------------------------------------------------
// Token cache (in-memory, per process)
// ---------------------------------------------------------------------------

interface TokenCache {
  access_token: string;
  expires_at: number;
}

let _cache: TokenCache | null = null;

async function getAccessToken(): Promise<string> {
  if (_cache && Date.now() < _cache.expires_at - 30_000) {
    return _cache.access_token;
  }

  const { accountsUrl, clientId, clientSecret, refreshToken } = getZohoConfig();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "[zoho-crm] Missing ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET / ZOHO_REFRESH_TOKEN env vars"
    );
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  });

  const res = await fetch(`${accountsUrl}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[zoho-crm] Token refresh failed ${res.status}: ${text}`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!json.access_token) {
    throw new Error(
      `[zoho-crm] No access_token in response: ${JSON.stringify(json)}`
    );
  }

  _cache = {
    access_token: json.access_token,
    expires_at: Date.now() + (json.expires_in ?? 3600) * 1000,
  };

  return _cache.access_token;
}

// ---------------------------------------------------------------------------
// Low-level API helpers
// ---------------------------------------------------------------------------

async function zohoFetch(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<unknown> {
  const { apiBase } = getZohoConfig();
  const token = await getAccessToken();

  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[zoho-crm] ${method} ${path} → ${res.status}: ${text}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

export async function zohoCreate(
  module: string,
  record: Record<string, unknown>
): Promise<string | null> {
  const result = (await zohoFetch("POST", `/${module}`, {
    data: [record],
  })) as { data?: Array<{ details?: { id?: string }; status?: string }> };

  const created = result?.data?.[0];
  if (created?.status === "success") {
    return created?.details?.id ?? null;
  }
  console.warn("[zoho-crm] zohoCreate non-success:", JSON.stringify(created));
  return null;
}

export async function zohoUpdate(
  module: string,
  id: string,
  record: Record<string, unknown>
): Promise<boolean> {
  await zohoFetch("PUT", `/${module}/${id}`, { data: [record] });
  return true;
}

export async function zohoSearch(
  module: string,
  criteria: string
): Promise<Array<Record<string, unknown>>> {
  const result = (await zohoFetch(
    "GET",
    `/${module}/search?criteria=${encodeURIComponent(criteria)}&per_page=5`
  )) as { data?: Array<Record<string, unknown>> } | null;
  return result?.data ?? [];
}

async function findRecordsByField(
  module: string,
  field: string,
  value: string,
  extraFields: string[] = []
): Promise<Array<Record<string, unknown>>> {
  if (!value) return [];

  const indexed = await zohoSearch(module, `(${field}:equals:${value})`);
  if (indexed.length > 0) return indexed;

  // Zoho /search index lags several seconds after POST (and can miss UUIDs);
  // fall back to primary DB list of newest records for immediate consistency.
  const fields = Array.from(new Set(["id", field, ...extraFields])).join(",");
  const recent = (await zohoFetch(
    "GET",
    `/${module}?fields=${encodeURIComponent(fields)}&sort_by=id&sort_order=desc&per_page=50`
  )) as { data?: Array<Record<string, unknown>> } | null;

  return (recent?.data ?? []).filter((r) => r[field] === value);
}

async function findFirstId(
  module: string,
  field: string,
  value: string
): Promise<string | null> {
  const rows = await findRecordsByField(module, field, value);
  const id = rows[0]?.id;
  return typeof id === "string" ? id : null;
}

function normalizeAreaPicklist(area: string): string {
  return VALID_AREAS.has(area) ? area : "Other";
}

function todayDateString(): string {
  return new Date().toISOString().split("T")[0];
}

// ---------------------------------------------------------------------------
// Zoho Accounts + Kitchen Onboarding Pipeline
// ---------------------------------------------------------------------------

export interface ZohoAccountInput {
  restaurantId: string;
  name: string;
  area: string;
  cuisine: string;
  phone: string;
  fssai_number?: string | null;
  upi_id: string;
}

/**
 * Creates a Zoho CRM Account and Kitchen Onboarding Deal for a new partner kitchen.
 * Fire-and-forget — never throws.
 */
export async function syncRestaurantToZoho(
  input: ZohoAccountInput
): Promise<void> {
  try {
    const accountRecord: Record<string, unknown> = {
      Account_Name: input.name,
      Description: `NetBite partner kitchen · Area: ${input.area} · Cuisine: ${input.cuisine}`,
      Phone: input.phone,
      Billing_Street: input.area,
      Billing_City: "Chennai",
      Billing_Country: "India",
      Account_Type: "Partner",
      NetBite_Restaurant_ID: input.restaurantId,
      NetBite_Area: normalizeAreaPicklist(input.area),
      NetBite_Cuisine: input.cuisine,
      NetBite_FSSAI: input.fssai_number ?? "",
      NetBite_UPI_ID: input.upi_id,
      NetBite_Status: "Verification Pending",
      NetBite_Is_Verified: false,
      NetBite_Is_Open: true,
    };

    const zohoAccountId = await zohoCreate("Accounts", accountRecord);
    if (zohoAccountId) {
      console.log(
        `[zoho-crm] Account created for restaurant "${input.name}" → Zoho ID: ${zohoAccountId}`
      );
    }

    const dealRecord: Record<string, unknown> = {
      Deal_Name: `Kitchen Onboarding — ${input.name}`,
      Pipeline: "NetBite Kitchen Onboarding",
      Stage: "Verification Pending",
      Closing_Date: todayDateString(),
      Lead_Source: "NetBite App",
      Type: "New Business",
      Description: `Partner onboarding for ${input.name} (${input.area}) · Cuisine: ${input.cuisine} · FSSAI: ${input.fssai_number || "Pending"} · UPI: ${input.upi_id}`,
      NetBite_Restaurant_ID: input.restaurantId,
      NetBite_Restaurant: input.name,
      NetBite_Area: input.area,
      ...(zohoAccountId ? { Account_Name: { id: zohoAccountId } } : {}),
    };

    const zohoDealId = await zohoCreate("Deals", dealRecord);
    if (zohoDealId) {
      console.log(
        `[zoho-crm] Onboarding Deal created for "${input.name}" → Zoho ID: ${zohoDealId}`
      );
    }
  } catch (err) {
    console.error("[zoho-crm] syncRestaurantToZoho failed (non-fatal):", err);
  }
}

/**
 * Updates a partner restaurant's Account & Kitchen Onboarding Deal when
 * verified/paused in Admin or toggled open/closed in Vendor dashboard.
 */
export async function syncRestaurantStatusToZoho(
  restaurantId: string,
  updates: { is_verified?: boolean; is_open?: boolean }
): Promise<void> {
  try {
    let statusLabel = "Verification Pending";
    if (updates.is_open === false) {
      statusLabel = "Paused";
    } else if (updates.is_verified === true) {
      statusLabel = "Live Kitchen";
    }

    const accountUpdate: Record<string, unknown> = {
      NetBite_Status: statusLabel,
      ...(typeof updates.is_verified === "boolean"
        ? { NetBite_Is_Verified: updates.is_verified }
        : {}),
      ...(typeof updates.is_open === "boolean"
        ? { NetBite_Is_Open: updates.is_open }
        : {}),
    };

    const accountId = await findFirstId(
      "Accounts",
      "NetBite_Restaurant_ID",
      restaurantId
    );
    if (accountId) {
      await zohoUpdate("Accounts", accountId, accountUpdate);
    }

    const deals = await findRecordsByField(
      "Deals",
      "NetBite_Restaurant_ID",
      restaurantId,
      ["Pipeline", "Deal_Name"]
    );
    const onboardingDeal = deals.find(
      (d) =>
        d.Pipeline === "NetBite Kitchen Onboarding" ||
        (typeof d.Deal_Name === "string" &&
          d.Deal_Name.startsWith("Kitchen Onboarding"))
    );
    if (typeof onboardingDeal?.id === "string") {
      await zohoUpdate("Deals", onboardingDeal.id, { Stage: statusLabel });
    }
  } catch (err) {
    console.error(
      "[zoho-crm] syncRestaurantStatusToZoho failed (non-fatal):",
      err
    );
  }
}

// ---------------------------------------------------------------------------
// Zoho Deals — NetBite Orders Pipeline
// ---------------------------------------------------------------------------

export interface ZohoOrderInput {
  orderId: string;
  restaurantId?: string;
  restaurantName: string;
  restaurantArea: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  foodTotal: number;
  platformFee: number;
  grandTotal: number;
  status: string;
}

/**
 * Creates a Zoho CRM Deal in the NetBite Orders pipeline.
 * Fire-and-forget — never throws.
 */
export async function syncOrderToZoho(input: ZohoOrderInput): Promise<void> {
  try {
    let accountId: string | null = null;
    if (input.restaurantId) {
      accountId = await findFirstId(
        "Accounts",
        "NetBite_Restaurant_ID",
        input.restaurantId
      );
    }

    const record: Record<string, unknown> = {
      Deal_Name: `Order #${input.orderId.slice(0, 8)} — ${input.restaurantName}`,
      Pipeline: "NetBite Orders",
      Stage: ORDER_STAGE_MAP[input.status] ?? "New Order",
      Amount: input.grandTotal,
      Closing_Date: todayDateString(),
      Lead_Source: "NetBite App",
      Type: "Existing Business",
      Description: [
        `Customer: ${input.customerName} (${input.customerPhone})`,
        `Delivery: ${input.deliveryAddress}`,
        `Restaurant: ${input.restaurantName} (${input.restaurantArea})`,
        `Food Total: ₹${input.foodTotal} | Platform Fee: ₹${input.platformFee} | Grand Total: ₹${input.grandTotal}`,
      ].join("\n"),
      NetBite_Order_ID: input.orderId,
      NetBite_Restaurant_ID: input.restaurantId ?? "",
      NetBite_Customer_Name: input.customerName,
      NetBite_Customer_Phone: input.customerPhone,
      NetBite_Delivery_Address: input.deliveryAddress,
      NetBite_Food_Total: input.foodTotal,
      NetBite_Platform_Fee: input.platformFee,
      NetBite_Grand_Total: input.grandTotal,
      NetBite_Restaurant: input.restaurantName,
      NetBite_Area: input.restaurantArea,
      ...(accountId ? { Account_Name: { id: accountId } } : {}),
    };

    const zohoId = await zohoCreate("Deals", record);
    if (zohoId) {
      console.log(
        `[zoho-crm] Order Deal created for "${input.orderId}" → Zoho ID: ${zohoId}`
      );
    }
  } catch (err) {
    console.error("[zoho-crm] syncOrderToZoho failed (non-fatal):", err);
  }
}

/**
 * Updates an existing Order Deal's Stage in Zoho CRM when status advances in
 * Vendor dashboard or Admin console.
 */
export async function syncOrderStatusToZoho(
  orderId: string,
  status: string
): Promise<void> {
  try {
    const stage = ORDER_STAGE_MAP[status];
    if (!stage) return;

    const dealId = await findFirstId(
      "Deals",
      "NetBite_Order_ID",
      orderId
    );
    if (dealId) {
      await zohoUpdate("Deals", dealId, { Stage: stage });
    }
  } catch (err) {
    console.error("[zoho-crm] syncOrderStatusToZoho failed (non-fatal):", err);
  }
}

export async function syncOrderModificationToZoho(input: {
  orderId: string;
  foodTotal: number;
  platformFee: number;
  grandTotal: number;
  itemsSummary: string;
}): Promise<void> {
  try {
    const dealId = await findFirstId(
      "Deals",
      "NetBite_Order_ID",
      input.orderId
    );
    if (dealId) {
      await zohoUpdate("Deals", dealId, {
        Amount: input.grandTotal,
        NetBite_Food_Total: input.foodTotal,
        NetBite_Platform_Fee: input.platformFee,
        NetBite_Grand_Total: input.grandTotal,
        Description: `Updated during 2-min cooling window: ${input.itemsSummary} | Food Total: ₹${input.foodTotal} | Platform Fee: ₹${input.platformFee} | Grand Total: ₹${input.grandTotal}`,
      });
    }
  } catch (err) {
    console.error("[zoho-crm] syncOrderModificationToZoho failed (non-fatal):", err);
  }
}

export async function syncOrderCancellationToZoho(
  orderId: string,
  reason: string
): Promise<void> {
  try {
    const dealId = await findFirstId(
      "Deals",
      "NetBite_Order_ID",
      orderId
    );
    if (dealId) {
      await zohoUpdate("Deals", dealId, {
        Stage: "Closed Lost",
        Description: `Cancelled by customer during 2-minute cooling window. Reason: ${reason}`,
      });
    }
  } catch (err) {
    console.error("[zoho-crm] syncOrderCancellationToZoho failed (non-fatal):", err);
  }
}

// ---------------------------------------------------------------------------
// Zoho Cases — Support Ticket Sync
// ---------------------------------------------------------------------------

export interface ZohoCaseInput {
  ticketCode: string;
  ticketId: string;
  customerName: string;
  customerPhone: string;
  category: string;
  preferredResolution?: string;
  priority: string;
  summary: string;
  orderId?: string | null;
}

/**
 * Creates a Zoho CRM Case for a NetBite support ticket.
 * Fire-and-forget — never throws.
 */
export async function syncSupportTicketToZoho(
  input: ZohoCaseInput
): Promise<void> {
  try {
    let dealId: string | null = null;
    if (input.orderId) {
      dealId = await findFirstId(
        "Deals",
        "NetBite_Order_ID",
        input.orderId
      );
    }

    const record: Record<string, unknown> = {
      Subject: `[${input.ticketCode}] ${input.category} — ${input.customerName}`,
      Status: "New",
      Priority: mapPriority(input.priority),
      Type: input.category === "callback_request" ? "Question" : "Problem",
      Case_Origin: "NetBite App",
      Phone: input.customerPhone,
      Reported_By: input.customerName,
      Description: [
        `Ticket: ${input.ticketCode}`,
        `Customer: ${input.customerName} (${input.customerPhone})`,
        input.orderId ? `Order ID: ${input.orderId}` : "",
        `Category: ${input.category} | Preferred Resolution: ${input.preferredResolution || "callback"}`,
        `Summary: ${input.summary}`,
      ]
        .filter(Boolean)
        .join("\n"),
      NetBite_Ticket_Code: input.ticketCode,
      NetBite_Ticket_ID: input.ticketId,
      NetBite_Customer_Phone: input.customerPhone,
      NetBite_Order_ID: input.orderId ?? "",
      NetBite_Category: input.category,
      NetBite_Resolution: input.preferredResolution || "callback",
      ...(dealId ? { Deal_Name: { id: dealId } } : {}),
    };

    const zohoId = await zohoCreate("Cases", record);
    if (zohoId) {
      console.log(
        `[zoho-crm] Case created for ticket "${input.ticketCode}" → Zoho ID: ${zohoId}`
      );
    }
  } catch (err) {
    console.error("[zoho-crm] syncSupportTicketToZoho failed (non-fatal):", err);
  }
}

export async function syncSupportTicketStatusToZoho(
  ticketId: string,
  status: string,
  adminNotes?: string | null
): Promise<void> {
  try {
    const zohoStatus = CASE_STATUS_MAP[status];
    if (!zohoStatus) return;

    const caseId = await findFirstId(
      "Cases",
      "NetBite_Ticket_ID",
      ticketId
    );
    if (caseId) {
      await zohoUpdate("Cases", caseId, {
        Status: zohoStatus,
        ...(adminNotes ? { Internal_Comments: adminNotes } : {}),
      });
    }
  } catch (err) {
    console.error(
      "[zoho-crm] syncSupportTicketStatusToZoho failed (non-fatal):",
      err
    );
  }
}

function mapPriority(p: string): string {
  const norm = p?.toLowerCase();
  if (norm === "urgent" || norm === "high") return "High";
  if (norm === "low") return "Low";
  return "Medium"; // maps "normal" and "medium"
}

// ---------------------------------------------------------------------------
// Zoho → NetBite Reverse Mappers (for /api/webhooks/zoho)
// ---------------------------------------------------------------------------

export function zohoStageToNetBiteStatus(stage: string): string | null {
  const map: Record<string, string> = {
    "New Order": "new",
    "Order Accepted": "accepted",
    "Preparing Food": "preparing",
    "Ready for Pickup": "ready",
    "Picked Up": "picked_up",
    Delivered: "delivered",
    "Closed Lost": "cancelled",
    // Standard fallback stages
    Qualification: "new",
    "Value Proposition": "accepted",
    "Id. Decision Makers": "preparing",
    "Perception Analysis": "ready",
    "Proposal/Price Quote": "picked_up",
    "Closed Won": "delivered",
  };
  const mapped = map[stage];
  return mapped && VALID_ORDER_STATUSES.has(mapped) ? mapped : null;
}

export function zohoKitchenStageToUpdates(
  stage: string
): { is_verified?: boolean; is_open?: boolean } | null {
  if (stage === "Live Kitchen") return { is_verified: true, is_open: true };
  if (stage === "Paused") return { is_open: false };
  if (stage === "Verification Pending" || stage === "Menu Added") {
    return { is_verified: false };
  }
  return null;
}
