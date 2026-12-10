import { createServerSupabase } from "@/lib/supabase/server";

export type PartnerAuthResult =
  | {
      ok: true;
      supabase: NonNullable<Awaited<ReturnType<typeof createServerSupabase>>>;
      ownerIds: string[];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Resolves the signed-in partner's Supabase client and candidate `owner_id` values.
 * Tolerates missing `public.users` table (PGRST205 / 42P01) where `restaurants.owner_id`
 * maps directly to `auth.users(id)`.
 */
export async function getAuthenticatedPartnerContext(): Promise<PartnerAuthResult> {
  const supabase = await createServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      error: "Authentication is not configured",
    };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, status: 401, error: "Authentication required" };
  }

  const ownerIds = new Set<string>([userData.user.id]);
  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("id")
    .eq("auth_id", userData.user.id)
    .maybeSingle();

  const usersTableMissing =
    profileError &&
    (profileError.code === "PGRST205" ||
      profileError.code === "42P01" ||
      profileError.message.includes("public.users"));

  if (profileError && !usersTableMissing) {
    throw profileError;
  }

  if (typeof profile?.id === "string" && profile.id) {
    ownerIds.add(profile.id);
  }

  return {
    ok: true,
    supabase,
    ownerIds: Array.from(ownerIds),
  };
}
