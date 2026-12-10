import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

function resolvePublicOrigin(request: NextRequest): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost && !forwardedHost.includes("localhost")) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return url.origin;
}

function normalizeNextPath(raw: string | undefined | null): string {
  let candidate = (raw ?? "/").trim();
  if (candidate.startsWith("%2F") || candidate.startsWith("%2f")) {
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      // keep candidate as-is
    }
  }
  return candidate.startsWith("/") && !candidate.startsWith("//")
    ? candidate
    : "/";
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = resolvePublicOrigin(request);
  const cookieStore = await cookies();
  const code = searchParams.get("code");
  const upstreamError = searchParams.get("error");
  const upstreamDesc = searchParams.get("error_description");
  const cookieNext = cookieStore.get("netbite_oauth_next")?.value;
  const safeNext = normalizeNextPath(searchParams.get("next") ?? cookieNext);

  if (upstreamError) {
    const errUrl = new URL(safeNext, origin);
    errUrl.searchParams.set("auth_error", upstreamError);
    if (upstreamDesc) errUrl.searchParams.set("auth_error_msg", upstreamDesc);
    const errRes = NextResponse.redirect(errUrl);
    errRes.cookies.delete("netbite_oauth_next");
    return errRes;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (code && supabaseUrl && supabaseKey) {
    const targetUrl = new URL(safeNext, origin);
    const pendingCookies: Array<{
      name: string;
      value: string;
      options: Parameters<typeof cookieStore.set>[2];
    }> = [];

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.push({ name, value, options });
            try {
              cookieStore.set(name, value, options);
            } catch {
              // Ignored if cookies() store is read-only
            }
          });
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(targetUrl);
      for (const c of pendingCookies) {
        response.cookies.set(c.name, c.value, c.options);
      }
      response.cookies.delete("netbite_oauth_next");
      return response;
    }

    const failUrl = new URL(safeNext, origin);
    failUrl.searchParams.set("auth_error", "oauth_callback_failed");
    failUrl.searchParams.set("auth_error_msg", error.message);
    const failRes = NextResponse.redirect(failUrl);
    failRes.cookies.delete("netbite_oauth_next");
    return failRes;
  }

  const fallbackUrl = new URL(safeNext, origin);
  fallbackUrl.searchParams.set("auth_error", "oauth_callback_failed");
  fallbackUrl.searchParams.set(
    "auth_error_msg",
    "Authorization code missing from OAuth redirect. Confirm this domain's /auth/callback is listed in Supabase Redirect URLs."
  );
  const fallbackRes = NextResponse.redirect(fallbackUrl);
  fallbackRes.cookies.delete("netbite_oauth_next");
  return fallbackRes;
}
