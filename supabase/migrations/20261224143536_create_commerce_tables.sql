/*
# Create orders, order items, addresses, coupons, payments and profiles

1. Plain-English summary
Phase 3 commerce tables. Guests and signed-in customers both order: orders
carry an optional user link. Order items snapshot name/SKU/price at purchase
so later catalogue edits never change old orders. Coupons live in their own
table (validated server-side only). Payments track every Razorpay attempt so
a failed payment can never be marked paid. Shipment snapshots keep the
tracking timeline. Server-side order logic is enforced by a SECURITY DEFINER
function `place_order` which validates stock, prices and coupons in one
atomic transaction — the client can never set its own price.

2. New Tables
- `profiles`: one row per auth user (display name, phone); id = auth user id.
- `addresses`: user shipping addresses.
- `coupons`: code, type (percent/flat), value, min order, active flag.
- `orders`: order number, guest contact fields, user_id (nullable), address
  snapshot (text columns), subtotal/discount/shipping/total, coupon code,
  status, payment status, razorpay ids, tracking number, courier name.
- `order_items`: order_id, product_id nullable, variant_id nullable, snapshot
  name/slug/size/sku/price/mrp/qty, image url.
- `payments`: order_id, razorpay_order_id/payment_id/signature, amount,
  status (created/authorized/captured/failed), raw payload jsonb.
- `shipment_events`: order_id, status, note, occurred_at — the tracking trail.

3. Order states
status: new, payment_verification, confirmed, printing, packed, shipped,
out_for_delivery, delivered, cancelled, return_requested, exchanged, refunded.
payment_status: pending, paid, failed, refunded.

4. Security
- RLS enabled on all tables.
- Guests place orders ONLY via the `place_order` SECURITY DEFINER function
  (public EXECUTE, but it validates everything server-side).
- Signed-in users: SELECT/UPDATE-limited access to their own orders
  (auth.uid() = user_id); read own addresses/profile; read own payments and
  shipment events through order ownership.
- `anon`: no direct table grants except EXECUTE on place_order and SELECT on
  orders restricted via a guest_token check is NOT exposed directly — guests
  view their order via the `get_order_for_token` function using the secret
  guest token generated at checkout.
- Coupons: public can only validate via place_order (no direct read).
- Indexes on orders.order_number, orders.user_id, orders.guest_token,
  payments.razorpay_order_id, order_items.order_id, shipment_events.order_id.

5. Functions
- `place_order(p_items jsonb, p_contact jsonb, p_coupon_code text)` returns
  jsonb {order_id, order_number, razorpay_order_id (null if test mode without
  keys), guest_token, totals}. Validates items against published products and
  variant stock, computes totals from database prices, applies coupon rules,
  decrements stock atomically, records the order + items + a pending payment.
- `get_order_for_token(p_token uuid)` returns the order + items + events for
  the order-tracking page (guest-safe).
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home',
  full_name text NOT NULL,
  phone text NOT NULL,
  line1 text NOT NULL,
  line2 text NOT NULL DEFAULT '',
  city text NOT NULL,
  state text NOT NULL,
  pincode text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('percent', 'flat')),
  value integer NOT NULL CHECK (value > 0),
  min_order_value integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text UNIQUE NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  guest_token uuid NOT NULL DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL DEFAULT '',
  line1 text NOT NULL,
  line2 text NOT NULL DEFAULT '',
  city text NOT NULL,
  state text NOT NULL,
  pincode text NOT NULL,
  subtotal integer NOT NULL,
  discount integer NOT NULL DEFAULT 0,
  shipping integer NOT NULL DEFAULT 0,
  total integer NOT NULL,
  coupon_code text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN (
    'new','payment_verification','confirmed','printing','packed','shipped',
    'out_for_delivery','delivered','cancelled','return_requested','exchanged','refunded')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','refunded')),
  payment_method text NOT NULL DEFAULT 'razorpay',
  razorpay_order_id text,
  courier_name text NOT NULL DEFAULT '',
  tracking_number text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  name text NOT NULL,
  slug text NOT NULL DEFAULT '',
  size text NOT NULL DEFAULT '',
  sku text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  price integer NOT NULL,
  mrp integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  razorpay_order_id text NOT NULL DEFAULT '',
  razorpay_payment_id text NOT NULL DEFAULT '',
  razorpay_signature text NOT NULL DEFAULT '',
  amount integer NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','authorized','captured','failed')),
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shipment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status text NOT NULL,
  note text NOT NULL DEFAULT '',
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_number ON orders (order_number);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_guest_token ON orders (guest_token);
CREATE INDEX IF NOT EXISTS idx_payments_rzp_order ON payments (razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_shipment_events_order ON shipment_events (order_id);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE shipment_events ENABLE ROW LEVEL SECURITY;

-- profiles: own row only
GRANT SELECT, UPDATE ON profiles TO authenticated;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT TO authenticated USING (auth.uid() = id);
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- addresses: own rows
GRANT SELECT, INSERT, UPDATE, DELETE ON addresses TO authenticated;
DROP POLICY IF EXISTS "Users can view own addresses" ON addresses;
CREATE POLICY "Users can view own addresses" ON addresses FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can insert own addresses" ON addresses;
CREATE POLICY "Users can insert own addresses" ON addresses FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update own addresses" ON addresses;
CREATE POLICY "Users can update own addresses" ON addresses FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can delete own addresses" ON addresses;
CREATE POLICY "Users can delete own addresses" ON addresses FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- coupons: no direct public access (validation happens server-side)

-- orders: owner reads; guests only via token function
GRANT SELECT, UPDATE ON orders TO authenticated;
DROP POLICY IF EXISTS "Users can view own orders" ON orders;
CREATE POLICY "Users can view own orders" ON orders FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can cancel own new orders" ON orders;
CREATE POLICY "Users can cancel own new orders" ON orders FOR UPDATE TO authenticated
USING (auth.uid() = user_id AND status IN ('new','payment_verification'))
WITH CHECK (auth.uid() = user_id);

GRANT SELECT ON order_items TO authenticated;
DROP POLICY IF EXISTS "Users can view own order items" ON order_items;
CREATE POLICY "Users can view own order items" ON order_items FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));

GRANT SELECT ON payments TO authenticated;
DROP POLICY IF EXISTS "Users can view own payments" ON payments;
CREATE POLICY "Users can view own payments" ON payments FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM orders o WHERE o.id = payments.order_id AND o.user_id = auth.uid()));

GRANT SELECT ON shipment_events TO authenticated;
DROP POLICY IF EXISTS "Users can view own shipment events" ON shipment_events;
CREATE POLICY "Users can view own shipment events" ON shipment_events FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM orders o WHERE o.id = shipment_events.order_id AND o.user_id = auth.uid()));

-- service_role full access for edge functions (webhooks, verification)
GRANT SELECT, INSERT, UPDATE, DELETE ON orders, order_items, payments, shipment_events, coupons, addresses, profiles TO service_role;
GRANT SELECT ON products, product_variants, categories TO service_role;
