import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

const ORDER_ACCESS_COOKIE_PREFIX = "netbite_order_access_";
const ORDER_ACCESS_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function getOrderAccessSecret(): string {
  const secret =
    process.env.ORDER_ACCESS_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.ADMIN_SESSION_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV !== "production") return "local-order-access-secret";
  throw new Error("ORDER_ACCESS_SECRET must be configured in production.");
}

function cookieName(orderId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(orderId)) {
    throw new Error("Invalid order ID.");
  }
  return `${ORDER_ACCESS_COOKIE_PREFIX}${orderId}`;
}

function orderAccessToken(orderId: string): string {
  return createHmac("sha256", getOrderAccessSecret())
    .update(`order-access:${orderId}`)
    .digest("hex");
}

export async function setOrderAccessCookie(orderId: string): Promise<void> {
  const store = await cookies();
  store.set(cookieName(orderId), orderAccessToken(orderId), {
    httpOnly: true,
    maxAge: ORDER_ACCESS_COOKIE_MAX_AGE,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

export function hasOrderAccess(req: NextRequest, orderId: string): boolean {
  try {
    const provided = req.cookies.get(cookieName(orderId))?.value ?? "";
    const expected = orderAccessToken(orderId);
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return (
      providedBytes.length === expectedBytes.length &&
      timingSafeEqual(providedBytes, expectedBytes)
    );
  } catch {
    return false;
  }
}

export async function isRestaurantOwner(restaurantId: string): Promise<boolean> {
  const supabase = await createServerSupabase();
  if (
    !supabase ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return false;
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return false;

  const service = createServiceClient();
  const { data: restaurant, error: restaurantError } = await service
    .from("restaurants")
    .select("id, owner_id")
    .eq("id", restaurantId)
    .maybeSingle();
  if (restaurantError || !restaurant) return false;
  if (restaurant.owner_id === data.user.id) return true;

  const { data: profile } = await service
    .from("users")
    .select("id")
    .eq("auth_id", data.user.id)
    .maybeSingle();
  return Boolean(profile?.id && restaurant.owner_id === profile.id);
}

export function isSameOriginMutation(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  return !origin || origin === req.nextUrl.origin;
}


// Enumerate only signed receipts issued to this browser. A phone number, short
// code or order ID is a search filter, never a credential.
export function receiptIds(req: NextRequest, kind: "order" | "ticket") {
  const prefix = kind === "ticket" ? "ticket-" : "";
  return req.cookies.getAll()
    .filter(({ name }) => name.startsWith(ORDER_ACCESS_COOKIE_PREFIX + prefix))
    .map(({ name }) => name.slice(ORDER_ACCESS_COOKIE_PREFIX.length + prefix.length))
    .filter(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) && hasOrderAccess(req, prefix + id))
    .slice(-50);
}
