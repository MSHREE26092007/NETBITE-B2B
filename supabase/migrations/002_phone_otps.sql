-- ============================================================================
-- Migration 002: phone_otps table for custom SMS OTP auth
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/tmrpjkfleladonaeepav/sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.phone_otps (
  phone        text PRIMARY KEY,                -- E.164 format e.g. +919840012345
  otp_code     text NOT NULL,                   -- 6-digit code (stored as text)
  expires_at   timestamptz NOT NULL,            -- OTP validity window (10 min)
  used         boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Auto-cleanup expired OTPs (runs every 10 min via pg_cron if enabled, else manual)
-- Alternatively, the app upserts by phone, so old ones are overwritten automatically.

-- RLS: only the service-role key can read/write (never exposed to browser)
ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;

-- No public policies — only service role key (server-side API route) accesses this table
-- This ensures OTP codes are never readable from the browser even with anon key

COMMENT ON TABLE public.phone_otps IS
  'Stores short-lived SMS OTPs for phone-number-based sign-in. Accessed only by service role.';
