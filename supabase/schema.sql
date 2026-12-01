-- ============================================================================
-- NetBite Chennai — Zero-Commission, Zero-Markup Food Delivery Schema
-- Tables: restaurants, menu_items, orders + Row-Level Security + Realtime
-- Run this migration in the Supabase SQL Editor or via `supabase db push`
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. restaurants
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  area text NOT NULL CHECK (area IN ('Vandalur', 'Kelambakkam', 'OMR', 'Velachery')),
  cuisine text NOT NULL CHECK (char_length(trim(cuisine)) >= 2),
  fssai_number text,
  upi_id text NOT NULL CHECK (upi_id ~* '^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$'),
  phone text NOT NULL CHECK (char_length(trim(phone)) >= 8),
  is_verified boolean NOT NULL DEFAULT false,
  is_open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_restaurants_owner_id ON public.restaurants (owner_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_area_open ON public.restaurants (area, is_open);

-- ----------------------------------------------------------------------------
-- 2. menu_items
-- Exact offline counter pricing enforced (offline_price > 0)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) >= 1),
  category text NOT NULL DEFAULT 'Mains',
  offline_price numeric(10, 2) NOT NULL CHECK (offline_price > 0),
  is_veg boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant_id ON public.menu_items (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_menu_items_available ON public.menu_items (restaurant_id, is_available);

-- ----------------------------------------------------------------------------
-- 3. orders
-- Enforces flat ₹15 platform_fee and full status lifecycle
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  customer_name text NOT NULL CHECK (char_length(trim(customer_name)) >= 2),
  customer_phone text NOT NULL CHECK (char_length(trim(customer_phone)) >= 8),
  delivery_address text NOT NULL CHECK (char_length(trim(delivery_address)) >= 5),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  food_total numeric(10, 2) NOT NULL CHECK (food_total > 0),
  platform_fee numeric(10, 2) NOT NULL DEFAULT 15 CHECK (platform_fee = 15),
  grand_total numeric(10, 2) NOT NULL CHECK (grand_total >= food_total + 15),
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_restaurant_created ON public.orders (restaurant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);

-- ============================================================================
-- Data API Role Privileges
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.restaurants TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.restaurants TO authenticated;

GRANT SELECT ON public.menu_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.menu_items TO authenticated;

GRANT SELECT, INSERT ON public.orders TO anon, authenticated;
GRANT UPDATE ON public.orders TO authenticated;

-- ============================================================================
-- Row-Level Security (RLS) Policies
-- ============================================================================
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- ── restaurants RLS ──────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Public can view open restaurants" ON public.restaurants;
CREATE POLICY "Public can view open restaurants"
  ON public.restaurants
  FOR SELECT
  TO anon, authenticated
  USING (is_open = true OR (select auth.uid()) = owner_id);

DROP POLICY IF EXISTS "Owners can insert own restaurant" ON public.restaurants;
CREATE POLICY "Owners can insert own restaurant"
  ON public.restaurants
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS "Owners can update own restaurant" ON public.restaurants;
CREATE POLICY "Owners can update own restaurant"
  ON public.restaurants
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = owner_id)
  WITH CHECK ((select auth.uid()) = owner_id);

DROP POLICY IF EXISTS "Owners can delete own restaurant" ON public.restaurants;
CREATE POLICY "Owners can delete own restaurant"
  ON public.restaurants
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = owner_id);

-- ── menu_items RLS ───────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Public can view available menu items" ON public.menu_items;
CREATE POLICY "Public can view available menu items"
  ON public.menu_items
  FOR SELECT
  TO anon, authenticated
  USING (
    is_available = true
    OR restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Owners can manage own menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Owners can insert own menu items" ON public.menu_items;
CREATE POLICY "Owners can insert own menu items"
  ON public.menu_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Owners can update own menu items" ON public.menu_items;
CREATE POLICY "Owners can update own menu items"
  ON public.menu_items
  FOR UPDATE
  TO authenticated
  USING (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  )
  WITH CHECK (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Owners can delete own menu items" ON public.menu_items;
CREATE POLICY "Owners can delete own menu items"
  ON public.menu_items
  FOR DELETE
  TO authenticated
  USING (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  );

-- ── orders RLS ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Customers can create orders with flat 15 fee" ON public.orders;
CREATE POLICY "Customers can create orders with flat 15 fee"
  ON public.orders
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    platform_fee = 15
    AND status = 'new'
    AND food_total > 0
    AND grand_total >= food_total + 15
  );

DROP POLICY IF EXISTS "Owners and tracking customers can read orders" ON public.orders;
CREATE POLICY "Owners and tracking customers can read orders"
  ON public.orders
  FOR SELECT
  TO anon, authenticated
  USING (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
    OR ((select auth.uid()) IS NOT NULL AND (select auth.uid()) = customer_id)
    OR customer_id IS NULL
  );

DROP POLICY IF EXISTS "Owners can update restaurant order status" ON public.orders;
CREATE POLICY "Owners can update restaurant order status"
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  )
  WITH CHECK (
    restaurant_id IN (
      SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())
    )
  );

-- ============================================================================
-- Enable Supabase Realtime on `orders`
-- ============================================================================
ALTER TABLE public.orders REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 4. support_tickets (Voice Agent complaints, refunds & callback requests)
-- ----------------------------------------------------------------------------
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

GRANT SELECT, INSERT ON public.support_tickets TO anon, authenticated;
GRANT UPDATE ON public.support_tickets TO authenticated;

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
