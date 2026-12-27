/*
# Fix guest UPI reference submission (audit log NOT NULL violation)

## 1. Why (bug being fixed)
`submit_upi_reference(uuid, text)` inserts into `admin_audit_logs` with
`actor_user_id = auth.uid()`. A GUEST (anon) caller has no session, so
auth.uid() is NULL and the insert violates the column's NOT NULL constraint
(23502). Result: every guest's "Submit reference" on the payment page failed
with a database error and the order stayed stuck in 'new' — the exact report
"order placed, payment by UPI not working". Signed-in callers were unaffected.

## 2. What changes
- `submit_upi_reference(uuid, text)` recreated with an identical body EXCEPT
  the admin_audit_logs insert is wrapped in
  `IF auth.uid() IS NOT NULL THEN ... END IF;`
  Guest actions remain fully traceable through the shipment_events row
  ('UPI reference submitted. Awaiting verification.') which is already written
  for every submission. No signature, grants, or other logic change.
- No tables, columns, or rows altered; safe to re-run (CREATE OR REPLACE).

## 3. Security
- Same grants re-asserted: EXECUTE to anon, authenticated (it is the guest
  payment path); rate limiter call unchanged (5 per 10 min per token).
- The audit table remains untouchable by clients; this function is
  SECURITY DEFINER and writes a row only when a real user session exists.

## 4. Reversibility
- Re-apply the previous body (unconditional audit insert) to roll back.
- Reference: function body otherwise identical to 20261227151000.
*/

CREATE OR REPLACE FUNCTION public.submit_upi_reference(p_guest_token uuid, p_reference text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
v_order_id uuid;
v_reference text := upper(COALESCE(trim(p_reference), ''));
BEGIN
PERFORM public.check_rate_limit('upiref:' || COALESCE(p_guest_token::text, 'unknown'), 5, 600);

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

-- Audit rows require a signed-in actor; guests are traced via shipment_events.
IF auth.uid() IS NOT NULL THEN
INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
VALUES (auth.uid(), 'submit_upi_reference', 'orders', v_order_id, jsonb_build_object('reference', v_reference));
END IF;

RETURN 'ok';
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_upi_reference(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_upi_reference(uuid, text) TO anon, authenticated;
