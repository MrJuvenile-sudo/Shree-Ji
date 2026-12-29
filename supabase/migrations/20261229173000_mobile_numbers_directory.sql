-- Customer Mobile Numbers Directory (`public.mobile_numbers`)
-- Captures & deduplicates mobile numbers from signups, profiles, addresses,
-- orders (web & POS), design requests, and manual admin entries with strict RLS.

CREATE TABLE IF NOT EXISTS public.mobile_numbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  phone_normalized text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  pincode text NOT NULL DEFAULT '',
  address_line text NOT NULL DEFAULT '',
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'manual',
  sources text[] NOT NULL DEFAULT ARRAY[]::text[],
  orders_count integer NOT NULL DEFAULT 0,
  total_spent integer NOT NULL DEFAULT 0,
  last_order_number text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  whatsapp_opt_in boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mobile_numbers_last_seen
  ON public.mobile_numbers (last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_mobile_numbers_user_id
  ON public.mobile_numbers (user_id);

-- Helper: normalize Indian 10-digit mobile or clean international digits.
-- Returns NULL for blank/placeholder values such as POS 'Counter' or < 7 digits.
CREATE OR REPLACE FUNCTION public.normalize_mobile_number(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_digits text;
BEGIN
  v_digits := regexp_replace(COALESCE(p_raw, ''), '[^0-9]', '', 'g');
  IF v_digits = '' THEN
    RETURN NULL;
  END IF;
  IF length(v_digits) = 12 AND left(v_digits, 2) = '91' AND substring(v_digits FROM 3 FOR 1) ~ '^[6-9]$' THEN
    RETURN substring(v_digits FROM 3 FOR 10);
  END IF;
  IF length(v_digits) = 11 AND left(v_digits, 1) = '0' AND substring(v_digits FROM 2 FOR 1) ~ '^[6-9]$' THEN
    RETURN substring(v_digits FROM 2 FOR 10);
  END IF;
  IF length(v_digits) < 7 OR length(v_digits) > 15 THEN
    RETURN NULL;
  END IF;
  RETURN v_digits;
END;
$$;

-- Helper: safely upsert one contact record into `public.mobile_numbers`.
CREATE OR REPLACE FUNCTION public.upsert_mobile_number_record(
  p_phone text,
  p_full_name text DEFAULT '',
  p_email text DEFAULT '',
  p_city text DEFAULT '',
  p_state text DEFAULT '',
  p_pincode text DEFAULT '',
  p_address_line text DEFAULT '',
  p_user_id uuid DEFAULT NULL,
  p_source text DEFAULT 'manual',
  p_seen_at timestamptz DEFAULT now()
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm text;
  v_display text;
  v_source text := COALESCE(NULLIF(btrim(p_source), ''), 'manual');
  v_seen timestamptz := COALESCE(p_seen_at, now());
  v_id uuid;
  v_stats record;
BEGIN
  v_norm := public.normalize_mobile_number(p_phone);
  IF v_norm IS NULL THEN
    RETURN NULL;
  END IF;
  v_display := CASE WHEN length(v_norm) = 10 THEN v_norm ELSE left(btrim(COALESCE(p_phone, v_norm)), 24) END;

  -- Compute live order stats for this phone number from existing non-cancelled orders.
  SELECT
    COUNT(*) FILTER (WHERE lower(COALESCE(status, '')) NOT IN ('cancelled', 'returned'))::integer AS orders_count,
    COALESCE(SUM(total) FILTER (WHERE lower(COALESCE(status, '')) NOT IN ('cancelled', 'returned')), 0)::integer AS total_spent,
    COALESCE((ARRAY_AGG(order_number ORDER BY created_at DESC))[1], '') AS last_order_number
  INTO v_stats
  FROM public.orders
  WHERE public.normalize_mobile_number(phone) = v_norm;

  INSERT INTO public.mobile_numbers (
    phone,
    phone_normalized,
    full_name,
    email,
    city,
    state,
    pincode,
    address_line,
    user_id,
    source,
    sources,
    orders_count,
    total_spent,
    last_order_number,
    last_seen_at,
    created_at,
    updated_at
  )
  VALUES (
    v_display,
    v_norm,
    left(btrim(COALESCE(p_full_name, '')), 120),
    left(btrim(COALESCE(p_email, '')), 180),
    left(btrim(COALESCE(p_city, '')), 80),
    left(btrim(COALESCE(p_state, '')), 80),
    left(btrim(COALESCE(p_pincode, '')), 16),
    left(btrim(COALESCE(p_address_line, '')), 240),
    p_user_id,
    v_source,
    ARRAY[v_source]::text[],
    COALESCE(v_stats.orders_count, 0),
    COALESCE(v_stats.total_spent, 0),
    COALESCE(v_stats.last_order_number, ''),
    v_seen,
    v_seen,
    now()
  )
  ON CONFLICT (phone_normalized) DO UPDATE SET
    phone = COALESCE(NULLIF(EXCLUDED.phone, ''), public.mobile_numbers.phone),
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.mobile_numbers.full_name),
    email = COALESCE(NULLIF(EXCLUDED.email, ''), public.mobile_numbers.email),
    city = COALESCE(NULLIF(EXCLUDED.city, ''), public.mobile_numbers.city),
    state = COALESCE(NULLIF(EXCLUDED.state, ''), public.mobile_numbers.state),
    pincode = COALESCE(NULLIF(EXCLUDED.pincode, ''), public.mobile_numbers.pincode),
    address_line = COALESCE(NULLIF(EXCLUDED.address_line, ''), public.mobile_numbers.address_line),
    user_id = COALESCE(EXCLUDED.user_id, public.mobile_numbers.user_id),
    source = CASE
      WHEN public.mobile_numbers.source = 'manual' AND EXCLUDED.source <> 'manual' THEN EXCLUDED.source
      ELSE public.mobile_numbers.source
    END,
    sources = CASE
      WHEN v_source = ANY(public.mobile_numbers.sources) THEN public.mobile_numbers.sources
      ELSE array_append(public.mobile_numbers.sources, v_source)
    END,
    orders_count = COALESCE(v_stats.orders_count, public.mobile_numbers.orders_count),
    total_spent = COALESCE(v_stats.total_spent, public.mobile_numbers.total_spent),
    last_order_number = COALESCE(NULLIF(v_stats.last_order_number, ''), public.mobile_numbers.last_order_number),
    last_seen_at = GREATEST(public.mobile_numbers.last_seen_at, v_seen),
    updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_mobile_number_record(text, text, text, text, text, text, text, uuid, text, timestamptz) FROM PUBLIC, anon;

-- 1) Update new-user signup trigger so phone from signup metadata saves on both profiles & mobile_numbers
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', '');
  v_phone text := COALESCE(NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''), COALESCE(NEW.phone, ''));
BEGIN
  INSERT INTO public.profiles (id, display_name, phone)
  VALUES (NEW.id, v_name, v_phone)
  ON CONFLICT (id) DO UPDATE SET
    display_name = COALESCE(NULLIF(public.profiles.display_name, ''), EXCLUDED.display_name),
    phone = COALESCE(NULLIF(public.profiles.phone, ''), EXCLUDED.phone);

  IF v_phone <> '' THEN
    PERFORM public.upsert_mobile_number_record(
      v_phone,
      v_name,
      COALESCE(NEW.email, ''),
      '',
      '',
      '',
      '',
      NEW.id,
      'signup',
      COALESCE(NEW.created_at, now())
    );
  END IF;

  RETURN NEW;
END;
$$;

-- 2) Sync profiles insert/update -> mobile_numbers
CREATE OR REPLACE FUNCTION public.sync_profile_to_mobile_numbers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := '';
BEGIN
  IF COALESCE(btrim(NEW.phone), '') = '' THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE(u.email, '') INTO v_email FROM auth.users u WHERE u.id = NEW.id;
  PERFORM public.upsert_mobile_number_record(
    NEW.phone,
    NEW.display_name,
    v_email,
    '',
    '',
    '',
    '',
    NEW.id,
    'profile',
    now()
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sync_mobile ON public.profiles;
CREATE TRIGGER trg_profiles_sync_mobile
AFTER INSERT OR UPDATE OF phone, display_name ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_to_mobile_numbers();

-- 3) Sync addresses insert/update -> mobile_numbers
CREATE OR REPLACE FUNCTION public.sync_address_to_mobile_numbers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text := '';
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    SELECT COALESCE(u.email, '') INTO v_email FROM auth.users u WHERE u.id = NEW.user_id;
  END IF;
  PERFORM public.upsert_mobile_number_record(
    NEW.phone,
    NEW.full_name,
    v_email,
    NEW.city,
    NEW.state,
    NEW.pincode,
    NEW.line1,
    NEW.user_id,
    'address',
    now()
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_addresses_sync_mobile ON public.addresses;
CREATE TRIGGER trg_addresses_sync_mobile
AFTER INSERT OR UPDATE ON public.addresses
FOR EACH ROW EXECUTE FUNCTION public.sync_address_to_mobile_numbers();

-- 4) Sync orders insert/update -> mobile_numbers
CREATE OR REPLACE FUNCTION public.sync_order_to_mobile_numbers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.upsert_mobile_number_record(
    NEW.phone,
    NEW.full_name,
    NEW.email,
    NEW.city,
    NEW.state,
    NEW.pincode,
    NEW.line1,
    NEW.user_id,
    CASE WHEN lower(COALESCE(NEW.payment_method, '')) = 'pos' THEN 'pos' ELSE 'order' END,
    COALESCE(NEW.created_at, now())
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_sync_mobile ON public.orders;
CREATE TRIGGER trg_orders_sync_mobile
AFTER INSERT OR UPDATE OF phone, status, total, full_name, email ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.sync_order_to_mobile_numbers();

-- 5) Sync design_requests insert -> mobile_numbers
CREATE OR REPLACE FUNCTION public.sync_design_request_to_mobile_numbers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.upsert_mobile_number_record(
    NEW.phone,
    '',
    NEW.email,
    '',
    '',
    '',
    '',
    NULL,
    'design_request',
    COALESCE(NEW.created_at, now())
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_design_requests_sync_mobile ON public.design_requests;
CREATE TRIGGER trg_design_requests_sync_mobile
AFTER INSERT ON public.design_requests
FOR EACH ROW EXECUTE FUNCTION public.sync_design_request_to_mobile_numbers();

-- RLS & Grants
ALTER TABLE public.mobile_numbers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin read mobile_numbers" ON public.mobile_numbers;
CREATE POLICY "Admin read mobile_numbers"
ON public.mobile_numbers
FOR SELECT
TO authenticated
USING (
  public.has_admin_role(ARRAY['super_admin', 'admin', 'staff'])
  AND public.has_module_access('mobile_numbers')
);

REVOKE ALL ON public.mobile_numbers FROM PUBLIC, anon;
GRANT SELECT ON public.mobile_numbers TO authenticated;

-- Admin RPCs for adding/editing and deleting mobile contact records
CREATE OR REPLACE FUNCTION public.admin_upsert_mobile_number(
  p_id uuid DEFAULT NULL,
  p_phone text DEFAULT '',
  p_full_name text DEFAULT '',
  p_email text DEFAULT '',
  p_city text DEFAULT '',
  p_state text DEFAULT '',
  p_pincode text DEFAULT '',
  p_address_line text DEFAULT '',
  p_notes text DEFAULT '',
  p_whatsapp_opt_in boolean DEFAULT true
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_norm text;
  v_display text;
  v_id uuid;
  v_action text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin', 'staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT public.has_module_access('mobile_numbers') THEN
    RAISE EXCEPTION 'You do not have access to Mobile Numbers';
  END IF;

  v_norm := public.normalize_mobile_number(p_phone);
  IF v_norm IS NULL THEN
    RAISE EXCEPTION 'Enter a valid 7 to 15 digit mobile number';
  END IF;
  v_display := CASE WHEN length(v_norm) = 10 THEN v_norm ELSE left(btrim(p_phone), 24) END;

  IF p_id IS NOT NULL THEN
    UPDATE public.mobile_numbers
    SET phone = v_display,
        phone_normalized = v_norm,
        full_name = left(btrim(COALESCE(p_full_name, '')), 120),
        email = left(btrim(COALESCE(p_email, '')), 180),
        city = left(btrim(COALESCE(p_city, '')), 80),
        state = left(btrim(COALESCE(p_state, '')), 80),
        pincode = left(btrim(COALESCE(p_pincode, '')), 16),
        address_line = left(btrim(COALESCE(p_address_line, '')), 240),
        notes = left(btrim(COALESCE(p_notes, '')), 600),
        whatsapp_opt_in = COALESCE(p_whatsapp_opt_in, true),
        updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Mobile number record not found';
    END IF;
    v_action := 'update_mobile_number';
  ELSE
    v_id := public.upsert_mobile_number_record(
      v_display,
      p_full_name,
      p_email,
      p_city,
      p_state,
      p_pincode,
      p_address_line,
      NULL,
      'manual',
      now()
    );
    UPDATE public.mobile_numbers
    SET notes = left(btrim(COALESCE(p_notes, '')), 600),
        whatsapp_opt_in = COALESCE(p_whatsapp_opt_in, true),
        updated_at = now()
    WHERE id = v_id;
    v_action := 'upsert_mobile_number';
  END IF;

  PERFORM public.write_admin_audit(
    v_actor,
    v_action,
    'mobile_numbers',
    v_id,
    NULL,
    v_norm,
    NULL,
    jsonb_build_object('phone', v_display, 'full_name', left(btrim(COALESCE(p_full_name, '')), 120))
  );

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_mobile_number(uuid, text, text, text, text, text, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_mobile_number(uuid, text, text, text, text, text, text, text, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_mobile_number(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_phone text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['super_admin', 'admin']) THEN
    RAISE EXCEPTION 'Only Super Admin or Admin can delete mobile records';
  END IF;

  DELETE FROM public.mobile_numbers WHERE id = p_id RETURNING phone INTO v_phone;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mobile record not found';
  END IF;

  PERFORM public.write_admin_audit(
    v_actor,
    'delete_mobile_number',
    'mobile_numbers',
    p_id,
    v_phone,
    'deleted',
    NULL,
    jsonb_build_object('phone', v_phone)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_mobile_number(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_mobile_number(uuid) TO authenticated;

-- Safe initial backfill from existing signups/profiles, addresses, design requests, and orders
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT p.phone, p.display_name, COALESCE(u.email, '') AS email, p.id AS user_id, p.created_at
    FROM public.profiles p
    LEFT JOIN auth.users u ON u.id = p.id
    WHERE COALESCE(btrim(p.phone), '') <> ''
  LOOP
    PERFORM public.upsert_mobile_number_record(rec.phone, rec.display_name, rec.email, '', '', '', '', rec.user_id, 'signup', rec.created_at);
  END LOOP;

  FOR rec IN
    SELECT u.raw_user_meta_data ->> 'phone' AS phone, COALESCE(u.raw_user_meta_data ->> 'full_name', '') AS full_name, COALESCE(u.email, '') AS email, u.id AS user_id, u.created_at
    FROM auth.users u
    WHERE COALESCE(btrim(u.raw_user_meta_data ->> 'phone'), '') <> ''
  LOOP
    PERFORM public.upsert_mobile_number_record(rec.phone, rec.full_name, rec.email, '', '', '', '', rec.user_id, 'signup', rec.created_at);
  END LOOP;

  FOR rec IN
    SELECT a.phone, a.full_name, COALESCE(u.email, '') AS email, a.city, a.state, a.pincode, a.line1, a.user_id, a.created_at
    FROM public.addresses a
    LEFT JOIN auth.users u ON u.id = a.user_id
  LOOP
    PERFORM public.upsert_mobile_number_record(rec.phone, rec.full_name, rec.email, rec.city, rec.state, rec.pincode, rec.line1, rec.user_id, 'address', rec.created_at);
  END LOOP;

  FOR rec IN
    SELECT dr.phone, dr.email, dr.created_at
    FROM public.design_requests dr
  LOOP
    PERFORM public.upsert_mobile_number_record(rec.phone, '', rec.email, '', '', '', '', NULL, 'design_request', rec.created_at);
  END LOOP;

  FOR rec IN
    SELECT o.phone, o.full_name, o.email, o.city, o.state, o.pincode, o.line1, o.user_id,
           CASE WHEN lower(COALESCE(o.payment_method, '')) = 'pos' THEN 'pos' ELSE 'order' END AS src,
           o.created_at
    FROM public.orders o
    ORDER BY o.created_at ASC
  LOOP
    PERFORM public.upsert_mobile_number_record(rec.phone, rec.full_name, rec.email, rec.city, rec.state, rec.pincode, rec.line1, rec.user_id, rec.src, rec.created_at);
  END LOOP;
END $$;
