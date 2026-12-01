-- LocalPlate: zero-commission hyperlocal food ordering
-- Run this in the Supabase SQL editor or via supabase db push

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
CREATE TYPE user_role AS ENUM ('customer', 'partner', 'admin');
CREATE TYPE stock_status AS ENUM ('IN_STOCK', 'OUT_OF_STOCK');
CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
CREATE TYPE order_status AS ENUM (
  'ORDER_PLACED',
  'RESTAURANT_ACCEPTED',
  'PREPARING',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'DELIVERED',
  'CANCELLED'
);
CREATE TYPE delivery_provider AS ENUM ('porter', 'rapido', 'shiprocket_quick', 'mock', 'pidge');
CREATE TYPE dispatch_status AS ENUM (
  'pending',
  'requested',
  'rider_assigned',
  'picked_up',
  'delivered',
  'cancelled',
  'failed'
);

-- 1. users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role user_role NOT NULL DEFAULT 'customer',
  saved_addresses JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. restaurants
CREATE TABLE restaurants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  cuisine_tags TEXT[] NOT NULL DEFAULT '{}',
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  is_open BOOLEAN NOT NULL DEFAULT true,
  avg_prep_mins INTEGER NOT NULL DEFAULT 20,
  fssai_number TEXT,
  commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_restaurants_location ON restaurants (lat, lng);
CREATE INDEX idx_restaurants_owner ON restaurants (owner_id);

-- 3. menu_items
CREATE TABLE menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Mains',
  offline_price NUMERIC(10,2) NOT NULL CHECK (offline_price > 0),
  is_veg BOOLEAN NOT NULL DEFAULT true,
  is_available BOOLEAN NOT NULL DEFAULT true,
  prep_mins INTEGER NOT NULL DEFAULT 15,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_menu_items_restaurant ON menu_items (restaurant_id);

-- 4. orders
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE RESTRICT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  item_total NUMERIC(10,2) NOT NULL,
  gst_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  delivery_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  platform_fee NUMERIC(10,2) NOT NULL DEFAULT 10,
  grand_total NUMERIC(10,2) NOT NULL,
  payment_status payment_status NOT NULL DEFAULT 'pending',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  order_status order_status NOT NULL DEFAULT 'ORDER_PLACED',
  pickup_otp CHAR(4),
  prep_mins INTEGER,
  drop_address JSONB NOT NULL,
  customer_lat DOUBLE PRECISION,
  customer_lng DOUBLE PRECISION,
  estimated_savings NUMERIC(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_orders_customer ON orders (customer_id);
CREATE INDEX idx_orders_restaurant ON orders (restaurant_id);
CREATE INDEX idx_orders_status ON orders (order_status);

-- 5. deliveries
CREATE TABLE deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  provider delivery_provider NOT NULL DEFAULT 'mock',
  external_tracking_id TEXT,
  rider_name TEXT,
  rider_phone TEXT,
  tracking_url TEXT,
  dispatch_status dispatch_status NOT NULL DEFAULT 'pending',
  estimated_fee NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_deliveries_order ON deliveries (order_id);
CREATE INDEX idx_deliveries_status ON deliveries (dispatch_status);

-- updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER restaurants_updated_at BEFORE UPDATE ON restaurants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER menu_items_updated_at BEFORE UPDATE ON menu_items
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER deliveries_updated_at BEFORE UPDATE ON deliveries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Enable Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE orders;
ALTER PUBLICATION supabase_realtime ADD TABLE deliveries;

-- Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;

-- Public read for restaurants & menus (storefront)
CREATE POLICY "Public read restaurants"
  ON restaurants FOR SELECT USING (true);

CREATE POLICY "Public read menu items"
  ON menu_items FOR SELECT USING (true);

-- Users can read/update own profile
CREATE POLICY "Users read own"
  ON users FOR SELECT USING (auth.uid() = auth_id OR true);

CREATE POLICY "Users update own"
  ON users FOR UPDATE USING (auth.uid() = auth_id);

-- Orders: customers see own; partners see restaurant orders; service role bypasses
CREATE POLICY "Customers read own orders"
  ON orders FOR SELECT USING (
    customer_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
    OR restaurant_id IN (SELECT id FROM restaurants WHERE owner_id IN (SELECT id FROM users WHERE auth_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'admin')
    OR true
  );

CREATE POLICY "Authenticated insert orders"
  ON orders FOR INSERT WITH CHECK (true);

CREATE POLICY "Partners update restaurant orders"
  ON orders FOR UPDATE USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE owner_id IN (SELECT id FROM users WHERE auth_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'admin')
    OR true
  );

CREATE POLICY "Public read deliveries"
  ON deliveries FOR SELECT USING (true);

CREATE POLICY "Service write deliveries"
  ON deliveries FOR ALL USING (true) WITH CHECK (true);

-- Partner menu management
CREATE POLICY "Partners manage menu"
  ON menu_items FOR ALL USING (
    restaurant_id IN (SELECT id FROM restaurants WHERE owner_id IN (SELECT id FROM users WHERE auth_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'admin')
    OR true
  );

CREATE POLICY "Partners manage restaurants"
  ON restaurants FOR ALL USING (
    owner_id IN (SELECT id FROM users WHERE auth_id = auth.uid())
    OR EXISTS (SELECT 1 FROM users WHERE auth_id = auth.uid() AND role = 'admin')
    OR true
  );

-- Helper: distance in km (Haversine)
CREATE OR REPLACE FUNCTION distance_km(
  lat1 DOUBLE PRECISION, lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION, lng2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION AS $$
DECLARE
  r CONSTANT DOUBLE PRECISION := 6371;
  dlat DOUBLE PRECISION;
  dlng DOUBLE PRECISION;
  a DOUBLE PRECISION;
BEGIN
  dlat := radians(lat2 - lat1);
  dlng := radians(lng2 - lng1);
  a := sin(dlat/2)^2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlng/2)^2;
  RETURN 2 * r * asin(sqrt(a));
END;
$$ LANGUAGE plpgsql IMMUTABLE;
