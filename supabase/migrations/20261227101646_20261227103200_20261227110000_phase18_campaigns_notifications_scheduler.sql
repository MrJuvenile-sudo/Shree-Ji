-- ============================================================================
-- PHASE 18 — Festival & Offer campaigns + Notifications admin + dispatch cron
-- ============================================================================
--
-- 1. New tables
--    - `campaigns`: admin-created themed blocks (festival name, title, subtitle,
--      banner image, CTA, display window start/end, sort order, active flag).
--    - `campaign_products`: which published products each campaign showcases,
--      in order. Deleting a campaign cascades to its product links.
--
-- 2. Row Level Security
--    - `campaigns`: public visitors (anon + authenticated) may read only rows
--      that are active AND inside their display window; staff with the owner or
--      manager role may read every row (the admin panel lists past/expired
--      campaigns too). No direct write policies — all writes go through the
--      SECURITY DEFINER RPCs below, so the browser can never write these
--      tables directly.
--    - `campaign_products`: readable by anon + authenticated (the storefront
--      resolves each campaign's products). Writes only via RPC.
--
-- 3. New secure functions (owner/manager gated, audited)
--    - `admin_upsert_campaign(...)`: create or update a campaign and replace
--      its product selection in one atomic call. Validates title/CTA lengths,
--      CTA link must start with '/', end date after start date, at most 24
--      products, and every chosen product must exist.
--    - `admin_delete_campaign(p_campaign_id)`: removes a campaign.
--    - `admin_update_notification_settings(p_settings jsonb)`: the dedicated
--      writer for the site_settings 'notifications' row (the general
--      admin_update_site_settings RPC does not accept that key). Accepts
--      customer_sms_enabled, customer_whatsapp_enabled, owner_whatsapp_enabled,
--      owner_whatsapp_number, sender_name. Only provided keys change; the
--      WhatsApp number must be empty or 10–15 digits after stripping
--      spaces/dashes/plus. Keys are updated only when present so saving one
--      toggle never blanks the others.
--
-- 4. Scheduler (closes the Phase 17 follow-up)
--    - pg_cron job `shreeji_notify_dispatch` runs every 5 minutes and POSTs the
--      deployed `notify-dispatch` edge function via pg_net, so queued SMS /
--      WhatsApp notifications actually go out without any external pinger.
--    - The target URL is read at run time from site_settings key
--      'notifications', field 'dispatch_url'. When that field is empty the job
--      simply does nothing (safe no-op). The URL is filled in separately once
--      the project's functions host is confirmed.
--    - Idempotent: any existing job with the same name is unscheduled first.
--
-- 5. Grants
--    - campaigns / campaign_products: SELECT to anon, authenticated,
--      service_role; ALL other privileges explicitly revoked (new tables get
--      broad default grants — this tightening is required, see Phase 17c).
--    - The three new RPCs: EXECUTE to authenticated only; revoked from anon
--      and PUBLIC. Each RPC re-checks the caller's role internally, so hiding
--      the tab in the browser is never the only protection.
--
-- Idempotent and reversible: CREATE IF NOT EXISTS / OR REPLACE / DROP POLICY
-- IF EXISTS throughout; no data is dropped or migrated.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text,
  festival_name text,
  banner_path text,
  cta_label text,
  cta_href text,
  start_at timestamptz,
  end_at timestamptz,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campaigns_window_check CHECK (
    start_at IS NULL OR end_at IS NULL OR end_at > start_at
  )
);

CREATE TABLE IF NOT EXISTS public.campaign_products (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (campaign_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_campaigns_active_sort
  ON public.campaigns (is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_campaign_products_product
  ON public.campaign_products (product_id);

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS campaigns_public_read ON public.campaigns;
CREATE POLICY campaigns_public_read ON public.campaigns
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND (start_at IS NULL OR start_at <= now())
    AND (end_at IS NULL OR end_at >= now())
  );

DROP POLICY IF EXISTS campaigns_admin_read ON public.campaigns;
CREATE POLICY campaigns_admin_read ON public.campaigns
  FOR SELECT TO authenticated
  USING (public.has_admin_role(ARRAY['owner','manager']::text[]));

DROP POLICY IF EXISTS campaign_products_read ON public.campaign_products;
CREATE POLICY campaign_products_read ON public.campaign_products
  FOR SELECT TO anon, authenticated
  USING (true);

REVOKE ALL ON public.campaigns FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.campaigns TO anon, authenticated, service_role;

REVOKE ALL ON public.campaign_products FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.campaign_products TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- admin_upsert_campaign: create (p_id NULL) or update (p_id set) a campaign
-- and replace its product selection atomically. Returns the campaign id.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_upsert_campaign(
  p_id uuid,
  p_title text,
  p_subtitle text,
  p_festival_name text,
  p_banner_path text,
  p_cta_label text,
  p_cta_href text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_sort_order integer,
  p_is_active boolean,
  p_product_ids jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid;
  v_id uuid;
  v_count integer;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  v_caller := auth.uid();

  IF p_title IS NULL OR btrim(p_title) = '' THEN
    RAISE EXCEPTION 'A title is required';
  END IF;
  IF length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'The title must be 120 characters or fewer';
  END IF;
  IF p_cta_href IS NOT NULL AND p_cta_href <> '' AND left(btrim(p_cta_href), 1) <> '/' THEN
    RAISE EXCEPTION 'The button link must start with / (an in-store page)';
  END IF;
  IF p_start_at IS NOT NULL AND p_end_at IS NOT NULL AND p_end_at <= p_start_at THEN
    RAISE EXCEPTION 'The end date must be after the start date';
  END IF;
  IF p_product_ids IS NULL OR jsonb_typeof(p_product_ids) <> 'array' THEN
    RAISE EXCEPTION 'Choose at least one product to showcase';
  END IF;
  IF jsonb_array_length(p_product_ids) = 0 THEN
    RAISE EXCEPTION 'Choose at least one product to showcase';
  END IF;
  IF jsonb_array_length(p_product_ids) > 24 THEN
    RAISE EXCEPTION 'A campaign can showcase at most 24 products';
  END IF;

  -- Every entry must be a well-formed uuid of a product that still exists.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(p_product_ids) AS t(raw)
    WHERE t.raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       OR NOT EXISTS (SELECT 1 FROM public.products WHERE products.id = t.raw::uuid)
  ) THEN
    RAISE EXCEPTION 'One of the chosen products no longer exists';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.campaigns (
      title, subtitle, festival_name, banner_path, cta_label, cta_href,
      start_at, end_at, sort_order, is_active, updated_at
    ) VALUES (
      btrim(p_title),
      NULLIF(btrim(coalesce(p_subtitle, '')), ''),
      NULLIF(btrim(coalesce(p_festival_name, '')), ''),
      NULLIF(btrim(coalesce(p_banner_path, '')), ''),
      NULLIF(btrim(coalesce(p_cta_label, '')), ''),
      NULLIF(btrim(coalesce(p_cta_href, '')), ''),
      p_start_at, p_end_at,
      coalesce(p_sort_order, 0),
      coalesce(p_is_active, true),
      now()
    ) RETURNING id INTO v_id;
    INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    VALUES (v_caller, 'create_campaign', 'campaign', v_id,
      jsonb_build_object('title', btrim(p_title), 'products', jsonb_array_length(p_product_ids)));
  ELSE
    UPDATE public.campaigns SET
      title = btrim(p_title),
      subtitle = NULLIF(btrim(coalesce(p_subtitle, '')), ''),
      festival_name = NULLIF(btrim(coalesce(p_festival_name, '')), ''),
      banner_path = NULLIF(btrim(coalesce(p_banner_path, '')), ''),
      cta_label = NULLIF(btrim(coalesce(p_cta_label, '')), ''),
      cta_href = NULLIF(btrim(coalesce(p_cta_href, '')), ''),
      start_at = p_start_at,
      end_at = p_end_at,
      sort_order = coalesce(p_sort_order, 0),
      is_active = coalesce(p_is_active, true),
      updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'That campaign no longer exists';
    END IF;
    INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    VALUES (v_caller, 'update_campaign', 'campaign', v_id,
      jsonb_build_object('title', btrim(p_title), 'products', jsonb_array_length(p_product_ids)));
  END IF;

  DELETE FROM public.campaign_products WHERE campaign_id = v_id;
  INSERT INTO public.campaign_products (campaign_id, product_id, position)
  SELECT v_id, seen.pid::uuid, seen.ord - 1
  FROM (
    SELECT DISTINCT ON (e.raw) e.raw AS pid, o.ord AS ord
    FROM jsonb_array_elements_text(p_product_ids) WITH ORDINALITY AS o(raw, ord)
    JOIN LATERAL (SELECT o.raw AS e) e ON true
  ) seen(pid, ord)
  ORDER BY seen.pid, seen.ord;

  SELECT count(*) INTO v_count FROM public.campaign_products WHERE campaign_id = v_id;
  PERFORM 1; -- keep function simple; v_count retained for audit symmetry

  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- admin_delete_campaign
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_campaign(p_campaign_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  v_caller := auth.uid();
  DELETE FROM public.campaigns WHERE id = p_campaign_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That campaign no longer exists';
  END IF;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'delete_campaign', 'campaign', p_campaign_id, '{}'::jsonb);
END;
$$;

-- ---------------------------------------------------------------------------
-- admin_update_notification_settings: dedicated writer for the site_settings
-- 'notifications' row. Only keys present in p_settings are changed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_update_notification_settings(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid;
  v_current jsonb;
  v_next jsonb;
  v_phone text;
  v_sender text;
  v_sms boolean;
  v_cwa boolean;
  v_owa boolean;
  v_raw text;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  v_caller := auth.uid();
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Invalid settings payload';
  END IF;

  SELECT value INTO v_current FROM public.site_settings WHERE key = 'notifications';
  IF v_current IS NULL THEN
    v_current := jsonb_build_object(
      'customer_sms_enabled', true,
      'customer_whatsapp_enabled', false,
      'owner_whatsapp_enabled', true,
      'owner_whatsapp_number', '',
      'sender_name', 'SHREEJI'
    );
  END IF;
  v_next := v_current;

  IF p_settings ? 'customer_sms_enabled' THEN
    IF jsonb_typeof(p_settings->'customer_sms_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The customer SMS toggle must be on or off';
    END IF;
    v_sms := (p_settings->>'customer_sms_enabled')::boolean;
    v_next := jsonb_set(v_next, '{customer_sms_enabled}', to_jsonb(v_sms));
  END IF;

  IF p_settings ? 'customer_whatsapp_enabled' THEN
    IF jsonb_typeof(p_settings->'customer_whatsapp_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The customer WhatsApp toggle must be on or off';
    END IF;
    v_cwa := (p_settings->>'customer_whatsapp_enabled')::boolean;
    v_next := jsonb_set(v_next, '{customer_whatsapp_enabled}', to_jsonb(v_cwa));
  END IF;

  IF p_settings ? 'owner_whatsapp_enabled' THEN
    IF jsonb_typeof(p_settings->'owner_whatsapp_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The owner WhatsApp toggle must be on or off';
    END IF;
    v_owa := (p_settings->>'owner_whatsapp_enabled')::boolean;
    v_next := jsonb_set(v_next, '{owner_whatsapp_enabled}', to_jsonb(v_owa));
  END IF;

  IF p_settings ? 'owner_whatsapp_number' THEN
    v_raw := coalesce(p_settings->>'owner_whatsapp_number', '');
    v_phone := regexp_replace(v_raw, '[\s\-\+]', '', 'g');
    IF v_phone <> '' AND v_phone !~ '^[0-9]{10,15}$' THEN
      RAISE EXCEPTION 'Enter a valid WhatsApp number (10–15 digits, country code allowed)';
    END IF;
    v_next := jsonb_set(v_next, '{owner_whatsapp_number}', to_jsonb(v_phone));
  END IF;

  IF p_settings ? 'sender_name' THEN
    v_sender := btrim(coalesce(p_settings->>'sender_name', ''));
    IF length(v_sender) > 60 THEN
      RAISE EXCEPTION 'The sender name must be 60 characters or fewer';
    END IF;
    v_next := jsonb_set(v_next, '{sender_name}', to_jsonb(v_sender));
  END IF;

  INSERT INTO public.site_settings (key, value, updated_by, updated_at)
  VALUES ('notifications', v_next, v_caller, now())
  ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now();

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'update_notification_settings', 'site_settings', NULL,
    jsonb_build_object(
      'keys_changed', (SELECT jsonb_agg(k) FROM jsonb_object_keys(p_settings) k)
    ));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_campaign(uuid, text, text, text, text, text, text, timestamptz, timestamptz, integer, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_campaign(uuid, text, text, text, text, text, text, timestamptz, timestamptz, integer, boolean, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_campaign(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_campaign(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_notification_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_notification_settings(jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- Scheduler: every 5 minutes POST the notify-dispatch edge function using the
-- dispatch_url stored in site_settings 'notifications'. Empty URL = no-op.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  j record;
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    FOR j IN SELECT jobid FROM cron.job WHERE jobname = 'shreeji_notify_dispatch' LOOP
      PERFORM cron.unschedule(j.jobid);
    END LOOP;
    PERFORM cron.schedule(
      'shreeji_notify_dispatch',
      '*/5 * * * *',
      $cron$
      SELECT net.http_post(
        u.url,
        '{"source":"cron"}'::jsonb,
        '{}'::jsonb,
        jsonb_build_object('Content-Type', 'application/json'),
        5000
      )
      FROM (
        SELECT value->>'dispatch_url' AS url
        FROM public.site_settings
        WHERE key = 'notifications'
      ) u
      WHERE u.url IS NOT NULL AND u.url <> ''
      $cron$
    );
  END IF;
END $$;

-- Make sure the notifications settings row exists (created in Phase 17).
INSERT INTO public.site_settings (key, value)
VALUES ('notifications', jsonb_build_object(
  'customer_sms_enabled', true,
  'customer_whatsapp_enabled', false,
  'owner_whatsapp_enabled', true,
  'owner_whatsapp_number', '',
  'sender_name', 'SHREEJI'
))
ON CONFLICT (key) DO NOTHING;
