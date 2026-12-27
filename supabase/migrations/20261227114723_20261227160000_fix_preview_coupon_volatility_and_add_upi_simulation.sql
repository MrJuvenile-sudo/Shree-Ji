/*
# Fix preview_coupon read-only failure + add owner-only UPI payment simulation

## 1. Why (bug being fixed)
After the rate-limit wiring migration (20261227151000), `preview_coupon` was recreated
with `STABLE`. PostgREST runs STABLE functions in a READ-ONLY transaction, so the
rate limiter inside it (which INSERTs into rate_limit_hits) failed with
`25006 cannot execute DELETE in a read-only transaction` — coupon checks at
checkout were broken for every shopper. The function is not actually stable
(it writes rate-limit rows), so it must be VOLATILE (the default).

## 2. What changes
- `preview_coupon(text, integer)` recreated with the IDENTICAL body as in
  20261227151000 but WITHOUT the STABLE marker (volatile). Same signature, same
  grants re-asserted. No data changes.

- NEW `public.simulate_upi_payment(p_guest_token uuid) RETURNS jsonb`
  — TEST-ONLY convenience for the owner: marks a pending UPI order as paid
  without a real UPI app. SECURITY DEFINER, owner postgres, search_path=public.
  Guard: `public.has_admin_role(ARRAY['owner'])` — only the owner can call it.
  Behaviour (mirrors admin_verify_payment's approve path):
    1. Rate-limit helper NOT called (owner-only, no abuse surface).
    2. Locks the order row FOR UPDATE by guest_token; requires
       payment_method='upi', payment_status='pending'.
    3. Sets payment_status='paid', status='confirmed', payment_reference
       left untouched (NULL → stays NULL; audit notes it is simulated).
    4. Inserts shipment_events row (status 'confirmed',
       note 'Payment verified (simulated test payment). Order confirmed.').
    5. Inserts admin_audit_logs row with action 'simulate_upi_payment' and
       metadata {simulated: true, order_number}.
    6. Returns { ok: true, order_number, payment_status, status }.
    7. RAISEs clear exceptions for: order not found / not a UPI order /
       already processed (404-style messages, no schema leakage).

## 3. Security
- simulate_upi_payment: REVOKE EXECUTE FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE TO authenticated only — the has_admin_role(['owner']) check
  inside is the real gate (anon calls would fail the guard anyway since
  auth.uid() is null).
- preview_coupon grants unchanged: anon + authenticated EXECUTE.

## 4. Reversibility
- Re-running is safe (CREATE OR REPLACE).
- To fully roll back: DROP FUNCTION simulate_upi_payment(uuid) and re-apply
  the preview_coupon body from 20261227151000 (with STABLE, which was wrong).
- No tables, columns, or rows are altered or dropped.
*/

-- ---------- 1. preview_coupon: STABLE → VOLATILE (bug fix) ----------
CREATE OR REPLACE FUNCTION public.preview_coupon(p_code text, p_subtotal integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
v_coupon public.coupons%ROWTYPE;
v_discount integer := 0;
BEGIN
PERFORM public.check_rate_limit(public.client_bucket_key('coupon'), 20, 600);

IF p_code IS NULL OR btrim(p_code) = '' THEN
RETURN jsonb_build_object('valid', false, 'message', 'Enter a coupon code.');
END IF;
IF p_subtotal IS NULL OR p_subtotal < 0 THEN
RETURN jsonb_build_object('valid', false, 'message', 'Could not check this coupon.');
END IF;

SELECT * INTO v_coupon FROM public.coupons
WHERE upper(code) = upper(btrim(p_code)) AND is_active = true;

IF NOT FOUND THEN
RETURN jsonb_build_object('valid', false, 'message', 'That code is not valid or has expired.');
END IF;

IF p_subtotal < v_coupon.min_order_value THEN
RETURN jsonb_build_object(
'valid', false,
'message', 'This code needs a minimum order of Rs ' || v_coupon.min_order_value::text
);
END IF;

IF v_coupon.kind = 'percent' THEN
v_discount := floor(p_subtotal * v_coupon.value / 100);
ELSE
v_discount := least(v_coupon.value, p_subtotal);
END IF;

RETURN jsonb_build_object(
'valid', true,
'code', v_coupon.code,
'kind', v_coupon.kind,
'discount', v_discount
);
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_coupon(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_coupon(text, integer) TO anon, authenticated;

-- ---------- 2. simulate_upi_payment (owner-only test convenience) ----------
CREATE OR REPLACE FUNCTION public.simulate_upi_payment(p_guest_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
v_order_id uuid;
v_order_number text;
BEGIN
IF NOT public.has_admin_role(ARRAY['owner'::text]) THEN
RAISE EXCEPTION 'Not authorized';
END IF;

IF p_guest_token IS NULL THEN
RAISE EXCEPTION 'Order not found';
END IF;

SELECT id, order_number INTO v_order_id, v_order_number
FROM public.orders
WHERE guest_token = p_guest_token
AND payment_method = 'upi'
AND payment_status = 'pending'
FOR UPDATE;

IF NOT FOUND THEN
RAISE EXCEPTION 'This order cannot accept a simulated payment (not found, not a UPI order, or already processed)';
END IF;

UPDATE public.orders
SET payment_status = 'paid', status = 'confirmed', updated_at = now()
WHERE id = v_order_id;

INSERT INTO public.shipment_events (order_id, status, note)
VALUES (v_order_id, 'confirmed', 'Payment verified (simulated test payment). Order confirmed.');

INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
VALUES (auth.uid(), 'simulate_upi_payment', 'orders', v_order_id,
jsonb_build_object('simulated', true, 'order_number', v_order_number));

RETURN jsonb_build_object(
'ok', true,
'order_number', v_order_number,
'payment_status', 'paid',
'status', 'confirmed'
);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.simulate_upi_payment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.simulate_upi_payment(uuid) TO authenticated;
