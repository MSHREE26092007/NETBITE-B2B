"use client";

import { previousStatus } from "../../../shared/order-flow";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  NETBITE_FLAT_PLATFORM_FEE,
  type NetBiteOrder,
} from "@/lib/netbite-data";

// ---------------------------------------------------------------------------
// Schema-aligned TypeScript Types (`supabase/schema.sql`)
// ---------------------------------------------------------------------------

export const CHENNAI_AREAS = [
  "Vandalur",
  "Kelambakkam",
  "OMR",
  "Velachery",
] as const;

export type ChennaiArea = (typeof CHENNAI_AREAS)[number];

export type PartnerOrderStatus =
  | "new"
  | "accepted"
  | "preparing"
  | "ready"
  | "picked_up"
  | "delivered";

export interface DbRestaurant {
  id: string;
  owner_id: string;
  name: string;
  area: ChennaiArea;
  cuisine: string;
  fssai_number: string | null;
  upi_id: string;
  phone: string;
  is_verified: boolean;
  is_open: boolean;
  created_at: string;
}

export interface DbMenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  category: string;
  offline_price: number;
  is_veg: boolean;
  is_available: boolean;
  created_at?: string;
}

export interface DbOrderItem {
  menu_item_id: string;
  name: string;
  offline_price: number;
  quantity: number;
  is_veg: boolean;
}

export interface DbOrder {
  id: string;
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  items: DbOrderItem[];
  food_total: number;
  platform_fee: 15;
  grand_total: number;
  status: PartnerOrderStatus;
  payment_status?: "pending" | "paid" | "failed" | "refunded";
  payment_method?: "upi_delivery" | "cod" | "razorpay" | null;
  created_at: string;
}

export interface CreatePartnerRestaurantInput {
  name: string;
  area: ChennaiArea;
  cuisine: string;
  fssai_number?: string;
  upi_id: string;
  phone: string;
  menuItems: Array<{
    name: string;
    category: string;
    offline_price: number;
    is_veg: boolean;
    is_available?: boolean;
  }>;
}

export interface InsertOrderInput {
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  items: DbOrderItem[];
  food_total: number;
  delivery_fee?: number;
}

// ---------------------------------------------------------------------------
// Supabase Browser Singleton & Config Guard
// ---------------------------------------------------------------------------

let browserClient: SupabaseClient | null = null;

function getPublicSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (
    url.includes("YOUR_PROJECT") ||
    key.includes("your_anon_key") ||
    url.trim() === "" ||
    key.trim() === ""
  ) {
    return null;
  }
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getPublicSupabaseConfig());
}

export function createSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === "undefined") {
    return null;
  }
  const cfg = getPublicSupabaseConfig();
  if (!cfg) return null;
  if (!browserClient) {
    browserClient = createBrowserClient(cfg.url, cfg.key);
  }
  return browserClient;
}

// ---------------------------------------------------------------------------
// Local Sandbox Store + BroadcastChannel Bridge (Demo Mode without keys)
// ---------------------------------------------------------------------------

const LS_RESTAURANTS_KEY = "netbite_sandbox_restaurants_v1";
const LS_MENU_KEY = "netbite_sandbox_menu_items_v1";
const LS_ORDERS_KEY = "netbite_sandbox_orders_v1";
const BC_CHANNEL_NAME = "netbite_orders_realtime";

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `nb-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore quota errors in restricted browsers
  }
}

type SandboxBroadcastEvent =
  | { type: "ORDER_INSERT"; order: DbOrder }
  | { type: "ORDER_UPDATE"; order: DbOrder }
  | { type: "RESTAURANT_UPDATE"; restaurant: DbRestaurant }
  | { type: "MENU_UPDATE"; restaurantId: string };

function broadcastSandboxEvent(event: SandboxBroadcastEvent): void {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
  try {
    const ch = new BroadcastChannel(BC_CHANNEL_NAME);
    ch.postMessage(event);
    ch.close();
  } catch {
    // BroadcastChannel unavailable
  }
}

const LEGACY_DEMO_RESTAURANT_IDS = new Set([
  "nb-bilal-biryani",
  "nb-albaik-shawarma",
  "nb-kumbakonam-tiffin",
  "nb-madras-smash",
  "nb-himalayan-momos",
  "nb-filter-frost",
]);

/** Reads user-added local sandbox restaurants & menus without auto-seeding demo shops. */
function seedSandboxDefaultsIfEmpty(): {
  restaurants: DbRestaurant[];
  menuItems: DbMenuItem[];
} {
  const rawRestaurants = readJsonStorage<DbRestaurant[]>(LS_RESTAURANTS_KEY, []);
  const rawMenuItems = readJsonStorage<DbMenuItem[]>(LS_MENU_KEY, []);

  const restaurants = rawRestaurants.filter(
    (r) => !LEGACY_DEMO_RESTAURANT_IDS.has(r.id)
  );
  const menuItems = rawMenuItems.filter(
    (m) => !LEGACY_DEMO_RESTAURANT_IDS.has(m.restaurant_id)
  );

  if (restaurants.length !== rawRestaurants.length) {
    writeJsonStorage(LS_RESTAURANTS_KEY, restaurants);
  }
  if (menuItems.length !== rawMenuItems.length) {
    writeJsonStorage(LS_MENU_KEY, menuItems);
  }

  return { restaurants, menuItems };
}

export function getSandboxPublicRestaurants(): {
  restaurants: DbRestaurant[];
  menuItems: DbMenuItem[];
} {
  if (typeof window === "undefined") {
    return { restaurants: [], menuItems: [] };
  }
  const seeded = seedSandboxDefaultsIfEmpty();
  return {
    restaurants: seeded.restaurants.filter((r) => r.is_open),
    menuItems: seeded.menuItems.filter((m) => m.is_available),
  };
}

// ---------------------------------------------------------------------------
// Auth Helpers
// ---------------------------------------------------------------------------

export async function getPartnerUser(): Promise<{
  user: User | null;
  configured: boolean;
}> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { user: null, configured: false };
  }
  const { data } = await supabase.auth.getSession();
  return { user: data.session?.user ?? null, configured: true };
}

export interface SupabaseAuthCapabilities {
  google: boolean;
  email: boolean;
  phone: boolean;
}

export async function getSupabaseAuthCapabilities(): Promise<SupabaseAuthCapabilities | null> {
  const cfg = getPublicSupabaseConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.key },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      external?: { google?: boolean; email?: boolean; phone?: boolean };
    };
    return {
      google: Boolean(data?.external?.google),
      email: Boolean(data?.external?.email),
      phone: Boolean(data?.external?.phone),
    };
  } catch {
    return null;
  }
}

export async function isGoogleAuthEnabledInSupabase(): Promise<boolean | null> {
  const caps = await getSupabaseAuthCapabilities();
  return caps ? caps.google : null;
}

export async function signInPartnerWithGoogle(redirectPath: string): Promise<{
  configured: boolean;
  error?: string;
}> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return {
      configured: false,
      error: "Supabase credentials missing — running in Local Preview Mode.",
    };
  }
  const googleEnabled = await isGoogleAuthEnabledInSupabase();
  if (googleEnabled === false) {
    return {
      configured: true,
      error:
        "Google OAuth provider is not enabled yet in Supabase Auth (Authentication → Providers → Google). Enable Google there or use Magic Link below.",
    };
  }
  const safeNext =
    redirectPath.startsWith("/") && !redirectPath.startsWith("//")
      ? redirectPath
      : "/";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });
  if (error) return { configured: true, error: error.message };
  return { configured: true };
}

export function parseAuthCooldownSeconds(message: string): number | null {
  const match = message.match(/after\s+(\d+)\s+second/i);
  if (!match) return null;
  const secs = Number(match[1]);
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

export async function signInPartnerWithEmail(
  email: string,
  redirectPath = "/"
): Promise<{
  configured: boolean;
  sent: boolean;
  cooldownSeconds?: number;
  error?: string;
}> {
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    return {
      configured: true,
      sent: false,
      error: "Enter a valid email address (for example, owner@gmail.com).",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return {
      configured: false,
      sent: false,
      error: "Supabase credentials missing.",
    };
  }
  const safeNext =
    redirectPath.startsWith("/") && !redirectPath.startsWith("//")
      ? redirectPath
      : "/";
  const { error } = await supabase.auth.signInWithOtp({
    email: clean,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });
  if (error) {
    const cooldownSeconds = parseAuthCooldownSeconds(error.message) ?? undefined;
    return { configured: true, sent: false, cooldownSeconds, error: error.message };
  }
  return { configured: true, sent: true, cooldownSeconds: 60 };
}

// ─── Phone OTP helpers ────────────────────────────────────────────────────────

/**
 * Sends a 6-digit SMS OTP to the given E.164 phone number via Supabase Auth.
 * Requires Phone auth enabled in the Supabase project (Settings → Auth → Phone).
 */
export async function signInWithPhoneOtp(phone: string): Promise<{
  configured: boolean;
  sent: boolean;
  cooldownSeconds?: number;
  error?: string;
}> {
  const clean = normalizeIndianPhone(phone);
  if (!clean) {
    return {
      configured: true,
      sent: false,
      error: "Enter a valid mobile number (e.g. 9840012345 or +919840012345).",
    };
  }
  const caps = await getSupabaseAuthCapabilities();
  if (caps && !caps.phone) {
    return {
      configured: true,
      sent: false,
      error:
        "Phone OTP provider is currently disabled in Supabase Auth. Enable Phone + SMS provider there or configure Twilio/Fast2SMS keys.",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, sent: false, error: "Supabase credentials missing." };
  }
  const { error } = await supabase.auth.signInWithOtp({ phone: clean });
  if (error) {
    const cooldownSeconds = parseAuthCooldownSeconds(error.message) ?? undefined;
    return { configured: true, sent: false, cooldownSeconds, error: error.message };
  }
  return { configured: true, sent: true, cooldownSeconds: 60 };
}

/**
 * Verifies the 6-digit SMS OTP for the given phone number.
 */
export async function verifyPhoneOtp(
  phone: string,
  token: string
): Promise<{ configured: boolean; verified: boolean; error?: string }> {
  const clean = normalizeIndianPhone(phone);
  if (!clean) {
    return {
      configured: true,
      verified: false,
      error: "Enter a valid mobile number.",
    };
  }
  const cleanToken = token.replace(/\s+/g, "");
  if (!cleanToken || cleanToken.length < 6) {
    return {
      configured: true,
      verified: false,
      error: "Enter the 6-digit code sent to your mobile.",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, verified: false, error: "Supabase credentials missing." };
  }
  const { error } = await supabase.auth.verifyOtp({
    phone: clean,
    token: cleanToken,
    type: "sms",
  });
  if (error) {
    return { configured: true, verified: false, error: error.message };
  }
  return { configured: true, verified: true };
}

export async function verifyPartnerEmailOtp(
  email: string,
  token: string
): Promise<{ configured: boolean; verified: boolean; error?: string }> {
  const cleanEmail = email.trim();
  const cleanToken = token.replace(/\s+/g, "");
  if (!cleanToken || cleanToken.length < 6) {
    return {
      configured: true,
      verified: false,
      error: "Enter the 6–8 digit verification code sent to your email.",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, verified: false, error: "Supabase credentials missing." };
  }
  const { error } = await supabase.auth.verifyOtp({
    email: cleanEmail,
    token: cleanToken,
    type: "email",
  });
  if (error) {
    return { configured: true, verified: false, error: error.message };
  }
  return { configured: true, verified: true };
}

export async function signInPartnerWithPassword(
  email: string,
  password: string
): Promise<{ configured: boolean; signedIn: boolean; error?: string }> {
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    return {
      configured: true,
      signedIn: false,
      error: "Enter a valid email address.",
    };
  }
  if (!password || password.length < 6) {
    return {
      configured: true,
      signedIn: false,
      error: "Password must be at least 6 characters.",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return { configured: false, signedIn: false, error: "Supabase credentials missing." };
  }
  const { error } = await supabase.auth.signInWithPassword({
    email: clean,
    password,
  });
  if (error) {
    return { configured: true, signedIn: false, error: error.message };
  }
  return { configured: true, signedIn: true };
}

export async function signUpPartnerWithPassword(
  email: string,
  password: string,
  redirectPath = "/"
): Promise<{
  configured: boolean;
  signedIn: boolean;
  needsConfirmation: boolean;
  cooldownSeconds?: number;
  error?: string;
}> {
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
    return {
      configured: true,
      signedIn: false,
      needsConfirmation: false,
      error: "Enter a valid email address.",
    };
  }
  if (!password || password.length < 6) {
    return {
      configured: true,
      signedIn: false,
      needsConfirmation: false,
      error: "Choose a password with at least 6 characters.",
    };
  }
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    return {
      configured: false,
      signedIn: false,
      needsConfirmation: false,
      error: "Supabase credentials missing.",
    };
  }
  const safeNext =
    redirectPath.startsWith("/") && !redirectPath.startsWith("//")
      ? redirectPath
      : "/";
  const { data, error } = await supabase.auth.signUp({
    email: clean,
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
    },
  });
  if (error) {
    const cooldownSeconds = parseAuthCooldownSeconds(error.message) ?? undefined;
    return {
      configured: true,
      signedIn: false,
      needsConfirmation: false,
      cooldownSeconds,
      error: error.message,
    };
  }
  const hasSession = Boolean(data.session);
  return {
    configured: true,
    signedIn: hasSession,
    needsConfirmation: !hasSession,
    cooldownSeconds: hasSession ? undefined : 60,
  };
}

export async function signOutPartner(): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
}

// ---------------------------------------------------------------------------
// Partner Onboarding: Create Restaurant + Bulk Menu Items
// ---------------------------------------------------------------------------

export async function createPartnerRestaurantWithMenu(
  input: CreatePartnerRestaurantInput
): Promise<{
  restaurant: DbRestaurant;
  menuItems: DbMenuItem[];
  mode: "supabase" | "sandbox";
}> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      throw new Error(
        "Please sign in with your partner account before registering your kitchen."
      );
    }

    const { data: existingProfile, error: profileError } = await supabase
      .from("users")
      .select("id, role")
      .eq("auth_id", userData.user.id)
      .maybeSingle();
    // The original schema links restaurants directly to auth.users.
    const directOwner = profileError?.code === "PGRST205" || profileError?.code === "42P01";
    if (profileError && !directOwner) throw new Error(profileError.message);
    let ownerId = existingProfile?.id ?? userData.user.id;
    if (!directOwner && !existingProfile) {
      const { data: profile, error: createProfileError } = await supabase
        .from("users")
        .insert({
          id: userData.user.id,
          auth_id: userData.user.id,
          name: String(userData.user.user_metadata?.full_name ?? input.name).slice(0, 80),
          phone: userData.user.phone ?? input.phone,
          role: "partner",
          saved_addresses: [],
        })
        .select("id")
        .single();
      if (createProfileError) throw new Error(createProfileError.message);
      ownerId = profile.id;
    } else if (existingProfile?.role === "customer") {
      const { error: roleError } = await supabase
        .from("users")
        .update({ role: "partner" })
        .eq("id", existingProfile.id);
      if (roleError) throw new Error(roleError.message);
    }

    const { data: insertedRest, error: restError } = await supabase
      .from("restaurants")
      .insert({
        owner_id: ownerId,
        name: input.name.trim(),
        area: input.area,
        cuisine: input.cuisine.trim(),
        fssai_number: input.fssai_number?.trim() || null,
        upi_id: input.upi_id.trim(),
        phone: input.phone.trim(),
        is_verified: false,
        is_open: true,
      })
      .select()
      .single();

    if (restError || !insertedRest) {
      throw new Error(restError?.message ?? "Failed to create restaurant row.");
    }

    const restaurant = insertedRest as DbRestaurant;
    let savedMenu: DbMenuItem[] = [];

    if (input.menuItems.length > 0) {
      const payload = input.menuItems.map((m) => ({
        restaurant_id: restaurant.id,
        name: m.name.trim(),
        category: m.category.trim() || "Mains",
        offline_price: Number(m.offline_price),
        is_veg: Boolean(m.is_veg),
        is_available: m.is_available !== false,
      }));

      const { data: insertedItems, error: menuError } = await supabase
        .from("menu_items")
        .insert(payload)
        .select();

      if (menuError) {
        throw new Error(menuError.message);
      }
      savedMenu = (insertedItems ?? []) as DbMenuItem[];
    }

    return { restaurant, menuItems: savedMenu, mode: "supabase" };
  }

  // Sandbox fallback when Supabase env vars are not set
  const seeded = seedSandboxDefaultsIfEmpty();
  const restaurant: DbRestaurant = {
    id: generateUuid(),
    owner_id: "demo-owner",
    name: input.name.trim(),
    area: input.area,
    cuisine: input.cuisine.trim(),
    fssai_number: input.fssai_number?.trim() || null,
    upi_id: input.upi_id.trim(),
    phone: input.phone.trim(),
    is_verified: true,
    is_open: true,
    created_at: new Date().toISOString(),
  };

  const createdItems: DbMenuItem[] = input.menuItems.map((m) => ({
    id: generateUuid(),
    restaurant_id: restaurant.id,
    name: m.name.trim(),
    category: m.category.trim() || "Mains",
    offline_price: Number(m.offline_price),
    is_veg: Boolean(m.is_veg),
    is_available: m.is_available !== false,
    created_at: new Date().toISOString(),
  }));

  writeJsonStorage(LS_RESTAURANTS_KEY, [restaurant, ...seeded.restaurants]);
  writeJsonStorage(LS_MENU_KEY, [...createdItems, ...seeded.menuItems]);
  broadcastSandboxEvent({ type: "RESTAURANT_UPDATE", restaurant });
  broadcastSandboxEvent({ type: "MENU_UPDATE", restaurantId: restaurant.id });

  return { restaurant, menuItems: createdItems, mode: "sandbox" };
}

// ---------------------------------------------------------------------------
// Partner Dashboard Queries & Mutations
// ---------------------------------------------------------------------------

export async function fetchPartnerDashboardData(
  preferredRestaurantId?: string | null
): Promise<{
  restaurants: DbRestaurant[];
  activeRestaurant: DbRestaurant | null;
  menuItems: DbMenuItem[];
  orders: DbOrder[];
  mode: "supabase" | "sandbox";
}> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) {
      return {
        restaurants: [],
        activeRestaurant: null,
        menuItems: [],
        orders: [],
        mode: "supabase",
      };
    }

    const { data: restRows, error: restErr } = await supabase
      .from("restaurants")
      .select("*")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false });

    if (restErr) throw new Error(restErr.message);
    const restaurants = (restRows ?? []) as DbRestaurant[];
    const activeRestaurant =
      restaurants.find((r) => r.id === preferredRestaurantId) ??
      restaurants[0] ??
      null;

    if (!activeRestaurant) {
      return {
        restaurants,
        activeRestaurant: null,
        menuItems: [],
        orders: [],
        mode: "supabase",
      };
    }

    const [menuRes, orderRes] = await Promise.all([
      supabase
        .from("menu_items")
        .select("*")
        .eq("restaurant_id", activeRestaurant.id)
        .order("category"),
      supabase
        .from("orders")
        .select("*")
        .eq("restaurant_id", activeRestaurant.id)
        .order("created_at", { ascending: false }),
    ]);

    if (menuRes.error) throw new Error(menuRes.error.message);
    if (orderRes.error) throw new Error(orderRes.error.message);

    return {
      restaurants,
      activeRestaurant,
      menuItems: (menuRes.data ?? []) as DbMenuItem[],
      orders: ((orderRes.data ?? []) as DbOrder[]).map((o) => ({
        ...o,
        platform_fee: 15,
      })),
      mode: "supabase",
    };
  }

  // Sandbox mode
  const seeded = seedSandboxDefaultsIfEmpty();
  const restaurants = seeded.restaurants;
  const activeRestaurant =
    restaurants.find((r) => r.id === preferredRestaurantId) ??
    restaurants[0] ??
    null;

  const menuItems = activeRestaurant
    ? seeded.menuItems.filter((m) => m.restaurant_id === activeRestaurant.id)
    : [];
  const allOrders = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
  const orders = activeRestaurant
    ? allOrders
        .filter((o) => o.restaurant_id === activeRestaurant.id)
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
    : [];

  return {
    restaurants,
    activeRestaurant,
    menuItems,
    orders,
    mode: "sandbox",
  };
}

export async function toggleRestaurantOpen(
  restaurantId: string,
  isOpen: boolean
): Promise<DbRestaurant | null> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("restaurants")
      .update({ is_open: isOpen })
      .eq("id", restaurantId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as DbRestaurant;
  }

  const seeded = seedSandboxDefaultsIfEmpty();
  const updatedList = seeded.restaurants.map((r) =>
    r.id === restaurantId ? { ...r, is_open: isOpen } : r
  );
  writeJsonStorage(LS_RESTAURANTS_KEY, updatedList);
  const updated = updatedList.find((r) => r.id === restaurantId) ?? null;
  if (updated) broadcastSandboxEvent({ type: "RESTAURANT_UPDATE", restaurant: updated });
  return updated;
}

export async function toggleMenuItemAvailability(
  itemId: string,
  isAvailable: boolean
): Promise<DbMenuItem | null> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("menu_items")
      .update({ is_available: isAvailable })
      .eq("id", itemId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as DbMenuItem;
  }

  const seeded = seedSandboxDefaultsIfEmpty();
  const updatedList = seeded.menuItems.map((m) =>
    m.id === itemId ? { ...m, is_available: isAvailable } : m
  );
  writeJsonStorage(LS_MENU_KEY, updatedList);
  const updated = updatedList.find((m) => m.id === itemId) ?? null;
  if (updated) {
    broadcastSandboxEvent({
      type: "MENU_UPDATE",
      restaurantId: updated.restaurant_id,
    });
  }
  return updated;
}

export async function addPartnerMenuItem(item: {
  restaurant_id: string;
  name: string;
  category: string;
  offline_price: number;
  is_veg: boolean;
}): Promise<DbMenuItem> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const { data, error } = await supabase
      .from("menu_items")
      .insert({
        restaurant_id: item.restaurant_id,
        name: item.name.trim(),
        category: item.category.trim() || "Mains",
        offline_price: Number(item.offline_price),
        is_veg: item.is_veg,
        is_available: true,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as DbMenuItem;
  }

  const seeded = seedSandboxDefaultsIfEmpty();
  const created: DbMenuItem = {
    id: generateUuid(),
    restaurant_id: item.restaurant_id,
    name: item.name.trim(),
    category: item.category.trim() || "Mains",
    offline_price: Number(item.offline_price),
    is_veg: item.is_veg,
    is_available: true,
    created_at: new Date().toISOString(),
  };
  writeJsonStorage(LS_MENU_KEY, [created, ...seeded.menuItems]);
  broadcastSandboxEvent({
    type: "MENU_UPDATE",
    restaurantId: item.restaurant_id,
  });
  return created;
}

export async function updateOrderStatus(
  orderId: string,
  status: PartnerOrderStatus
): Promise<DbOrder | null> {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const previous = previousStatus(status);
    if (!previous) throw new Error("Invalid order transition.");
    const { data, error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId)
      .eq("status", previous)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("This order has changed. Check its latest status.");
    return { ...(data as DbOrder), platform_fee: 15 };
  }

  const orders = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
  const nextOrders = orders.map((o) =>
    o.id === orderId ? { ...o, status } : o
  );
  writeJsonStorage(LS_ORDERS_KEY, nextOrders);
  const updated = nextOrders.find((o) => o.id === orderId) ?? null;
  if (updated) {
    broadcastSandboxEvent({ type: "ORDER_UPDATE", order: updated });
  }
  return updated;
}

export async function markOrderPaymentCollected(orderId: string): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  if (!supabase) {
    const orders = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
    const order = orders.find((candidate) => candidate.id === orderId);
    if (!order || order.status !== "delivered" || !["cod", "upi_delivery"].includes(order.payment_method ?? "")) {
      throw new Error("Only delivered cash or UPI-on-delivery orders can be reconciled.");
    }
    const nextOrders = orders.map((candidate) =>
      candidate.id === orderId ? { ...candidate, payment_status: "paid" as const } : candidate
    );
    writeJsonStorage(LS_ORDERS_KEY, nextOrders);
    broadcastSandboxEvent({
      type: "ORDER_UPDATE",
      order: nextOrders.find((candidate) => candidate.id === orderId)!,
    });
    return;
  }

  const { data, error } = await supabase
    .from("orders")
    .update({ payment_status: "paid" })
    .eq("id", orderId)
    .eq("status", "delivered")
    .eq("payment_status", "pending")
    .in("payment_method", ["cod", "upi_delivery"])
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only delivered cash or UPI-on-delivery orders can be reconciled.");
}

// ---------------------------------------------------------------------------
// Customer Order Placement (Enforces platform_fee = 15 & 0% Markup)
// ---------------------------------------------------------------------------

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function insertOrder(input: InsertOrderInput): Promise<{
  order: DbOrder;
  mode: "supabase" | "sandbox";
}> {
  // Always recompute food_total from exact offline_price * quantity to guarantee ₹0 markup
  const verifiedFoodTotal = input.items.reduce(
    (sum, item) => sum + Number(item.offline_price) * Number(item.quantity),
    0
  );
  const enforcedPlatformFee = NETBITE_FLAT_PLATFORM_FEE; // Fixed ₹15
  const deliveryFee = Math.max(0, Number(input.delivery_fee ?? 0));
  const verifiedGrandTotal = verifiedFoodTotal + enforcedPlatformFee + deliveryFee;

  const supabase = createSupabaseBrowserClient();
  // Only insert into Postgres when the target restaurant is a persisted Supabase UUID row
  if (supabase && UUID_REGEX.test(input.restaurant_id)) {
    const { data, error } = await supabase
      .from("orders")
      .insert({
        restaurant_id: input.restaurant_id,
        customer_name: input.customer_name.trim(),
        customer_phone: input.customer_phone.trim(),
        delivery_address: input.delivery_address.trim(),
        items: input.items,
        food_total: verifiedFoodTotal,
        platform_fee: enforcedPlatformFee,
        grand_total: verifiedGrandTotal,
        status: "new" as PartnerOrderStatus,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? "Failed to place order in Supabase.");
    }

    return {
      order: { ...(data as DbOrder), platform_fee: 15 },
      mode: "supabase",
    };
  }

  // Sandbox mode
  const created: DbOrder = {
    id: generateUuid(),
    restaurant_id: input.restaurant_id,
    customer_name: input.customer_name.trim(),
    customer_phone: input.customer_phone.trim(),
    delivery_address: input.delivery_address.trim(),
    items: input.items,
    food_total: verifiedFoodTotal,
    platform_fee: 15,
    grand_total: verifiedGrandTotal,
    status: "new",
    created_at: new Date().toISOString(),
  };

  const existing = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
  writeJsonStorage(LS_ORDERS_KEY, [created, ...existing]);
  broadcastSandboxEvent({ type: "ORDER_INSERT", order: created });

  return { order: created, mode: "sandbox" };
}

// ---------------------------------------------------------------------------
// Realtime Subscriptions (Supabase postgres_changes + Sandbox BroadcastChannel)
// ---------------------------------------------------------------------------

export function subscribeToRestaurantOrders(
  restaurantId: string,
  callbacks: {
    onNewOrder: (order: DbOrder) => void;
    onOrderUpdated: (order: DbOrder) => void;
    onConnectionChange?: (state: "SUBSCRIBED" | "SANDBOX" | "ERROR") => void;
  }
): () => void {
  const supabase = createSupabaseBrowserClient();

  if (supabase) {
    const channel = supabase
      .channel(`partner-kitchen-${restaurantId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        (payload) => {
          const order = { ...(payload.new as DbOrder), platform_fee: 15 as const };
          callbacks.onNewOrder(order);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        (payload) => {
          const order = { ...(payload.new as DbOrder), platform_fee: 15 as const };
          callbacks.onOrderUpdated(order);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          callbacks.onConnectionChange?.("SUBSCRIBED");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          callbacks.onConnectionChange?.("ERROR");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }

  // Sandbox BroadcastChannel + cross-tab storage fallback
  callbacks.onConnectionChange?.("SANDBOX");
  if (typeof window === "undefined") return () => {};

  const ch =
    "BroadcastChannel" in window
      ? new BroadcastChannel(BC_CHANNEL_NAME)
      : null;

  const onMessage = (e: MessageEvent<SandboxBroadcastEvent>) => {
    const msg = e.data;
    if (!msg) return;
    if (msg.type === "ORDER_INSERT" && msg.order.restaurant_id === restaurantId) {
      callbacks.onNewOrder(msg.order);
    } else if (
      msg.type === "ORDER_UPDATE" &&
      msg.order.restaurant_id === restaurantId
    ) {
      callbacks.onOrderUpdated(msg.order);
    }
  };

  const knownMap = new Map<string, PartnerOrderStatus>();
  for (const o of readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, [])) {
    if (o.restaurant_id === restaurantId) {
      knownMap.set(o.id, o.status);
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key !== LS_ORDERS_KEY || !e.newValue) return;
    try {
      const next = JSON.parse(e.newValue) as DbOrder[];
      for (const o of next) {
        if (o.restaurant_id !== restaurantId) continue;
        const prevStatus = knownMap.get(o.id);
        if (!prevStatus) {
          knownMap.set(o.id, o.status);
          callbacks.onNewOrder(o);
        } else if (prevStatus !== o.status) {
          knownMap.set(o.id, o.status);
          callbacks.onOrderUpdated(o);
        }
      }
    } catch {
      // ignore parse errors
    }
  };

  ch?.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);

  return () => {
    ch?.removeEventListener("message", onMessage);
    ch?.close();
    window.removeEventListener("storage", onStorage);
  };
}

export function subscribeToOrderById(
  orderId: string,
  callbacks: {
    onStatusUpdate: (status: PartnerOrderStatus, order?: DbOrder) => void;
    onConnectionChange?: (state: "SUBSCRIBED" | "SANDBOX" | "ERROR") => void;
  }
): () => void {
  const localMatch =
    typeof window !== "undefined"
      ? readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []).find(
          (o) => o.id === orderId
        )
      : undefined;

  const supabase = createSupabaseBrowserClient();

  if (supabase && !localMatch) {
    // Sync initial state right away in case status changed before subscription mounted
    void supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          const row = data as DbOrder;
          callbacks.onStatusUpdate(row.status, { ...row, platform_fee: 15 });
        }
      });

    const channel = supabase
      .channel(`customer-order-${orderId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "orders",
          filter: `id=eq.${orderId}`,
        },
        (payload) => {
          const updated = { ...(payload.new as DbOrder), platform_fee: 15 as const };
          callbacks.onStatusUpdate(updated.status, updated);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          callbacks.onConnectionChange?.("SUBSCRIBED");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          callbacks.onConnectionChange?.("ERROR");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }

  // Sandbox BroadcastChannel + cross-tab storage fallback
  callbacks.onConnectionChange?.("SANDBOX");
  if (typeof window === "undefined") return () => {};

  const initialOrders = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
  const initial = initialOrders.find((o) => o.id === orderId);
  if (initial) {
    callbacks.onStatusUpdate(initial.status, initial);
  }

  const ch =
    "BroadcastChannel" in window
      ? new BroadcastChannel(BC_CHANNEL_NAME)
      : null;

  const onMessage = (e: MessageEvent<SandboxBroadcastEvent>) => {
    const msg = e.data;
    if (msg?.type === "ORDER_UPDATE" && msg.order.id === orderId) {
      callbacks.onStatusUpdate(msg.order.status, msg.order);
    }
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== LS_ORDERS_KEY || !e.newValue) return;
    try {
      const next = JSON.parse(e.newValue) as DbOrder[];
      const match = next.find((o) => o.id === orderId);
      if (match) {
        callbacks.onStatusUpdate(match.status, match);
      }
    } catch {
      // ignore parse errors
    }
  };

  ch?.addEventListener("message", onMessage);
  window.addEventListener("storage", onStorage);

  return () => {
    ch?.removeEventListener("message", onMessage);
    ch?.close();
    window.removeEventListener("storage", onStorage);
  };
}

// ---------------------------------------------------------------------------
// Customer Order History Persistence (Local Device + Supabase User Sync)
// ---------------------------------------------------------------------------

const LS_CUSTOMER_HISTORY_KEY = "netbite_customer_order_history_v1";

function mapPartnerStatusToCustomerStage(
  st?: PartnerOrderStatus | string
): NetBiteOrder["status"] {
  switch (st) {
    case "preparing":
    case "ready":
      return "KITCHEN_PREPARING";
    case "picked_up":
      return "COURIER_EN_ROUTE";
    case "delivered":
      return "DELIVERED";
    default:
      return "ORDER_CONFIRMED";
  }
}

export function saveOrderToCustomerHistory(order: NetBiteOrder): void {
  if (typeof window === "undefined") return;
  const existing = readJsonStorage<NetBiteOrder[]>(LS_CUSTOMER_HISTORY_KEY, []);
  const next = [order, ...existing.filter((o) => o.id !== order.id)].slice(0, 100);
  writeJsonStorage(LS_CUSTOMER_HISTORY_KEY, next);
  window.dispatchEvent(new CustomEvent("netbite_history_updated"));
}

export function getLocalOrderHistoryCount(): number {
  if (typeof window === "undefined") return 0;
  return readJsonStorage<NetBiteOrder[]>(LS_CUSTOMER_HISTORY_KEY, []).length;
}

function dbOrderToNetBiteOrder(
  row: DbOrder & {
    restaurant?: {
      name?: string;
      area?: string;
    } | null;
  }
): NetBiteOrder {
  const items = (row.items ?? []).map((it) => ({
    menu_item_id: it.menu_item_id,
    name: it.name,
    offline_price: Number(it.offline_price),
    other_app_price: Math.round(Number(it.offline_price) * 1.32),
    quantity: Number(it.quantity),
    is_veg: Boolean(it.is_veg),
  }));
  const itemTotal = Number(row.food_total);
  const grandTotal = Number(row.grand_total);
  const deliveryFee = Math.max(0, grandTotal - itemTotal - NETBITE_FLAT_PLATFORM_FEE);
  const otherItemTotal = items.reduce(
    (s, i) => s + i.other_app_price * i.quantity,
    0
  );
  const qtyCount = items.reduce((s, i) => s + i.quantity, 0);
  const otherAppsTotal = otherItemTotal + qtyCount * 12 + 45 + deliveryFee;

  return {
    id: row.id,
    user_id: null,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant?.name ?? "NetBite Partner Kitchen",
    zone_label: row.restaurant?.area ?? "Chennai",
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    delivery_address: row.delivery_address,
    items,
    item_total: itemTotal,
    platform_fee: 15,
    markup_fee: 0,
    tip_fee: 0,
    delivery_fee: deliveryFee,
    grand_total: grandTotal,
    other_apps_total: otherAppsTotal,
    savings: Math.max(0, otherAppsTotal - grandTotal),
    status: mapPartnerStatusToCustomerStage(row.status),
    live_status: row.status,
    payment_method: "upi_delivery",
    created_at: row.created_at,
  };
}

export async function fetchCustomerOrderHistory(): Promise<{
  orders: NetBiteOrder[];
  userEmail: string | null;
}> {
  if (typeof window === "undefined") {
    return { orders: [], userEmail: null };
  }

  const localHistory = readJsonStorage<NetBiteOrder[]>(LS_CUSTOMER_HISTORY_KEY, []);
  const sandboxOrders = readJsonStorage<DbOrder[]>(LS_ORDERS_KEY, []);
  const sandboxMap = new Map(sandboxOrders.map((o) => [o.id, o]));

  const mergedMap = new Map<string, NetBiteOrder>();
  for (const item of localHistory) {
    const sbMatch = sandboxMap.get(item.id);
    if (sbMatch) {
      mergedMap.set(item.id, {
        ...item,
        live_status: sbMatch.status,
        status: mapPartnerStatusToCustomerStage(sbMatch.status),
      });
    } else {
      mergedMap.set(item.id, item);
    }
  }

  const supabase = createSupabaseBrowserClient();
  let userEmail: string | null = null;

  if (supabase) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      userEmail = user?.email ?? user?.phone ?? null;

      if (user) {
        const { data: dbRows } = await supabase
          .from("orders")
          .select("*, restaurant:restaurants(name, area)")
          .eq("customer_id", user.id)
          .order("created_at", { ascending: false })
          .limit(50);

        if (Array.isArray(dbRows)) {
          for (const raw of dbRows) {
            const row = raw as DbOrder & {
              restaurant?: { name?: string; area?: string } | null;
            };
            const existing = mergedMap.get(row.id);
            if (existing) {
              mergedMap.set(row.id, {
                ...existing,
                live_status: row.status,
                status: mapPartnerStatusToCustomerStage(row.status),
              });
            } else {
              mergedMap.set(row.id, dbOrderToNetBiteOrder(row));
            }
          }
        }
      }

      // Refresh status of any local UUID orders placed while browsing as guest
      const localUuidIds = Array.from(mergedMap.keys()).filter((id) =>
        UUID_REGEX.test(id)
      );
      if (localUuidIds.length > 0) {
        const { data: statusRows } = await supabase
          .from("orders")
          .select("id, status")
          .in("id", localUuidIds.slice(0, 30));
        if (Array.isArray(statusRows)) {
          for (const s of statusRows as Array<{ id: string; status: PartnerOrderStatus }>) {
            const existing = mergedMap.get(s.id);
            if (existing) {
              mergedMap.set(s.id, {
                ...existing,
                live_status: s.status,
                status: mapPartnerStatusToCustomerStage(s.status),
              });
            }
          }
        }
      }
    } catch {
      // Keep local order history resilient if offline
    }
  }

  const sorted = Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  return { orders: sorted, userEmail };
}
