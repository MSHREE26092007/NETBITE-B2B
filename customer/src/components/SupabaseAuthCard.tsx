"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  KeyRound,
  Lock,
  Mail,
  Smartphone,
  User,
} from "lucide-react";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  createSupabaseBrowserClient,
  getSupabaseAuthCapabilities,
  signInPartnerWithEmail,
  signInPartnerWithGoogle,
  signInPartnerWithPassword,
  signInWithPhoneOtp,
  signUpPartnerWithPassword,
  verifyPartnerEmailOtp,
  verifyPhoneOtp,
} from "@/lib/supabase";

interface CustomSmsStatus {
  configured: boolean;
  hasServiceKey: boolean;
  hasSmsProvider: boolean;
}

/** Calls custom server SMS OTP send route when Twilio/Fast2SMS keys are set. */
async function sendPhoneOtpViaApi(phone: string): Promise<{
  sent: boolean;
  cooldownSeconds?: number;
  error?: string;
}> {
  const res = await fetch("/api/auth/phone-otp/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  return res.json() as Promise<{ sent: boolean; cooldownSeconds?: number; error?: string }>;
}

/** Verifies SMS OTP via server API and completes Supabase browser session via token_hash. */
async function verifyPhoneOtpViaApi(phone: string, otp: string): Promise<{
  verified: boolean;
  error?: string;
}> {
  const res = await fetch("/api/auth/phone-otp/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, otp }),
  });
  const data = (await res.json()) as {
    verified: boolean;
    tokenHash?: string;
    error?: string;
  };
  if (!data.verified) {
    return { verified: false, error: data.error };
  }
  if (data.tokenHash) {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      return { verified: false, error: "Supabase client unavailable." };
    }
    const { error } = await supabase.auth.verifyOtp({
      token_hash: data.tokenHash,
      type: "email",
    });
    if (error) {
      return { verified: false, error: error.message };
    }
  }
  return { verified: true };
}

interface SupabaseAuthCardProps {
  redirectPath?: string;
  emailPlaceholder?: string;
  defaultTab?: AuthTab;
  defaultMode?: "signin" | "signup";
  onAuthenticated?: () => void;
}

type AuthTab = "magic" | "phone" | "password";

const COOLDOWN_KEY_PREFIX = "netbite_otp_cooldown_until_";

function getStoredCooldown(key: string): number {
  if (typeof window === "undefined" || !key.trim()) return 0;
  try {
    const raw = window.sessionStorage.getItem(`${COOLDOWN_KEY_PREFIX}${key.trim().toLowerCase()}`);
    if (!raw) return 0;
    const rem = Math.ceil((Number(raw) - Date.now()) / 1000);
    return rem > 0 ? rem : 0;
  } catch {
    return 0;
  }
}

function saveCooldown(key: string, seconds: number) {
  if (typeof window === "undefined" || !key.trim() || seconds <= 0) return;
  try {
    window.sessionStorage.setItem(
      `${COOLDOWN_KEY_PREFIX}${key.trim().toLowerCase()}`,
      String(Date.now() + seconds * 1000)
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Shared authentication card supporting Google OAuth (when enabled),
 * Email Magic Link / 6–8 digit OTP, Mobile SMS OTP (via Supabase Phone Auth
 * or Twilio/Fast2SMS server gateway), and Email + Password sign-in/up.
 */
export function SupabaseAuthCard({
  redirectPath = "/",
  emailPlaceholder = "you@gmail.com",
  defaultTab = "password",
  defaultMode = "signup",
  onAuthenticated,
}: SupabaseAuthCardProps) {
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [nativePhoneEnabled, setNativePhoneEnabled] = useState(false);
  const [customSmsStatus, setCustomSmsStatus] = useState<CustomSmsStatus | null>(null);

  const [authTab, setAuthTab] = useState<AuthTab>(defaultTab);
  const [passwordMode, setPasswordMode] = useState<"signin" | "signup">(defaultMode);

  const [fullName, setFullName] = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);

  const [smsSent, setSmsSent] = useState(false);
  const [phoneCooldown, setPhoneCooldown] = useState(0);

  const [linkSent, setLinkSent] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);

  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const phoneReady = nativePhoneEnabled || Boolean(customSmsStatus?.configured);

  useEffect(() => {
    let cancelled = false;
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const authError = url.searchParams.get("auth_error");
      const authErrorDesc = url.searchParams.get("auth_error_msg");
      if (authError) {
        const readableDesc = authErrorDesc
          ? authErrorDesc.replace(/\+/g, " ")
          : "";
        url.searchParams.delete("auth_error");
        url.searchParams.delete("auth_error_msg");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        queueMicrotask(() => {
          if (!cancelled) {
            setErrorMsg(
              readableDesc
                ? `Google sign-in failed (${readableDesc}). If your Gmail isn't a Google OAuth test user yet, create your instant NetBite account below.`
                : "Google sign-in redirect failed. Confirm /auth/callback is enabled in Supabase Auth Redirect URLs, or create/sign in with your account below."
            );
          }
        });
      }
    }
    void Promise.all([
      getSupabaseAuthCapabilities().catch(() => null),
      fetch("/api/auth/phone-otp/send", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<CustomSmsStatus>) : null))
        .catch(() => null),
    ]).then(([caps, sms]) => {
      if (cancelled) return;
      if (caps) {
        setGoogleEnabled(Boolean(caps.google));
        setNativePhoneEnabled(Boolean(caps.phone));
      }
      if (sms) setCustomSmsStatus(sms);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phoneCooldown <= 0) return;
    const t = window.setInterval(() => setPhoneCooldown((p) => (p <= 1 ? 0 : p - 1)), 1000);
    return () => window.clearInterval(t);
  }, [phoneCooldown]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = window.setInterval(() => setEmailCooldown((p) => (p <= 1 ? 0 : p - 1)), 1000);
    return () => window.clearInterval(t);
  }, [emailCooldown]);

  function clearMessages() {
    setErrorMsg(null);
    setInfoMsg(null);
  }

  async function handleGoogle() {
    clearMessages();
    setBusy(true);
    try {
      const res = await signInPartnerWithGoogle(redirectPath);
      if (res.error) setErrorMsg(res.error);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendSmsOtp(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setErrorMsg("Enter a valid 10-digit Indian mobile number (e.g. 98400 12345).");
      return;
    }

    const existing = getStoredCooldown(normalized);
    if (existing > 0) {
      setPhoneCooldown(existing);
      setSmsSent(true);
      clearMessages();
      setInfoMsg(
        `OTP recently sent to ${normalized}. Enter it below or wait ${existing}s to resend.`
      );
      return;
    }

    clearMessages();
    setBusy(true);
    try {
      const res = nativePhoneEnabled
        ? await signInWithPhoneOtp(normalized)
        : await sendPhoneOtpViaApi(normalized);
      if (res.cooldownSeconds) {
        saveCooldown(normalized, res.cooldownSeconds);
        setPhoneCooldown(res.cooldownSeconds);
      }
      if (res.sent) {
        setSmsSent(true);
        setInfoMsg(`6-digit SMS OTP sent to ${normalized}. Enter it below.`);
      } else if (res.cooldownSeconds) {
        setSmsSent(true);
        setInfoMsg(
          `OTP was recently sent to ${normalized}. Enter it below or wait ${res.cooldownSeconds}s.`
        );
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      setErrorMsg("Enter a valid mobile number.");
      return;
    }
    clearMessages();
    setBusy(true);
    try {
      const res = nativePhoneEnabled
        ? await verifyPhoneOtp(normalized, otpCode)
        : await verifyPhoneOtpViaApi(normalized, otpCode);
      if (!res.verified) {
        setErrorMsg(res.error ?? "Invalid or expired OTP. Please try again.");
      } else {
        onAuthenticated?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMagicLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    const clean = email.trim();
    if (!clean || busy) return;

    const existing = getStoredCooldown(clean);
    if (existing > 0) {
      setEmailCooldown(existing);
      setLinkSent(true);
      clearMessages();
      setInfoMsg(
        `Email recently sent to ${clean}. Check inbox/spam or wait ${existing}s, or enter your verification code below.`
      );
      return;
    }

    clearMessages();
    setBusy(true);
    try {
      const res = await signInPartnerWithEmail(clean, redirectPath);
      if (res.cooldownSeconds) {
        saveCooldown(clean, res.cooldownSeconds);
        setEmailCooldown(res.cooldownSeconds);
      }
      if (res.sent) {
        setLinkSent(true);
        setInfoMsg(
          `Sign-in email sent to ${clean}. Open your inbox & click the link (or enter the OTP code below if shown).`
        );
      } else if (res.cooldownSeconds) {
        setLinkSent(true);
        setInfoMsg(
          `An email was already sent to ${clean}. Check inbox/spam or wait ${res.cooldownSeconds}s to resend.`
        );
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailOtpVerify(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    clearMessages();
    setBusy(true);
    try {
      const res = await verifyPartnerEmailOtp(email, otpCode);
      if (!res.verified) {
        setErrorMsg(res.error ?? "Invalid or expired code.");
      } else {
        onAuthenticated?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    clearMessages();
    setBusy(true);
    try {
      if (passwordMode === "signin") {
        const res = await signInPartnerWithPassword(email, password);
        if (!res.signedIn) {
          setErrorMsg(res.error ?? "Incorrect email or password.");
        } else {
          onAuthenticated?.();
        }
      } else {
        const cleanName = fullName.trim();
        const normalizedPhone = normalizeIndianPhone(signupPhone);
        if (cleanName.length < 2) {
          setErrorMsg("Enter your full name (at least 2 characters).");
          return;
        }
        if (!normalizedPhone) {
          setErrorMsg("Enter a valid 10-digit Indian mobile number.");
          return;
        }
        if (password.length < 6) {
          setErrorMsg("Choose a password with at least 6 characters.");
          return;
        }
        const signupRes = await fetch("/api/auth/customer-signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: cleanName,
            email: email.trim(),
            phone: normalizedPhone,
            password,
          }),
        });
        const signupData = (await signupRes.json()) as {
          created?: boolean;
          error?: string;
        };
        if (signupRes.ok && signupData.created) {
          const signInRes = await signInPartnerWithPassword(email, password);
          if (signInRes.signedIn) {
            onAuthenticated?.();
            return;
          }
          setInfoMsg("Account created! Click Sign In below.");
          setPasswordMode("signin");
          return;
        }
        if (signupRes.status === 409) {
          setErrorMsg(signupData.error ?? "Account already exists — switch to Sign In.");
          setPasswordMode("signin");
          return;
        }
        // Fallback to standard client signup if service-role route isn't active locally
        const res = await signUpPartnerWithPassword(email, password, redirectPath);
        if (res.cooldownSeconds) {
          saveCooldown(email, res.cooldownSeconds);
          setEmailCooldown(res.cooldownSeconds);
        }
        if (res.signedIn) {
          onAuthenticated?.();
        } else if (res.needsConfirmation) {
          setInfoMsg(
            `Account created for ${email.trim()}. Click the confirmation link in your email once, then sign in with your password.`
          );
          setPasswordMode("signin");
        } else if (res.cooldownSeconds) {
          setInfoMsg(
            `Confirmation email recently sent to ${email.trim()}. Check inbox/spam or wait ${res.cooldownSeconds}s.`
          );
        } else {
          setErrorMsg(res.error ?? signupData.error ?? "Could not create account.");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const cleanOtpLen = otpCode.replace(/\s+/g, "").length;

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-rose-400 bg-rose-950/90 p-3 text-xs font-medium text-rose-100"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl border border-[#B8FF3B]/45 bg-[#B8FF3B]/10 p-3 text-xs font-medium text-[#B8FF3B]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="text-white/95">{infoMsg}</span>
        </div>
      )}

      {googleEnabled && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#B8FF3B] py-3 text-sm font-bold text-[#0D0D0D] shadow-[0_0_24px_rgba(184,255,59,0.28)] transition hover:brightness-105 disabled:opacity-60"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
            </svg>
            Continue with Google
          </button>
          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-[#262626]" />
            <span className="mx-3 font-mono text-[10px] uppercase text-[#A1A1AA]">Or</span>
            <div className="flex-grow border-t border-[#262626]" />
          </div>
        </>
      )}

      {/* 3-tab selector: Email Magic Link / Mobile OTP / Password */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-1">
        {(
          [
            { id: "magic", icon: <Mail className="h-3.5 w-3.5" />, label: "Email" },
            { id: "phone", icon: <Smartphone className="h-3.5 w-3.5" />, label: "Mobile OTP" },
            { id: "password", icon: <Lock className="h-3.5 w-3.5" />, label: "Password" },
          ] as const
        ).map(({ id, icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setAuthTab(id);
              clearMessages();
              setOtpCode("");
            }}
            className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition ${
              authTab === id
                ? "bg-[#B8FF3B] text-[#0D0D0D]"
                : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            {icon}
            <span className="hidden min-[320px]:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* Tab: Email Magic Link / OTP */}
      {authTab === "magic" && (
        <div className="space-y-3">
          <form onSubmit={handleMagicLinkSubmit} className="space-y-2.5">
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  const next = e.target.value;
                  setEmail(next);
                  setEmailCooldown(getStoredCooldown(next.trim()));
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={emailPlaceholder}
                className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
              />
            </div>

            <button
              type="submit"
              disabled={busy || emailCooldown > 0}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] py-3 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {emailCooldown > 0 ? (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  Resend in {emailCooldown}s
                </>
              ) : busy ? (
                "Sending Link…"
              ) : linkSent ? (
                "Resend Sign-In Email"
              ) : (
                "Send Magic Link / Email OTP"
              )}
            </button>
          </form>

          {(linkSent || emailCooldown > 0) && (
            <form
              onSubmit={handleEmailOtpVerify}
              className="space-y-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3"
            >
              <label className="block font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                Have a 6–8 digit code in your email? (Otherwise click the link)
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#B8FF3B]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="12345678"
                    className="w-full rounded-xl border border-[#262626] bg-[#161616] py-2 pl-9 pr-3 font-mono text-xs text-white outline-none focus:border-[#B8FF3B]"
                    autoComplete="one-time-code"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || cleanOtpLen < 6}
                  className="rounded-xl border border-[#B8FF3B]/50 bg-[#B8FF3B]/15 px-3.5 py-2 text-xs font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/25 disabled:opacity-60"
                >
                  Verify
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab: Mobile OTP */}
      {authTab === "phone" && (
        <div className="space-y-3">
          {!phoneReady && (
            <div className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>
                SMS OTP delivery is not activated yet (awaiting SMS carrier credentials).
                Sign in immediately using Google, Email Magic Link, or Password.
              </span>
            </div>
          )}

          <form onSubmit={handleSendSmsOtp} className="space-y-2.5">
            <div className="relative">
              <Smartphone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
              <span className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2 font-mono text-xs text-[#B8FF3B]">
                +91
              </span>
              <input
                type="tel"
                required
                inputMode="numeric"
                maxLength={15}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  const norm = normalizeIndianPhone(e.target.value);
                  setPhoneCooldown(norm ? getStoredCooldown(norm) : 0);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="98400 12345"
                className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-[4.25rem] pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
              />
            </div>

            <button
              type="submit"
              disabled={busy || phoneCooldown > 0 || !phoneReady}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#B8FF3B] py-3 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {phoneCooldown > 0 ? (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  Resend OTP in {phoneCooldown}s
                </>
              ) : !phoneReady ? (
                "Configure SMS Provider to Send OTP"
              ) : busy ? (
                "Sending OTP…"
              ) : smsSent ? (
                "Resend SMS OTP"
              ) : (
                "Send SMS OTP"
              )}
            </button>
          </form>

          {(smsSent || phoneCooldown > 0) && (
            <form
              onSubmit={handleVerifyPhoneOtp}
              className="space-y-2 rounded-2xl border border-[#262626] bg-[#0D0D0D] p-3"
            >
              <label className="block font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                Enter the 6-digit SMS code
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#B8FF3B]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full rounded-xl border border-[#262626] bg-[#161616] py-2 pl-9 pr-3 font-mono text-xs text-white outline-none focus:border-[#B8FF3B]"
                    autoComplete="one-time-code"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || cleanOtpLen < 6}
                  className="rounded-xl border border-[#B8FF3B]/50 bg-[#B8FF3B]/15 px-3.5 py-2 text-xs font-bold text-[#B8FF3B] hover:bg-[#B8FF3B]/25 disabled:opacity-60"
                >
                  Verify
                </button>
              </div>
              <p className="font-mono text-[10px] text-[#A1A1AA]">
                Didn&apos;t receive it? Check your number or use Email / Google sign-in.
              </p>
            </form>
          )}
        </div>
      )}

      {/* Tab: Password */}
      {authTab === "password" && (
        <form onSubmit={handlePasswordSubmit} className="space-y-2.5">
          {passwordMode === "signup" && (
            <>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Full name (e.g. Aarav Kumar)"
                  autoComplete="name"
                  className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                />
              </div>
              <div className="relative">
                <Smartphone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                <input
                  type="tel"
                  required
                  inputMode="tel"
                  value={signupPhone}
                  onChange={(e) => {
                    setSignupPhone(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Mobile number (e.g. 98400 12345)"
                  autoComplete="tel"
                  className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
                />
              </div>
            </>
          )}
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={emailPlaceholder}
              autoComplete="email"
              className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
            />
          </div>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Password (min. 6 chars)"
              autoComplete={passwordMode === "signup" ? "new-password" : "current-password"}
              className="w-full rounded-2xl border border-[#262626] bg-[#0D0D0D] py-3 pl-10 pr-3 text-xs text-white placeholder:text-[#A1A1AA]/60 outline-none focus:border-[#B8FF3B]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-2xl bg-[#B8FF3B] py-3 text-xs font-bold text-[#0D0D0D] shadow-[0_0_20px_rgba(184,255,59,0.22)] transition hover:brightness-105 disabled:opacity-60"
          >
            {busy
              ? "Please wait…"
              : passwordMode === "signin"
                ? "Sign In Instantly"
                : "Create Account & Continue"}
          </button>
          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setPasswordMode((m) => (m === "signin" ? "signup" : "signin"));
                clearMessages();
              }}
              className="font-mono text-[11px] text-[#A1A1AA] underline underline-offset-2 hover:text-[#B8FF3B]"
            >
              {passwordMode === "signin"
                ? "First time? Create a password account"
                : "Already have an account? Sign in"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
