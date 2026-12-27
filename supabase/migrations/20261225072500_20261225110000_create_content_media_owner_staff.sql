/*
# Devotional content, media library, owner claim, and staff management

1. Plain-English summary
This migration adds the content backbone for the admin dashboard: a place for devotional verses (shlokas) with their translations and traditional sources, a set of named image slots on the site (hero, collection cards, style cards) that the owner fills by uploading artwork, a one-time rule that crowns the confirmed owner account (shubhankparihar4@gmail.com) with the owner role the moment it signs up, and functions so the owner can grant or remove staff roles later. It also creates a private storage bucket for artwork uploads.

2. New Tables
- `devotional_content`: id, slot (which spot on the site this verse fills: hero_verse, story_verse, vrindavan_verse), sanskrit_text (required, max 500), translation (max 1000), source_text (required, max 200, e.g. "Bhagavad Gita 2.47"), transliteration (optional, max 300), is_published (boolean), sort_order, timestamps. One published row per slot is enforced.
- `media_assets`: id, slot_key (named slot this image fills, unique among active rows, e.g. home_hero, collection_tshirts, style_traditional), storage_path (path inside the private bucket), alt_text, is_active, uploaded_by, timestamps.

3. New Functions (all SECURITY DEFINER, search_path pinned, audit-logged)
- `admin_upsert_devotional_content(p_id, p_slot, p_sanskrit_text, p_translation, p_source_text, p_transliteration, p_is_published, p_sort_order)`: owner/manager create or update a verse; validates slot, text lengths, and that publishing one row per slot unpublishes its siblings.
- `admin_delete_devotional_content(p_id)`: owner/manager remove a verse.
- `admin_set_media(p_slot_key, p_storage_path, p_alt_text)`: owner/manager point a named slot at an uploaded image (upsert on slot_key).
- `admin_remove_media(p_slot_key)`: owner/manager clear a slot.
- `admin_list_staff()`: owner views all profiles with a role, returning id, email, role.
- `admin_set_staff_role(p_user_id, p_role)`: owner sets a role on an existing account (customer/manager/order_staff; cannot change owners; cannot target self).
- `claim_ownership_if_reserved()`: trigger function — when a new profile row is created for the reserved email, set role = 'owner' and mark the reservation used. The reservation lives in a guarded table `owner_reservation` (insert-only via the migration seed; readable only through functions; no client grants).

4. Security changes
- RLS enabled on both new tables.
- Public read of published verses only (anon + authenticated, is_published = true).
- Admin SELECT layered for owner/manager (all rows incl. unpublished).
- No direct client INSERT/UPDATE/DELETE on either table: all writes go through the RPCs above (grants for those RPCs go to owner/manager via has_admin_role checks inside).
- Media storage: new private bucket `site-media` (no public read). Storage policies allow ONLY admin roles (owner/manager) to read, upload, update, delete objects in it. Signed URLs are used to display images on the site (created via the Data API by any visitor).
- `owner_reservation` has RLS enabled and zero policies and zero grants to anon/authenticated: fully invisible to clients; only service_role and the definer trigger touch it.
- New trigger `on_profile_created` on public.profiles AFTER INSERT calls claim_ownership_if_reserved().
- Audit logs written inside each admin RPC.

5. Grants
- devotional_content: SELECT to anon, authenticated; service_role full.
- media_assets: SELECT to anon, authenticated (rows are non-sensitive: slot key + path); service_role full.
- No client grants on owner_reservation.
- EXECUTE on admin_* functions to authenticated (role checks inside); REVOKE from PUBLIC/anon.

6. Important notes
- The reservation row is seeded for shubhankparihar4@gmail.com (lowercased). If that email already existed it would already be owner; there are currently zero accounts, so the trigger will fire on that account's first signup.
- Slot keys are validated against a fixed allowlist so the site only renders known spots.
- No destructive operations; fully re-runnable.
*/

CREATE TABLE IF NOT EXISTS public.devotional_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot text NOT NULL CHECK (slot IN ('hero_verse', 'story_verse', 'vrindavan_verse')),
  sanskrit_text text NOT NULL CHECK (length(sanskrit_text) <= 500),
  translation text CHECK (length(translation) <= 1000),
  source_text text NOT NULL CHECK (length(source_text) <= 200),
  transliteration text CHECK (length(transliteration) <= 300),
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_key text NOT NULL UNIQUE CHECK (slot_key IN (
    'home_hero', 'collection_tshirts', 'collection_oversized', 'collection_hoodies', 'collection_bags',
    'style_traditional', 'style_minimal', 'style_streetwear', 'vrindavan_banner', 'story_image'
  )),
  storage_path text NOT NULL,
  alt_text text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.owner_reservation (
  email text PRIMARY KEY,
  claimed_profile_id uuid,
  claimed_at timestamptz
);

ALTER TABLE public.devotional_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_reservation ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published verses" ON public.devotional_content;
CREATE POLICY "Public can view published verses"
ON public.devotional_content FOR SELECT
TO anon, authenticated
USING (is_published = true);

DROP POLICY IF EXISTS "Admins can view all verses" ON public.devotional_content;
CREATE POLICY "Admins can view all verses"
ON public.devotional_content FOR SELECT
TO authenticated
USING (has_admin_role(ARRAY['owner'::text, 'manager'::text]));

DROP POLICY IF EXISTS "Public can view active media" ON public.media_assets;
CREATE POLICY "Public can view active media"
ON public.media_assets FOR SELECT
TO anon, authenticated
USING (is_active = true);

DROP POLICY IF EXISTS "Admins can view all media" ON public.media_assets;
CREATE POLICY "Admins can view all media"
ON public.media_assets FOR SELECT
TO authenticated
USING (has_admin_role(ARRAY['owner'::text, 'manager'::text]));

GRANT SELECT ON public.devotional_content TO anon, authenticated;
GRANT SELECT ON public.media_assets TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.devotional_content, public.media_assets TO service_role;

-- Owner reservation: fully client-invisible
REVOKE ALL ON public.owner_reservation FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_reservation TO service_role;

INSERT INTO public.owner_reservation (email)
VALUES ('shubhankparihar4@gmail.com')
ON CONFLICT (email) DO NOTHING;

-- Trigger: crown the reserved email on profile creation
CREATE OR REPLACE FUNCTION public.claim_ownership_if_reserved()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT lower(trim(u.email)) INTO v_email FROM auth.users u WHERE u.id = NEW.id;
  IF v_email IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.owner_reservation
  SET claimed_profile_id = NEW.id, claimed_at = now()
  WHERE email = v_email AND claimed_profile_id IS NULL;

  IF FOUND THEN
    UPDATE public.profiles SET role = 'owner' WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profile_created_owner_claim ON public.profiles;
CREATE TRIGGER on_profile_created_owner_claim
AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.claim_ownership_if_reserved();

-- Helper: profile id by email (used by staff management)
CREATE OR REPLACE FUNCTION public.profile_id_by_email(p_email text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(trim(u.email)) = lower(trim(p_email))
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.profile_id_by_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_id_by_email(text) TO authenticated;

-- Admin RPCs: devotional content
CREATE OR REPLACE FUNCTION public.admin_upsert_devotional_content(
  p_id uuid, p_slot text, p_sanskrit_text text, p_translation text,
  p_source_text text, p_transliteration text, p_is_published boolean, p_sort_order integer
)
RETURNS public.devotional_content
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.devotional_content;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_slot NOT IN ('hero_verse', 'story_verse', 'vrindavan_verse')
    OR length(trim(p_sanskrit_text)) = 0 OR length(p_sanskrit_text) > 500
    OR length(trim(p_source_text)) = 0 OR length(p_source_text) > 200
    OR length(COALESCE(p_translation, '')) > 1000
    OR length(COALESCE(p_transliteration, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid verse data';
  END IF;

  UPDATE public.devotional_content SET
    slot = p_slot, sanskrit_text = trim(p_sanskrit_text),
    translation = trim(COALESCE(p_translation, '')),
    source_text = trim(p_source_text),
    transliteration = NULLIF(trim(COALESCE(p_transliteration, '')), ''),
    is_published = p_is_published, sort_order = COALESCE(p_sort_order, 0),
    updated_at = now()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    INSERT INTO public.devotional_content (slot, sanskrit_text, translation, source_text, transliteration, is_published, sort_order)
    VALUES (p_slot, trim(p_sanskrit_text), trim(COALESCE(p_translation, '')), trim(p_source_text),
            NULLIF(trim(COALESCE(p_transliteration, '')), ''), p_is_published, COALESCE(p_sort_order, 0))
    RETURNING * INTO v_row;
  END IF;

  IF p_is_published THEN
    UPDATE public.devotional_content SET is_published = false, updated_at = now()
    WHERE slot = p_slot AND id <> v_row.id;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'upsert_devotional_content', 'devotional_content', v_row.id,
          jsonb_build_object('slot', p_slot, 'is_published', p_is_published));

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_devotional_content(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.devotional_content WHERE id = p_id) THEN
    RAISE EXCEPTION 'Verse not found';
  END IF;
  DELETE FROM public.devotional_content WHERE id = p_id;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'delete_devotional_content', 'devotional_content', p_id, NULL);
END;
$$;

-- Admin RPCs: media
CREATE OR REPLACE FUNCTION public.admin_set_media(p_slot_key text, p_storage_path text, p_alt_text text)
RETURNS public.media_assets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.media_assets;
  v_slot_keys text[] := ARRAY[
    'home_hero', 'collection_tshirts', 'collection_oversized', 'collection_hoodies', 'collection_bags',
    'style_traditional', 'style_minimal', 'style_streetwear', 'vrindavan_banner', 'story_image'
  ];
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT (p_slot_key = ANY (v_slot_keys))
    OR length(trim(p_storage_path)) = 0 OR length(p_storage_path) > 400
    OR length(COALESCE(p_alt_text, '')) > 300 THEN
    RAISE EXCEPTION 'Invalid media data';
  END IF;

  INSERT INTO public.media_assets (slot_key, storage_path, alt_text, uploaded_by)
  VALUES (p_slot_key, trim(p_storage_path), trim(COALESCE(p_alt_text, '')), v_actor)
  ON CONFLICT (slot_key) DO UPDATE SET
    storage_path = EXCLUDED.storage_path,
    alt_text = EXCLUDED.alt_text,
    is_active = true,
    uploaded_by = EXCLUDED.uploaded_by,
    updated_at = now()
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'set_media', 'media_assets', v_row.id, jsonb_build_object('slot_key', p_slot_key));

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_remove_media(p_slot_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_slot_keys text[] := ARRAY[
    'home_hero', 'collection_tshirts', 'collection_oversized', 'collection_hoodies', 'collection_bags',
    'style_traditional', 'style_minimal', 'style_streetwear', 'vrindavan_banner', 'story_image'
  ];
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT (p_slot_key = ANY (v_slot_keys)) THEN
    RAISE EXCEPTION 'Invalid media slot';
  END IF;
  UPDATE public.media_assets SET is_active = false, updated_at = now() WHERE slot_key = p_slot_key;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'remove_media', 'media_assets', NULL, jsonb_build_object('slot_key', p_slot_key));
END;
$$;

-- Admin RPCs: staff
CREATE OR REPLACE FUNCTION public.admin_list_staff()
RETURNS TABLE (user_id uuid, email text, role text, created_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id, u.email, p.role, p.created_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE has_admin_role(ARRAY['owner'])
    AND p.role IN ('owner', 'manager', 'order_staff')
  ORDER BY p.created_at;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_staff_role(p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_current text;
BEGIN
  IF NOT has_admin_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_role NOT IN ('customer', 'manager', 'order_staff') THEN
    RAISE EXCEPTION 'Invalid role';
  END IF;
  IF p_user_id = v_actor THEN
    RAISE EXCEPTION 'Cannot change your own role';
  END IF;
  SELECT role INTO v_current FROM public.profiles WHERE id = p_user_id;
  IF v_current IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  IF v_current = 'owner' THEN
    RAISE EXCEPTION 'Cannot change an owner role';
  END IF;
  UPDATE public.profiles SET role = p_role WHERE id = p_user_id;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'set_staff_role', 'profile', p_user_id, jsonb_build_object('new_role', p_role));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_devotional_content(uuid, text, text, text, text, text, boolean, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_delete_devotional_content(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_media(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_remove_media(text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_staff_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_devotional_content(uuid, text, text, text, text, text, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_devotional_content(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_media(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_remove_media(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_role(uuid, text) TO authenticated;

-- Private storage bucket for artwork
INSERT INTO storage.buckets (id, name, public)
VALUES ('site-media', 'site-media', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Admins can read site media" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload site media" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update site media" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete site media" ON storage.objects;

CREATE POLICY "Admins can read site media"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'site-media' AND has_admin_role(ARRAY['owner', 'manager']));

CREATE POLICY "Admins can upload site media"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'site-media' AND has_admin_role(ARRAY['owner', 'manager']));

CREATE POLICY "Admins can update site media"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'site-media' AND has_admin_role(ARRAY['owner', 'manager']))
WITH CHECK (bucket_id = 'site-media' AND has_admin_role(ARRAY['owner', 'manager']));

CREATE POLICY "Admins can delete site media"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'site-media' AND has_admin_role(ARRAY['owner', 'manager']));

-- Public visitors need to create signed URLs for artwork display; the buckets table read is required by the storage API
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
