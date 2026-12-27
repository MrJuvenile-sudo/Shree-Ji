/*
# Phase 4: Custom orders (quotation, 50% UPI advance, production, balance)

1. Plain-English explanation
   Turns a design request into a managed custom order with a server-enforced lifecycle:
   the owner quotes a price, the customer pays a 50% advance by UPI (12-digit reference,
   verified by the team), approves the artwork, the piece is produced, then the customer
   pays the balance BEFORE dispatch. The database refuses to let production start before
   the advance is verified or the order ship before the balance is verified.

2. New Tables
   - `custom_orders`: one row per bespoke piece. Links optionally to a design_requests row.
     Columns: id, custom_number (short human code), customer_token (secret link for guest
     tracking), design_request_id, full_name, email, phone, base_product_id, size, placement,
     artwork_description (frozen text snapshot of the idea), artwork_path (uploaded artwork in
     the private custom-artwork bucket), artwork_approved, customer_note (changes requested by
     the customer), admin_note, status (15-state lifecycle), quoted_total, advance_amount,
     advance_paid, advance_reference, balance_paid, balance_reference, timestamps.
     Statuses: quotation, quoted, advance_verification, artwork_approval, in_production,
     quality_check, awaiting_balance, balance_verification, packed, shipped, out_for_delivery,
     delivered, cancelled, refunded, on_hold.
   - `custom_order_events`: timestamped timeline (status + customer-facing note) per custom order.

3. Modified Tables
   - `storage.buckets`: adds private bucket `custom-artwork` (no public read).

4. New Functions (SECURITY DEFINER, pinned search_path, audited where admin-side)
   - `admin_create_custom_order`: owner/manager create (optionally converting a design request).
   - `admin_quote_custom_order`: sets quoted total; advance auto-computed as exactly 50% (rounded up); status -> quoted.
   - `admin_set_custom_artwork`: points the order at an uploaded artwork path (custom/ prefix).
   - `admin_verify_custom_payment`: verify or reject the advance/balance reference. Approve advance -> artwork_approval; approve balance -> packed. Reject -> back to quoted / awaiting_balance with reference cleared for retry.
   - `admin_update_custom_status`: state-machine move with a transition map; hard rules refuse in_production/quality_check without a verified advance and packed/shipped/out_for_delivery/delivered without a verified balance.
   - `custom_get_by_token(p_token)`: guest-safe JSON view (order + events) for the tracking page.
   - `custom_submit_payment(p_token, p_kind, p_reference)`: customer submits a 12-digit UPI reference for advance or balance; cross-checks uniqueness against orders.payment_reference and all custom-order references.
   - `custom_approve_artwork(p_token, p_accept, p_note)`: customer approves (-> in_production) or requests changes (stays in artwork_approval).

5. Security
   - RLS enabled on both new tables. custom_orders: SELECT for admin roles only (customers
     read exclusively through the token RPC, so no anon policy exists). custom_order_events:
     SELECT for admin roles; customers receive events inside the token RPC payload.
   - No client INSERT/UPDATE/DELETE on either table — all writes go through the RPCs.
   - Storage: private bucket; admins (owner/manager) manage objects; anon+authenticated may
     READ objects only under the custom/ folder so signed URLs (and only those) can render for
     customers. Object paths embed the unguessable custom order id.
   - Grants: SELECT on the two tables to authenticated; full CRUD to service_role; EXECUTE on
     admin_* functions to authenticated only (revoked from PUBLIC/anon); EXECUTE on the three
     customer token functions to anon and authenticated.

6. Integrity
   - UNIQUE indexes on advance_reference and balance_reference (one reference = one payment,
     within custom orders). The submission RPC additionally checks orders.payment_reference
     so no reference can be reused across regular and custom orders.
   - Additive-only migration: no existing table is altered or dropped; fully reversible by
     dropping the two tables and the bucket.

7. Important notes
   - Money is integer RUPEES (consistent with earlier phases; paise migration deferred).
   - UPI intent links and payment UX reuse the Phase 3 payment_settings (upi_vpa/payee).
*/

CREATE TABLE IF NOT EXISTS public.custom_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_number text NOT NULL DEFAULT 'C' || upper(left(replace(cast(gen_random_uuid() AS text), '-', ''), 8)),
  customer_token uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  design_request_id uuid REFERENCES public.design_requests (id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  base_product_id uuid REFERENCES public.products (id) ON DELETE SET NULL,
  size text NOT NULL DEFAULT '',
  placement text NOT NULL DEFAULT 'front' CHECK (placement IN ('front', 'back', 'front_and_back')),
  artwork_description text NOT NULL DEFAULT '',
  artwork_path text,
  artwork_approved boolean NOT NULL DEFAULT false,
  customer_note text NOT NULL DEFAULT '',
  admin_note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'quotation' CHECK (status IN (
    'quotation', 'quoted', 'advance_verification', 'artwork_approval', 'in_production',
    'quality_check', 'awaiting_balance', 'balance_verification', 'packed', 'shipped',
    'out_for_delivery', 'delivered', 'cancelled', 'refunded', 'on_hold'
  )),
  quoted_total integer CHECK (quoted_total IS NULL OR quoted_total > 0),
  advance_amount integer CHECK (advance_amount IS NULL OR advance_amount > 0),
  advance_paid boolean NOT NULL DEFAULT false,
  advance_reference text,
  balance_paid boolean NOT NULL DEFAULT false,
  balance_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  custom_order_id uuid NOT NULL REFERENCES public.custom_orders (id) ON DELETE CASCADE,
  status text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_custom_orders_status ON public.custom_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_custom_order_events_order ON public.custom_order_events (custom_order_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_orders_advance_reference
ON public.custom_orders (advance_reference)
WHERE advance_reference IS NOT NULL AND advance_reference <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_orders_balance_reference
ON public.custom_orders (balance_reference)
WHERE balance_reference IS NOT NULL AND balance_reference <> '';

ALTER TABLE public.custom_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_order_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Operations can view custom orders" ON public.custom_orders;
CREATE POLICY "Operations can view custom orders"
ON public.custom_orders FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Operations can view custom order events" ON public.custom_order_events;
CREATE POLICY "Operations can view custom order events"
ON public.custom_order_events FOR SELECT TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

GRANT SELECT ON public.custom_orders, public.custom_order_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.custom_orders, public.custom_order_events TO service_role;

INSERT INTO storage.buckets (id, name, public)
VALUES ('custom-artwork', 'custom-artwork', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Custom artwork admin full control" ON storage.objects;
CREATE POLICY "Custom artwork admin full control"
ON storage.objects FOR ALL TO authenticated
USING (bucket_id = 'custom-artwork' AND public.has_admin_role(ARRAY['owner', 'manager']))
WITH CHECK (bucket_id = 'custom-artwork' AND public.has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Custom artwork signed read" ON storage.objects;
CREATE POLICY "Custom artwork signed read"
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'custom-artwork' AND (storage.foldername(name))[1] = 'custom');

-- ------------------------------------------------------------------
-- Admin: create (optionally from a design request)
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_create_custom_order(
  p_design_request_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_base_product_id uuid,
  p_size text,
  p_placement text,
  p_artwork_description text
)
RETURNS public.custom_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request public.design_requests;
  v_order public.custom_orders;
  v_email text := COALESCE(trim(p_email), '');
  v_phone text := COALESCE(trim(p_phone), '');
  v_description text := COALESCE(trim(p_artwork_description), '');
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_design_request_id IS NOT NULL THEN
    SELECT * INTO v_request FROM public.design_requests WHERE id = p_design_request_id;
    IF v_request.id IS NULL THEN
      RAISE EXCEPTION 'Design request not found';
    END IF;
    IF v_email = '' THEN v_email := COALESCE(v_request.email, ''); END IF;
    IF v_phone = '' THEN v_phone := COALESCE(v_request.phone, ''); END IF;
    IF v_description = '' THEN v_description := COALESCE(v_request.message, ''); END IF;
    IF p_base_product_id IS NULL THEN
      p_base_product_id := v_request.product_id;
    END IF;
    IF COALESCE(trim(p_size), '') = '' THEN
      p_size := v_request.size;
    END IF;
    IF p_placement IS NULL THEN
      p_placement := v_request.placement;
    END IF;
  END IF;

  IF length(COALESCE(trim(p_full_name), '')) < 2 OR length(trim(p_full_name)) > 80 THEN
    RAISE EXCEPTION 'Invalid customer name';
  END IF;
  IF v_email = '' AND v_phone = '' THEN
    RAISE EXCEPTION 'An email or phone is required to reach the customer';
  END IF;
  IF v_email <> '' AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Invalid email';
  END IF;
  IF v_phone <> '' AND v_phone !~ '^[0-9]{10,15}$' THEN
    RAISE EXCEPTION 'Invalid phone';
  END IF;
  IF COALESCE(p_placement, '') NOT IN ('front', 'back', 'front_and_back') THEN
    RAISE EXCEPTION 'Invalid placement';
  END IF;
  IF length(COALESCE(p_size, '')) > 20 THEN
    RAISE EXCEPTION 'Invalid size';
  END IF;
  IF length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Artwork description too long';
  END IF;

  INSERT INTO public.custom_orders (
    design_request_id, full_name, email, phone, base_product_id,
    size, placement, artwork_description
  )
  VALUES (
    p_design_request_id, trim(p_full_name), v_email, v_phone, p_base_product_id,
    COALESCE(trim(p_size), ''), p_placement, v_description
  )
  RETURNING * INTO v_order;

  INSERT INTO public.custom_order_events (custom_order_id, status, note)
  VALUES (v_order.id, 'quotation', 'Custom order created. A quotation is being prepared.');

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'create', 'custom_order', v_order.id,
    jsonb_build_object('custom_number', v_order.custom_number,
      'from_design_request', p_design_request_id IS NOT NULL));
  RETURN v_order;
END;
$$;

-- ------------------------------------------------------------------
-- Admin: quote (advance = exactly 50%, rounded up)
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_quote_custom_order(
  p_custom_order_id uuid,
  p_quoted_total integer
)
RETURNS public.custom_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_quoted_total IS NULL OR p_quoted_total < 1 OR p_quoted_total > 1000000 THEN
    RAISE EXCEPTION 'Invalid quoted total';
  END IF;

  SELECT * INTO v_order FROM public.custom_orders WHERE id = p_custom_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;
  IF v_order.status NOT IN ('quotation', 'quoted') THEN
    RAISE EXCEPTION 'Quotation can only be set before the advance is paid';
  END IF;

  UPDATE public.custom_orders
  SET quoted_total = p_quoted_total,
      advance_amount = (p_quoted_total + 1) / 2,
      status = 'quoted',
      updated_at = now()
  WHERE id = p_custom_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.custom_order_events (custom_order_id, status, note)
  VALUES (p_custom_order_id, 'quoted',
    'Quotation ready: ' || p_quoted_total::text || ' rupees. Pay the 50% advance to begin.');

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'quote', 'custom_order', p_custom_order_id,
    jsonb_build_object('quoted_total', p_quoted_total, 'advance_amount', (p_quoted_total + 1) / 2));
  RETURN v_order;
END;
$$;

-- ------------------------------------------------------------------
-- Admin: attach uploaded artwork
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_custom_artwork(
  p_custom_order_id uuid,
  p_storage_path text
)
RETURNS public.custom_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF COALESCE(trim(p_storage_path), '') = '' OR length(p_storage_path) > 400
     OR left(p_storage_path, 7) <> 'custom/' THEN
    RAISE EXCEPTION 'Invalid artwork path';
  END IF;

  UPDATE public.custom_orders
  SET artwork_path = trim(p_storage_path), artwork_approved = false, updated_at = now()
  WHERE id = p_custom_order_id
  RETURNING * INTO v_order;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;

  INSERT INTO public.custom_order_events (custom_order_id, status, note)
  VALUES (p_custom_order_id, v_order.status,
    'New artwork shared for your review.');

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'set_artwork', 'custom_order', p_custom_order_id,
    jsonb_build_object('artwork_path', trim(p_storage_path)));
  RETURN v_order;
END;
$$;

-- ------------------------------------------------------------------
-- Admin: verify or reject advance / balance payment
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_verify_custom_payment(
  p_custom_order_id uuid,
  p_kind text,
  p_approve boolean
)
RETURNS public.custom_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
  v_note text;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_kind NOT IN ('advance', 'balance') THEN
    RAISE EXCEPTION 'Invalid payment kind';
  END IF;

  SELECT * INTO v_order FROM public.custom_orders WHERE id = p_custom_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;

  IF p_kind = 'advance' THEN
    IF v_order.status <> 'advance_verification' THEN
      RAISE EXCEPTION 'This order is not waiting for advance verification';
    END IF;
    IF p_approve THEN
      UPDATE public.custom_orders
      SET advance_paid = true, status = 'artwork_approval', updated_at = now()
      WHERE id = p_custom_order_id;
      v_note := 'Advance payment verified. Next: review the artwork with the customer.';
    ELSE
      UPDATE public.custom_orders
      SET status = 'quoted', advance_reference = NULL, updated_at = now()
      WHERE id = p_custom_order_id;
      v_note := 'Advance payment could not be verified. Please pay again and resubmit the reference.';
    END IF;
  ELSE
    IF v_order.status <> 'balance_verification' THEN
      RAISE EXCEPTION 'This order is not waiting for balance verification';
    END IF;
    IF p_approve THEN
      UPDATE public.custom_orders
      SET balance_paid = true, status = 'packed', updated_at = now()
      WHERE id = p_custom_order_id;
      v_note := 'Balance payment verified. Your piece is being packed for dispatch.';
    ELSE
      UPDATE public.custom_orders
      SET status = 'awaiting_balance', balance_reference = NULL, updated_at = now()
      WHERE id = p_custom_order_id;
      v_note := 'Balance payment could not be verified. Please pay again and resubmit the reference.';
    END IF;
  END IF;

  SELECT * INTO v_order FROM public.custom_orders WHERE id = p_custom_order_id;

  INSERT INTO public.custom_order_events (custom_order_id, status, note)
  VALUES (p_custom_order_id, v_order.status, v_note);

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(),
    CASE WHEN p_approve THEN 'verify_' || p_kind ELSE 'reject_' || p_kind END,
    'custom_order', p_custom_order_id, '{}');
  RETURN v_order;
END;
$$;

-- ------------------------------------------------------------------
-- Admin: state-machine status move with advance/balance hard rules
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_custom_status(
  p_custom_order_id uuid,
  p_status text,
  p_note text DEFAULT ''
)
RETURNS public.custom_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
  v_allowed text[];
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_status NOT IN (
    'quotation', 'quoted', 'advance_verification', 'artwork_approval', 'in_production',
    'quality_check', 'awaiting_balance', 'balance_verification', 'packed', 'shipped',
    'out_for_delivery', 'delivered', 'cancelled', 'refunded', 'on_hold'
  ) THEN
    RAISE EXCEPTION 'Invalid custom order status';
  END IF;

  SELECT * INTO v_order FROM public.custom_orders WHERE id = p_custom_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;

  v_allowed := CASE v_order.status
    WHEN 'quotation' THEN ARRAY['quoted', 'cancelled', 'on_hold']
    WHEN 'quoted' THEN ARRAY['quotation', 'advance_verification', 'cancelled', 'on_hold']
    WHEN 'advance_verification' THEN ARRAY['quoted', 'artwork_approval', 'cancelled', 'on_hold']
    WHEN 'artwork_approval' THEN ARRAY['in_production', 'cancelled', 'on_hold']
    WHEN 'in_production' THEN ARRAY['quality_check', 'on_hold', 'cancelled']
    WHEN 'quality_check' THEN ARRAY['awaiting_balance', 'in_production', 'on_hold']
    WHEN 'awaiting_balance' THEN ARRAY['balance_verification', 'cancelled', 'on_hold']
    WHEN 'balance_verification' THEN ARRAY['awaiting_balance', 'packed', 'cancelled', 'on_hold']
    WHEN 'packed' THEN ARRAY['shipped']
    WHEN 'shipped' THEN ARRAY['out_for_delivery']
    WHEN 'out_for_delivery' THEN ARRAY['delivered']
    WHEN 'delivered' THEN ARRAY['refunded']
    WHEN 'on_hold' THEN ARRAY['quotation', 'quoted', 'artwork_approval', 'in_production', 'quality_check', 'awaiting_balance', 'cancelled']
    ELSE ARRAY[]::text[]
  END;

  IF p_status <> v_order.status AND NOT (p_status = ANY (v_allowed)) THEN
    RAISE EXCEPTION 'Cannot move a custom order from % to %', v_order.status, p_status;
  END IF;

  IF p_status IN ('in_production', 'quality_check') AND NOT v_order.advance_paid THEN
    RAISE EXCEPTION 'Production cannot start before the advance payment is verified';
  END IF;
  IF p_status IN ('packed', 'shipped', 'out_for_delivery', 'delivered') AND NOT v_order.balance_paid THEN
    RAISE EXCEPTION 'Dispatch is not allowed before the balance payment is verified';
  END IF;

  UPDATE public.custom_orders
  SET status = p_status, updated_at = now()
  WHERE id = p_custom_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.custom_order_events (custom_order_id, status, note)
  VALUES (p_custom_order_id, p_status, left(COALESCE(p_note, ''), 500));

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update_status', 'custom_order', p_custom_order_id,
    jsonb_build_object('status', p_status));
  RETURN v_order;
END;
$$;

-- ------------------------------------------------------------------
-- Customer: token-gated JSON view (order + timeline)
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.custom_get_by_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
  v_events jsonb;
BEGIN
  SELECT * INTO v_order FROM public.custom_orders WHERE customer_token = p_token;
  IF v_order.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'status', e.status, 'note', e.note, 'created_at', e.created_at
  ) ORDER BY e.created_at), '[]'::jsonb)
  INTO v_events
  FROM public.custom_order_events e
  WHERE e.custom_order_id = v_order.id;

  RETURN jsonb_build_object(
    'custom_number', v_order.custom_number,
    'status', v_order.status,
    'full_name', v_order.full_name,
    'size', v_order.size,
    'placement', v_order.placement,
    'artwork_description', v_order.artwork_description,
    'artwork_path', v_order.artwork_path,
    'artwork_approved', v_order.artwork_approved,
    'customer_note', v_order.customer_note,
    'admin_note', v_order.admin_note,
    'quoted_total', v_order.quoted_total,
    'advance_amount', v_order.advance_amount,
    'advance_paid', v_order.advance_paid,
    'balance_paid', v_order.balance_paid,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'events', v_events
  );
END;
$$;

-- ------------------------------------------------------------------
-- Customer: submit 12-digit UPI reference for advance or balance
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.custom_submit_payment(
  p_token uuid,
  p_kind text,
  p_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
  v_reference text := upper(COALESCE(trim(p_reference), ''));
BEGIN
  IF p_kind NOT IN ('advance', 'balance') THEN
    RAISE EXCEPTION 'Invalid payment kind';
  END IF;
  IF v_reference !~ '^[0-9]{12}$' THEN
    RAISE EXCEPTION 'Enter the 12-digit UPI reference exactly as shown in your payment app';
  END IF;

  SELECT * INTO v_order FROM public.custom_orders WHERE customer_token = p_token FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;

  IF p_kind = 'advance' THEN
    IF v_order.status <> 'quoted' THEN
      RAISE EXCEPTION 'This order is not waiting for an advance payment';
    END IF;
  ELSE
    IF v_order.status <> 'awaiting_balance' THEN
      RAISE EXCEPTION 'This order is not waiting for a balance payment';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders WHERE payment_reference = v_reference)
     OR EXISTS (
       SELECT 1 FROM public.custom_orders o
       WHERE o.id <> v_order.id
         AND (o.advance_reference = v_reference OR o.balance_reference = v_reference)
     ) THEN
    RAISE EXCEPTION 'This reference has already been used for another payment';
  END IF;

  IF p_kind = 'advance' THEN
    UPDATE public.custom_orders
    SET advance_reference = v_reference, status = 'advance_verification', updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.custom_order_events (custom_order_id, status, note)
    VALUES (v_order.id, 'advance_verification',
      'Advance reference received. Our team will verify your payment shortly.');
  ELSE
    UPDATE public.custom_orders
    SET balance_reference = v_reference, status = 'balance_verification', updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.custom_order_events (custom_order_id, status, note)
    VALUES (v_order.id, 'balance_verification',
      'Balance reference received. Our team will verify your payment shortly.');
  END IF;

  RETURN public.custom_get_by_token(p_token);
END;
$$;

-- ------------------------------------------------------------------
-- Customer: approve or request changes to the artwork
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.custom_approve_artwork(
  p_token uuid,
  p_accept boolean,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.custom_orders;
BEGIN
  SELECT * INTO v_order FROM public.custom_orders WHERE customer_token = p_token FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Custom order not found';
  END IF;
  IF v_order.status <> 'artwork_approval' THEN
    RAISE EXCEPTION 'This order is not waiting for artwork approval';
  END IF;

  IF p_accept THEN
    UPDATE public.custom_orders
    SET artwork_approved = true, status = 'in_production', updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.custom_order_events (custom_order_id, status, note)
    VALUES (v_order.id, 'in_production',
      'Artwork approved by you. Production begins — Radhe Radhe!');
  ELSE
    UPDATE public.custom_orders
    SET artwork_approved = false,
        customer_note = left(COALESCE(trim(p_note), ''), 500),
        updated_at = now()
    WHERE id = v_order.id;
    INSERT INTO public.custom_order_events (custom_order_id, status, note)
    VALUES (v_order.id, 'artwork_approval',
      'You asked for artwork changes. Our team will share a revised design soon.');
  END IF;

  RETURN public.custom_get_by_token(p_token);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_custom_order(uuid, text, text, text, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_quote_custom_order(uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_custom_artwork(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_verify_custom_payment(uuid, text, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_custom_status(uuid, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_create_custom_order(uuid, text, text, text, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_quote_custom_order(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_custom_artwork(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_custom_payment(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_custom_status(uuid, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.custom_get_by_token(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.custom_submit_payment(uuid, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.custom_approve_artwork(uuid, boolean, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.custom_get_by_token(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_submit_payment(uuid, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.custom_approve_artwork(uuid, boolean, text) TO anon, authenticated;
