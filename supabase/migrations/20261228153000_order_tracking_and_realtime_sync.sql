/*
# Order Tracking RPC + Live Realtime Synchronization

1. Summary
- Adds `admin_update_order_tracking(p_order_id, p_courier_name, p_tracking_number)` so
  admins/order_staff can save courier & AWB/tracking details directly from the Orders panel
  and record a customer-visible timeline event when tracking is assigned/updated.
- Enriches `get_order_for_token(p_token)` with `updated_at` so guest confirmation & track
  order pages know exact last-updated timestamps.
- Adds `public.orders` and `public.shipment_events` to the `supabase_realtime` publication
  (RLS remains enforced so authenticated users only receive realtime events for their own orders).
*/

CREATE OR REPLACE FUNCTION public.admin_update_order_tracking(
  p_order_id uuid,
  p_courier_name text DEFAULT '',
  p_tracking_number text DEFAULT ''
)
RETURNS public.orders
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
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO v_prev FROM public.orders WHERE id = p_order_id;
  IF v_prev.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.orders
  SET
    courier_name = v_courier,
    tracking_number = v_tracking,
    updated_at = now()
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

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'update_tracking',
    'order',
    p_order_id,
    jsonb_build_object('courier_name', v_courier, 'tracking_number', v_tracking)
  );

  RETURN v_order;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_order_tracking(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_order_tracking(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_order_for_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE guest_token = p_token;
  IF v_order.id IS NULL THEN
    RETURN NULL;
  END IF;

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
    'updated_at', v_order.updated_at,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', name,
        'slug', slug,
        'size', size,
        'sku', sku,
        'image_url', image_url,
        'price', price,
        'mrp', mrp,
        'quantity', quantity
      ))
      FROM public.order_items
      WHERE order_id = v_order.id
    ), '[]'::jsonb),
    'events', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'status', status,
        'note', note,
        'occurred_at', occurred_at
      ) ORDER BY occurred_at)
      FROM public.shipment_events
      WHERE order_id = v_order.id
    ), '[]'::jsonb)
  );
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'shipment_events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.shipment_events;
    END IF;
  END IF;
END $$;
