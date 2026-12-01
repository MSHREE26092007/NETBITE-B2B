-- ============================================================================
-- Migration 003: support_tickets table for NetBite Voice Support & Callbacks
-- Run in Supabase SQL Editor or via `supabase db push`
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code          text NOT NULL UNIQUE CHECK (char_length(trim(ticket_code)) >= 6),
  order_id             text,
  customer_id          uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  customer_name        text NOT NULL CHECK (char_length(trim(customer_name)) >= 2),
  customer_phone       text NOT NULL CHECK (char_length(trim(customer_phone)) >= 8),
  category             text NOT NULL DEFAULT 'other'
    CHECK (category IN (
      'late_delivery',
      'missing_item',
      'wrong_item',
      'quality_issue',
      'payment_refund',
      'callback_request',
      'other'
    )),
  preferred_resolution text NOT NULL DEFAULT 'callback'
    CHECK (preferred_resolution IN ('refund', 'redelivery', 'callback', 'info')),
  priority             text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('normal', 'urgent')),
  language             text NOT NULL DEFAULT 'en',
  summary              text NOT NULL CHECK (char_length(trim(summary)) >= 4),
  transcript_excerpt   text,
  status               text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved')),
  admin_notes          text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created
  ON public.support_tickets (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_customer_id
  ON public.support_tickets (customer_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_phone
  ON public.support_tickets (customer_phone);
CREATE INDEX IF NOT EXISTS idx_support_tickets_order_id
  ON public.support_tickets (order_id)
  WHERE order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_support_ticket_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_support_ticket_updated_at();

-- Data API Role Privileges
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT ON public.support_tickets TO anon, authenticated;
GRANT UPDATE ON public.support_tickets TO authenticated;

-- Row-Level Security (RLS)
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can create open support tickets" ON public.support_tickets;
CREATE POLICY "Customers can create open support tickets"
  ON public.support_tickets
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'open'
    AND char_length(trim(ticket_code)) >= 6
    AND char_length(trim(customer_name)) >= 2
    AND char_length(trim(customer_phone)) >= 8
    AND char_length(trim(summary)) >= 4
    AND (customer_id IS NULL OR (select auth.uid()) = customer_id)
  );

-- Restrict direct browser SELECT to the authenticated ticket owner only
-- (prevents public scraping of guest phone numbers; server/admin uses service_role)
DROP POLICY IF EXISTS "Authenticated users read own support tickets" ON public.support_tickets;
CREATE POLICY "Authenticated users read own support tickets"
  ON public.support_tickets
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = customer_id);

ALTER TABLE public.support_tickets REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'support_tickets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.support_tickets;
  END IF;
END
$$;
