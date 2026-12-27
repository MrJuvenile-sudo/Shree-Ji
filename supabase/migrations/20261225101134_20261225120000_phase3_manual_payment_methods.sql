/*
# Phase 3: manual payment methods (UPI / WhatsApp / COD) with admin verification

1. Plain-English summary
- New singleton table `payment_settings` (one row, id = true): the owner sets the UPI ID,
  payee name, WhatsApp order number, and Cash on Delivery rules from the admin panel, and
  toggles each payment method on/off. Customers only ever see enabled methods.
- `orders` gains `payment_reference` (the 12-digit UPI transaction id a customer submits
  after paying). A unique index means the same reference can never be used for two orders.
- `place_order` gains p_payment_method ('upi' | 'whatsapp' | 'cod'). The server checks the
  method against payment_settings — a disabled method is refused even if forged in the browser.
- New public RPC `submit_upi_reference(p_guest_token, p_reference)`: the customer (or anyone
  holding the unguessable order token) submits the 12-digit UPI reference; the order moves to
  'payment_verification'. Duplicates and wrong formats are rejected. Audit-logged.
- New admin RPC `admin_verify_payment(p_order_id, p_approve)`: owner/manager/order_staff mark
  a payment verified (paid + confirmed) or rejected (failed). Audit-logged, adds a shipment event.
- New admin RPC `admin_update_payment_settings(p jsonb)`: validates UPI VPA format, WhatsApp
  number digits, COD minimum and note lengths, then saves. Audit-logged.

2. New Tables
- `payment_settings`: upi_enabled, upi_vpa, upi_payee_name, whatsapp_enabled, whatsapp_number,
  cod_enabled, cod_min_total (integer, nullable), cod_note, payment_instructions, updated_by,
  updated_at. Singleton row seeded (all methods off until the owner enables them).

3. Modified Tables
- `orders`: + payment_reference text (nullable). No existing row is modified.

4. Security
- RLS on `payment_settings`; public SELECT (all fields are customer-facing), writes only via RPC.
- submit_upi_reference: SECURITY DEFINER, EXECUTE to anon + authenticated (guest checkout).
- admin_verify_payment / admin_update_payment_settings: SECURITY DEFINER, EXECUTE to
  authenticated only, role-checked inside via has_admin_role.
- Unique partial index on orders.payment_reference enforces single use server-side.

5. Important Notes
- No gateway tables/columns are dropped; unused gateway code is removed at the app layer only.
- place_order keeps its existing three arguments working (new one has a default).
*/

CREATE TABLE IF NOT EXISTS public.payment_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  upi_enabled boolean NOT NULL DEFAULT false,
  upi_vpa text NOT NULL DEFAULT '',
  upi_payee_name text NOT NULL DEFAULT '',
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  whatsapp_number text NOT NULL DEFAULT '',
  cod_enabled boolean NOT NULL DEFAULT false,
  cod_min_total integer,
  cod_note text NOT NULL DEFAULT '',
  payment_instructions text NOT NULL DEFAULT '',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.payment_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view payment settings" ON public.payment_settings;
CREATE POLICY "Public can view payment settings"
ON public.payment_settings FOR SELECT
TO anon, authenticated
USING (true);

GRANT SELECT ON public.payment_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_settings TO service_role;

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_reference text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_payment_reference_unique
ON public.orders (payment_reference)
WHERE payment_reference IS NOT NULL AND payment_reference <> '';

CREATE OR REPLACE FUNCTION public.admin_update_payment_settings(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_upi_enabled boolean;
  v_upi_vpa text;
  v_payee text;
  v_wa_enabled boolean;
  v_wa_number text;
  v_cod_enabled boolean;
  v_cod_min integer;
  v_cod_note text;
  v_instructions text;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  v_upi_enabled := COALESCE((p_settings->>'upi_enabled')::boolean, false);
  v_upi_vpa := COALESCE(trim(p_settings->>'upi_vpa'), '');
  v_payee := COALESCE(trim(p_settings->>'upi_payee_name'), '');
  v_wa_enabled := COALESCE((p_settings->>'whatsapp_enabled')::boolean, false);
  v_wa_number := COALESCE(trim(p_settings->>'whatsapp_number'), '');
  v_cod_enabled := COALESCE((p_settings->>'cod_enabled')::boolean, false);
  v_cod_min := (p_settings->>'cod_min_total')::integer;
  v_cod_note := COALESCE(trim(p_settings->>'cod_note'), '');
  v_instructions := COALESCE(trim(p_settings->>'payment_instructions'), '');

  IF v_upi_enabled AND v_upi_vpa !~ '^[a-zA-Z0-9][a-zA-Z0-9.\-]{1,61}[a-zA-Z0-9]@[a-zA-Z]{2,64}$' THEN
    RAISE EXCEPTION 'Invalid UPI ID';
  END IF;
  IF length(v_payee) > 60 THEN
    RAISE EXCEPTION 'Payee name too long';
  END IF;
  IF v_wa_enabled AND v_wa_number !~ '^[0-9]{10,15}$' THEN
    RAISE EXCEPTION 'Invalid WhatsApp number';
  END IF;
  IF v_cod_min IS NOT NULL AND v_cod_min < 0 THEN
    RAISE EXCEPTION 'Invalid COD minimum';
  END IF;
  IF length(v_cod_note) > 300 OR length(v_instructions) > 500 THEN
    RAISE EXCEPTION 'Note too long';
  END IF;

  UPDATE public.payment_settings SET
    upi_enabled = v_upi_enabled,
    upi_vpa = v_upi_vpa,
    upi_payee_name = v_payee,
    whatsapp_enabled = v_wa_enabled,
    whatsapp_number = v_wa_number,
    cod_enabled = v_cod_enabled,
    cod_min_total = v_cod_min,
    cod_note = v_cod_note,
    payment_instructions = v_instructions,
    updated_by = v_actor,
    updated_at = now()
  WHERE id = true;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'update_payment_settings', 'payment_settings', NULL, p_settings);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_upi_reference(
  p_guest_token uuid,
  p_reference text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid;
  v_reference text := upper(COALESCE(trim(p_reference), ''));
BEGIN
  IF p_guest_token IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_reference !~ '^[0-9]{12}$' THEN
    RAISE EXCEPTION 'Enter the 12-digit UPI transaction reference';
  END IF;

  SELECT id INTO v_order_id
  FROM public.orders
  WHERE guest_token = p_guest_token
    AND payment_method = 'upi'
    AND payment_status = 'pending'
    AND (payment_reference IS NULL OR payment_reference = '')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This order cannot accept a UPI reference (already submitted or not a UPI order)';
  END IF;

  UPDATE public.orders
  SET payment_reference = v_reference, status = 'payment_verification', updated_at = now()
  WHERE id = v_order_id;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (v_order_id, 'payment_verification', 'UPI reference submitted. Awaiting verification.');

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'submit_upi_reference', 'orders', v_order_id, jsonb_build_object('reference', v_reference));

  RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_verify_payment(
  p_order_id uuid,
  p_approve boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.payment_status NOT IN ('pending') THEN
    RAISE EXCEPTION 'This payment is not awaiting verification';
  END IF;

  IF p_approve THEN
    UPDATE public.orders
    SET payment_status = 'paid', status = 'confirmed', updated_at = now()
    WHERE id = p_order_id;
    UPDATE public.payments SET status = 'captured' WHERE order_id = p_order_id AND status = 'created';
    INSERT INTO public.shipment_events (order_id, status, note)
    VALUES (p_order_id, 'confirmed', 'Payment verified by our team. Your order is confirmed.');
  ELSE
    UPDATE public.orders
    SET payment_status = 'failed', status = 'cancelled', updated_at = now()
    WHERE id = p_order_id;
    UPDATE public.payments SET status = 'failed' WHERE order_id = p_order_id AND status = 'created';
    INSERT INTO public.shipment_events (order_id, status, note)
    VALUES (p_order_id, 'cancelled', 'Payment could not be verified. The order is cancelled.');
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_approve THEN 'verify_payment' ELSE 'reject_payment' END,
          'orders', p_order_id, NULL);
END;
$$;

-- place_order: adds p_payment_method, validated against payment_settings
CREATE OR REPLACE FUNCTION public.place_order(
  p_items jsonb,
  p_contact jsonb,
  p_coupon_code text DEFAULT NULL,
  p_payment_method text DEFAULT 'upi'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_order_id uuid;
  v_order_number text;
  v_guest_token uuid;
  v_subtotal integer := 0;
  v_discount integer := 0;
  v_shipping integer;
  v_total integer;
  v_item jsonb;
  v_variant record;
  v_coupon record;
  v_qty integer;
  v_name text;
  v_slug text;
  v_size text;
  v_sku text;
  v_image text;
  v_price integer;
  v_mrp integer;
  v_product_id uuid;
  v_variant_id uuid;
  v_method text := COALESCE(p_payment_method, 'upi');
  v_settings public.payment_settings%ROWTYPE;
BEGIN
  SELECT * INTO v_settings FROM public.payment_settings WHERE id = true;
  IF v_method NOT IN ('upi', 'whatsapp', 'cod') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;
  IF v_method = 'upi' AND NOT v_settings.upi_enabled THEN
    RAISE EXCEPTION 'UPI payment is not available right now';
  END IF;
  IF v_method = 'whatsapp' AND NOT v_settings.whatsapp_enabled THEN
    RAISE EXCEPTION 'WhatsApp ordering is not available right now';
  END IF;
  IF v_method = 'cod' AND NOT v_settings.cod_enabled THEN
    RAISE EXCEPTION 'Cash on Delivery is not available right now';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Too many items';
  END IF;

  IF COALESCE(p_contact->>'full_name','') = '' OR COALESCE(p_contact->>'phone','') = ''
     OR COALESCE(p_contact->>'line1','') = '' OR COALESCE(p_contact->>'city','') = ''
     OR COALESCE(p_contact->>'state','') = '' OR COALESCE(p_contact->>'pincode','') = '' THEN
    RAISE EXCEPTION 'Missing address details';
  END IF;
  IF p_contact->>'phone' !~ '^[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Invalid phone number';
  END IF;
  IF p_contact->>'pincode' !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'Invalid pincode';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    IF v_qty < 1 OR v_qty > 10 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp, p.is_published,
           product_effective_price(p) AS effective_price
    INTO v_variant
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'A product in your cart is no longer available';
    END IF;
    IF NOT v_variant.is_published THEN
      RAISE EXCEPTION 'A product in your cart is no longer available';
    END IF;
    IF v_variant.stock < v_qty THEN
      RAISE EXCEPTION 'Not enough stock for % (size %)', v_variant.name, v_variant.size;
    END IF;

    v_subtotal := v_subtotal + v_variant.effective_price * v_qty;
  END LOOP;

  IF p_coupon_code IS NOT NULL AND p_coupon_code <> '' THEN
    SELECT * INTO v_coupon FROM coupons
    WHERE upper(code) = upper(p_coupon_code) AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Coupon code is not valid';
    END IF;
    IF v_subtotal < v_coupon.min_order_value THEN
      RAISE EXCEPTION 'Coupon requires a minimum order of %', v_coupon.min_order_value;
    END IF;
    IF v_coupon.kind = 'percent' THEN
      v_discount := floor(v_subtotal * v_coupon.value / 100);
    ELSE
      v_discount := least(v_coupon.value, v_subtotal);
    END IF;
  END IF;

  IF v_method = 'cod' AND v_settings.cod_min_total IS NOT NULL AND (v_subtotal - v_discount) < v_settings.cod_min_total THEN
    RAISE EXCEPTION 'Cash on Delivery requires a minimum order of %', v_settings.cod_min_total;
  END IF;

  v_shipping := CASE WHEN (v_subtotal - v_discount) >= 999 THEN 0 ELSE 79 END;
  v_total := v_subtotal - v_discount + v_shipping;

  v_order_number := 'SHJ-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(md5(random()::text) from 1 for 6));
  v_guest_token := gen_random_uuid();

  INSERT INTO orders (order_number, user_id, guest_token, full_name, phone, email,
                      line1, line2, city, state, pincode,
                      subtotal, discount, shipping, total, coupon_code, payment_method)
  VALUES (v_order_number, v_user_id, v_guest_token,
          p_contact->>'full_name', p_contact->>'phone', COALESCE(p_contact->>'email',''),
          p_contact->>'line1', COALESCE(p_contact->>'line2',''),
          p_contact->>'city', p_contact->>'state', p_contact->>'pincode',
          v_subtotal, v_discount, v_shipping, v_total, NULLIF(p_coupon_code, ''), v_method)
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp,
           product_effective_price(p) AS effective_price
    INTO v_variant
    FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    v_product_id := v_variant.product_id;
    v_variant_id := v_variant.id;
    v_name := v_variant.name;
    v_slug := v_variant.slug;
    v_size := v_variant.size;
    v_sku := v_variant.sku;
    v_image := v_variant.image_url;
    v_price := v_variant.effective_price;
    v_mrp := v_variant.mrp;

    INSERT INTO order_items (order_id, product_id, variant_id, name, slug, size, sku, image_url, price, mrp, quantity)
    VALUES (v_order_id, v_product_id, v_variant_id, v_name, v_slug, v_size, v_sku, v_image, v_price, v_mrp, v_qty);

    UPDATE product_variants SET stock = stock - v_qty WHERE id = v_variant_id;
  END LOOP;

  INSERT INTO shipment_events (order_id, status, note)
  VALUES (v_order_id, 'new', 'Order placed.');

  INSERT INTO payments (order_id, amount, status) VALUES (v_order_id, v_total, 'created');

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'guest_token', v_guest_token,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'shipping', v_shipping,
    'total', v_total
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_payment_settings(jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.submit_upi_reference(uuid, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_verify_payment(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_payment_settings(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_upi_reference(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_payment(uuid, boolean) TO authenticated;
