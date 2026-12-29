-- Stage 4: Admin Simplicity, Staff Roles & Module Enforcement, Unified POS Counter

-- ---------------------------------------------------------------------------
-- 1. Staff Roles (Super Admin, Admin, Staff) & Assigned Modules on Server
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('customer', 'owner', 'super_admin', 'manager', 'admin', 'order_staff', 'staff'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS assigned_modules text[] NOT NULL DEFAULT ARRAY['orders', 'payments', 'pos', 'reviews', 'requests']::text[];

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
      AND (
        role = ANY (p_roles)
        OR (role IN ('owner', 'super_admin') AND (ARRAY['owner', 'super_admin'] && p_roles))
        OR (role IN ('manager', 'admin') AND (ARRAY['manager', 'admin'] && p_roles))
        OR (role IN ('order_staff', 'staff') AND (ARRAY['order_staff', 'staff'] && p_roles))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_module_access(p_module text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_mods text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  SELECT role, assigned_modules INTO v_role, v_mods
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_role IN ('owner', 'super_admin', 'manager', 'admin') THEN
    RETURN true;
  END IF;
  IF v_role IN ('order_staff', 'staff') THEN
    RETURN COALESCE(p_module = ANY(COALESCE(v_mods, ARRAY['orders']::text[])), false);
  END IF;
  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_my_access()
RETURNS TABLE (role text, assigned_modules text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.role, COALESCE(p.assigned_modules, ARRAY[]::text[])
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.has_module_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_module_access(text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_get_my_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_my_access() TO authenticated;

DROP FUNCTION IF EXISTS public.admin_list_staff();
CREATE OR REPLACE FUNCTION public.admin_list_staff()
RETURNS TABLE (user_id uuid, email text, role text, assigned_modules text[], created_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    p.id,
    u.email::text,
    p.role,
    COALESCE(p.assigned_modules, ARRAY[]::text[]),
    p.created_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE public.has_admin_role(ARRAY['super_admin', 'admin'])
    AND p.role IN ('owner', 'super_admin', 'manager', 'admin', 'order_staff', 'staff')
  ORDER BY
    CASE
      WHEN p.role IN ('owner', 'super_admin') THEN 0
      WHEN p.role IN ('manager', 'admin') THEN 1
      ELSE 2
    END,
    p.created_at;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_staff() TO authenticated;

DROP FUNCTION IF EXISTS public.admin_set_staff_role(uuid, text);
CREATE OR REPLACE FUNCTION public.admin_set_staff_role(
  p_user_id uuid,
  p_role text,
  p_assigned_modules text[] DEFAULT ARRAY['orders', 'payments']::text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_target_prev text;
  v_norm_role text;
  v_allowed_mods text[] := ARRAY[
    'overview', 'orders', 'payments', 'pos',
    'catalogue', 'categories', 'collections', 'coupons', 'campaigns',
    'reviews', 'requests', 'homepage', 'verses', 'media', 'notifications', 'settings'
  ];
  v_clean_mods text[];
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin']) THEN
    RAISE EXCEPTION 'Not authorized to manage staff';
  END IF;

  SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_actor;
  v_norm_role := CASE lower(btrim(COALESCE(p_role, '')))
    WHEN 'owner' THEN 'super_admin'
    WHEN 'super_admin' THEN 'super_admin'
    WHEN 'manager' THEN 'admin'
    WHEN 'admin' THEN 'admin'
    WHEN 'order_staff' THEN 'staff'
    WHEN 'staff' THEN 'staff'
    WHEN 'customer' THEN 'customer'
    ELSE NULL
  END;

  IF v_norm_role IS NULL THEN
    RAISE EXCEPTION 'Invalid role (%)', p_role;
  END IF;
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'Cannot change your own role';
  END IF;

  SELECT role INTO v_target_prev FROM public.profiles WHERE id = p_user_id;
  IF v_target_prev IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  -- Admin cannot promote to Super Admin or modify/revoke an existing Super Admin
  IF v_actor_role NOT IN ('owner', 'super_admin') THEN
    IF v_target_prev IN ('owner', 'super_admin') THEN
      RAISE EXCEPTION 'Only a Super Admin can modify or revoke another Super Admin';
    END IF;
    IF v_norm_role = 'super_admin' THEN
      RAISE EXCEPTION 'Only a Super Admin can grant Super Admin access';
    END IF;
  ELSE
    -- Protect legacy owner rows if modifying self? Already blocked above. Allow super_admin to assign admin/staff/customer or super_admin.
    NULL;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT m), ARRAY['orders']::text[])
  INTO v_clean_mods
  FROM unnest(COALESCE(p_assigned_modules, ARRAY['orders']::text[])) AS m
  WHERE m = ANY(v_allowed_mods);

  IF v_norm_role = 'customer' THEN
    v_clean_mods := ARRAY[]::text[];
  END IF;

  UPDATE public.profiles
  SET role = v_norm_role, assigned_modules = v_clean_mods
  WHERE id = p_user_id;

  PERFORM public.write_admin_audit(
    v_actor,
    'set_staff_role',
    'profile',
    p_user_id,
    v_target_prev,
    v_norm_role,
    NULL,
    jsonb_build_object('assigned_modules', v_clean_mods)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_set_staff_role(uuid, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_role(uuid, text, text[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Point of Sale (POS) Sharing Unified Stock & Order System
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'online'
  CHECK (channel IN ('online', 'whatsapp', 'pos'));

CREATE OR REPLACE FUNCTION public.admin_create_pos_order(
  p_items jsonb,
  p_customer_name text DEFAULT 'Walk-in Customer',
  p_customer_phone text DEFAULT '',
  p_customer_email text DEFAULT '',
  p_payment_mode text DEFAULT 'cash',
  p_reference text DEFAULT '',
  p_discount integer DEFAULT 0,
  p_note text DEFAULT ''
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_item jsonb;
  v_variant record;
  v_qty integer;
  v_subtotal integer := 0;
  v_discount integer := GREATEST(0, COALESCE(p_discount, 0));
  v_total integer;
  v_order_id uuid;
  v_order_number text;
  v_guest_token uuid := gen_random_uuid();
  v_mode text := lower(btrim(COALESCE(p_payment_mode, 'cash')));
  v_ref text := left(btrim(COALESCE(p_reference, '')), 64);
  v_name text := COALESCE(NULLIF(left(btrim(COALESCE(p_customer_name, '')), 120), ''), 'Walk-in Customer');
  v_phone text := left(btrim(COALESCE(p_customer_phone, '')), 20);
  v_email text := left(btrim(COALESCE(p_customer_email, '')), 150);
  v_note text := left(btrim(COALESCE(p_note, '')), 300);
  v_payment_method text;
  v_pos_ref text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('pos') THEN
    RAISE EXCEPTION 'You do not have access to Point of Sale';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one item to complete a POS sale';
  END IF;
  IF v_mode NOT IN ('cash', 'upi', 'card') THEN
    RAISE EXCEPTION 'Unsupported POS payment mode';
  END IF;

  -- Pass 1: Lock variants, verify stock and calculate server subtotal
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    IF v_qty < 1 OR v_qty > 50 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp,
           public.product_effective_price(p) AS effective_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    IF v_variant.id IS NULL THEN
      RAISE EXCEPTION 'Variant not found';
    END IF;
    IF v_variant.stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (Size %): % left', v_variant.name, v_variant.size, v_variant.stock;
    END IF;

    v_subtotal := v_subtotal + (v_variant.effective_price * v_qty);
  END LOOP;

  IF v_discount > v_subtotal THEN
    v_discount := v_subtotal;
  END IF;
  v_total := GREATEST(0, v_subtotal - v_discount);
  v_order_number := 'SHREEJI-POS-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  v_payment_method := 'pos';
  v_pos_ref := CASE
    WHEN v_ref <> '' THEN upper(v_mode) || ':' || v_ref
    ELSE 'POS-' || upper(v_mode) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  END;

  INSERT INTO public.orders (
    order_number, user_id, guest_token, channel,
    full_name, phone, email,
    line1, line2, city, state, pincode,
    subtotal, discount, shipping, cod_fee, total, coupon_code,
    payment_method, payment_reference, status, payment_status,
    stock_reserved, stock_released
  )
  VALUES (
    v_order_number, NULL, v_guest_token, 'pos',
    v_name, COALESCE(NULLIF(v_phone, ''), 'Counter'), v_email,
    'Counter POS Sale', '', 'Vrindavan', 'Uttar Pradesh', '281121',
    v_subtotal, v_discount, 0, 0, v_total, NULL,
    v_payment_method, v_pos_ref, 'delivered', 'paid',
    true, false
  )
  RETURNING id INTO v_order_id;

  -- Pass 2: Insert order items & deduct stock atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp,
           public.product_effective_price(p) AS effective_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    INSERT INTO public.order_items (order_id, product_id, variant_id, name, slug, size, sku, image_url, price, mrp, quantity)
    VALUES (v_order_id, v_variant.product_id, v_variant.id, v_variant.name, v_variant.slug, v_variant.size, v_variant.sku, v_variant.image_url, v_variant.effective_price, v_variant.mrp, v_qty);

    UPDATE public.product_variants SET stock = stock - v_qty WHERE id = v_variant.id;
  END LOOP;

  INSERT INTO public.payments (
    order_id, amount, status, payment_method, upi_reference, verified_by, verified_at, reason
  )
  VALUES (
    v_order_id, v_total, 'paid', v_payment_method, v_pos_ref, v_actor, now(),
    COALESCE(NULLIF(v_note, ''), 'POS Counter Sale (' || upper(v_mode) || ')')
  );

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (
    v_order_id,
    'delivered',
    'Completed at Counter POS (' || upper(v_mode) || ')' || CASE WHEN v_note <> '' THEN ' — ' || v_note ELSE '' END
  );

  PERFORM public.write_admin_audit(
    v_actor, 'pos_sale', 'order', v_order_id, NULL, 'delivered',
    NULLIF(v_note, ''), jsonb_build_object('order_number', v_order_number, 'total', v_total, 'mode', v_mode)
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'guest_token', v_guest_token,
    'total', v_total,
    'created_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_pos_order(jsonb, text, text, text, text, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_pos_order(jsonb, text, text, text, text, text, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Product Publish Helper for Wizard & Module Guard on Key Admin RPCs
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_product_published(
  p_product_id uuid,
  p_published boolean
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('catalogue') THEN
    RAISE EXCEPTION 'You do not have access to Catalogue';
  END IF;

  UPDATE public.products SET is_published = COALESCE(p_published, false), updated_at = now() WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  PERFORM public.write_admin_audit(
    v_actor,
    CASE WHEN COALESCE(p_published, false) THEN 'publish_product' ELSE 'unpublish_product' END,
    'products',
    p_product_id,
    NULL,
    CASE WHEN COALESCE(p_published, false) THEN 'published' ELSE 'draft' END,
    NULL,
    '{}'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_product_published(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_product_published(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_adjust_stock(
  p_variant_id uuid, p_new_stock integer, p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_old integer;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('catalogue') THEN
    RAISE EXCEPTION 'You do not have access to Catalogue';
  END IF;
  IF p_new_stock IS NULL OR p_new_stock < 0 OR p_new_stock > 10000 THEN
    RAISE EXCEPTION 'Invalid stock value';
  END IF;
  SELECT stock INTO v_old FROM public.product_variants WHERE id = p_variant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found';
  END IF;
  UPDATE public.product_variants SET stock = p_new_stock WHERE id = p_variant_id;
  INSERT INTO public.stock_history (variant_id, old_stock, new_stock, delta, changed_by, reason)
  VALUES (p_variant_id, v_old, p_new_stock, p_new_stock - v_old, v_actor, NULLIF(trim(COALESCE(p_reason, '')), ''));
  PERFORM public.write_admin_audit(
    v_actor, 'adjust_stock', 'product_variants', p_variant_id, v_old::text, p_new_stock::text, p_reason, '{}'::jsonb
  );
END;
$$;

-- Re-enforce module access inside order tracking & reviews & business settings wrappers cleanly
DO $$
DECLARE
  v_src text;
BEGIN
  -- Keep transition_order checking has_module_access('orders') safely via RLS/wrapper check:
  NULL;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_order_tracking(
  p_order_id uuid,
  p_courier_name text DEFAULT '',
  p_tracking_number text DEFAULT ''
) RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev public.orders;
  v_order public.orders;
  v_courier text := left(btrim(COALESCE(p_courier_name, '')), 120);
  v_tracking text := left(btrim(COALESCE(p_tracking_number, '')), 120);
  v_note text;
BEGIN
  IF NOT public.has_admin_role(ARRAY['super_admin', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('orders') THEN
    RAISE EXCEPTION 'You do not have access to Orders';
  END IF;

  SELECT * INTO v_prev FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_prev.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.orders
  SET courier_name = v_courier, tracking_number = v_tracking, updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  IF v_tracking <> '' AND (v_tracking IS DISTINCT FROM v_prev.tracking_number OR v_courier IS DISTINCT FROM v_prev.courier_name) THEN
    v_note := CASE
      WHEN v_courier <> '' THEN 'Tracking updated: ' || v_courier || ' — AWB ' || v_tracking
      ELSE 'Tracking updated: AWB ' || v_tracking
    END;
    INSERT INTO public.shipment_events (order_id, status, note)
    VALUES (p_order_id, v_order.status, v_note);
  END IF;

  PERFORM public.write_admin_audit(
    auth.uid(), 'update_tracking', 'order', p_order_id, v_prev.tracking_number, v_tracking, NULL,
    jsonb_build_object('courier_name', v_courier, 'tracking_number', v_tracking)
  );
  RETURN v_order;
END;
$$;
