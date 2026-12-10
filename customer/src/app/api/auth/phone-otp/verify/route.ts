/**
 * POST /api/auth/phone-otp/verify
 * Verifies the 6-digit SMS OTP for a phone number, marks it used,
 * ensures the user exists in Supabase Auth with a synthetic shadow email
 * mapped strictly to their phone number, and returns a one-time `tokenHash`
 * so the browser can call `supabase.auth.verifyOtp({ token_hash, type: "email" })`.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { normalizeIndianPhone } from "@/lib/phone";

const PROJECT_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export async function POST(req: NextRequest) {
  try {
    const { phone, otp } = (await req.json()) as { phone?: string; otp?: string };
    const normalized = normalizeIndianPhone(phone ?? "");
    const cleanOtp = (otp ?? "").replace(/\s+/g, "");

    if (!normalized) {
      return NextResponse.json({ verified: false, error: "Invalid phone number." }, { status: 400 });
    }
    if (!/^\d{6}$/.test(cleanOtp)) {
      return NextResponse.json(
        { verified: false, error: "Enter the 6-digit code sent to your mobile." },
        { status: 400 }
      );
    }
    if (!PROJECT_URL || !SERVICE_KEY) {
      return NextResponse.json(
        { verified: false, error: "SMS OTP server is not configured. Use Email or Google sign-in." },
        { status: 503 }
      );
    }

    const supabase = createClient(PROJECT_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    let verification: string | null = null;
    const { data: rpcResult, error: verificationError } = await supabase.rpc(
      "consume_phone_otp",
      { p_phone: normalized, p_otp: cleanOtp }
    );
    if (!verificationError) {
      verification = typeof rpcResult === "string" ? rpcResult : null;
    } else if (verificationError.code === "PGRST202") {
      // Base migration 002 exists without migration 004's consume_phone_otp RPC.
      const { data: row, error: rowErr } = await supabase
        .from("phone_otps")
        .select("phone, otp_code, expires_at, used")
        .eq("phone", normalized)
        .maybeSingle();
      if (rowErr) {
        console.error("[phone-otp/verify] fallback lookup failed:", rowErr);
        return NextResponse.json(
          { verified: false, error: "Phone verification is temporarily unavailable." },
          { status: 503 }
        );
      }
      if (!row) {
        verification = "missing";
      } else if (row.used) {
        verification = "used";
      } else if (new Date(row.expires_at as string).getTime() <= Date.now()) {
        verification = "expired";
      } else if (row.otp_code !== cleanOtp) {
        verification = "invalid";
      } else {
        const { data: consumed, error: consumeErr } = await supabase
          .from("phone_otps")
          .update({ used: true })
          .eq("phone", normalized)
          .eq("used", false)
          .eq("otp_code", cleanOtp)
          .gt("expires_at", new Date().toISOString())
          .select("phone")
          .maybeSingle();
        if (consumeErr) {
          console.error("[phone-otp/verify] fallback consume failed:", consumeErr);
          return NextResponse.json(
            { verified: false, error: "Phone verification is temporarily unavailable." },
            { status: 503 }
          );
        }
        verification = consumed ? "valid" : "used";
      }
    } else {
      console.error("[phone-otp/verify] OTP verification migration missing or failed:", verificationError);
      return NextResponse.json(
        { verified: false, error: "Phone verification is temporarily unavailable." },
        { status: 503 }
      );
    }
    if (verification !== "valid") {
      const message =
        verification === "expired"
          ? "OTP expired. Please request a new code."
          : verification === "used"
            ? "This OTP has already been used. Request a new code."
            : verification === "locked"
              ? "Too many incorrect attempts. Request a new code."
              : verification === "invalid"
                ? "Incorrect code. Check your SMS and try again."
                : "No OTP found for this number. Please request a new code.";
      return NextResponse.json({ verified: false, error: message }, { status: 400 });
    }

    const shadowEmail = `${normalized.replace("+", "")}@phone.netbite.in`;

    // Find user across pages by phone OR shadowEmail
    let userId: string | null = null;
    for (let page = 1; page <= 10; page++) {
      const { data: pageData } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
      const users = pageData?.users ?? [];
      const match = users.find(
        (u) =>
          u.phone === normalized ||
          u.email === shadowEmail ||
          u.user_metadata?.phone === normalized
      );
      if (match) {
        userId = match.id;
        if (match.email !== shadowEmail || !match.phone) {
          await supabase.auth.admin.updateUserById(match.id, {
            email: shadowEmail,
            email_confirm: true,
            phone: normalized,
            phone_confirm: true,
          });
        }
        break;
      }
      if (users.length < 100) break;
    }

    if (!userId) {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: shadowEmail,
        email_confirm: true,
        phone: normalized,
        phone_confirm: true,
        user_metadata: { phone: normalized, auth_method: "phone_otp" },
      });
      if (createErr || !created.user) {
        return NextResponse.json(
          { verified: false, error: "Could not create phone user session." },
          { status: 500 }
        );
      }
      userId = created.user.id;
    }

    const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
      type: "magiclink",
      email: shadowEmail,
      options: { redirectTo: `${req.nextUrl.origin}/auth/callback` },
    });

    if (linkErr || !linkData?.properties?.hashed_token) {
      return NextResponse.json(
        { verified: false, error: "Could not create login session for verified phone." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      verified: true,
      userId,
      tokenHash: linkData.properties.hashed_token,
    });
  } catch (e) {
    console.error("[phone-otp/verify]", e);
    return NextResponse.json({ verified: false, error: "Internal server error." }, { status: 500 });
  }
}
