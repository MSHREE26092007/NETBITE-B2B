import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type AdminRlsMode = "service_role" | "anon_rls";

export interface AdminSupabaseConnection {
  client: SupabaseClient;
  mode: AdminRlsMode;
}

/**
 * Creates a server-side Supabase client for the Private Owner Console.
 * Uses SUPABASE_SERVICE_ROLE_KEY when set for full cross-shop admin visibility
 * and writes; otherwise falls back cleanly to the public anon key under RLS.
 */
export function createAdminSupabaseConnection(): AdminSupabaseConnection | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return null;

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return {
      client: createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
      mode: "service_role",
    };
  }

  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!anonKey) return null;

  return {
    client: createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
    mode: "anon_rls",
  };
}
