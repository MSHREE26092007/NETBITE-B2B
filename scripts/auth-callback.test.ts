import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET } from "../shared/auth-callback";

test("OAuth redirect sets cookies and verifies them on the next request", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test";
  const user = { id: "example", email: "test@example.org", aud: "authenticated" };
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname === "/auth/v1/token") {
      return Response.json({ user, access_token: "test", refresh_token: "refresh",
        token_type: "bearer", expires_in: 3600, provider_token: "x".repeat(3600) });
    }
    assert.equal(url.pathname, "/auth/v1/user");
    return Response.json(user);
  });
  for (const app of ["customer", "vendor", "admin"]) {
    const origin = "https://netbite-" + app + ".vercel.app";
    const path = origin + "/auth/callback";
    const next = app === "vendor" ? "/onboarding" : "//example.org";
    const slot = app === "vendor" ? "flow-abcdefgh-" : "";
    const flow = slot ? "&sb_flow_id=abcdefgh" : "";
    const response = await GET(new NextRequest(path + "?code=stub&next=" + encodeURIComponent(next) + flow, {
      headers: { cookie: `sb-example-auth-token-${slot}code-verifier=%22testverifier%22` },
    }));
    assert.equal(response.status, 303);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    const cookies = response.cookies.getAll().filter(c => c.value);
    assert.ok(cookies.length >= 2);
    assert.ok(cookies.every(c => c.path === "/" && c.secure && c.sameSite === "lax"));
    const location = response.headers.get("location")!;
    assert.equal(new URL(location).origin, origin);
    assert.equal(new URL(location).searchParams.has("code"), false);
    const verified = await GET(new NextRequest(location, { headers: {
      cookie: cookies.map(c => c.name + "=" + c.value).join("; "),
    }}));
    assert.equal(verified.headers.get("location"), origin + (app === "vendor" ? "/onboarding" : "/"));
    assert.equal((await GET(new NextRequest(location))).status, 400);
    assert.equal((await GET(new NextRequest(path + "?error=access_denied"))).status, 400);
  }
});
