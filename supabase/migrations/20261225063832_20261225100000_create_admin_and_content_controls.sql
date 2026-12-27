/*
# Create secure SHREEJI admin controls and customer requests

1. Plain-English summary
This migration adds the business-control foundation for SHREEJI. Customer accounts receive a role value, but remain ordinary customers by default. Admin access is checked inside PostgreSQL so hiding a page in the browser is never the only protection.

2. New columns
- `profiles.role`: customer, owner, manager, or order_staff. New accounts default to customer.

3. New tables
- `admin_audit_logs`: records important admin actions with actor, action, entity, and metadata.
- `design_requests`: stores customer customisation requests for staff review without exposing the table for direct public writes.
- `newsletter_subscribers`: stores consented newsletter signups and WhatsApp opt-in choices.

4. New secure functions
- `has_admin_role`: checks the signed-in user's database role.
- Admin product, category, variant, order, coupon, and demo-unpublish functions validate the caller and write an audit record.
- `submit_design_request`: validates and stores a guest or signed-in design request.
- `subscribe_newsletter`: validates and stores a newsletter consent record.

5. Security
- Admin reads are limited to owner, manager, and order staff roles as appropriate.
- Customer order UPDATE access is removed from the browser; future cancellation must use a server-authorized action.
- Coupon writes are removed from the browser and can only occur through the admin function.
- Admin functions use the authenticated session identity, not a caller-supplied actor id.
- All security-definer functions pin their search path and have explicit execute grants.

6. Important notes
- No user is promoted automatically. The first owner role must be assigned to the intended account through the secured project administration workflow.
- Existing order snapshots and customer data are preserved. No records are deleted or recreated.
- Prices, stock, order state, and coupon values remain server-controlled.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'customer';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('customer', 'owner', 'manager', 'order_staff'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.design_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  size text NOT NULL,
  placement text NOT NULL DEFAULT 'front',
  message text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'approved', 'rejected', 'completed')),
  internal_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  whatsapp_opt_in boolean NOT NULL DEFAULT false,
  is_subscribed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created_at ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_design_requests_status ON public.design_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_subscribed ON public.newsletter_subscribers (is_subscribed);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.design_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_admin_role(p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = ANY (p_roles)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.has_admin_role(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_role(text[]) TO authenticated;

GRANT SELECT ON public.products, public.product_variants, public.categories TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.payments, public.shipment_events TO authenticated;
GRANT SELECT ON public.coupons TO authenticated;
GRANT SELECT ON public.admin_audit_logs, public.design_requests, public.newsletter_subscribers TO authenticated;

DROP POLICY IF EXISTS "Admins can view all catalogue products" ON public.products;
CREATE POLICY "Admins can view all catalogue products"
ON public.products FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Admins can view all catalogue variants" ON public.product_variants;
CREATE POLICY "Admins can view all catalogue variants"
ON public.product_variants FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Admins can view all categories" ON public.categories;
CREATE POLICY "Admins can view all categories"
ON public.categories FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Operations can view all orders" ON public.orders;
CREATE POLICY "Operations can view all orders"
ON public.orders FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Operations can view all order items" ON public.order_items;
CREATE POLICY "Operations can view all order items"
ON public.order_items FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Operations can view all payments" ON public.payments;
CREATE POLICY "Operations can view all payments"
ON public.payments FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Operations can view all shipment events" ON public.shipment_events;
CREATE POLICY "Operations can view all shipment events"
ON public.shipment_events FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Managers can view coupons" ON public.coupons;
CREATE POLICY "Managers can view coupons"
ON public.coupons FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Admins can view audit logs" ON public.admin_audit_logs;
CREATE POLICY "Admins can view audit logs"
ON public.admin_audit_logs FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Operations can view design requests" ON public.design_requests;
CREATE POLICY "Operations can view design requests"
ON public.design_requests FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Managers can view newsletter subscribers" ON public.newsletter_subscribers;
CREATE POLICY "Managers can view newsletter subscribers"
ON public.newsletter_subscribers FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager']));

REVOKE INSERT, UPDATE, DELETE ON public.coupons FROM authenticated;
REVOKE UPDATE ON public.orders FROM authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_product(
  p_product_id uuid,
  p_name text,
  p_price integer,
  p_mrp integer,
  p_is_published boolean,
  p_vrindavan_collection boolean
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_name IS NULL OR length(trim(p_name)) < 2 OR p_price < 0 OR p_mrp < p_price THEN
    RAISE EXCEPTION 'Invalid product values';
  END IF;

  UPDATE public.products
  SET name = trim(p_name),
      price = p_price,
      mrp = p_mrp,
      is_published = p_is_published,
      vrindavan_collection = p_vrindavan_collection
  WHERE id = p_product_id
  RETURNING * INTO v_product;

  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update', 'product', p_product_id,
    jsonb_build_object('price', p_price, 'mrp', p_mrp, 'is_published', p_is_published));
  RETURN v_product;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_variant_stock(p_variant_id uuid, p_stock integer)
RETURNS public.product_variants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_variant public.product_variants;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_stock < 0 OR p_stock > 100000 THEN
    RAISE EXCEPTION 'Invalid stock value';
  END IF;

  UPDATE public.product_variants
  SET stock = p_stock
  WHERE id = p_variant_id
  RETURNING * INTO v_variant;

  IF v_variant.id IS NULL THEN
    RAISE EXCEPTION 'Variant not found';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update_stock', 'product_variant', p_variant_id, jsonb_build_object('stock', p_stock));
  RETURN v_variant;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_category(
  p_category_id uuid,
  p_label text,
  p_theme_line text,
  p_cta_label text,
  p_sort_order integer
)
RETURNS public.categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.categories;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_label IS NULL OR length(trim(p_label)) < 2 OR p_sort_order < 0 THEN
    RAISE EXCEPTION 'Invalid category values';
  END IF;

  UPDATE public.categories
  SET label = trim(p_label), theme_line = COALESCE(p_theme_line, ''), cta_label = COALESCE(p_cta_label, 'View all'), sort_order = p_sort_order
  WHERE id = p_category_id
  RETURNING * INTO v_category;

  IF v_category.id IS NULL THEN
    RAISE EXCEPTION 'Category not found';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update', 'category', p_category_id, jsonb_build_object('label', p_label));
  RETURN v_category;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id uuid,
  p_status text,
  p_note text DEFAULT ''
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_status NOT IN ('new', 'payment_verification', 'confirmed', 'printing', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'return_requested', 'exchanged', 'refunded') THEN
    RAISE EXCEPTION 'Invalid order status';
  END IF;

  UPDATE public.orders
  SET status = p_status, updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (p_order_id, p_status, left(COALESCE(p_note, ''), 500));
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update_status', 'order', p_order_id, jsonb_build_object('status', p_status));
  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_coupon(
  p_coupon_id uuid,
  p_code text,
  p_kind text,
  p_value integer,
  p_min_order_value integer,
  p_is_active boolean
)
RETURNS public.coupons
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.coupons;
  v_code text := upper(trim(p_code));
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF v_code !~ '^[A-Z0-9_-]{3,32}$' OR p_kind NOT IN ('percent', 'flat') OR p_value <= 0 OR p_min_order_value < 0 OR (p_kind = 'percent' AND p_value > 100) THEN
    RAISE EXCEPTION 'Invalid coupon values';
  END IF;

  IF p_coupon_id IS NULL THEN
    INSERT INTO public.coupons (code, kind, value, min_order_value, is_active)
    VALUES (v_code, p_kind, p_value, p_min_order_value, p_is_active)
    RETURNING * INTO v_coupon;
  ELSE
    UPDATE public.coupons
    SET code = v_code, kind = p_kind, value = p_value, min_order_value = p_min_order_value, is_active = p_is_active
    WHERE id = p_coupon_id
    RETURNING * INTO v_coupon;
  END IF;

  IF v_coupon.id IS NULL THEN
    RAISE EXCEPTION 'Coupon not found';
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'upsert', 'coupon', v_coupon.id, jsonb_build_object('code', v_code, 'kind', p_kind, 'value', p_value));
  RETURN v_coupon;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_unpublish_demo_products()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.products SET is_published = false WHERE is_demo = true AND is_published = true;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, metadata)
  VALUES (auth.uid(), 'unpublish_demo_products', 'product_catalogue', jsonb_build_object('count', v_count));
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_design_request(
  p_product_id uuid,
  p_size text,
  p_placement text,
  p_message text,
  p_email text,
  p_phone text
)
RETURNS public.design_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.design_requests;
BEGIN
  IF p_size IS NULL OR length(trim(p_size)) = 0 OR length(COALESCE(p_message, '')) > 500 OR p_placement NOT IN ('front', 'back', 'front_and_back') THEN
    RAISE EXCEPTION 'Invalid design request';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id AND is_published = true) THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  INSERT INTO public.design_requests (user_id, product_id, size, placement, message, email, phone)
  VALUES (auth.uid(), p_product_id, trim(p_size), p_placement, trim(COALESCE(p_message, '')), lower(trim(COALESCE(p_email, ''))), trim(COALESCE(p_phone, '')))
  RETURNING * INTO v_request;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.subscribe_newsletter(p_email text, p_whatsapp_opt_in boolean DEFAULT false)
RETURNS public.newsletter_subscribers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subscriber public.newsletter_subscribers;
  v_email text := lower(trim(p_email));
BEGIN
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Invalid email';
  END IF;

  INSERT INTO public.newsletter_subscribers (email, whatsapp_opt_in, is_subscribed)
  VALUES (v_email, p_whatsapp_opt_in, true)
  ON CONFLICT (email) DO UPDATE SET whatsapp_opt_in = EXCLUDED.whatsapp_opt_in, is_subscribed = true, updated_at = now()
  RETURNING * INTO v_subscriber;
  RETURN v_subscriber;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_variant_stock(uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_category(uuid, text, text, text, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_order_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_upsert_coupon(uuid, text, text, integer, integer, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_unpublish_demo_products() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_design_request(uuid, text, text, text, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.subscribe_newsletter(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_variant_stock(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_category(uuid, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_coupon(uuid, text, text, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_unpublish_demo_products() TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_design_request(uuid, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.subscribe_newsletter(text, boolean) TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_audit_logs, public.design_requests, public.newsletter_subscribers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.product_variants, public.categories TO service_role;
