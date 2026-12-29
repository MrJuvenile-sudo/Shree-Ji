/*
# Stage 1 Launch Blockers (Items 1-10)
Additive, idempotent migration hardening:
  1. admin_audit_logs NOT NULL & structured JSON {actor, action, previous_status, new_status, reason, time}
     + BEFORE INSERT coalesce trigger handling metadata (and data if present).
  2. One unified business_settings singleton (payment, shipping, COD, WhatsApp header, business/contact/grievance, GSTIN, expiry, QR match, verified merchant)
     + legacy sync to site_settings & payment_settings.
  3. Unified transactional order & payment lifecycle (`transition_order`, `customer_cancel_order`, `expire_unpaid_upi_orders`)
     with reserve-once / release-once inventory (`stock_reserved`, `stock_released`), Refund Due on cancelling Paid orders,
     UPI reference rejection/retry, expiry timer, COD confirmation & Mark Paid / RTO return, WhatsApp reserve-on-confirm.
  4. Token-verified lookup (`get_order_for_token`), rate-limited tracking (`track_order_by_number_phone`),
     and UPI/payee snapshot per payment (`shown_upi_vpa`, `shown_upi_payee`).
  5. 30-day product price history (`product_price_history`) for verified discount/sale labels.
  6. Test order marking (`orders.is_test`) & strict RBAC / revoking direct browser updates on orders.
*/

-- ---------------------------------------------------------------------------
-- 1. Defensive admin_audit_logs helper & coalesce trigger (#1)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_admin_audit_logs_coalesce()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row jsonb;
BEGIN
  NEW.metadata := COALESCE(NEW.metadata, '{}'::jsonb);
  -- If live DB has a legacy "data" column NOT NULL, keep it synchronized too.
  v_row := to_jsonb(NEW);
  IF v_row ? 'data' THEN
    IF NEW.metadata = '{}'::jsonb AND (v_row->'data') IS NOT NULL AND jsonb_typeof(v_row->'data') = 'object' THEN
      NEW.metadata := v_row->'data';
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('data', COALESCE(v_row->'data', NEW.metadata, '{}'::jsonb)));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_audit_logs_coalesce ON public.admin_audit_logs;
CREATE TRIGGER trg_admin_audit_logs_coalesce
BEFORE INSERT ON public.admin_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.trg_admin_audit_logs_coalesce();

CREATE OR REPLACE FUNCTION public.write_admin_audit(
  p_actor uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_previous_status text DEFAULT NULL,
  p_new_status text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_extra jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := COALESCE(p_actor, auth.uid());
  v_payload jsonb;
  v_has_data boolean;
BEGIN
  IF v_actor IS NULL THEN
    RETURN;
  END IF;

  v_payload := COALESCE(
    jsonb_build_object(
      'actor', v_actor::text,
      'action', COALESCE(NULLIF(btrim(p_action), ''), 'action'),
      'previous_status', p_previous_status,
      'new_status', p_new_status,
      'reason', NULLIF(btrim(COALESCE(p_reason, '')), ''),
      'time', now()
    ) || COALESCE(p_extra, '{}'::jsonb),
    '{}'::jsonb
  );

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admin_audit_logs'
      AND column_name = 'data'
  ) INTO v_has_data;

  IF v_has_data THEN
    EXECUTE
      'INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata, data)
       VALUES ($1, $2, $3, $4, COALESCE($5, ''{}''::jsonb), COALESCE($5, ''{}''::jsonb))'
    USING v_actor, COALESCE(NULLIF(btrim(p_action), ''), 'action'), p_entity_type, p_entity_id, v_payload;
  ELSE
    INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor, COALESCE(NULLIF(btrim(p_action), ''), 'action'), p_entity_type, p_entity_id, COALESCE(v_payload, '{}'::jsonb));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.write_admin_audit(uuid, text, text, uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Expand role constraint to allow super_admin alias cleanly alongside owner/manager/order_staff
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('customer', 'owner', 'super_admin', 'manager', 'order_staff', 'staff'));

CREATE OR REPLACE FUNCTION public.has_admin_role(p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND (
        role = ANY (p_roles)
        OR (role = 'owner' AND 'super_admin' = ANY (p_roles))
        OR (role = 'super_admin' AND 'owner' = ANY (p_roles))
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Unified business_settings singleton (#10)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  upi_enabled boolean NOT NULL DEFAULT false,
  upi_vpa text NOT NULL DEFAULT '',
  upi_payee_name text NOT NULL DEFAULT '',
  upi_qr_path text NOT NULL DEFAULT '',
  upi_qr_vpa text NOT NULL DEFAULT '',
  upi_verified_merchant boolean NOT NULL DEFAULT false,
  whatsapp_enabled boolean NOT NULL DEFAULT false,
  whatsapp_number text NOT NULL DEFAULT '',
  whatsapp_message_header text NOT NULL DEFAULT '*॥ श्री राधारमणो विजयते ॥*',
  cod_enabled boolean NOT NULL DEFAULT false,
  cod_min_total integer,
  cod_max_total integer,
  cod_fee integer NOT NULL DEFAULT 0 CHECK (cod_fee >= 0),
  cod_note text NOT NULL DEFAULT '',
  shipping_fee integer NOT NULL DEFAULT 79 CHECK (shipping_fee >= 0),
  free_shipping_threshold integer NOT NULL DEFAULT 999 CHECK (free_shipping_threshold >= 0),
  pincode_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  payment_expiry_minutes integer NOT NULL DEFAULT 30 CHECK (payment_expiry_minutes BETWEEN 5 AND 10080),
  payment_instructions text NOT NULL DEFAULT '',
  support_email text NOT NULL DEFAULT '',
  support_phone text NOT NULL DEFAULT '',
  business_name text NOT NULL DEFAULT 'SHREEJI',
  business_address text NOT NULL DEFAULT '',
  grievance_officer_name text NOT NULL DEFAULT '',
  grievance_officer_contact text NOT NULL DEFAULT '',
  gstin text NOT NULL DEFAULT '',
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  announcements jsonb NOT NULL DEFAULT '[]'::jsonb,
  footer_tagline text NOT NULL DEFAULT '',
  section_visibility jsonb NOT NULL DEFAULT '{}'::jsonb,
  notifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed business_settings from existing payment_settings & site_settings
DO $$
DECLARE
  v_pay public.payment_settings%ROWTYPE;
  v_announcements jsonb := '[]'::jsonb;
  v_social jsonb := '{}'::jsonb;
  v_contact jsonb := '{}'::jsonb;
  v_tagline text := '';
  v_visibility jsonb := '{}'::jsonb;
  v_notifications jsonb := '{}'::jsonb;
  v_support_phone text := '';
  v_support_email text := '';
  v_grievance_name text := '';
  v_grievance_contact text := '';
  v_biz_address text := '';
BEGIN
  SELECT * INTO v_pay FROM public.payment_settings WHERE id = true;
  SELECT value INTO v_announcements FROM public.site_settings WHERE key = 'announcements';
  SELECT value INTO v_social FROM public.site_settings WHERE key = 'social_links';
  SELECT value INTO v_contact FROM public.site_settings WHERE key = 'contact';
  SELECT value #>> '{}' INTO v_tagline FROM public.site_settings WHERE key = 'footer_tagline';
  SELECT value INTO v_visibility FROM public.site_settings WHERE key = 'section_visibility';
  SELECT value INTO v_notifications FROM public.site_settings WHERE key = 'notifications';

  v_support_email := COALESCE(btrim(v_contact->>'email'), '');
  v_support_phone := COALESCE(btrim(v_contact->>'customer_care'), '');
  v_grievance_name := COALESCE(btrim(v_contact->>'grievance_name'), '');
  v_grievance_contact := COALESCE(btrim(v_contact->>'grievance_details'), '');
  v_biz_address := COALESCE(btrim(v_contact->>'business_name_address'), '');

  INSERT INTO public.business_settings (
    id, upi_enabled, upi_vpa, upi_payee_name, whatsapp_enabled, whatsapp_number,
    cod_enabled, cod_min_total, cod_note, payment_instructions,
    support_email, support_phone, business_address, grievance_officer_name, grievance_officer_contact,
    social_links, announcements, footer_tagline, section_visibility, notifications
  )
  VALUES (
    true,
    COALESCE(v_pay.upi_enabled, false),
    COALESCE(v_pay.upi_vpa, ''),
    COALESCE(v_pay.upi_payee_name, 'SHREEJI'),
    COALESCE(v_pay.whatsapp_enabled, false),
    COALESCE(v_pay.whatsapp_number, ''),
    COALESCE(v_pay.cod_enabled, false),
    v_pay.cod_min_total,
    COALESCE(v_pay.cod_note, ''),
    COALESCE(v_pay.payment_instructions, ''),
    v_support_email,
    v_support_phone,
    v_biz_address,
    v_grievance_name,
    v_grievance_contact,
    COALESCE(v_social, '{}'::jsonb),
    COALESCE(v_announcements, '[]'::jsonb),
    COALESCE(v_tagline, ''),
    COALESCE(v_visibility, '{}'::jsonb),
    COALESCE(v_notifications, '{}'::jsonb)
  )
  ON CONFLICT (id) DO NOTHING;
END $$;

ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view business settings" ON public.business_settings;
CREATE POLICY "Public can view business settings"
ON public.business_settings FOR SELECT
TO anon, authenticated
USING (true);

REVOKE ALL ON public.business_settings FROM anon, authenticated;
GRANT SELECT ON public.business_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_settings TO service_role;

-- Sync legacy payment_settings & site_settings from business_settings whenever updated
CREATE OR REPLACE FUNCTION public.sync_legacy_settings_from_business()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.payment_settings SET
    upi_enabled = NEW.upi_enabled,
    upi_vpa = NEW.upi_vpa,
    upi_payee_name = NEW.upi_payee_name,
    whatsapp_enabled = NEW.whatsapp_enabled,
    whatsapp_number = NEW.whatsapp_number,
    cod_enabled = NEW.cod_enabled,
    cod_min_total = NEW.cod_min_total,
    cod_note = NEW.cod_note,
    payment_instructions = NEW.payment_instructions,
    updated_by = NEW.updated_by,
    updated_at = NEW.updated_at
  WHERE id = true;

  INSERT INTO public.site_settings (key, value, updated_by, updated_at)
  VALUES
    ('announcements', NEW.announcements, NEW.updated_by, NEW.updated_at),
    ('social_links', NEW.social_links, NEW.updated_by, NEW.updated_at),
    ('contact', jsonb_build_object(
      'email', NEW.support_email,
      'customer_care', NEW.support_phone,
      'grievance_name', NEW.grievance_officer_name,
      'grievance_details', NEW.grievance_officer_contact,
      'business_name_address', NEW.business_address
    ), NEW.updated_by, NEW.updated_at),
    ('footer_tagline', to_jsonb(NEW.footer_tagline), NEW.updated_by, NEW.updated_at),
    ('section_visibility', NEW.section_visibility, NEW.updated_by, NEW.updated_at),
    ('notifications', NEW.notifications, NEW.updated_by, NEW.updated_at)
  ON CONFLICT (key) DO UPDATE SET
    value = EXCLUDED.value,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_legacy_settings ON public.business_settings;
CREATE TRIGGER trg_sync_legacy_settings
AFTER INSERT OR UPDATE ON public.business_settings
FOR EACH ROW EXECUTE FUNCTION public.sync_legacy_settings_from_business();

-- Keep legacy resolve_owner_whatsapp_phone reading from business_settings first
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
  SELECT NULLIF(btrim(whatsapp_number), '')
  INTO v_raw
  FROM public.business_settings
  WHERE id = true;

  IF v_raw IS NULL THEN
    SELECT NULLIF(btrim(value->>'owner_whatsapp_number'), '')
    INTO v_raw
    FROM public.site_settings
    WHERE key = 'notifications';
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

-- General business settings update (blocks UPI VPA/payee/QR/verified_merchant & WhatsApp number edits, which require Super Admin password-verified Edge Function)
CREATE OR REPLACE FUNCTION public.admin_update_business_settings(p_patch jsonb)
RETURNS public.business_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_prev public.business_settings%ROWTYPE;
  v_next public.business_settings%ROWTYPE;
  v_cod_min integer;
  v_cod_max integer;
  v_cod_fee integer;
  v_ship_fee integer;
  v_free_limit integer;
  v_expiry integer;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'Invalid settings payload';
  END IF;
  IF p_patch ?| ARRAY['upi_vpa', 'upi_payee_name', 'upi_qr_path', 'upi_qr_vpa', 'upi_verified_merchant', 'whatsapp_number'] THEN
    RAISE EXCEPTION 'Changing UPI details or WhatsApp number requires Super Admin password verification';
  END IF;

  SELECT * INTO v_prev FROM public.business_settings WHERE id = true FOR UPDATE;

  v_cod_min := CASE WHEN p_patch ? 'cod_min_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_min_total', '')), '')::integer ELSE v_prev.cod_min_total END;
  v_cod_max := CASE WHEN p_patch ? 'cod_max_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_max_total', '')), '')::integer ELSE v_prev.cod_max_total END;
  v_cod_fee := CASE WHEN p_patch ? 'cod_fee' THEN COALESCE((p_patch->>'cod_fee')::integer, 0) ELSE v_prev.cod_fee END;
  v_ship_fee := CASE WHEN p_patch ? 'shipping_fee' THEN COALESCE((p_patch->>'shipping_fee')::integer, 0) ELSE v_prev.shipping_fee END;
  v_free_limit := CASE WHEN p_patch ? 'free_shipping_threshold' THEN COALESCE((p_patch->>'free_shipping_threshold')::integer, 0) ELSE v_prev.free_shipping_threshold END;
  v_expiry := CASE WHEN p_patch ? 'payment_expiry_minutes' THEN COALESCE((p_patch->>'payment_expiry_minutes')::integer, 30) ELSE v_prev.payment_expiry_minutes END;

  IF v_cod_min IS NOT NULL AND v_cod_min < 0 THEN RAISE EXCEPTION 'Invalid COD minimum'; END IF;
  IF v_cod_max IS NOT NULL AND v_cod_max < 0 THEN RAISE EXCEPTION 'Invalid COD maximum'; END IF;
  IF v_cod_min IS NOT NULL AND v_cod_max IS NOT NULL AND v_cod_max < v_cod_min THEN RAISE EXCEPTION 'COD maximum must be at least COD minimum'; END IF;
  IF v_cod_fee < 0 OR v_cod_fee > 5000 THEN RAISE EXCEPTION 'Invalid COD fee'; END IF;
  IF v_ship_fee < 0 OR v_ship_fee > 5000 THEN RAISE EXCEPTION 'Invalid shipping fee'; END IF;
  IF v_free_limit < 0 THEN RAISE EXCEPTION 'Invalid free shipping threshold'; END IF;
  IF v_expiry < 5 OR v_expiry > 10080 THEN RAISE EXCEPTION 'Payment expiry must be between 5 minutes and 7 days'; END IF;

  UPDATE public.business_settings SET
    upi_enabled = CASE WHEN p_patch ? 'upi_enabled' THEN COALESCE((p_patch->>'upi_enabled')::boolean, false) ELSE v_prev.upi_enabled END,
    whatsapp_enabled = CASE WHEN p_patch ? 'whatsapp_enabled' THEN COALESCE((p_patch->>'whatsapp_enabled')::boolean, false) ELSE v_prev.whatsapp_enabled END,
    whatsapp_message_header = CASE WHEN p_patch ? 'whatsapp_message_header' THEN left(btrim(COALESCE(p_patch->>'whatsapp_message_header', '')), 160) ELSE v_prev.whatsapp_message_header END,
    cod_enabled = CASE WHEN p_patch ? 'cod_enabled' THEN COALESCE((p_patch->>'cod_enabled')::boolean, false) ELSE v_prev.cod_enabled END,
    cod_min_total = v_cod_min,
    cod_max_total = v_cod_max,
    cod_fee = v_cod_fee,
    cod_note = CASE WHEN p_patch ? 'cod_note' THEN left(btrim(COALESCE(p_patch->>'cod_note', '')), 300) ELSE v_prev.cod_note END,
    shipping_fee = v_ship_fee,
    free_shipping_threshold = v_free_limit,
    pincode_rules = CASE WHEN p_patch ? 'pincode_rules' AND jsonb_typeof(p_patch->'pincode_rules') = 'object' THEN p_patch->'pincode_rules' ELSE v_prev.pincode_rules END,
    payment_expiry_minutes = v_expiry,
    payment_instructions = CASE WHEN p_patch ? 'payment_instructions' THEN left(btrim(COALESCE(p_patch->>'payment_instructions', '')), 500) ELSE v_prev.payment_instructions END,
    support_email = CASE WHEN p_patch ? 'support_email' THEN left(btrim(COALESCE(p_patch->>'support_email', '')), 150) ELSE v_prev.support_email END,
    support_phone = CASE WHEN p_patch ? 'support_phone' THEN left(btrim(COALESCE(p_patch->>'support_phone', '')), 40) ELSE v_prev.support_phone END,
    business_name = CASE WHEN p_patch ? 'business_name' THEN left(btrim(COALESCE(p_patch->>'business_name', 'SHREEJI')), 120) ELSE v_prev.business_name END,
    business_address = CASE WHEN p_patch ? 'business_address' THEN left(btrim(COALESCE(p_patch->>'business_address', '')), 300) ELSE v_prev.business_address END,
    grievance_officer_name = CASE WHEN p_patch ? 'grievance_officer_name' THEN left(btrim(COALESCE(p_patch->>'grievance_officer_name', '')), 120) ELSE v_prev.grievance_officer_name END,
    grievance_officer_contact = CASE WHEN p_patch ? 'grievance_officer_contact' THEN left(btrim(COALESCE(p_patch->>'grievance_officer_contact', '')), 200) ELSE v_prev.grievance_officer_contact END,
    gstin = CASE WHEN p_patch ? 'gstin' THEN upper(left(btrim(COALESCE(p_patch->>'gstin', '')), 20)) ELSE v_prev.gstin END,
    social_links = CASE WHEN p_patch ? 'social_links' AND jsonb_typeof(p_patch->'social_links') = 'object' THEN p_patch->'social_links' ELSE v_prev.social_links END,
    announcements = CASE WHEN p_patch ? 'announcements' AND jsonb_typeof(p_patch->'announcements') = 'array' THEN p_patch->'announcements' ELSE v_prev.announcements END,
    footer_tagline = CASE WHEN p_patch ? 'footer_tagline' THEN left(btrim(COALESCE(p_patch->>'footer_tagline', '')), 300) ELSE v_prev.footer_tagline END,
    section_visibility = CASE WHEN p_patch ? 'section_visibility' AND jsonb_typeof(p_patch->'section_visibility') = 'object' THEN p_patch->'section_visibility' ELSE v_prev.section_visibility END,
    notifications = CASE WHEN p_patch ? 'notifications' AND jsonb_typeof(p_patch->'notifications') = 'object' THEN p_patch->'notifications' ELSE v_prev.notifications END,
    updated_by = v_actor,
    updated_at = now()
  WHERE id = true
  RETURNING * INTO v_next;

  PERFORM public.write_admin_audit(
    v_actor,
    'update_business_settings',
    'business_settings',
    NULL,
    NULL,
    NULL,
    NULL,
    jsonb_build_object('updated_keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(p_patch) k))
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_business_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_business_settings(jsonb) TO authenticated;

-- Service-role RPC called ONLY by password-verified critical-settings Edge Function
CREATE OR REPLACE FUNCTION public.super_admin_update_critical_settings(
  p_actor uuid,
  p_patch jsonb
) RETURNS public.business_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev public.business_settings%ROWTYPE;
  v_next public.business_settings%ROWTYPE;
  v_new_vpa text;
  v_new_payee text;
  v_new_qr_path text;
  v_new_qr_vpa text;
  v_new_verified boolean;
  v_new_wa text;
  v_vpa_changed boolean := false;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_actor AND role IN ('owner', 'super_admin')
  ) THEN
    RAISE EXCEPTION 'Only Super Admin can change critical payment settings';
  END IF;

  SELECT * INTO v_prev FROM public.business_settings WHERE id = true FOR UPDATE;

  v_new_vpa := CASE WHEN p_patch ? 'upi_vpa' THEN btrim(COALESCE(p_patch->>'upi_vpa', '')) ELSE v_prev.upi_vpa END;
  v_new_payee := CASE WHEN p_patch ? 'upi_payee_name' THEN left(btrim(COALESCE(p_patch->>'upi_payee_name', '')), 60) ELSE v_prev.upi_payee_name END;
  v_new_qr_path := CASE WHEN p_patch ? 'upi_qr_path' THEN left(btrim(COALESCE(p_patch->>'upi_qr_path', '')), 400) ELSE v_prev.upi_qr_path END;
  v_new_qr_vpa := CASE WHEN p_patch ? 'upi_qr_vpa' THEN btrim(COALESCE(p_patch->>'upi_qr_vpa', '')) ELSE v_prev.upi_qr_vpa END;
  v_new_wa := CASE WHEN p_patch ? 'whatsapp_number' THEN regexp_replace(COALESCE(p_patch->>'whatsapp_number', ''), '[^0-9]', '', 'g') ELSE v_prev.whatsapp_number END;

  IF v_new_vpa <> '' AND v_new_vpa !~ '^[a-zA-Z0-9][a-zA-Z0-9._\-]{0,61}[a-zA-Z0-9]@[a-zA-Z0-9]{2,64}$' THEN
    RAISE EXCEPTION 'Invalid UPI ID format (expected name@bank)';
  END IF;
  IF v_new_wa <> '' AND v_new_wa !~ '^[0-9]{10,15}$' THEN
    RAISE EXCEPTION 'Invalid WhatsApp number (10-15 digits required)';
  END IF;

  v_vpa_changed := (v_new_vpa IS DISTINCT FROM v_prev.upi_vpa);

  -- Changing UPI ID forces verified merchant OFF until confirmed separately (#10)
  IF v_vpa_changed THEN
    v_new_verified := false;
    IF v_new_qr_vpa <> '' AND lower(v_new_qr_vpa) <> lower(v_new_vpa) THEN
      v_new_qr_path := '';
      v_new_qr_vpa := '';
    END IF;
  ELSE
    v_new_verified := CASE
      WHEN p_patch ? 'upi_verified_merchant' THEN COALESCE((p_patch->>'upi_verified_merchant')::boolean, false)
      ELSE v_prev.upi_verified_merchant
    END;
  END IF;

  UPDATE public.business_settings SET
    upi_vpa = v_new_vpa,
    upi_payee_name = v_new_payee,
    upi_qr_path = v_new_qr_path,
    upi_qr_vpa = v_new_qr_vpa,
    upi_verified_merchant = v_new_verified,
    whatsapp_number = v_new_wa,
    updated_by = p_actor,
    updated_at = now()
  WHERE id = true
  RETURNING * INTO v_next;

  PERFORM public.write_admin_audit(
    p_actor,
    'update_critical_payment_settings',
    'business_settings',
    NULL,
    NULL,
    NULL,
    'Super Admin critical settings update',
    jsonb_build_object(
      'old_upi_vpa', v_prev.upi_vpa,
      'new_upi_vpa', v_next.upi_vpa,
      'old_upi_payee_name', v_prev.upi_payee_name,
      'new_upi_payee_name', v_next.upi_payee_name,
      'old_upi_verified_merchant', v_prev.upi_verified_merchant,
      'new_upi_verified_merchant', v_next.upi_verified_merchant,
      'old_whatsapp_number', v_prev.whatsapp_number,
      'new_whatsapp_number', v_next.whatsapp_number
    )
  );

  -- Record alert & notification entry so owner sees immediate confirmation
  INSERT INTO public.admin_alerts (kind, severity, title, body, entity_type, metadata)
  VALUES (
    'website_event',
    'warning',
    'Critical Payment Settings Updated',
    format('UPI: %s -> %s | WhatsApp: %s -> %s',
      COALESCE(NULLIF(v_prev.upi_vpa, ''), 'none'), COALESCE(NULLIF(v_next.upi_vpa, ''), 'none'),
      COALESCE(NULLIF(v_prev.whatsapp_number, ''), 'none'), COALESCE(NULLIF(v_next.whatsapp_number, ''), 'none')),
    'business_settings',
    jsonb_build_object('actor', p_actor, 'vpa_changed', v_vpa_changed)
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_update_critical_settings(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_update_critical_settings(uuid, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Orders & Payments schema expansion (#2, #4, #5, #10)
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_status_check CHECK (status IN (
  'pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned',
  'new', 'payment_verification', 'printing', 'out_for_delivery', 'return_requested', 'exchanged', 'refunded'
));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_payment_status_check;
ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check CHECK (payment_status IN (
  'unpaid', 'pending_verification', 'paid', 'rejected', 'refund_due', 'refunded',
  'pending', 'failed'
));

ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_status_check CHECK (status IN (
  'unpaid', 'pending_verification', 'paid', 'rejected', 'refund_due', 'refunded',
  'created', 'authorized', 'captured', 'failed'
));

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS stock_reserved boolean NOT NULL DEFAULT true;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS stock_released boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_rejection_reason text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shown_upi_vpa text NOT NULL DEFAULT '';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shown_upi_payee text NOT NULL DEFAULT '';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS cod_fee integer NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- Accurate historical backfill for stock flags on pre-existing rows (never double-restores already-cancelled stock)
UPDATE public.orders
SET
  stock_reserved = true,
  stock_released = (status IN ('cancelled', 'refunded', 'returned'))
WHERE stock_reserved = true AND stock_released = false AND status IN ('cancelled', 'refunded', 'returned');

ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'upi';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS upi_reference text NOT NULL DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS shown_upi_vpa text NOT NULL DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS shown_upi_payee text NOT NULL DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS refund_reference text NOT NULL DEFAULT '';
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS verified_by uuid;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Revoke direct browser UPDATE on orders (#7) — must go through server transactions only
REVOKE UPDATE ON public.orders FROM authenticated;
DROP POLICY IF EXISTS "Users can cancel own new orders" ON public.orders;

-- ---------------------------------------------------------------------------
-- 4. Stock reserve / release internal helpers (reserve-once & release-once #4)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._reserve_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
  v_variant public.product_variants%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_order.stock_reserved AND NOT v_order.stock_released THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT oi.variant_id, oi.quantity, oi.name, oi.size
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
    ORDER BY oi.variant_id NULLS LAST
  LOOP
    IF v_item.variant_id IS NULL THEN
      CONTINUE;
    END IF;
    SELECT * INTO v_variant
    FROM public.product_variants
    WHERE id = v_item.variant_id
    FOR UPDATE;

    IF v_variant.id IS NULL OR v_variant.stock < v_item.quantity THEN
      RAISE EXCEPTION 'Not enough stock for % (size %)', v_item.name, v_item.size;
    END IF;

    UPDATE public.product_variants
    SET stock = stock - v_item.quantity
    WHERE id = v_variant.id;
  END LOOP;

  UPDATE public.orders
  SET stock_reserved = true, stock_released = false
  WHERE id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._release_order_stock(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item record;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RETURN;
  END IF;
  IF NOT v_order.stock_reserved OR v_order.stock_released THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT oi.variant_id, oi.quantity
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id AND oi.variant_id IS NOT NULL
    ORDER BY oi.variant_id
  LOOP
    UPDATE public.product_variants
    SET stock = stock + v_item.quantity
    WHERE id = v_item.variant_id;
  END LOOP;

  UPDATE public.orders
  SET stock_released = true
  WHERE id = p_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public._reserve_order_stock(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._release_order_stock(uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Auto-expire unpaid UPI orders (#2, #5)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_unpaid_upi_orders(p_order_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.orders%ROWTYPE;
  v_count integer := 0;
BEGIN
  FOR v_row IN
    SELECT *
    FROM public.orders
    WHERE (p_order_id IS NULL OR id = p_order_id)
      AND payment_method = 'upi'
      AND status IN ('pending', 'new')
      AND payment_status IN ('unpaid', 'pending', 'rejected', 'failed')
      AND expires_at IS NOT NULL
      AND expires_at <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM public._release_order_stock(v_row.id);

    UPDATE public.orders
    SET
      status = 'cancelled',
      payment_status = CASE WHEN v_row.payment_status = 'rejected' THEN 'rejected' ELSE 'unpaid' END,
      updated_at = now()
    WHERE id = v_row.id;

    UPDATE public.payments
    SET
      status = CASE WHEN status = 'rejected' THEN 'rejected' ELSE 'unpaid' END,
      reason = 'Payment window expired',
      updated_at = now()
    WHERE order_id = v_row.id;

    INSERT INTO public.shipment_events (order_id, status, note)
    VALUES (v_row.id, 'cancelled', 'Payment window expired. Stock released.');

    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_unpaid_upi_orders(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_unpaid_upi_orders(uuid) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. 30-day product price history (#9 sale badge verification)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_price_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  price integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_price_history_lookup
  ON public.product_price_history (product_id, recorded_at DESC);

ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view price history of published products" ON public.product_price_history;
CREATE POLICY "Public can view price history of published products"
ON public.product_price_history FOR SELECT
TO anon, authenticated
USING (EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_published = true));

GRANT SELECT ON public.product_price_history TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_record_product_price()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (OLD.price IS DISTINCT FROM NEW.price) THEN
    INSERT INTO public.product_price_history (product_id, price)
    VALUES (NEW.id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.price ELSE NEW.price END);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_record_product_price ON public.products;
CREATE TRIGGER trg_record_product_price
AFTER INSERT OR UPDATE OF price ON public.products
FOR EACH ROW EXECUTE FUNCTION public.trg_record_product_price();

CREATE OR REPLACE FUNCTION public.get_verified_prior_30d_prices()
RETURNS TABLE(product_id uuid, lowest_prior_price integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id AS product_id, min(h.price) AS lowest_prior_price
  FROM public.products p
  JOIN public.product_price_history h ON h.product_id = p.id
  WHERE p.is_published = true
    AND p.status = 'active'
    AND h.recorded_at >= now() - interval '30 days'
    AND h.price > public.product_effective_price(p)
  GROUP BY p.id;
$$;

REVOKE ALL ON FUNCTION public.get_verified_prior_30d_prices() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_verified_prior_30d_prices() TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Place Order reading business_settings, enforcing WhatsApp reserve-on-confirm & UPI expiry
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.place_order(
  p_items jsonb,
  p_contact jsonb,
  p_coupon_code text DEFAULT NULL,
  p_payment_method text DEFAULT 'upi'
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
  v_shipping integer := 0;
  v_cod_fee integer := 0;
  v_total integer := 0;
  v_item jsonb;
  v_variant record;
  v_coupon record;
  v_qty integer;
  v_method text := lower(COALESCE(p_payment_method, 'upi'));
  v_settings public.business_settings%ROWTYPE;
  v_initial_status text := 'pending';
  v_initial_payment_status text := 'unpaid';
  v_initial_note text;
  v_reserve_now boolean := false;
  v_expires_at timestamptz := NULL;
  v_pincode text := btrim(COALESCE(p_contact->>'pincode', ''));
  v_blocked_pins jsonb;
BEGIN
  PERFORM public.check_rate_limit(public.client_bucket_key('order'), 8, 600);

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;

  IF v_method NOT IN ('upi', 'whatsapp', 'cod') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;
  IF v_method = 'upi' AND (NOT v_settings.upi_enabled OR btrim(v_settings.upi_vpa) = '') THEN
    RAISE EXCEPTION 'UPI payment is not available right now';
  END IF;
  IF v_method = 'whatsapp' AND (NOT v_settings.whatsapp_enabled OR btrim(v_settings.whatsapp_number) = '') THEN
    RAISE EXCEPTION 'WhatsApp ordering is not available right now';
  END IF;
  IF v_method = 'cod' AND NOT v_settings.cod_enabled THEN
    RAISE EXCEPTION 'Cash on Delivery is not available right now';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Too many items';
  END IF;

  IF COALESCE(btrim(p_contact->>'full_name'), '') = ''
     OR COALESCE(btrim(p_contact->>'phone'), '') = ''
     OR COALESCE(btrim(p_contact->>'line1'), '') = ''
     OR COALESCE(btrim(p_contact->>'city'), '') = ''
     OR COALESCE(btrim(p_contact->>'state'), '') = ''
     OR v_pincode = '' THEN
    RAISE EXCEPTION 'Missing address details';
  END IF;
  IF btrim(p_contact->>'phone') !~ '^[6-9][0-9]{9}$' THEN
    RAISE EXCEPTION 'Invalid phone number';
  END IF;
  IF v_pincode !~ '^[1-9][0-9]{5}$' THEN
    RAISE EXCEPTION 'Invalid pincode';
  END IF;

  -- Check pincode rules if configured in business_settings
  v_blocked_pins := COALESCE(v_settings.pincode_rules->'blocked_pincodes', '[]'::jsonb);
  IF jsonb_typeof(v_blocked_pins) = 'array' AND v_blocked_pins ? v_pincode THEN
    RAISE EXCEPTION 'Delivery is currently unavailable to pincode %', v_pincode;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    IF v_qty < 1 OR v_qty > 10 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp, p.is_published, p.status,
           public.product_effective_price(p) AS effective_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    IF NOT FOUND OR NOT v_variant.is_published OR v_variant.status <> 'active' THEN
      RAISE EXCEPTION 'A product in your cart is no longer available';
    END IF;
    IF v_variant.stock < v_qty THEN
      RAISE EXCEPTION 'Not enough stock for % (size %)', v_variant.name, v_variant.size;
    END IF;

    v_subtotal := v_subtotal + v_variant.effective_price * v_qty;
  END LOOP;

  IF p_coupon_code IS NOT NULL AND btrim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon FROM public.coupons
    WHERE upper(code) = upper(btrim(p_coupon_code)) AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Coupon code is not valid';
    END IF;
    IF v_subtotal < v_coupon.min_order_value THEN
      RAISE EXCEPTION 'Coupon requires a minimum order of Rs %', v_coupon.min_order_value;
    END IF;
    IF v_coupon.kind = 'percent' THEN
      v_discount := floor(v_subtotal * v_coupon.value / 100);
    ELSE
      v_discount := least(v_coupon.value, v_subtotal);
    END IF;
  END IF;

  IF v_method = 'cod' THEN
    IF v_settings.cod_min_total IS NOT NULL AND (v_subtotal - v_discount) < v_settings.cod_min_total THEN
      RAISE EXCEPTION 'Cash on Delivery requires a minimum order of Rs %', v_settings.cod_min_total;
    END IF;
    IF v_settings.cod_max_total IS NOT NULL AND (v_subtotal - v_discount) > v_settings.cod_max_total THEN
      RAISE EXCEPTION 'Cash on Delivery is available only up to Rs %', v_settings.cod_max_total;
    END IF;
    v_cod_fee := COALESCE(v_settings.cod_fee, 0);
  END IF;

  v_shipping := CASE
    WHEN v_settings.free_shipping_threshold > 0 AND (v_subtotal - v_discount) >= v_settings.free_shipping_threshold THEN 0
    WHEN v_settings.free_shipping_threshold = 0 THEN 0
    ELSE COALESCE(v_settings.shipping_fee, 79)
  END;
  v_total := GREATEST(0, v_subtotal - v_discount) + v_shipping + v_cod_fee;

  v_order_number := 'SHJ-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));
  v_guest_token := gen_random_uuid();

  -- Stock policy per #5:
  -- UPI & COD reserve stock on creation; WhatsApp reserves ONLY when admin confirms.
  v_reserve_now := v_method IN ('upi', 'cod');

  IF v_method = 'upi' THEN
    v_initial_note := 'Order placed. Complete UPI payment before expiry.';
    v_expires_at := now() + make_interval(mins => GREATEST(5, COALESCE(v_settings.payment_expiry_minutes, 30)));
  ELSIF v_method = 'whatsapp' THEN
    v_initial_note := 'WhatsApp order saved. Stock will reserve when our team confirms your order.';
  ELSE
    v_initial_note := 'Cash on Delivery order received. Awaiting team confirmation before dispatch.';
  END IF;

  INSERT INTO public.orders (
    order_number, user_id, guest_token, full_name, phone, email,
    line1, line2, city, state, pincode,
    subtotal, discount, shipping, cod_fee, total, coupon_code,
    payment_method, status, payment_status,
    stock_reserved, stock_released, expires_at,
    shown_upi_vpa, shown_upi_payee
  )
  VALUES (
    v_order_number, v_user_id, v_guest_token,
    btrim(p_contact->>'full_name'), btrim(p_contact->>'phone'), COALESCE(btrim(p_contact->>'email'), ''),
    btrim(p_contact->>'line1'), COALESCE(btrim(p_contact->>'line2'), ''),
    btrim(p_contact->>'city'), btrim(p_contact->>'state'), v_pincode,
    v_subtotal, v_discount, v_shipping, v_cod_fee, v_total, NULLIF(btrim(p_coupon_code), ''),
    v_method, v_initial_status, v_initial_payment_status,
    v_reserve_now, false, v_expires_at,
    CASE WHEN v_method = 'upi' THEN v_settings.upi_vpa ELSE '' END,
    CASE WHEN v_method = 'upi' THEN COALESCE(NULLIF(v_settings.upi_payee_name, ''), v_settings.business_name) ELSE '' END
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::int;
    SELECT pv.id, pv.stock, pv.size, pv.sku, pv.product_id,
           p.name, p.slug, p.image_url, p.mrp,
           public.product_effective_price(p) AS effective_price
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid
    FOR UPDATE OF pv;

    INSERT INTO public.order_items (order_id, product_id, variant_id, name, slug, size, sku, image_url, price, mrp, quantity)
    VALUES (v_order_id, v_variant.product_id, v_variant.id, v_variant.name, v_variant.slug, v_variant.size, v_variant.sku, v_variant.image_url, v_variant.effective_price, v_variant.mrp, v_qty);

    IF v_reserve_now THEN
      UPDATE public.product_variants SET stock = stock - v_qty WHERE id = v_variant.id;
    END IF;
  END LOOP;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (v_order_id, v_initial_status, v_initial_note);

  INSERT INTO public.payments (
    order_id, amount, status, payment_method, shown_upi_vpa, shown_upi_payee
  )
  VALUES (
    v_order_id, v_total, 'unpaid', v_method,
    CASE WHEN v_method = 'upi' THEN v_settings.upi_vpa ELSE '' END,
    CASE WHEN v_method = 'upi' THEN COALESCE(NULLIF(v_settings.upi_payee_name, ''), v_settings.business_name) ELSE '' END
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'guest_token', v_guest_token,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'shipping', v_shipping,
    'cod_fee', v_cod_fee,
    'total', v_total,
    'expires_at', v_expires_at,
    'created_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_order(jsonb, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb, text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Unified Order & Payment State Machine (#1, #4, #5)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transition_order(
  p_order_id uuid,
  p_action text,
  p_reason text DEFAULT '',
  p_extra jsonb DEFAULT '{}'::jsonb
) RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_next public.orders%ROWTYPE;
  v_prev_status text;
  v_prev_payment text;
  v_new_status text;
  v_new_payment text;
  v_reason text := left(btrim(COALESCE(p_reason, '')), 400);
  v_courier text;
  v_tracking text;
  v_event_note text;
  v_action text := lower(btrim(COALESCE(p_action, '')));
  v_paid_flag boolean;
  v_ref text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Expire first if this order is already overdue
  PERFORM public.expire_unpaid_upi_orders(p_order_id);

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_prev_status := CASE WHEN v_order.status IN ('new', 'payment_verification') THEN 'pending'
                        WHEN v_order.status = 'printing' THEN 'confirmed'
                        WHEN v_order.status = 'out_for_delivery' THEN 'shipped'
                        WHEN v_order.status IN ('return_requested', 'refunded') THEN 'returned'
                        ELSE v_order.status END;
  v_prev_payment := CASE WHEN v_order.payment_status = 'pending' AND COALESCE(v_order.payment_reference, '') <> '' THEN 'pending_verification'
                         WHEN v_order.payment_status = 'pending' THEN 'unpaid'
                         WHEN v_order.payment_status = 'failed' THEN 'rejected'
                         ELSE v_order.payment_status END;

  v_new_status := v_prev_status;
  v_new_payment := v_prev_payment;

  IF v_action = 'approve_payment' THEN
    IF v_prev_status IN ('cancelled', 'returned') THEN
      RAISE EXCEPTION 'Cannot approve payment on a cancelled or returned order';
    END IF;
    IF v_order.payment_method = 'upi' AND v_prev_payment NOT IN ('pending_verification', 'unpaid', 'rejected') THEN
      RAISE EXCEPTION 'This payment is already processed';
    END IF;

    -- Ensure WhatsApp or unreserved orders reserve stock atomically on confirmation
    PERFORM public._reserve_order_stock(p_order_id);

    v_new_payment := 'paid';
    v_new_status := CASE WHEN v_prev_status = 'pending' THEN 'confirmed' ELSE v_prev_status END;
    v_event_note := COALESCE(NULLIF(v_reason, ''), 'Payment verified and confirmed by admin.');

    UPDATE public.payments
    SET status = 'paid', verified_by = v_actor, verified_at = now(), reason = '', updated_at = now()
    WHERE order_id = p_order_id;

  ELSIF v_action = 'reject_payment' THEN
    IF v_prev_status IN ('cancelled', 'returned', 'delivered') THEN
      RAISE EXCEPTION 'Cannot reject payment for this order';
    END IF;
    IF v_prev_payment = 'paid' THEN
      RAISE EXCEPTION 'Cannot reject an already paid order — cancel with refund instead';
    END IF;
    IF v_reason = '' THEN
      RAISE EXCEPTION 'Please enter a reason for rejecting this payment';
    END IF;

    v_new_payment := 'rejected';
    -- Keep order pending so customer can see the reason and retry a new 12-digit UTR before expiry
    v_new_status := 'pending';
    v_event_note := 'Payment verification failed: ' || v_reason || '. You can retry payment.';

    UPDATE public.orders
    SET payment_rejection_reason = v_reason, payment_reference = NULL
    WHERE id = p_order_id;

    UPDATE public.payments
    SET status = 'rejected', reason = v_reason, verified_by = v_actor, verified_at = now(), updated_at = now()
    WHERE order_id = p_order_id;

  ELSIF v_action = 'confirm_order' THEN
    IF v_prev_status <> 'pending' THEN
      RAISE EXCEPTION 'Only pending orders can be confirmed';
    END IF;
    PERFORM public._reserve_order_stock(p_order_id);
    v_new_status := 'confirmed';
    v_event_note := COALESCE(NULLIF(v_reason, ''), 'Order confirmed for packing.');

  ELSIF v_action = 'pack' THEN
    IF v_prev_status NOT IN ('confirmed') THEN
      RAISE EXCEPTION 'Order must be confirmed before packing';
    END IF;
    v_new_status := 'packed';
    v_event_note := COALESCE(NULLIF(v_reason, ''), 'Order packed and ready for courier handover.');

  ELSIF v_action = 'ship' THEN
    IF v_prev_status NOT IN ('packed', 'confirmed') THEN
      RAISE EXCEPTION 'Order must be confirmed or packed before shipping';
    END IF;
    v_courier := left(btrim(COALESCE(p_extra->>'courier_name', v_order.courier_name, '')), 120);
    v_tracking := left(btrim(COALESCE(p_extra->>'tracking_number', v_order.tracking_number, '')), 120);
    UPDATE public.orders SET courier_name = v_courier, tracking_number = v_tracking WHERE id = p_order_id;
    v_new_status := 'shipped';
    v_event_note := COALESCE(NULLIF(v_reason, ''),
      CASE WHEN v_tracking <> '' THEN 'Shipped via ' || COALESCE(NULLIF(v_courier, ''), 'courier') || ' — AWB ' || v_tracking
           ELSE 'Order shipped.' END);

  ELSIF v_action = 'deliver' THEN
    IF v_prev_status <> 'shipped' THEN
      RAISE EXCEPTION 'Order must be shipped before marking delivered';
    END IF;
    v_new_status := 'delivered';
    v_paid_flag := COALESCE((p_extra->>'cash_received')::boolean, false);
    IF v_order.payment_method = 'cod' AND v_paid_flag AND v_prev_payment <> 'paid' THEN
      v_new_payment := 'paid';
      UPDATE public.payments SET status = 'paid', verified_by = v_actor, verified_at = now(), updated_at = now() WHERE order_id = p_order_id;
      v_event_note := COALESCE(NULLIF(v_reason, ''), 'Order delivered and COD cash collected.');
    ELSE
      v_event_note := COALESCE(NULLIF(v_reason, ''), 'Order delivered.');
    END IF;

  ELSIF v_action = 'mark_cod_paid' OR v_action = 'record_manual_payment' THEN
    IF v_prev_status IN ('cancelled', 'returned') THEN
      RAISE EXCEPTION 'Cannot record payment on a cancelled or returned order';
    END IF;
    IF v_prev_payment = 'paid' THEN
      RAISE EXCEPTION 'Payment is already marked Paid';
    END IF;
    PERFORM public._reserve_order_stock(p_order_id);
    v_ref := NULLIF(left(btrim(COALESCE(p_extra->>'reference', '')), 64), '');
    IF v_ref IS NOT NULL THEN
      UPDATE public.orders SET payment_reference = v_ref WHERE id = p_order_id;
      UPDATE public.payments SET upi_reference = v_ref WHERE order_id = p_order_id;
    END IF;
    v_new_payment := 'paid';
    IF v_prev_status = 'pending' THEN
      v_new_status := 'confirmed';
    END IF;
    UPDATE public.payments SET status = 'paid', verified_by = v_actor, verified_at = now(), reason = COALESCE(NULLIF(v_reason, ''), 'Manual payment recorded'), updated_at = now()
    WHERE order_id = p_order_id;
    v_event_note := COALESCE(NULLIF(v_reason, ''), 'Payment received and recorded by admin.');

  ELSIF v_action = 'cancel' THEN
    IF v_prev_status IN ('cancelled', 'delivered', 'returned') THEN
      RAISE EXCEPTION 'This order cannot be cancelled in its current status (%)', v_prev_status;
    END IF;
    IF v_reason = '' THEN
      RAISE EXCEPTION 'Please provide a cancellation reason';
    END IF;

    PERFORM public._release_order_stock(p_order_id);

    v_new_status := 'cancelled';
    IF v_prev_payment = 'paid' THEN
      v_new_payment := 'refund_due';
      UPDATE public.payments SET status = 'refund_due', reason = v_reason, updated_at = now() WHERE order_id = p_order_id;
    ELSE
      UPDATE public.payments SET reason = v_reason, updated_at = now() WHERE order_id = p_order_id;
    END IF;
    v_event_note := 'Order cancelled: ' || v_reason;

  ELSIF v_action = 'mark_rto' OR v_action = 'return' THEN
    IF v_prev_status NOT IN ('shipped', 'delivered') THEN
      RAISE EXCEPTION 'Only shipped or delivered orders can be marked returned / RTO';
    END IF;
    IF v_reason = '' THEN
      RAISE EXCEPTION 'Please provide a reason for return / RTO';
    END IF;

    PERFORM public._release_order_stock(p_order_id);
    v_new_status := 'returned';
    IF v_prev_payment = 'paid' THEN
      v_new_payment := 'refund_due';
      UPDATE public.payments SET status = 'refund_due', reason = v_reason, updated_at = now() WHERE order_id = p_order_id;
    END IF;
    v_event_note := 'Order returned: ' || v_reason;

  ELSIF v_action = 'mark_refunded' THEN
    IF v_prev_payment <> 'refund_due' THEN
      RAISE EXCEPTION 'Only orders with Refund Due can be marked Refunded';
    END IF;
    v_ref := NULLIF(left(btrim(COALESCE(p_extra->>'refund_reference', v_reason)), 80), '');
    v_new_payment := 'refunded';
    UPDATE public.payments
    SET status = 'refunded', refund_reference = COALESCE(v_ref, ''), refunded_at = now(), updated_at = now()
    WHERE order_id = p_order_id;
    v_event_note := 'Refund completed' || COALESCE(' (' || v_ref || ')', '') || '.';

  ELSE
    RAISE EXCEPTION 'Unsupported order action: %', v_action;
  END IF;

  UPDATE public.orders
  SET status = v_new_status,
      payment_status = v_new_payment,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_next;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (p_order_id, v_new_status, v_event_note);

  PERFORM public.write_admin_audit(
    v_actor,
    v_action,
    'orders',
    p_order_id,
    v_prev_status || '/' || v_prev_payment,
    v_new_status || '/' || v_new_payment,
    v_reason,
    jsonb_build_object('order_number', v_order.order_number, 'extra', COALESCE(p_extra, '{}'::jsonb))
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_order(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_order(uuid, text, text, jsonb) TO authenticated;

-- Customer cancellation RPC: allowed ONLY before packed (#4)
CREATE OR REPLACE FUNCTION public.customer_cancel_order(
  p_order_id uuid DEFAULT NULL,
  p_guest_token uuid DEFAULT NULL,
  p_reason text DEFAULT ''
) RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_next public.orders%ROWTYPE;
  v_prev_status text;
  v_prev_payment text;
  v_new_payment text;
  v_reason text := left(btrim(COALESCE(p_reason, '')), 400);
BEGIN
  IF v_reason = '' THEN
    RAISE EXCEPTION 'Please enter a reason for cancelling';
  END IF;

  IF p_guest_token IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE guest_token = p_guest_token FOR UPDATE;
  ELSIF p_order_id IS NOT NULL AND v_actor IS NOT NULL THEN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND user_id = v_actor FOR UPDATE;
  END IF;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  v_prev_status := CASE WHEN v_order.status IN ('new', 'payment_verification') THEN 'pending'
                        WHEN v_order.status = 'printing' THEN 'confirmed'
                        ELSE v_order.status END;

  IF v_prev_status NOT IN ('pending', 'confirmed') THEN
    RAISE EXCEPTION 'Orders can only be cancelled before packing';
  END IF;

  PERFORM public._release_order_stock(v_order.id);

  v_prev_payment := v_order.payment_status;
  v_new_payment := CASE WHEN v_prev_payment = 'paid' THEN 'refund_due' ELSE v_prev_payment END;

  UPDATE public.orders
  SET status = 'cancelled', payment_status = v_new_payment, updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_next;

  UPDATE public.payments
  SET status = CASE WHEN v_prev_payment = 'paid' THEN 'refund_due' ELSE status END,
      reason = v_reason,
      updated_at = now()
  WHERE order_id = v_order.id;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (v_order.id, 'cancelled', 'Cancelled by customer: ' || v_reason);

  IF v_actor IS NOT NULL THEN
    PERFORM public.write_admin_audit(
      v_actor, 'customer_cancel', 'orders', v_order.id,
      v_prev_status || '/' || v_prev_payment, 'cancelled/' || v_new_payment, v_reason,
      jsonb_build_object('order_number', v_order.order_number)
    );
  END IF;

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.customer_cancel_order(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_cancel_order(uuid, uuid, text) TO anon, authenticated;

-- Route legacy admin_verify_payment & admin_update_order_status cleanly through transition_order (#1, #4)
CREATE OR REPLACE FUNCTION public.admin_verify_payment(p_order_id uuid, p_approve boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_approve THEN
    PERFORM public.transition_order(p_order_id, 'approve_payment', 'Verified via quick approve');
  ELSE
    PERFORM public.transition_order(p_order_id, 'reject_payment', 'Payment could not be verified');
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_order_id uuid,
  p_status text,
  p_note text DEFAULT ''
) RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text;
BEGIN
  v_action := CASE lower(btrim(COALESCE(p_status, '')))
    WHEN 'confirmed' THEN 'confirm_order'
    WHEN 'packed' THEN 'pack'
    WHEN 'shipped' THEN 'ship'
    WHEN 'delivered' THEN 'deliver'
    WHEN 'cancelled' THEN 'cancel'
    WHEN 'returned' THEN 'return'
    WHEN 'return_requested' THEN 'return'
    ELSE NULL
  END;

  IF v_action IS NULL THEN
    RAISE EXCEPTION 'Invalid status transition (%)', p_status;
  END IF;

  RETURN public.transition_order(p_order_id, v_action, COALESCE(NULLIF(btrim(p_note), ''), 'Updated by admin'));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_order_tracking(
  p_order_id uuid,
  p_courier_name text DEFAULT '',
  p_tracking_number text DEFAULT ''
) RETURNS public.orders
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
  IF NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO v_prev FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_prev.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  UPDATE public.orders
  SET courier_name = v_courier, tracking_number = v_tracking, updated_at = now()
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

  PERFORM public.write_admin_audit(
    auth.uid(), 'update_tracking', 'orders', p_order_id,
    v_prev.status, v_order.status, 'Updated shipping tracking',
    jsonb_build_object('courier_name', v_courier, 'tracking_number', v_tracking)
  );

  RETURN v_order;
END;
$$;

-- ---------------------------------------------------------------------------
-- 9. Submit UPI Reference (allows retry after rejection, snapshots VPA/payee)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_upi_reference(p_guest_token uuid, p_reference text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_reference text := upper(COALESCE(trim(p_reference), ''));
  v_dup_count integer;
  v_payee text;
BEGIN
  PERFORM public.check_rate_limit('upiref:' || COALESCE(p_guest_token::text, 'unknown'), 8, 600);

  IF p_guest_token IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  IF v_reference !~ '^[0-9]{12}$' THEN
    RAISE EXCEPTION 'Enter the 12-digit UPI transaction reference';
  END IF;

  -- Expire first if unpaid window elapsed
  SELECT id INTO v_order FROM public.orders WHERE guest_token = p_guest_token;
  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  PERFORM public.expire_unpaid_upi_orders(v_order.id);

  SELECT * INTO v_order FROM public.orders WHERE id = v_order.id FOR UPDATE;
  IF v_order.status IN ('cancelled', 'returned', 'delivered') THEN
    RAISE EXCEPTION 'This order is closed or expired and cannot accept payment references';
  END IF;
  IF v_order.payment_method <> 'upi' THEN
    RAISE EXCEPTION 'This order does not use UPI payment';
  END IF;
  IF v_order.payment_status NOT IN ('unpaid', 'pending', 'rejected', 'failed') THEN
    RAISE EXCEPTION 'Payment has already been verified or submitted';
  END IF;
  IF COALESCE(v_order.payment_reference, '') <> '' AND v_order.payment_status IN ('pending_verification', 'pending') THEN
    RAISE EXCEPTION 'A UPI reference is already awaiting verification for this order';
  END IF;

  -- Duplicate reference check across all other orders
  SELECT count(*) INTO v_dup_count
  FROM public.orders
  WHERE payment_reference = v_reference AND id <> v_order.id;
  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'This UPI reference number has already been used for another order';
  END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;
  v_payee := COALESCE(NULLIF(v_settings.upi_payee_name, ''), v_settings.business_name, 'SHREEJI');

  UPDATE public.orders
  SET
    payment_reference = v_reference,
    payment_status = 'pending_verification',
    payment_rejection_reason = NULL,
    shown_upi_vpa = COALESCE(NULLIF(v_settings.upi_vpa, ''), v_order.shown_upi_vpa),
    shown_upi_payee = COALESCE(NULLIF(v_payee, ''), v_order.shown_upi_payee),
    updated_at = now()
  WHERE id = v_order.id;

  UPDATE public.payments
  SET
    status = 'pending_verification',
    upi_reference = v_reference,
    shown_upi_vpa = COALESCE(NULLIF(v_settings.upi_vpa, ''), shown_upi_vpa),
    shown_upi_payee = COALESCE(NULLIF(v_payee, ''), shown_upi_payee),
    reason = '',
    updated_at = now()
  WHERE order_id = v_order.id;

  INSERT INTO public.shipment_events (order_id, status, note)
  VALUES (v_order.id, 'pending', 'UPI reference ' || v_reference || ' submitted. Awaiting bank verification.');

  IF auth.uid() IS NOT NULL THEN
    PERFORM public.write_admin_audit(
      auth.uid(), 'submit_upi_reference', 'orders', v_order.id,
      v_order.payment_status, 'pending_verification', 'Customer submitted UTR',
      jsonb_build_object('reference', v_reference, 'shown_upi_vpa', v_settings.upi_vpa)
    );
  END IF;

  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.submit_upi_reference(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_upi_reference(uuid, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Order Token Lookup & Rate-Limited Order Number + Phone Tracking (#2, #3)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_order_for_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_items jsonb;
  v_events jsonb;
BEGIN
  IF p_token IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE guest_token = p_token;
  IF v_order.id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM public.expire_unpaid_upi_orders(v_order.id);
  SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'name', name, 'slug', slug, 'size', size, 'sku', sku,
    'image_url', image_url, 'price', price, 'mrp', mrp, 'quantity', quantity
  )), '[]'::jsonb) INTO v_items
  FROM public.order_items WHERE order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'status', status, 'note', note, 'occurred_at', occurred_at
  ) ORDER BY occurred_at), '[]'::jsonb) INTO v_events
  FROM public.shipment_events WHERE order_id = v_order.id;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'guest_token', v_order.guest_token,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'payment_reference', v_order.payment_reference,
    'payment_rejection_reason', v_order.payment_rejection_reason,
    'shown_upi_vpa', v_order.shown_upi_vpa,
    'shown_upi_payee', v_order.shown_upi_payee,
    'expires_at', v_order.expires_at,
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
    'cod_fee', v_order.cod_fee,
    'total', v_order.total,
    'coupon_code', v_order.coupon_code,
    'courier_name', v_order.courier_name,
    'tracking_number', v_order.tracking_number,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'items', v_items,
    'events', v_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_order_for_token(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_for_token(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.track_order_by_number_phone(
  p_order_number text,
  p_phone text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_number text := upper(regexp_replace(btrim(COALESCE(p_order_number, '')), '^#', ''));
  v_phone text := regexp_replace(btrim(COALESCE(p_phone, '')), '[^0-9]', '', 'g');
  v_token uuid;
BEGIN
  PERFORM public.check_rate_limit(public.client_bucket_key('track_order'), 15, 600);

  IF length(v_phone) = 12 AND left(v_phone, 2) = '91' THEN
    v_phone := substr(v_phone, 3);
  ELSIF length(v_phone) = 11 AND left(v_phone, 1) = '0' THEN
    v_phone := substr(v_phone, 2);
  END IF;

  IF v_number = '' OR v_phone !~ '^[0-9]{10}$' THEN
    RETURN NULL;
  END IF;

  SELECT guest_token INTO v_token
  FROM public.orders
  WHERE upper(btrim(order_number)) = v_number
    AND right(regexp_replace(phone, '[^0-9]', '', 'g'), 10) = v_phone
  LIMIT 1;

  IF v_token IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.get_order_for_token(v_token);
END;
$$;

REVOKE ALL ON FUNCTION public.track_order_by_number_phone(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_order_by_number_phone(text, text) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 11. Align Admin Alert & Notification triggers with canonical 'pending'/'returned'
-- ---------------------------------------------------------------------------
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
  IF NEW.status NOT IN ('pending', 'new', 'payment_verification', 'cancelled', 'returned', 'return_requested')
     AND NEW.note NOT ILIKE 'UPI reference%' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.note ILIKE 'UPI reference%' OR NEW.status = 'payment_verification' THEN
    v_kind := 'payment_verification';
    v_severity := 'warning';
    v_title := 'Payment UTR Submitted: ' || v_order.order_number;
    v_body := v_order.full_name || COALESCE(' · UTR ' || v_order.payment_reference, '') || ' · ₹' || v_order.total::text;
  ELSIF NEW.status IN ('pending', 'new') THEN
    v_kind := 'new_order';
    v_severity := 'warning';
    v_title := 'New Order ' || v_order.order_number || ' (₹' || v_order.total::text || ')';
    v_body := v_order.full_name || ' · ' || upper(v_order.payment_method) || ' · ' || v_order.city;
  ELSIF NEW.status IN ('returned', 'return_requested') THEN
    v_kind := 'order_update';
    v_severity := 'warning';
    v_title := 'Order Returned: ' || v_order.order_number;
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
