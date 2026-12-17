import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

function failure(message: string) {
  // Never echo provider text, query strings, or credentials into the page.
  return new NextResponse(`<!doctype html><html lang="en"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Sign-in interrupted | NetBite</title>
    <style>body{background:#0d0d0d;color:white;font:18px/1.5 system-ui;max-width:30rem;margin:15vh auto;padding:24px}a{color:#b8ff3b}</style>
    </head><body><main><strong>NetBite</strong><h1>Sign-in interrupted</h1>
    <p>${message}</p><a href="/">Return to NetBite to try again</a></main></body></html>`, {
    status: 400,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });
}

export async function GET(request: NextRequest) {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const verify = !code && searchParams.get("verify") === "1";
  const next = searchParams.get("next") === "/onboarding" ? "/onboarding" : "/";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) return failure("Sign-in is temporarily unavailable. Please contact support.");
  if (searchParams.has("error") || (!verify && !code)) {
    return failure("The sign-in request was cancelled or expired. Start a new sign-in.");
  }

  // Confirm the browser actually sent back the new cookies before showing the app.
  const destination = new URL(verify ? next : "/auth/callback", origin);
  if (!verify) {
    destination.searchParams.set("verify", "1");
    destination.searchParams.set("next", next);
  }
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");

  try {
    const client = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookies, headers) {
          for (const { name, value, options } of cookies) {
            response.cookies.set(name, value, { ...options, path: "/", sameSite: "lax",
              secure: request.nextUrl.protocol === "https:" });
          }
          for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
        },
      },
    });
    if (code) {
      const { data, error } = await client.auth.exchangeCodeForSession(code, {
        flowId: searchParams.get("sb_flow_id") ?? undefined,
      });
      if (!error && data.session) return response;
      console.warn("Auth callback exchange failed", error?.code ?? "missing_session");
      return failure("The link expired or this browser lost the sign-in request. Start again in the same browser and tab.");
    }
    const { data, error } = await client.auth.getUser();
    if (data.user && !error) return response;
    console.warn("Auth session verification failed", error?.code ?? "missing_user");
    return failure("We couldn't verify your session. Allow cookies for this site and sign in again.");
  } catch {
    return failure("We couldn't reach the sign-in service. Please try again.");
  }
}
