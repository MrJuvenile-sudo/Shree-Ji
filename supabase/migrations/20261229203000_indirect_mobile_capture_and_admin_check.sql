-- Indirectly capture & backfill customer mobile numbers on signup, addresses, and orders
-- so AccountPage needs no separate Registered Mobile Number form.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_phone text;
  v_norm_phone text := '';
BEGIN
  v_raw_phone := COALESCE(
    NULLIF(btrim(COALESCE(NEW.phone, '')), ''),
    NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''),
    NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'mobile', '')), ''),
    ''
  );
  v_norm_phone := COALESCE(public.normalize_mobile_number(v_raw_phone), '');

  INSERT INTO public.profiles (id, display_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), ''), ''),
    v_norm_phone
  )
  ON CONFLICT (id) DO UPDATE
    SET phone = CASE
      WHEN COALESCE(btrim(public.profiles.phone), '') = '' AND v_norm_phone <> '' THEN v_norm_phone
      ELSE public.profiles.phone
    END,
    display_name = CASE
      WHEN COALESCE(btrim(public.profiles.display_name), '') = '' AND COALESCE(btrim(EXCLUDED.display_name), '') <> ''
        THEN EXCLUDED.display_name
      ELSE public.profiles.display_name
    END;

  RETURN NEW;
END;
$$;

-- Indirectly backfill empty profile phone whenever an authenticated user saves an address or places an order
CREATE OR REPLACE FUNCTION public.backfill_profile_phone_from_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm text;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_norm := public.normalize_mobile_number(NEW.phone);
  IF v_norm IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.profiles
  SET phone = v_norm
  WHERE id = NEW.user_id
    AND COALESCE(btrim(phone), '') = '';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_addresses_backfill_profile_phone ON public.addresses;
CREATE TRIGGER trg_addresses_backfill_profile_phone
AFTER INSERT OR UPDATE ON public.addresses
FOR EACH ROW EXECUTE FUNCTION public.backfill_profile_phone_from_activity();

DROP TRIGGER IF EXISTS trg_orders_backfill_profile_phone ON public.orders;
CREATE TRIGGER trg_orders_backfill_profile_phone
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.backfill_profile_phone_from_activity();

-- Safe one-time backfill for existing accounts missing profiles.phone
UPDATE public.profiles p
SET phone = src.norm_phone
FROM (
  SELECT
    u.id,
    public.normalize_mobile_number(
      COALESCE(
        NULLIF(u.phone, ''),
        NULLIF(u.raw_user_meta_data ->> 'phone', ''),
        NULLIF(u.raw_user_meta_data ->> 'mobile', ''),
        (SELECT a.phone FROM public.addresses a WHERE a.user_id = u.id ORDER BY a.is_default DESC, a.created_at DESC LIMIT 1),
        (SELECT o.phone FROM public.orders o WHERE o.user_id = u.id ORDER BY o.created_at DESC LIMIT 1)
      )
    ) AS norm_phone
  FROM auth.users u
) src
WHERE p.id = src.id
  AND COALESCE(btrim(p.phone), '') = ''
  AND src.norm_phone IS NOT NULL;
