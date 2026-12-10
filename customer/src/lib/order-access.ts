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

function safeEqualStrings(provided: string, expected: string): boolean {
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return (
    providedBytes.length === expectedBytes.length &&
    timingSafeEqual(providedBytes, expectedBytes)
  );
}

const DELIVERY_QUOTE_TTL_MS = 20 * 60 * 1000;

export interface DeliveryQuoteInput {
  restaurantLat: number;
  restaurantLng: number;
  customerLat: number;
  customerLng: number;
  deliveryFee: number;
  distanceKm: number;
  rideEtaMins: number;
}

export interface VerifiedDeliveryQuote {
  deliveryFee: number;
  distanceKm: number;
  rideEtaMins: number;
}

/** Signs a short-lived HMAC delivery estimate token bound to pickup/drop coordinates. */
export function signDeliveryQuote(quote: DeliveryQuoteInput): string {
  const payload = Buffer.from(
    JSON.stringify({
      rlat: quote.restaurantLat.toFixed(4),
      rlng: quote.restaurantLng.toFixed(4),
      clat: quote.customerLat.toFixed(4),
      clng: quote.customerLng.toFixed(4),
      fee: Math.round(quote.deliveryFee),
      km: Math.round(quote.distanceKm * 100) / 100,
      eta: Math.max(1, Math.round(quote.rideEtaMins)),
      exp: Date.now() + DELIVERY_QUOTE_TTL_MS,
    })
  ).toString("base64url");
  const sig = createHmac("sha256", getOrderAccessSecret())
    .update(`delivery-quote:${payload}`)
    .digest("hex");
  return `${payload}.${sig}`;
}

/** Validates an HMAC delivery estimate token against authoritative server coordinates. */
export function verifyDeliveryQuote(
  token: unknown,
  coords: {
    restaurantLat: number;
    restaurantLng: number;
    customerLat: number;
    customerLng: number;
  }
): VerifiedDeliveryQuote | null {
  if (typeof token !== "string" || !token.includes(".")) return null;
  try {
    const [payload, sig] = token.split(".", 2);
    if (!payload || !sig) return null;
    const expectedSig = createHmac("sha256", getOrderAccessSecret())
      .update(`delivery-quote:${payload}`)
      .digest("hex");
    if (!safeEqualStrings(sig, expectedSig)) return null;

    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as {
      rlat?: string;
      rlng?: string;
      clat?: string;
      clng?: string;
      fee?: number;
      km?: number;
      eta?: number;
      exp?: number;
    };
    if (
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now() ||
      parsed.rlat !== coords.restaurantLat.toFixed(4) ||
      parsed.rlng !== coords.restaurantLng.toFixed(4) ||
      parsed.clat !== coords.customerLat.toFixed(4) ||
      parsed.clng !== coords.customerLng.toFixed(4) ||
      typeof parsed.fee !== "number" ||
      !Number.isFinite(parsed.fee) ||
      parsed.fee <= 0 ||
      parsed.fee > 5000 ||
      typeof parsed.km !== "number" ||
      !Number.isFinite(parsed.km) ||
      parsed.km < 0 ||
      typeof parsed.eta !== "number" ||
      !Number.isFinite(parsed.eta) ||
      parsed.eta < 1
    ) {
      return null;
    }
    return {
      deliveryFee: parsed.fee,
      distanceKm: parsed.km,
      rideEtaMins: parsed.eta,
    };
  } catch {
    return null;
  }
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
    return safeEqualStrings(provided, expected);
  } catch {
    return false;
  }
}

export async function isOrderCustomerOwner(
  orderCustomerId: string | null | undefined
): Promise<boolean> {
  if (!orderCustomerId) return false;
  try {
    const supabase = await createServerSupabase();
    if (!supabase) return false;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return false;
    return data.user.id === orderCustomerId;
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
  if (!origin) return true;
  if (origin === req.nextUrl.origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto =
    req.headers.get("x-forwarded-proto") ??
    req.nextUrl.protocol.replace(":", "");
  return Boolean(host && origin === `${proto}://${host}`);
}

