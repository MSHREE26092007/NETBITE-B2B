import { NextRequest, NextResponse } from "next/server";
import { isSameOriginMutation } from "@/lib/order-access";
import { normalizeIndianPhone } from "@/lib/phone";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * Creates a confirmed Supabase customer account with Name, Email, Mobile, & Password
 * so customers can register and check out in one flow without stalling on email links.
 */
export async function POST(req: NextRequest) {
  try {
    if (!isSameOriginMutation(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }

    const body = (await req.json()) as {
      name?: unknown;
      email?: unknown;
      phone?: unknown;
      password?: unknown;
    };

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const phone =
      typeof body.phone === "string" ? normalizeIndianPhone(body.phone) : null;
    const password = typeof body.password === "string" ? body.password : "";

    if (name.length < 2 || name.length > 80) {
      return NextResponse.json(
        { error: "Enter your full name (at least 2 characters)." },
        { status: 400 }
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json(
        { error: "Enter a valid email address." },
        { status: 400 }
      );
    }
    if (!phone) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }
    if (password.length < 6 || password.length > 128) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const service = createServiceClient();
    const { data, error } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: name,
        phone,
      },
    });

    if (error) {
      const msg = error.message || "Could not create account.";
      if (/already been registered|already exists|duplicate/i.test(msg)) {
        return NextResponse.json(
          { error: "An account with this email already exists — switch to Sign In." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    return NextResponse.json({
      created: true,
      userId: data.user?.id,
      email,
      name,
      phone,
    });
  } catch (err) {
    console.error("[customer-signup] error:", err);
    return NextResponse.json(
      { error: "Could not create account right now. Try again." },
      { status: 500 }
    );
  }
}
