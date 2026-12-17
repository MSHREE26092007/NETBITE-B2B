import crypto from "node:crypto";
import { cookies } from "next/headers";
import { createServerSupabase } from "@/lib/supabase/server";

const ADMIN_COOKIE_NAME = "netbite_owner_session";
const MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

function getAllowedEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function getAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? "").trim();
}

function getCookieSecret(): string {
  // Derive signing secret from server env so tokens cannot be forged by clients
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.ADMIN_PASSCODE ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "netbite-local-owner-secret"
  );
}

function signToken(payload: string): string {
  return crypto
    .createHmac("sha256", getCookieSecret())
    .update(payload)
    .digest("hex");
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createAdminSessionCookieValue(): {
  name: string;
  value: string;
  maxAge: number;
} {
  const expiresAt = Date.now() + MAX_AGE_SECONDS * 1000;
  const payload = `owner:${expiresAt}`;
  const sig = signToken(payload);
  return {
    name: ADMIN_COOKIE_NAME,
    value: `${payload}.${sig}`,
    maxAge: MAX_AGE_SECONDS,
  };
}

export function clearAdminSessionCookieName(): string {
  return ADMIN_COOKIE_NAME;
}

export function verifyPasscodeInput(candidate: string): boolean {
  const configured = getAdminPasscode();
  if (!configured || !candidate.trim()) return false;
  return safeEqualText(candidate.trim(), configured);
}

export async function getAdminAuthStatus(): Promise<{
  authorized: boolean;
  configured: boolean;
  hasEmailAllowlist: boolean;
  hasPasscode: boolean;
  userEmail: string | null;
}> {
  const allowedEmails = getAllowedEmails();
  const hasPasscode = Boolean(getAdminPasscode());
  const configured = allowedEmails.length > 0 || hasPasscode;

  // 1. Check HttpOnly signed owner cookie when ADMIN_PASSCODE is configured
  if (hasPasscode) {
    try {
      const store = await cookies();
      const raw = store.get(ADMIN_COOKIE_NAME)?.value ?? "";
      const dotIdx = raw.lastIndexOf(".");
      if (dotIdx > 0) {
        const payload = raw.slice(0, dotIdx);
        const sig = raw.slice(dotIdx + 1);
        const expected = signToken(payload);
        if (safeEqualText(sig, expected)) {
          const exp = Number(payload.split(":")[1] ?? "0");
          if (Number.isFinite(exp) && exp > Date.now()) {
            return {
              authorized: true,
              configured,
              hasEmailAllowlist: allowedEmails.length > 0,
              hasPasscode,
              userEmail: "Owner (Passcode)",
            };
          }
        }
      }
    } catch {
      // Ignore cookie parse failures
    }
  }

  // 2. Check authenticated Supabase user against ADMIN_EMAILS allowlist
  let userEmail: string | null = null;
  try {
    const supabase = await createServerSupabase();
    if (supabase) {
      const { data } = await supabase.auth.getUser();
      userEmail = data.user?.email?.toLowerCase() ?? null;
      if (data.user?.email_confirmed_at && userEmail && allowedEmails.includes(userEmail)) {
        return {
          authorized: true,
          configured,
          hasEmailAllowlist: allowedEmails.length > 0,
          hasPasscode,
          userEmail,
        };
      }
    }
  } catch {
    // Ignore Supabase check errors
  }

  // Fail closed when neither check passes
  return {
    authorized: false,
    configured,
    hasEmailAllowlist: allowedEmails.length > 0,
    hasPasscode,
    userEmail,
  };
}
