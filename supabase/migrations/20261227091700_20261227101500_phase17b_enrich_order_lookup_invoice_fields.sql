/*
# Phase 17b — enrich order lookup with invoice fields

1. Summary (plain English)
- The printable invoice needs four fields the order lookup did not return yet:
  the customer's email, the UPI payment reference, and each item's MRP and SKU.
- This recreates the SAME lookup function with those fields added. No data changes,
  no permission changes; the JSON gains keys, so the existing confirmation page and
  edge function keep working unchanged.

2. Modified Functions
- `get_order_for_token(p_token uuid)`: output JSON now also includes
  'email' (customer email, may be empty), 'payment_reference' (12-digit UPI reference
  or null) on the order, and 'mrp' and 'sku' on each item (items sorted by name).

3. Security
- Unchanged: SECURITY DEFINER, search_path pinned, EXECUTE for service_role only
  (the order-lookup edge function calls it with the service key).
*/

CREATE OR REPLACE FUNCTION public.get_order_for_token(p_token uuid)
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
) ORDER BY name), '[]'::jsonb) INTO v_items
FROM order_items WHERE order_id = v_order.id;

SELECT COALESCE(jsonb_agg(jsonb_build_object(
'status', status, 'note', note, 'occurred_at', occurred_at
) ORDER BY occurred_at), '[]'::jsonb) INTO v_events
FROM shipment_events WHERE order_id = v_order.id;

RETURN jsonb_build_object(
'order_number', v_order.order_number,
'status', v_order.status,
'payment_status', v_order.payment_status,
'payment_method', v_order.payment_method,
'payment_reference', v_order.payment_reference,
'full_name', v_order.full_name,
'phone', v_order.phone,
'email', v_order.email,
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

REVOKE EXECUTE ON FUNCTION public.get_order_for_token(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_order_for_token(uuid) TO service_role;
