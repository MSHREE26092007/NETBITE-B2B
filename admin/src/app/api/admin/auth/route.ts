import { NextRequest, NextResponse } from "next/server";
import {
  clearAdminSessionCookieName,
  createAdminSessionCookieValue,
  getAdminAuthStatus,
  verifyPasscodeInput,
} from "@/lib/admin-auth";

export async function GET() {
  const status = await getAdminAuthStatus();
  return NextResponse.json(status);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { passcode?: string };
    if (!verifyPasscodeInput(body.passcode ?? "")) {
      return NextResponse.json(
        { authorized: false, error: "Invalid owner passcode." },
        { status: 401 }
      );
    }

    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" ||
      new URL(req.url).protocol === "https:";
    const cookie = createAdminSessionCookieValue();
    const res = NextResponse.json({ authorized: true });
    res.cookies.set(cookie.name, cookie.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: cookie.maxAge,
    });
    return res;
  } catch {
    return NextResponse.json(
      { authorized: false, error: "Invalid request." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authorized: false });
  res.cookies.delete(clearAdminSessionCookieName());
  return res;
}
