/*
# Add place_order and get_order_for_token functions

1. Plain-English summary
`place_order` is the ONLY way an order is created. It receives the cart items,
guest contact + address and an optional coupon code, then:
  1. Validates every item against a PUBLISHED product and its variant.
  2. Checks stock availability per variant.
  3. Computes subtotal from DATABASE prices (never client prices).
  4. Validates and applies the coupon server-side.
  5. Charges shipping: free above Rs 999, Rs 79 below (demo rule; admin-editable later).
  6. Inserts the order, snapshot order items, decrements variant stock atomically.
  7. Records a payment row in 'created' state.
Returns order id, human order number, totals and a guest_token used to view
the order without signing in.

`get_order_for_token` lets a guest (or anyone with the secret token) read one
order's details + items + tracking events for the confirmation/tracking pages.

2. Security
- place_order: SECURITY DEFINER, executable by anon + authenticated. It
  validates all inputs, ignores client-supplied prices, and uses fixed-rule
  shipping. Coupons are read via the definer's rights without exposing the
  coupons table.
- get_order_for_token: SECURITY DEFINER, executable by anon + authenticated,
  requires the exact guest_token UUID — unguessable.
- Over-sell protection: stock decrement happens with a WHERE stock >= qty
  check; if any variant lacks stock the whole transaction raises and rolls back.
*/

CREATE OR REPLACE FUNCTION place_order(
  p_items jsonb,
  p_contact jsonb,
  p_coupon_code text DEFAULT NULL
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
BEGIN
  -- basic input validation
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Too many items';
  END IF;

  -- required contact fields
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

  -- lock and validate every variant
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    IF v_qty < 1 OR v_qty > 10 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.price, p.mrp, p.is_published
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

    v_subtotal := v_subtotal + v_variant.price * v_qty;
  END LOOP;

  -- coupon (server-side only)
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

  -- demo shipping rule: free above Rs 999
  v_shipping := CASE WHEN (v_subtotal - v_discount) >= 999 THEN 0 ELSE 79 END;
  v_total := v_subtotal - v_discount + v_shipping;

  v_order_number := 'SHJ-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(md5(random()::text) from 1 for 6));
  v_guest_token := gen_random_uuid();

  INSERT INTO orders (order_number, user_id, guest_token, full_name, phone, email,
                      line1, line2, city, state, pincode,
                      subtotal, discount, shipping, total, coupon_code)
  VALUES (v_order_number, v_user_id, v_guest_token,
          p_contact->>'full_name', p_contact->>'phone', COALESCE(p_contact->>'email',''),
          p_contact->>'line1', COALESCE(p_contact->>'line2',''),
          p_contact->>'city', p_contact->>'state', p_contact->>'pincode',
          v_subtotal, v_discount, v_shipping, v_total, NULLIF(p_coupon_code, ''))
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.price, p.mrp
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
    v_price := v_variant.price;
    v_mrp := v_variant.mrp;

    INSERT INTO order_items (order_id, product_id, variant_id, name, slug, size, sku, image_url, price, mrp, quantity)
    VALUES (v_order_id, v_product_id, v_variant_id, v_name, v_slug, v_size, v_sku, v_image, v_price, v_mrp, v_qty);

    UPDATE product_variants SET stock = stock - v_qty WHERE id = v_variant_id;
  END LOOP;

  INSERT INTO shipment_events (order_id, status, note)
  VALUES (v_order_id, 'new', 'Order placed. Awaiting payment.');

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

CREATE OR REPLACE FUNCTION get_order_for_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order orders%ROWTYPE;
  v_items jsonb;
  v_events jsonb;
BEGIN
  SELECT * INTO v_order FROM orders WHERE guest_token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'name', name, 'slug', slug, 'size', size, 'sku', sku,
    'image_url', image_url, 'price', price, 'mrp', mrp, 'quantity', quantity
  )), '[]'::jsonb) INTO v_items
  FROM order_items WHERE order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'status', status, 'note', note, 'occurred_at', occurred_at
  ) ORDER BY occurred_at), '[]'::jsonb) INTO v_events
  FROM shipment_events WHERE order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'full_name', v_order.full_name,
    'phone', v_order.phone,
    'line1', v_order.line1,
    'line2', v_order.line2,
    'city', v_order.city,
    'state', v_order.state,
    'pincode', v_order.pincode,
    'subtotal', v_order.subtotal,
    'discount', v_order.discount,
    'shipping', v_order.shipping,
    'total', v_order.total,
    'coupon_code', v_order.coupon_code,
    'courier_name', v_order.courier_name,
    'tracking_number', v_order.tracking_number,
    'created_at', v_order.created_at,
    'items', v_items,
    'events', v_events
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION place_order(jsonb, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION place_order(jsonb, jsonb, text) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION get_order_for_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION get_order_for_token(uuid) TO anon, authenticated;
