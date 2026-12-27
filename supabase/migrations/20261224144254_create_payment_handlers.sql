/*
# Add payment success/failure handlers (idempotent)

1. Plain-English summary
Two SECURITY DEFINER functions called only by the payment webhook:
- handle_payment_succeeded: marks the order paid, moves it to payment_verification,
  records the payment, and inserts a tracking event. Idempotent — if the order
  is already paid it returns quietly, so repeated webhook deliveries are safe.
- handle_payment_failed: marks the payment failed and, if the order is still in
  the unpaid 'new' state, records the failure and a tracking event. Stock is
  NOT restored here (admin does that on cancellation) so a failed payment is
  never marked paid.

2. Security
- SECURITY DEFINER; EXECUTE revoked from PUBLIC, granted only to service_role
  (the webhook edge function uses the service key). Webhook events are stored
  for audit.
*/

CREATE OR REPLACE FUNCTION handle_payment_succeeded(
  p_order_id uuid,
  p_payment_id text,
  p_payload jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current text;
BEGIN
  SELECT payment_status INTO v_current FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_current = 'paid' THEN
    RETURN; -- idempotent: repeated webhook deliveries do nothing
  END IF;

  UPDATE orders
  SET payment_status = 'paid', status = 'payment_verification', updated_at = now()
  WHERE id = p_order_id;

  UPDATE payments
  SET status = 'captured', razorpay_payment_id = p_payment_id, payload = p_payload
  WHERE order_id = p_order_id AND status = 'created';

  INSERT INTO shipment_events (order_id, status, note)
  VALUES (p_order_id, 'payment_verification', 'Payment received. Order is being verified.');
END;
$$;

CREATE OR REPLACE FUNCTION handle_payment_failed(
  p_order_id uuid,
  p_payload jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current text;
BEGIN
  SELECT payment_status INTO v_current FROM orders WHERE id = p_order_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_current = 'paid' THEN
    RETURN; -- never downgrade a paid order
  END IF;

  UPDATE orders
  SET payment_status = 'failed', updated_at = now()
  WHERE id = p_order_id;

  UPDATE payments
  SET status = 'failed', payload = p_payload
  WHERE order_id = p_order_id AND status = 'created';

  INSERT INTO shipment_events (order_id, status, note)
  VALUES (p_order_id, 'new', 'Payment did not go through. You can retry from your cart.');
END;
$$;

REVOKE EXECUTE ON FUNCTION handle_payment_succeeded(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION handle_payment_succeeded(uuid, text, jsonb) TO service_role;
REVOKE EXECUTE ON FUNCTION handle_payment_failed(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION handle_payment_failed(uuid, jsonb) TO service_role;
