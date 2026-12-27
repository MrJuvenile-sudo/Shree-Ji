/*
# Design request image upload + admin-managed homepage content

1. Modified Tables
- `design_requests`: adds nullable `image_path` (text). Stores the storage path of an
  optional customer-uploaded design reference image. Additive only; no data touched.

2. New Tables
- `homepage_content`
  - `slot` (text, primary key) — which homepage section the row controls.
  - `value` (jsonb) — the admin-entered copy/product ids for that section.
  - `updated_by` (uuid, nullable) — admin who last saved.
  - `created_at`, `updated_at` (timestamps).
  - `slot` is restricted by CHECK to a fixed list of section slots.

3. Storage
- Creates a PRIVATE bucket `design-requests` capped at 5 MB, allowing only
  image/jpeg, image/png, image/webp. Private: customers cannot browse or read
  other customers' artwork; admins read through short-lived signed URLs.
- INSERT policy: anyone (anon or authenticated) may upload ONLY into the
  `requests/` folder of that bucket.
- SELECT policy: only owner/manager/order_staff admins may read.
- DELETE policy: only owner/manager may delete.

4. Security (RLS, policies, grants)
- RLS enabled on `homepage_content`.
- Public read (anon + authenticated) of all rows — homepage copy is public by design.
- No direct write policies: writes happen ONLY through the new SECURITY DEFINER
  function below, which checks the caller's admin role.
- Grants: SELECT on `homepage_content` to anon + authenticated; no write grants.
- `admin_update_homepage_content(p_slot, p_value)`: SECURITY DEFINER, pinned
  search_path, requires owner or manager role, validates slot name and payload
  size, audit-logged. EXECUTE revoked from PUBLIC/anon, granted to authenticated.
- `submit_design_request` is recreated with one new optional trailing parameter
  `p_image_path` (defaults to NULL) so existing callers keep working. The path,
  when supplied, must start with `requests/` and stay under 500 characters.

5. Important notes
- Fully idempotent: safe to re-run.
- Existing design requests and their data are untouched.
- Homepage sections without rows keep using the current built-in copy as fallback.
*/

-- 1. design request image path
ALTER TABLE public.design_requests ADD COLUMN IF NOT EXISTS image_path text;

-- 2. homepage content table
CREATE TABLE IF NOT EXISTS public.homepage_content (
  slot text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT homepage_content_slot_check CHECK (slot = ANY (ARRAY[
    'hero', 'collections_section', 'collection_cards', 'edit_section',
    'style_cards', 'customize_section', 'vrindavan_section', 'vrindavan_page',
    'why_section', 'newsletter'
  ])),
  CONSTRAINT homepage_content_value_size_check CHECK (length(value::text) <= 8000)
);

ALTER TABLE public.homepage_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view homepage content" ON public.homepage_content;
CREATE POLICY "Public can view homepage content"
ON public.homepage_content FOR SELECT
TO anon, authenticated
USING (true);

GRANT SELECT ON public.homepage_content TO anon, authenticated;

-- 3. private bucket for design request artwork
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('design-requests', 'design-requests', false, 5242880,
        ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text];

DROP POLICY IF EXISTS "Anyone can upload design request images" ON storage.objects;
CREATE POLICY "Anyone can upload design request images"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (
  bucket_id = 'design-requests'
  AND (storage.foldername(name))[1] = 'requests'
);

DROP POLICY IF EXISTS "Admins can read design request images" ON storage.objects;
CREATE POLICY "Admins can read design request images"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'design-requests'
  AND has_admin_role(ARRAY['owner'::text, 'manager'::text, 'order_staff'::text])
);

DROP POLICY IF EXISTS "Admins can delete design request images" ON storage.objects;
CREATE POLICY "Admins can delete design request images"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'design-requests'
  AND has_admin_role(ARRAY['owner'::text, 'manager'::text])
);

-- 4. admin RPC: upsert homepage section content
CREATE OR REPLACE FUNCTION public.admin_update_homepage_content(
  p_slot text,
  p_value jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_actor uuid := auth.uid();
BEGIN
IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
RAISE EXCEPTION 'Not authorized';
END IF;
IF p_slot IS NULL OR p_slot NOT IN (
  'hero', 'collections_section', 'collection_cards', 'edit_section',
  'style_cards', 'customize_section', 'vrindavan_section', 'vrindavan_page',
  'why_section', 'newsletter'
) THEN
RAISE EXCEPTION 'Invalid section';
END IF;
IF p_value IS NULL OR jsonb_typeof(p_value) NOT IN ('object', 'array')
OR length(p_value::text) > 8000 THEN
RAISE EXCEPTION 'Invalid content';
END IF;

INSERT INTO public.homepage_content (slot, value, updated_by, updated_at)
VALUES (p_slot, p_value, v_actor, now())
ON CONFLICT (slot) DO UPDATE
SET value = EXCLUDED.value,
    updated_by = EXCLUDED.updated_by,
    updated_at = now();

INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
VALUES (v_actor, 'update_homepage_content', 'homepage_content', NULL,
jsonb_build_object('slot', p_slot));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_update_homepage_content(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_homepage_content(text, jsonb) TO authenticated;

-- 5. design request RPC: accept an optional uploaded image path
CREATE OR REPLACE FUNCTION public.submit_design_request(
  p_product_id uuid,
  p_size text,
  p_placement text,
  p_message text,
  p_email text,
  p_phone text,
  p_image_path text DEFAULT NULL
)
RETURNS design_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
v_request public.design_requests;
v_image text := trim(COALESCE(p_image_path, ''));
BEGIN
IF p_size IS NULL OR length(trim(p_size)) = 0 OR length(COALESCE(p_message, '')) > 500 OR p_placement NOT IN ('front', 'back', 'front_and_back') THEN
RAISE EXCEPTION 'Invalid design request';
END IF;
IF v_image <> '' AND (length(v_image) > 500 OR left(v_image, 9) <> 'requests/') THEN
RAISE EXCEPTION 'Invalid image';
END IF;
IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id AND is_published = true) THEN
RAISE EXCEPTION 'Product not found';
END IF;

INSERT INTO public.design_requests (user_id, product_id, size, placement, message, email, phone, image_path)
VALUES (auth.uid(), p_product_id, trim(p_size), p_placement, trim(COALESCE(p_message, '')), lower(trim(COALESCE(p_email, ''))), trim(COALESCE(p_phone, '')), NULLIF(v_image, ''))
RETURNING * INTO v_request;
RETURN v_request;
END;
$function$;
