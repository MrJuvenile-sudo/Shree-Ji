/*
# Stock Alerts, Website Activity Alerts & Owner WhatsApp Notifications

1. Summary
- Creates `public.admin_alerts` for real-time Admin alerts (out-of-stock, low-stock,
  new orders, payment verification submissions, custom design requests, and website signups).
- Adds triggers on `product_variants` (stock drops to 0 / <=3 / <=10), `shipment_events`
  (new orders, payment verification, returns, cancellations), `design_requests`, and
  `newsletter_subscribers` to create Admin alerts AND queue WhatsApp/notification jobs
  in `notification_outbox`.
- Automatically resolves the owner's WhatsApp number from `site_settings.notifications.owner_whatsapp_number`
  OR falls back to the website's `payment_settings.whatsapp_number`.
- Seeds alerts for any currently out-of-stock or low-stock variants so the Admin panel
  surfaces them immediately.
- Enables Realtime on `admin_alerts`, `product_variants`, `design_requests`, and `newsletter_subscribers`.
*/

CREATE TABLE IF NOT EXISTS public.admin_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (
    kind IN (
      'out_of_stock',
      'low_stock',
      'new_order',
      'payment_verification',
      'order_update',
      'design_request',
      'website_event'
    )
  ),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('critical', 'warning', 'info')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  entity_type text NOT NULL DEFAULT '',
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_alerts_unread_created
  ON public.admin_alerts (is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_alerts_created
  ON public.admin_alerts (created_at DESC);

ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON public.admin_alerts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_alerts TO service_role;

DROP POLICY IF EXISTS "Admins can view admin alerts" ON public.admin_alerts;
CREATE POLICY "Admins can view admin alerts"
  ON public.admin_alerts
  FOR SELECT
  TO authenticated
  USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

DROP POLICY IF EXISTS "Admins can update admin alerts" ON public.admin_alerts;
CREATE POLICY "Admins can update admin alerts"
  ON public.admin_alerts
  FOR UPDATE
  TO authenticated
  USING (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']))
  WITH CHECK (public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']));

CREATE OR REPLACE FUNCTION public.resolve_owner_whatsapp_phone()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw text;
  v_digits text;
BEGIN
  SELECT NULLIF(btrim(value->>'owner_whatsapp_number'), '')
    INTO v_raw
    FROM public.site_settings
   WHERE key = 'notifications';

  IF v_raw IS NULL THEN
    SELECT NULLIF(btrim(whatsapp_number), '')
      INTO v_raw
      FROM public.payment_settings
     LIMIT 1;
  END IF;

  v_digits := regexp_replace(COALESCE(v_raw, ''), '[^0-9]', '', 'g');
  IF length(v_digits) = 10 AND v_digits ~ '^[6-9]' THEN
    v_digits := '91' || v_digits;
  END IF;

  IF length(v_digits) < 10 THEN
    RETURN 'owner';
  END IF;

  RETURN v_digits;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_owner_whatsapp_phone() FROM PUBLIC, anon, authenticated;

-- 1) Stock depleted / low stock alerts
CREATE OR REPLACE FUNCTION public.notify_stock_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_kind text;
  v_severity text;
  v_title text;
  v_body text;
  v_should_alert boolean := false;
  v_prev_stock integer;
  v_owner_phone text;
BEGIN
  SELECT * INTO v_product FROM public.products WHERE id = NEW.product_id;
  IF v_product.id IS NULL OR v_product.status = 'archived' THEN
    RETURN NEW;
  END IF;

  v_prev_stock := CASE WHEN TG_OP = 'UPDATE' THEN OLD.stock ELSE NULL END;

  IF NEW.stock = 0 AND (TG_OP = 'INSERT' OR COALESCE(OLD.stock, 0) > 0) THEN
    v_should_alert := true;
    v_kind := 'out_of_stock';
    v_severity := 'critical';
    v_title := 'Out of Stock: ' || v_product.name || ' (' || NEW.size || ')';
    v_body := 'SKU ' || NEW.sku || ' has finished (0 left). Restock needed in Catalogue.';
  ELSIF NEW.stock BETWEEN 1 AND 3 AND (TG_OP = 'INSERT' OR COALESCE(OLD.stock, 999) > 3) THEN
    v_should_alert := true;
    v_kind := 'low_stock';
    v_severity := 'warning';
    v_title := 'Critically Low Stock: ' || v_product.name || ' (' || NEW.size || ')';
    v_body := 'Only ' || NEW.stock || ' left for SKU ' || NEW.sku || '.';
  ELSIF NEW.stock BETWEEN 4 AND 10 AND (TG_OP = 'INSERT' OR COALESCE(OLD.stock, 999) > 10) THEN
    v_should_alert := true;
    v_kind := 'low_stock';
    v_severity := 'warning';
    v_title := 'Low Stock Alert: ' || v_product.name || ' (' || NEW.size || ')';
    v_body := NEW.stock || ' units remaining for SKU ' || NEW.sku || '.';
  END IF;

  IF NOT v_should_alert THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    v_kind,
    v_severity,
    v_title,
    v_body,
    'product',
    v_product.id,
    jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'slug', v_product.slug,
      'variant_id', NEW.id,
      'size', NEW.size,
      'sku', NEW.sku,
      'old_stock', v_prev_stock,
      'new_stock', NEW.stock
    )
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'stock_alert',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.id::text || ':' || NEW.stock::text || ':' || to_char(now(), 'YYYYMMDDHH24MI'),
      'status', v_kind,
      'note', NEW.sku || ' -> ' || NEW.stock::text,
      'product_id', v_product.id,
      'product_name', v_product.name,
      'size', NEW.size,
      'sku', NEW.sku,
      'old_stock', v_prev_stock,
      'new_stock', NEW.stock
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_stock_alert ON public.product_variants;
CREATE TRIGGER trg_notify_stock_alert
AFTER INSERT OR UPDATE OF stock ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION public.notify_stock_alert();

-- 2) Admin live alerts when orders arrive, submit payment, cancel, or request return
CREATE OR REPLACE FUNCTION public.notify_admin_order_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_kind text;
  v_severity text;
  v_title text;
  v_body text;
BEGIN
  IF NEW.status NOT IN ('new', 'payment_verification', 'cancelled', 'return_requested') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'new' THEN
    v_kind := 'new_order';
    v_severity := 'warning';
    v_title := 'New Order ' || v_order.order_number || ' (₹' || v_order.total::text || ')';
    v_body := v_order.full_name || ' · ' || upper(v_order.payment_method) || ' · ' || v_order.city;
  ELSIF NEW.status = 'payment_verification' THEN
    v_kind := 'payment_verification';
    v_severity := 'warning';
    v_title := 'Payment UTR Submitted: ' || v_order.order_number;
    v_body := v_order.full_name || COALESCE(' · UTR ' || v_order.payment_reference, '') || ' · ₹' || v_order.total::text;
  ELSIF NEW.status = 'return_requested' THEN
    v_kind := 'order_update';
    v_severity := 'warning';
    v_title := 'Return Requested: ' || v_order.order_number;
    v_body := v_order.full_name || COALESCE(' — ' || NULLIF(NEW.note, ''), '');
  ELSE
    v_kind := 'order_update';
    v_severity := 'info';
    v_title := 'Order Cancelled: ' || v_order.order_number;
    v_body := v_order.full_name || COALESCE(' — ' || NULLIF(NEW.note, ''), '');
  END IF;

  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    v_kind,
    v_severity,
    v_title,
    v_body,
    'order',
    v_order.id,
    jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'customer_name', v_order.full_name,
      'phone', v_order.phone,
      'total', v_order.total,
      'payment_method', v_order.payment_method,
      'status', NEW.status
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_alert_on_order_event ON public.shipment_events;
CREATE TRIGGER trg_admin_alert_on_order_event
AFTER INSERT ON public.shipment_events
FOR EACH ROW EXECUTE FUNCTION public.notify_admin_order_alert();

-- 3) Custom Design Requests -> Admin Alert + Owner WhatsApp outbox
CREATE OR REPLACE FUNCTION public.notify_design_request_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_phone text;
BEGIN
  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    'design_request',
    'info',
    'New Custom Design Request (' || NEW.size || ')',
    COALESCE(NULLIF(NEW.email, ''), NULLIF(NEW.phone, ''), 'Customer') || ' · ' || NEW.placement || ' placement',
    'design_request',
    NEW.id,
    jsonb_build_object(
      'request_id', NEW.id,
      'size', NEW.size,
      'placement', NEW.placement,
      'email', NEW.email,
      'phone', NEW.phone,
      'message', left(COALESCE(NEW.message, ''), 200)
    )
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'website_event',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.id::text,
      'status', 'design_request',
      'note', NEW.size || ' · ' || NEW.placement,
      'email', NEW.email,
      'phone', NEW.phone,
      'message', left(COALESCE(NEW.message, ''), 200)
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_design_request_alert ON public.design_requests;
CREATE TRIGGER trg_notify_design_request_alert
AFTER INSERT ON public.design_requests
FOR EACH ROW EXECUTE FUNCTION public.notify_design_request_alert();

-- 4) Website Newsletter / WhatsApp Community Signups -> Admin Alert + Owner WhatsApp outbox
CREATE OR REPLACE FUNCTION public.notify_newsletter_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_phone text;
BEGIN
  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    'website_event',
    'info',
    'New Website Subscriber',
    NEW.email || CASE WHEN NEW.whatsapp_opt_in THEN ' · WhatsApp updates opted in' ELSE '' END,
    'newsletter',
    NEW.id,
    jsonb_build_object(
      'email', NEW.email,
      'whatsapp_opt_in', NEW.whatsapp_opt_in
    )
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'website_event',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.id::text,
      'status', 'newsletter_signup',
      'note', NEW.email,
      'email', NEW.email,
      'whatsapp_opt_in', NEW.whatsapp_opt_in
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_newsletter_alert ON public.newsletter_subscribers;
CREATE TRIGGER trg_notify_newsletter_alert
AFTER INSERT ON public.newsletter_subscribers
FOR EACH ROW EXECUTE FUNCTION public.notify_newsletter_alert();

-- 5) Admin RPCs for reading & dismissing alerts and inspecting recent WhatsApp outbox status
CREATE OR REPLACE FUNCTION public.admin_mark_alert_read(p_alert_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_alert_id IS NULL THEN
    UPDATE public.admin_alerts SET is_read = true WHERE is_read = false;
  ELSE
    UPDATE public.admin_alerts SET is_read = true WHERE id = p_alert_id;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_mark_alert_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_mark_alert_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_outbox_queue(p_limit integer DEFAULT 20)
RETURNS TABLE (
  id uuid,
  kind text,
  status text,
  summary text,
  dispatched_at timestamptz,
  dispatch_attempts integer,
  last_error text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.kind,
    COALESCE(o.payload->>'status', o.kind) AS status,
    COALESCE(
      NULLIF(o.payload->>'product_name', '') || ' (' || COALESCE(o.payload->>'size', '') || ')',
      NULLIF(o.payload->>'order_number', ''),
      NULLIF(o.payload->>'note', ''),
      o.kind
    ) AS summary,
    o.dispatched_at,
    o.dispatch_attempts,
    o.last_error,
    o.created_at
  FROM public.notification_outbox o
  ORDER BY o.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_outbox_queue(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_outbox_queue(integer) TO authenticated;

-- 6) Seed active alerts for existing out-of-stock or low-stock variants
INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
SELECT
  CASE WHEN pv.stock = 0 THEN 'out_of_stock' ELSE 'low_stock' END,
  CASE WHEN pv.stock = 0 THEN 'critical' ELSE 'warning' END,
  CASE
    WHEN pv.stock = 0 THEN 'Out of Stock: ' || p.name || ' (' || pv.size || ')'
    ELSE 'Low Stock Alert: ' || p.name || ' (' || pv.size || ')'
  END,
  CASE
    WHEN pv.stock = 0 THEN 'SKU ' || pv.sku || ' is out of stock (0 left). Restock needed.'
    ELSE pv.stock::text || ' units left for SKU ' || pv.sku || '.'
  END,
  'product',
  p.id,
  jsonb_build_object(
    'product_id', p.id,
    'product_name', p.name,
    'slug', p.slug,
    'variant_id', pv.id,
    'size', pv.size,
    'sku', pv.sku,
    'new_stock', pv.stock
  )
FROM public.product_variants pv
JOIN public.products p ON p.id = pv.product_id
WHERE p.status <> 'archived'
  AND pv.stock <= 10
  AND NOT EXISTS (
    SELECT 1
    FROM public.admin_alerts a
    WHERE a.is_read = false
      AND a.entity_id = p.id
      AND a.metadata->>'variant_id' = pv.id::text
  );

-- 7) Enable Realtime on alerts, stock variants, design requests & subscribers
DO $$
DECLARE
  v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['admin_alerts', 'product_variants', 'design_requests', 'newsletter_subscribers']
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END $$;
