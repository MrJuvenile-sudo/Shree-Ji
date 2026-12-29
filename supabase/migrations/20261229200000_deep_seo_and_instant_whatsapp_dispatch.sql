-- ============================================================================
-- Deep SEO Columns/Triggers + Guaranteed Instant Owner WhatsApp Dispatch
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Product Deep SEO columns, auto-enrichment trigger, and specialist RPC
-- ----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_keywords text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.build_specialist_product_seo_title(
  p_name text,
  p_gsm integer DEFAULT NULL,
  p_fit text DEFAULT NULL,
  p_category text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_name text := btrim(coalesce(p_name, 'SHREEJI Apparel'));
  v_suffix text;
  v_candidate text;
BEGIN
  IF p_gsm IS NOT NULL AND p_gsm > 0 THEN
    v_suffix := p_gsm::text || ' GSM — SHREEJI';
  ELSIF nullif(btrim(coalesce(p_fit, '')), '') IS NOT NULL THEN
    v_suffix := btrim(p_fit) || ' — SHREEJI';
  ELSIF nullif(btrim(coalesce(p_category, '')), '') IS NOT NULL THEN
    v_suffix := btrim(p_category) || ' — SHREEJI';
  ELSE
    v_suffix := 'Devotional Wear — SHREEJI';
  END IF;

  v_candidate := 'Buy ' || v_name || ' | ' || v_suffix;
  IF length(v_candidate) <= 64 THEN
    RETURN v_candidate;
  END IF;

  v_candidate := v_name || ' — SHREEJI';
  IF length(v_candidate) <= 64 THEN
    RETURN v_candidate;
  END IF;

  RETURN left(v_name, 54) || ' — SHREEJI';
END;
$$;

CREATE OR REPLACE FUNCTION public.build_specialist_product_seo_description(
  p_name text,
  p_price integer,
  p_colour text DEFAULT NULL,
  p_fabric text DEFAULT NULL,
  p_gsm integer DEFAULT NULL,
  p_fit text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_vrindavan boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_parts text[] := ARRAY[]::text[];
  v_specs text := '';
  v_out text;
BEGIN
  IF p_gsm IS NOT NULL AND p_gsm > 0 THEN
    v_parts := array_append(v_parts, p_gsm::text || ' GSM');
  END IF;
  IF nullif(btrim(coalesce(p_fabric, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_fabric));
  END IF;
  IF nullif(btrim(coalesce(p_fit, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_fit));
  END IF;
  IF nullif(btrim(coalesce(p_colour, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_colour));
  END IF;

  IF array_length(v_parts, 1) IS NOT NULL THEN
    v_specs := ' (' || array_to_string(v_parts, ', ') || ')';
  END IF;

  v_out := 'Shop ' || btrim(coalesce(p_name, 'SHREEJI devotional piece')) || v_specs ||
    CASE WHEN coalesce(p_price, 0) > 0 THEN ' at Rs ' || p_price::text ELSE '' END ||
    '. ' ||
    CASE WHEN coalesce(p_vrindavan, false)
      THEN 'Inspired by Vrindavan bhakti with pan-India delivery.'
      ELSE 'Devotional craft by SHREEJI with pan-India delivery.'
    END;

  IF length(v_out) < 110 AND nullif(btrim(coalesce(p_description, '')), '') IS NOT NULL THEN
    v_out := v_out || ' ' || btrim(p_description);
  END IF;

  RETURN left(regexp_replace(v_out, '\s+', ' ', 'g'), 160);
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_products_auto_seo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat_label text := '';
  v_colour text;
  v_kw text[];
BEGIN
  IF NEW.category_id IS NOT NULL THEN
    SELECT coalesce(label, '') INTO v_cat_label FROM public.categories WHERE id = NEW.category_id;
  END IF;

  v_colour := coalesce(nullif(btrim(NEW.colour), ''), nullif(btrim(coalesce(NEW.colours->>0, '')), ''), '');

  IF btrim(coalesce(NEW.seo_title, '')) = '' THEN
    NEW.seo_title := public.build_specialist_product_seo_title(NEW.name, NEW.gsm, NEW.fit, v_cat_label);
  END IF;

  IF btrim(coalesce(NEW.seo_description, '')) = '' THEN
    NEW.seo_description := public.build_specialist_product_seo_description(
      NEW.name,
      NEW.price,
      v_colour,
      NEW.fabric,
      NEW.gsm,
      NEW.fit,
      NEW.description,
      NEW.vrindavan_collection
    );
  END IF;

  IF btrim(coalesce(NEW.seo_keywords, '')) = '' THEN
    v_kw := ARRAY[
      btrim(NEW.name),
      CASE WHEN v_cat_label <> '' THEN 'SHREEJI ' || v_cat_label ELSE 'SHREEJI devotional clothing' END,
      'devotional apparel India',
      CASE WHEN NEW.audience IN ('men', 'women') THEN NEW.audience || ' devotional wear' ELSE 'unisex devotional wear' END,
      CASE WHEN v_colour <> '' THEN v_colour || ' ' || coalesce(nullif(v_cat_label, ''), 'tee') ELSE NULL END,
      CASE WHEN NEW.gsm IS NOT NULL AND NEW.gsm > 0 THEN NEW.gsm::text || ' GSM combed cotton' ELSE NULL END,
      CASE WHEN NEW.vrindavan_collection THEN 'Vrindavan collection' ELSE 'Radha Krishna bhakti wear' END
    ];
    NEW.seo_keywords := left(
      array_to_string(
        ARRAY(SELECT DISTINCT btrim(x) FROM unnest(v_kw) AS x WHERE nullif(btrim(coalesce(x, '')), '') IS NOT NULL),
        ', '
      ),
      300
    );
  END IF;

  -- Always keep semantic search_text synchronized cleanly
  NEW.search_text := left(
    regexp_replace(
      lower(
        concat_ws(
          ' ',
          NEW.name,
          NEW.slug,
          v_cat_label,
          NEW.audience,
          v_colour,
          NEW.theme_line,
          NEW.fabric,
          NEW.fit,
          NEW.print_method,
          CASE WHEN NEW.vrindavan_collection THEN 'vrindavan braj radha krishna' ELSE '' END,
          NEW.seo_keywords
        )
      ),
      '\s+',
      ' ',
      'g'
    ),
    600
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_products_auto_seo ON public.products;
CREATE TRIGGER trg_products_auto_seo
BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.trg_products_auto_seo();

-- Backfill existing products with specialist SEO fields & search_text
UPDATE public.products
SET updated_at = now()
WHERE seo_title = '' OR seo_description = '' OR seo_keywords = '' OR search_text = '';

CREATE OR REPLACE FUNCTION public.admin_set_product_seo(
  p_product_id uuid,
  p_seo_title text DEFAULT '',
  p_seo_description text DEFAULT '',
  p_seo_keywords text DEFAULT ''
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('catalogue') THEN
    RAISE EXCEPTION 'You do not have access to Catalogue';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  UPDATE public.products
  SET
    seo_title = left(btrim(coalesce(p_seo_title, '')), 120),
    seo_description = left(btrim(coalesce(p_seo_description, '')), 240),
    seo_keywords = left(btrim(coalesce(p_seo_keywords, '')), 300),
    updated_at = now()
  WHERE id = p_product_id;

  PERFORM public.write_admin_audit(
    v_actor,
    'update_product_seo',
    'product',
    p_product_id,
    NULL,
    NULL,
    '',
    jsonb_build_object('seo_title', left(btrim(coalesce(p_seo_title, '')), 120))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_product_seo(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_product_seo(uuid, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Auto-configure dispatch_url & enrich owner WhatsApp notifications
-- ----------------------------------------------------------------------------
UPDATE public.site_settings
SET
  value = jsonb_set(
    value,
    '{dispatch_url}',
    to_jsonb('https://cwaunngnverqkstmgonx.supabase.co/functions/v1/notify-dispatch'::text)
  ),
  updated_at = now()
WHERE key = 'notifications'
  AND coalesce(btrim(value->>'dispatch_url'), '') = '';

-- Enrich queue_order_notification with customer phone, payment method, city, pincode & items summary
CREATE OR REPLACE FUNCTION public.queue_order_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_phone text;
  v_items_summary text := '';
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.id IS NULL THEN
    RETURN NEW;
  END IF;

  v_phone := regexp_replace(v_order.phone, '[^0-9]', '', 'g');
  IF length(v_phone) = 10 AND v_phone ~ '^[6-9]' THEN
    v_phone := '91' || v_phone;
  END IF;
  IF length(v_phone) < 10 THEN
    v_phone := public.resolve_owner_whatsapp_phone();
  END IF;

  SELECT coalesce(
    string_agg(oi.name || CASE WHEN oi.size <> '' THEN ' (' || oi.size || ')' ELSE '' END || ' x' || oi.quantity::text, ', '),
    ''
  )
  INTO v_items_summary
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'order_event',
    v_phone,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'status', NEW.status,
      'note', NEW.note,
      'customer_name', v_order.full_name,
      'customer_phone', v_order.phone,
      'payment_method', v_order.payment_method,
      'payment_reference', v_order.payment_reference,
      'city', v_order.city,
      'pincode', v_order.pincode,
      'items_summary', left(v_items_summary, 300),
      'total', v_order.total,
      'courier_name', v_order.courier_name,
      'tracking_number', v_order.tracking_number
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

-- Include Stage 1 canonical statuses ('pending', 'pending_verification', 'returned') in admin_alerts trigger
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
  IF NEW.status NOT IN ('new', 'pending', 'payment_verification', 'pending_verification', 'cancelled', 'return_requested', 'returned') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('new', 'pending') THEN
    v_kind := 'new_order';
    v_severity := 'warning';
    v_title := 'New Order ' || v_order.order_number || ' (₹' || v_order.total::text || ')';
    v_body := v_order.full_name || ' (' || v_order.phone || ') · ' || upper(v_order.payment_method) || ' · ' || v_order.city;
  ELSIF NEW.status IN ('payment_verification', 'pending_verification') THEN
    v_kind := 'payment_verification';
    v_severity := 'warning';
    v_title := 'Payment UTR Submitted: ' || v_order.order_number;
    v_body := v_order.full_name || COALESCE(' · UTR ' || NULLIF(v_order.payment_reference, ''), '') || ' · ₹' || v_order.total::text;
  ELSIF NEW.status IN ('return_requested', 'returned') THEN
    v_kind := 'order_update';
    v_severity := 'warning';
    v_title := 'Return Alert: ' || v_order.order_number;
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

-- Queue Owner WhatsApp + Admin Alert on new product reviews
CREATE OR REPLACE FUNCTION public.notify_review_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prod_name text := 'Product';
  v_owner_phone text;
BEGIN
  SELECT coalesce(name, 'Product') INTO v_prod_name FROM public.products WHERE id = NEW.product_id;

  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    'website_event',
    'info',
    'New Product Review (' || NEW.rating::text || '/5 ★)',
    v_prod_name || ' · ' || COALESCE(NULLIF(NEW.title, ''), left(COALESCE(NEW.body, ''), 120)),
    'product',
    NEW.product_id,
    jsonb_build_object('review_id', NEW.id, 'rating', NEW.rating, 'product_name', v_prod_name)
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'website_event',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.id::text,
      'status', 'review_submitted',
      'product_name', v_prod_name,
      'rating', NEW.rating,
      'note', left(COALESCE(NEW.title || ': ', '') || COALESCE(NEW.body, ''), 200)
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_review_alert ON public.product_reviews;
CREATE TRIGGER trg_notify_review_alert
AFTER INSERT ON public.product_reviews
FOR EACH ROW EXECUTE FUNCTION public.notify_review_alert();

-- Queue Owner WhatsApp + Admin Alert on new custom_orders
CREATE OR REPLACE FUNCTION public.notify_custom_order_alert()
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
    'warning',
    'Custom Design Order ' || NEW.custom_number,
    NEW.full_name || ' (' || NEW.phone || ') · ' || NEW.placement || ' · Size ' || NEW.size,
    'custom_order',
    NEW.id,
    jsonb_build_object('custom_order_id', NEW.id, 'custom_number', NEW.custom_number, 'phone', NEW.phone)
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'website_event',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.custom_number,
      'status', 'custom_order',
      'customer_name', NEW.full_name,
      'phone', NEW.phone,
      'email', NEW.email,
      'note', NEW.size || ' · ' || NEW.placement || CASE WHEN NEW.notes <> '' THEN ' · ' || left(NEW.notes, 140) ELSE '' END
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_custom_order_alert ON public.custom_orders;
CREATE TRIGGER trg_notify_custom_order_alert
AFTER INSERT ON public.custom_orders
FOR EACH ROW EXECUTE FUNCTION public.notify_custom_order_alert();

-- Queue Owner WhatsApp + Admin Alert on new customer signup (profiles INSERT)
CREATE OR REPLACE FUNCTION public.notify_profile_signup_alert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner_phone text;
  v_email text := '';
BEGIN
  IF COALESCE(NEW.role, 'customer') <> 'customer' THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(email, '') INTO v_email FROM auth.users WHERE id = NEW.id;

  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, entity_id, metadata)
  VALUES (
    'website_event',
    'info',
    'New Customer Account Created',
    COALESCE(NULLIF(NEW.display_name, ''), NULLIF(v_email, ''), 'Customer') ||
      CASE WHEN NULLIF(NEW.phone, '') IS NOT NULL THEN ' · ' || NEW.phone ELSE '' END,
    'profile',
    NEW.id,
    jsonb_build_object('user_id', NEW.id, 'email', v_email, 'phone', NEW.phone)
  );

  v_owner_phone := public.resolve_owner_whatsapp_phone();
  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'website_event',
    v_owner_phone,
    jsonb_build_object(
      'order_number', NEW.id::text,
      'status', 'customer_signup',
      'customer_name', COALESCE(NULLIF(NEW.display_name, ''), 'New Customer'),
      'email', v_email,
      'phone', NEW.phone,
      'note', COALESCE(NULLIF(v_email, ''), COALESCE(NULLIF(NEW.phone, ''), 'Registered account'))
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_profile_signup_alert ON public.profiles;
CREATE TRIGGER trg_notify_profile_signup_alert
AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.notify_profile_signup_alert();

-- Instant outbox webhook trigger via pg_net (falls back cleanly to 5-min cron if pg_net absent)
CREATE OR REPLACE FUNCTION public.trigger_instant_notify_dispatch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
BEGIN
  SELECT NULLIF(btrim(value->>'dispatch_url'), '')
    INTO v_url
    FROM public.site_settings
   WHERE key = 'notifications';

  IF v_url IS NOT NULL AND to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') IS NOT NULL THEN
    PERFORM net.http_post(
      url := v_url,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := jsonb_build_object('outbox_id', NEW.id, 'kind', NEW.kind)
    );
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_instant_notify_dispatch ON public.notification_outbox;
CREATE TRIGGER trg_instant_notify_dispatch
AFTER INSERT ON public.notification_outbox
FOR EACH ROW EXECUTE FUNCTION public.trigger_instant_notify_dispatch();
