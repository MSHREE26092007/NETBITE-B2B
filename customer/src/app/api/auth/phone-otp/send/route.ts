/**
 * GET  /api/auth/phone-otp/send — returns safe boolean configuration status (never exposes keys).
 * POST /api/auth/phone-otp/send — generates a cryptographically random 6-digit OTP,
 * stores it in `phone_otps`, and sends SMS via Twilio or Fast2SMS.
 */
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { extractIndianTenDigits, normalizeIndianPhone } from "@/lib/phone";

const PROJECT_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const FAST2SMS_KEY = process.env.FAST2SMS_API_KEY ?? "";
const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID ?? "";
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN ?? "";
const TWILIO_FROM = process.env.TWILIO_PHONE_NUMBER ?? "";

const OTP_TTL_SECONDS = 600;
const COOLDOWN_SECONDS = 60;

function hasTwilioConfig(): boolean {
  return Boolean(TWILIO_SID && TWILIO_TOKEN && TWILIO_FROM);
}

function hasSmsProvider(): boolean {
  return hasTwilioConfig() || Boolean(FAST2SMS_KEY);
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

async function sendViaTwilio(phone: string, otp: string): Promise<{ ok: boolean; error?: string }> {
  if (!hasTwilioConfig()) return { ok: false, error: "Twilio not configured" };
  const body = new URLSearchParams({
    To: phone,
    From: TWILIO_FROM,
    Body: `Your NetBite verification code is ${otp}. Valid for 10 minutes.`,
  });
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    return { ok: false, error: err.message ?? "Twilio delivery failed" };
  }
  return { ok: true };
}

async function sendViaFast2SMS(phone: string, otp: string): Promise<{ ok: boolean; error?: string }> {
  if (!FAST2SMS_KEY) return { ok: false, error: "Fast2SMS not configured" };
  const bareTen = extractIndianTenDigits(phone);
  if (!bareTen) return { ok: false, error: "Fast2SMS supports 10-digit Indian numbers" };
  const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: {
      authorization: FAST2SMS_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      route: "q",
      message: `Your NetBite OTP is ${otp}. Valid 10 min. Do not share.`,
      language: "english",
      flash: 0,
      numbers: bareTen,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { return?: boolean; message?: string[] | string };
  if (data.return !== true) {
    const msg = Array.isArray(data.message) ? data.message.join(", ") : data.message;
    return { ok: false, error: msg ?? "Fast2SMS delivery failed" };
  }
  return { ok: true };
}

export async function GET() {
  return NextResponse.json({
    configured: Boolean(PROJECT_URL && SERVICE_KEY && hasSmsProvider()),
    hasServiceKey: Boolean(SERVICE_KEY),
    hasSmsProvider: hasSmsProvider(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const { phone } = (await req.json()) as { phone?: string };
    const normalized = normalizeIndianPhone(phone ?? "");
    if (!normalized) {
      return NextResponse.json(
        { sent: false, error: "Enter a valid Indian mobile number (e.g. 9840012345)." },
        { status: 400 }
      );
    }

    if (!PROJECT_URL || !SERVICE_KEY || !hasSmsProvider()) {
      return NextResponse.json(
        {
          sent: false,
          error:
            "SMS OTP gateway is not configured on the server yet. Sign in with Google or Email below.",
        },
        { status: 503 }
      );
    }

    const supabase = createClient(PROJECT_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });

    const { data: existing } = await supabase
      .from("phone_otps")
      .select("created_at")
      .eq("phone", normalized)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      const age = Math.floor(
        (Date.now() - new Date(existing.created_at as string).getTime()) / 1000
      );
      const remaining = Math.max(0, COOLDOWN_SECONDS - age);
      if (remaining > 0) {
        return NextResponse.json(
          { sent: false, cooldownSeconds: remaining, error: null },
          { status: 429 }
        );
      }
    }

    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();

    const { error: dbErr } = await supabase.from("phone_otps").upsert(
      { phone: normalized, otp_code: otp, expires_at: expiresAt, used: false },
      { onConflict: "phone" }
    );
    if (dbErr) {
      return NextResponse.json(
        { sent: false, error: "Database error storing OTP. Check phone_otps migration." },
        { status: 500 }
      );
    }

    let smsResult = await sendViaTwilio(normalized, otp);
    if (!smsResult.ok && FAST2SMS_KEY) {
      smsResult = await sendViaFast2SMS(normalized, otp);
    }

    if (!smsResult.ok) {
      return NextResponse.json(
        {
          sent: false,
          error: smsResult.error ?? "Could not send SMS. Please sign in with Email or Google.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ sent: true, cooldownSeconds: COOLDOWN_SECONDS });
  } catch (e) {
    console.error("[phone-otp/send]", e);
    return NextResponse.json({ sent: false, error: "Internal server error." }, { status: 500 });
  }
}
