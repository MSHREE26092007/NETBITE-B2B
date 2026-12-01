-- Align the customer and vendor applications on the shared database schema,
-- remove public access to private order data, and make OTP consumption atomic.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$
BEGIN
  CREATE TYPE public.user_role AS ENUM ('customer', 'partner', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
DO $$
BEGIN
  CREATE TYPE public.payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
DO $$
BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'ORDER_PLACED', 'RESTAURANT_ACCEPTED', 'PREPARING',
    'RIDER_ASSIGNED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
DO $$
BEGIN
  CREATE TYPE public.delivery_provider AS ENUM (
    'porter', 'rapido', 'shiprocket_quick', 'mock', 'pidge', 'borzo'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
DO $$
BEGIN
  CREATE TYPE public.dispatch_status AS ENUM (
    'pending', 'requested', 'rider_assigned', 'picked_up',
    'delivered', 'cancelled', 'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  phone text,
  role public.user_role NOT NULL DEFAULT 'customer',
  saved_addresses jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'OMR',
  ADD COLUMN IF NOT EXISTS cuisine text NOT NULL DEFAULT 'Other',
  ADD COLUMN IF NOT EXISTS upi_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cuisine_tags text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lat double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS lng double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS avg_prep_mins integer NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS commission_rate numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.menu_items
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS prep_mins integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS customer_phone text,
  ADD COLUMN IF NOT EXISTS delivery_address text,
  ADD COLUMN IF NOT EXISTS food_total numeric(10,2),
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS item_total numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_amount numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_fee numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text,
  ADD COLUMN IF NOT EXISTS order_status text NOT NULL DEFAULT 'ORDER_PLACED',
  ADD COLUMN IF NOT EXISTS pickup_otp char(4),
  ADD COLUMN IF NOT EXISTS prep_mins integer,
  ADD COLUMN IF NOT EXISTS drop_address jsonb,
  ADD COLUMN IF NOT EXISTS customer_lat double precision,
  ADD COLUMN IF NOT EXISTS customer_lng double precision,
  ADD COLUMN IF NOT EXISTS estimated_savings numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.orders ALTER COLUMN platform_fee SET DEFAULT 15;
ALTER TABLE public.orders ALTER COLUMN order_status DROP DEFAULT;
ALTER TABLE public.orders
  ALTER COLUMN order_status TYPE text USING order_status::text;
ALTER TABLE public.orders ALTER COLUMN order_status SET DEFAULT 'ORDER_PLACED';

CREATE TABLE IF NOT EXISTS public.phone_otps (
  phone text PRIMARY KEY,
  otp_code text NOT NULL,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.phone_otps
  ADD COLUMN IF NOT EXISTS attempts smallint NOT NULL DEFAULT 0;
ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phone_otps FROM anon, authenticated;
GRANT ALL ON public.phone_otps TO service_role;
CREATE TABLE IF NOT EXISTS public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  provider public.delivery_provider NOT NULL DEFAULT 'mock',
  external_tracking_id text,
  rider_name text,
  rider_phone text,
  tracking_url text,
  dispatch_status public.dispatch_status NOT NULL DEFAULT 'pending',
  estimated_fee numeric(10,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  owner_fk record;
BEGIN
  FOR owner_fk IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.restaurants'::regclass
      AND contype = 'f'
      AND pg_get_constraintdef(oid) ILIKE '%(owner_id)%'
  LOOP
    EXECUTE format('ALTER TABLE public.restaurants DROP CONSTRAINT %I', owner_fk.conname);
  END LOOP;
END
$$;

DO $$
DECLARE
  status_check record;
BEGIN
  FOR status_check IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.orders'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', status_check.conname);
  END LOOP;
END
$$;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('new', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'delivery_provider') THEN
    ALTER TYPE public.delivery_provider ADD VALUE IF NOT EXISTS 'borzo';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.sync_order_status_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.food_total := COALESCE(NEW.food_total, NEW.item_total);
    NEW.item_total := COALESCE(NULLIF(NEW.item_total, 0), NEW.food_total, 0);
    IF NEW.status = 'new' AND NEW.order_status <> 'ORDER_PLACED' THEN
      NEW.status := CASE NEW.order_status
        WHEN 'RESTAURANT_ACCEPTED' THEN 'accepted'
        WHEN 'PREPARING' THEN 'preparing'
        WHEN 'RIDER_ASSIGNED' THEN 'ready'
        WHEN 'PICKED_UP' THEN 'picked_up'
        WHEN 'DELIVERED' THEN 'delivered'
        WHEN 'CANCELLED' THEN 'cancelled'
        ELSE 'new'
      END;
    ELSE
      NEW.order_status := CASE NEW.status
        WHEN 'accepted' THEN 'RESTAURANT_ACCEPTED'
        WHEN 'preparing' THEN 'PREPARING'
        WHEN 'ready' THEN 'RIDER_ASSIGNED'
        WHEN 'picked_up' THEN 'PICKED_UP'
        WHEN 'delivered' THEN 'DELIVERED'
        WHEN 'cancelled' THEN 'CANCELLED'
        ELSE 'ORDER_PLACED'
      END;
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.order_status := CASE NEW.status
      WHEN 'accepted' THEN 'RESTAURANT_ACCEPTED'
      WHEN 'preparing' THEN 'PREPARING'
      WHEN 'ready' THEN 'RIDER_ASSIGNED'
      WHEN 'picked_up' THEN 'PICKED_UP'
      WHEN 'delivered' THEN 'DELIVERED'
      WHEN 'cancelled' THEN 'CANCELLED'
      ELSE 'ORDER_PLACED'
    END;
  ELSIF NEW.order_status IS DISTINCT FROM OLD.order_status THEN
    NEW.status := CASE NEW.order_status
      WHEN 'RESTAURANT_ACCEPTED' THEN 'accepted'
      WHEN 'PREPARING' THEN 'preparing'
      WHEN 'RIDER_ASSIGNED' THEN 'ready'
      WHEN 'PICKED_UP' THEN 'picked_up'
      WHEN 'DELIVERED' THEN 'delivered'
      WHEN 'CANCELLED' THEN 'cancelled'
      ELSE 'new'
    END;
  END IF;

  NEW.food_total := COALESCE(NEW.food_total, NEW.item_total);
  NEW.item_total := COALESCE(NULLIF(NEW.item_total, 0), NEW.food_total, 0);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_sync_status_columns ON public.orders;
CREATE TRIGGER orders_sync_status_columns
  BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_order_status_columns();

CREATE OR REPLACE FUNCTION public.guard_order_payment_updates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
    AND COALESCE(auth.role(), '') <> 'service_role'
    AND (
      OLD.status <> 'delivered'
      OR COALESCE(OLD.payment_method, '') NOT IN ('cod', 'upi_delivery')
      OR OLD.payment_status <> 'pending'
      OR NEW.payment_status <> 'paid'
    )
  THEN
    RAISE EXCEPTION 'Only delivered pay-on-delivery orders can be reconciled by a partner';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_guard_payment_updates ON public.orders;
CREATE TRIGGER orders_guard_payment_updates
  BEFORE UPDATE OF payment_status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_payment_updates();

CREATE OR REPLACE FUNCTION public.consume_phone_otp(p_phone text, p_otp text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  otp_row public.phone_otps%ROWTYPE;
BEGIN
  SELECT * INTO otp_row
  FROM public.phone_otps
  WHERE phone = p_phone
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;
  IF otp_row.used THEN
    RETURN 'used';
  END IF;
  IF otp_row.expires_at <= now() THEN
    RETURN 'expired';
  END IF;
  IF otp_row.attempts >= 5 THEN
    RETURN 'locked';
  END IF;
  IF otp_row.otp_code <> p_otp THEN
    UPDATE public.phone_otps
    SET attempts = attempts + 1
    WHERE phone = p_phone;
    RETURN 'invalid';
  END IF;

  UPDATE public.phone_otps
  SET used = true
  WHERE phone = p_phone;
  RETURN 'valid';
END;
$$;

REVOKE ALL ON FUNCTION public.consume_phone_otp(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_phone_otp(text, text) TO service_role;

DROP POLICY IF EXISTS "Users read own" ON public.users;
DROP POLICY IF EXISTS "Users update own" ON public.users;
DROP POLICY IF EXISTS "Users read own profile" ON public.users;
DROP POLICY IF EXISTS "Users create own profile" ON public.users;
DROP POLICY IF EXISTS "Users update own profile" ON public.users;
DROP POLICY IF EXISTS "Public read restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Partners manage restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Public read menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Partners manage menu" ON public.menu_items;
DROP POLICY IF EXISTS "Customers read own orders" ON public.orders;
DROP POLICY IF EXISTS "Authenticated insert orders" ON public.orders;
DROP POLICY IF EXISTS "Partners update restaurant orders" ON public.orders;
DROP POLICY IF EXISTS "Customers and restaurant owners read orders" ON public.orders;
DROP POLICY IF EXISTS "Authenticated users create pending orders" ON public.orders;
DROP POLICY IF EXISTS "Restaurant owners update orders" ON public.orders;
DROP POLICY IF EXISTS "Public read deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Service write deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Order participants read deliveries" ON public.deliveries;
DROP POLICY IF EXISTS "Public can view open restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Owners can insert own restaurant" ON public.restaurants;
DROP POLICY IF EXISTS "Owners can update own restaurant" ON public.restaurants;
DROP POLICY IF EXISTS "Owners can delete own restaurant" ON public.restaurants;
DROP POLICY IF EXISTS "Public read open restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Owners manage restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Public can view available menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Owners can manage own menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Owners can insert own menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Owners can update own menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Owners can delete own menu items" ON public.menu_items;
DROP POLICY IF EXISTS "Public read available menu" ON public.menu_items;
DROP POLICY IF EXISTS "Owners manage own menu" ON public.menu_items;
DROP POLICY IF EXISTS "Customers can create orders with flat 15 fee" ON public.orders;
DROP POLICY IF EXISTS "Owners and tracking customers can read orders" ON public.orders;
DROP POLICY IF EXISTS "Owners can update restaurant order status" ON public.orders;

CREATE POLICY "Users read own profile"
  ON public.users FOR SELECT TO authenticated
  USING (auth_id = (select auth.uid()));
CREATE POLICY "Users create own profile"
  ON public.users FOR INSERT TO authenticated
  WITH CHECK (
    auth_id = (select auth.uid())
    AND role IN ('customer', 'partner')
  );
CREATE POLICY "Users update own profile"
  ON public.users FOR UPDATE TO authenticated
  USING (auth_id = (select auth.uid()))
  WITH CHECK (auth_id = (select auth.uid()) AND role <> 'admin');

CREATE POLICY "Public read open restaurants"
  ON public.restaurants FOR SELECT TO anon, authenticated
  USING (
    is_open
    OR owner_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = restaurants.owner_id AND u.auth_id = (select auth.uid())
    )
  );
CREATE POLICY "Owners manage restaurants"
  ON public.restaurants FOR ALL TO authenticated
  USING (
    owner_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = restaurants.owner_id AND u.auth_id = (select auth.uid())
    )
  )
  WITH CHECK (
    owner_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = restaurants.owner_id AND u.auth_id = (select auth.uid())
    )
  );

CREATE POLICY "Public read available menu"
  ON public.menu_items FOR SELECT TO anon, authenticated
  USING (
    is_available
    OR EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = menu_items.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
  );
CREATE POLICY "Owners manage own menu"
  ON public.menu_items FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = menu_items.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = menu_items.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
  );

CREATE POLICY "Customers and restaurant owners read orders"
  ON public.orders FOR SELECT TO authenticated
  USING (
    customer_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = orders.customer_id AND u.auth_id = (select auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = orders.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_id = (select auth.uid()) AND u.role = 'admin'
    )
  );
CREATE POLICY "Restaurant owners update orders"
  ON public.orders FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = orders.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_id = (select auth.uid()) AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.restaurants r
      WHERE r.id = orders.restaurant_id
        AND (
          r.owner_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
          )
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_id = (select auth.uid()) AND u.role = 'admin'
    )
  );

CREATE POLICY "Order participants read deliveries"
  ON public.deliveries FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = deliveries.order_id
        AND (
          o.customer_id = (select auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = o.customer_id AND u.auth_id = (select auth.uid())
          )
          OR EXISTS (
            SELECT 1 FROM public.restaurants r
            WHERE r.id = o.restaurant_id
              AND (
                r.owner_id = (select auth.uid())
                OR EXISTS (
                  SELECT 1 FROM public.users u
                  WHERE u.id = r.owner_id AND u.auth_id = (select auth.uid())
                )
              )
          )
        )
    )
  );

REVOKE ALL ON public.orders, public.deliveries FROM anon;
REVOKE INSERT, UPDATE ON public.orders FROM authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.restaurants, public.menu_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.restaurants TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.menu_items TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
GRANT SELECT ON public.orders TO authenticated;
GRANT UPDATE (status, order_status, prep_mins, updated_at, payment_status)
  ON public.orders TO authenticated;
GRANT SELECT ON public.deliveries TO authenticated;
GRANT ALL ON public.users, public.restaurants, public.menu_items,
  public.orders, public.deliveries TO service_role;
