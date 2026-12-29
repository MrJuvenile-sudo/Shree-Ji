-- ============================================================================
-- SHREEJI Stage 2: Reviews, Related Products, Quality Details, Pincode Rules,
-- and Visual Garment Design Your Own
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Business settings & product column extensions
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS reviews_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reviews_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS quality_details text,
  ADD COLUMN IF NOT EXISTS related_product_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

-- ---------------------------------------------------------------------------
-- 2. Verified Customer Reviews (start empty, 1 per order_item, editable)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reviewer_name text NOT NULL DEFAULT 'Verified Buyer',
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  photo_paths text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text NOT NULL DEFAULT '',
  admin_reply text NOT NULL DEFAULT '',
  admin_replied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_reviews_product_status
  ON public.product_reviews (product_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_reviews_user
  ON public.product_reviews (user_id, created_at DESC);

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view approved reviews" ON public.product_reviews;
CREATE POLICY "Public can view approved reviews"
ON public.product_reviews FOR SELECT
TO anon, authenticated
USING (
  status = 'approved'
  AND EXISTS (SELECT 1 FROM public.business_settings bs WHERE bs.id = true AND bs.reviews_enabled = true)
  AND EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_reviews.product_id AND p.reviews_enabled = true)
);

DROP POLICY IF EXISTS "Customers can view own reviews" ON public.product_reviews;
CREATE POLICY "Customers can view own reviews"
ON public.product_reviews FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Staff can view all reviews" ON public.product_reviews;
CREATE POLICY "Staff can view all reviews"
ON public.product_reviews FOR SELECT
TO authenticated
USING (public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'order_staff']));

REVOKE ALL ON public.product_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_reviews TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_reviews TO service_role;

-- Review photos bucket (authenticated user writes only inside own uid folder)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-photos',
  'review-photos',
  true,
  4194304,
  ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text]
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 4194304,
    allowed_mime_types = ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text];

DROP POLICY IF EXISTS "Reviewers upload own review photos" ON storage.objects;
CREATE POLICY "Reviewers upload own review photos"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'review-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Reviewers delete own review photos" ON storage.objects;
CREATE POLICY "Reviewers delete own review photos"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'review-photos'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.has_admin_role(ARRAY['owner', 'super_admin', 'manager'])
  )
);

CREATE OR REPLACE FUNCTION public.get_product_reviews_public(p_product_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH flags AS (
    SELECT
      COALESCE((SELECT reviews_enabled FROM public.business_settings WHERE id = true), true) AS global_on,
      COALESCE((SELECT reviews_enabled FROM public.products WHERE id = p_product_id), true) AS prod_on
  )
  SELECT jsonb_build_object(
    'enabled', (SELECT global_on AND prod_on FROM flags),
    'global_enabled', (SELECT global_on FROM flags),
    'product_enabled', (SELECT prod_on FROM flags),
    'reviews', CASE
      WHEN NOT (SELECT global_on AND prod_on FROM flags) THEN '[]'::jsonb
      ELSE COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'product_id', r.product_id,
            'order_item_id', r.order_item_id,
            'reviewer_name', r.reviewer_name,
            'rating', r.rating,
            'title', r.title,
            'body', r.body,
            'photo_paths', r.photo_paths,
            'admin_reply', r.admin_reply,
            'admin_replied_at', r.admin_replied_at,
            'created_at', r.created_at,
            'updated_at', r.updated_at
          ) ORDER BY r.created_at DESC
        )
        FROM public.product_reviews r
        WHERE r.product_id = p_product_id AND r.status = 'approved'
      ), '[]'::jsonb)
    END
  );
$$;

REVOKE ALL ON FUNCTION public.get_product_reviews_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_product_reviews_public(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_eligible_review_items(p_product_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'order_item_id', oi.id,
        'order_id', o.id,
        'order_number', o.order_number,
        'delivered_at', COALESCE(o.updated_at, o.created_at),
        'product_id', oi.product_id,
        'product_name', oi.name,
        'product_slug', oi.slug,
        'size', oi.size,
        'review', CASE WHEN pr.id IS NULL THEN NULL ELSE jsonb_build_object(
          'id', pr.id,
          'rating', pr.rating,
          'title', pr.title,
          'body', pr.body,
          'photo_paths', pr.photo_paths,
          'status', pr.status,
          'rejection_reason', pr.rejection_reason,
          'admin_reply', pr.admin_reply,
          'updated_at', pr.updated_at
        ) END
      ) ORDER BY o.created_at DESC
    )
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.product_reviews pr ON pr.order_item_id = oi.id
    WHERE auth.uid() IS NOT NULL
      AND o.user_id = auth.uid()
      AND lower(o.status) = 'delivered'
      AND (p_product_id IS NULL OR oi.product_id = p_product_id)
  ), '[]'::jsonb);
$$;

REVOKE ALL ON FUNCTION public.get_eligible_review_items(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_eligible_review_items(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.upsert_customer_review(
  p_order_item_id uuid,
  p_rating integer,
  p_title text DEFAULT '',
  p_body text DEFAULT '',
  p_photo_paths text[] DEFAULT '{}'::text[]
) RETURNS public.product_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item record;
  v_display_name text;
  v_photos text[] := COALESCE(p_photo_paths, '{}'::text[]);
  v_path text;
  v_clean_photos text[] := '{}'::text[];
  v_row public.product_reviews%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to write a verified buyer review';
  END IF;
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5 stars';
  END IF;
  IF array_length(v_photos, 1) > 4 THEN
    RAISE EXCEPTION 'At most 4 review photos allowed';
  END IF;

  FOREACH v_path IN ARRAY v_photos LOOP
    v_path := btrim(COALESCE(v_path, ''));
    IF v_path <> '' THEN
      IF left(v_path, length(v_uid::text) + 1) <> (v_uid::text || '/') OR length(v_path) > 300 THEN
        RAISE EXCEPTION 'Invalid review photo path';
      END IF;
      v_clean_photos := array_append(v_clean_photos, v_path);
    END IF;
  END LOOP;

  SELECT oi.id AS item_id, oi.product_id, o.user_id, o.full_name, o.status
  INTO v_item
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE oi.id = p_order_item_id;

  IF NOT FOUND OR v_item.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You can only review items from your own account orders';
  END IF;
  IF lower(v_item.status) <> 'delivered' THEN
    RAISE EXCEPTION 'Reviews open once the order item is Delivered';
  END IF;
  IF v_item.product_id IS NULL THEN
    RAISE EXCEPTION 'Product is no longer available for review';
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), NULLIF(btrim(v_item.full_name), ''), 'Verified Buyer')
  INTO v_display_name
  FROM public.profiles WHERE id = v_uid;
  v_display_name := COALESCE(v_display_name, NULLIF(btrim(v_item.full_name), ''), 'Verified Buyer');

  INSERT INTO public.product_reviews (
    product_id, order_item_id, user_id, reviewer_name,
    rating, title, body, photo_paths, status, rejection_reason
  )
  VALUES (
    v_item.product_id, p_order_item_id, v_uid, left(v_display_name, 80),
    p_rating, left(btrim(COALESCE(p_title, '')), 120), left(btrim(COALESCE(p_body, '')), 2000),
    v_clean_photos, 'pending', ''
  )
  ON CONFLICT (order_item_id) DO UPDATE
  SET rating = EXCLUDED.rating,
      title = EXCLUDED.title,
      body = EXCLUDED.body,
      photo_paths = EXCLUDED.photo_paths,
      status = 'pending',
      rejection_reason = '',
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_customer_review(uuid, integer, text, text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_customer_review(uuid, integer, text, text, text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_reviews()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'order_staff']) THEN '[]'::jsonb
    ELSE COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'product_id', r.product_id,
          'product_name', COALESCE(p.name, 'Product'),
          'product_slug', COALESCE(p.slug, ''),
          'order_item_id', r.order_item_id,
          'order_number', COALESCE(o.order_number, ''),
          'reviewer_name', r.reviewer_name,
          'rating', r.rating,
          'title', r.title,
          'body', r.body,
          'photo_paths', r.photo_paths,
          'status', r.status,
          'rejection_reason', r.rejection_reason,
          'admin_reply', r.admin_reply,
          'admin_replied_at', r.admin_replied_at,
          'created_at', r.created_at,
          'updated_at', r.updated_at
        ) ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC
      )
      FROM public.product_reviews r
      LEFT JOIN public.products p ON p.id = r.product_id
      LEFT JOIN public.order_items oi ON oi.id = r.order_item_id
      LEFT JOIN public.orders o ON o.id = oi.order_id
    ), '[]'::jsonb)
  END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_reviews() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_reviews() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_moderate_review(
  p_review_id uuid,
  p_status text,
  p_admin_reply text DEFAULT NULL,
  p_rejection_reason text DEFAULT NULL
) RETURNS public.product_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_prev public.product_reviews%ROWTYPE;
  v_next public.product_reviews%ROWTYPE;
  v_status text := lower(btrim(COALESCE(p_status, '')));
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager', 'order_staff']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF v_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid review status';
  END IF;

  SELECT * INTO v_prev FROM public.product_reviews WHERE id = p_review_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review not found';
  END IF;

  UPDATE public.product_reviews
  SET status = v_status,
      admin_reply = CASE WHEN p_admin_reply IS NULL THEN admin_reply ELSE left(btrim(p_admin_reply), 1000) END,
      admin_replied_at = CASE
        WHEN p_admin_reply IS NOT NULL AND btrim(p_admin_reply) <> '' THEN now()
        WHEN p_admin_reply IS NOT NULL AND btrim(p_admin_reply) = '' THEN NULL
        ELSE admin_replied_at
      END,
      rejection_reason = CASE
        WHEN v_status = 'rejected' THEN left(btrim(COALESCE(p_rejection_reason, rejection_reason)), 300)
        ELSE ''
      END,
      updated_at = now()
  WHERE id = p_review_id
  RETURNING * INTO v_next;

  PERFORM public.write_admin_audit(
    v_actor,
    'moderate_review',
    'product_review',
    p_review_id,
    v_prev.status,
    v_next.status,
    COALESCE(p_rejection_reason, p_admin_reply, ''),
    jsonb_build_object('product_id', v_next.product_id, 'rating', v_next.rating)
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_review(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review(uuid, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_toggle_reviews_global(p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_prev boolean;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT reviews_enabled INTO v_prev FROM public.business_settings WHERE id = true;
  UPDATE public.business_settings SET reviews_enabled = COALESCE(p_enabled, true), updated_by = v_actor, updated_at = now() WHERE id = true;
  PERFORM public.write_admin_audit(
    v_actor,
    'toggle_reviews_global',
    'business_settings',
    NULL,
    v_prev::text,
    COALESCE(p_enabled, true)::text,
    '',
    jsonb_build_object('reviews_enabled', COALESCE(p_enabled, true))
  );
  RETURN COALESCE(p_enabled, true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_toggle_reviews_global(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_toggle_reviews_global(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_toggle_product_reviews(p_product_id uuid, p_enabled boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_prev boolean;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT reviews_enabled INTO v_prev FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  UPDATE public.products SET reviews_enabled = COALESCE(p_enabled, true), updated_at = now() WHERE id = p_product_id;
  PERFORM public.write_admin_audit(
    v_actor,
    'toggle_product_reviews',
    'product',
    p_product_id,
    v_prev::text,
    COALESCE(p_enabled, true)::text,
    '',
    jsonb_build_object('reviews_enabled', COALESCE(p_enabled, true))
  );
  RETURN COALESCE(p_enabled, true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_toggle_product_reviews(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_toggle_product_reviews(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Product Quality Details & Admin-Chosen Related Products
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb,text,text,text,text,text,text,text,integer,text,text,text,text);
DROP FUNCTION IF EXISTS public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb,text,text,text,text,text,text,text,text,text,integer,text,text,text,text);

CREATE OR REPLACE FUNCTION public.admin_create_product(
  p_name text,
  p_category_id uuid,
  p_price integer,
  p_mrp integer,
  p_colour text,
  p_theme_line text,
  p_description text,
  p_vrindavan boolean,
  p_sizes jsonb,
  p_images jsonb DEFAULT '[]'::jsonb,
  p_colours jsonb DEFAULT NULL::jsonb,
  p_audience text DEFAULT NULL::text,
  p_design_story text DEFAULT NULL::text,
  p_shloka_text text DEFAULT NULL::text,
  p_shloka_transliteration text DEFAULT NULL::text,
  p_shloka_translation text DEFAULT NULL::text,
  p_shloka_source text DEFAULT NULL::text,
  p_fabric text DEFAULT NULL::text,
  p_gsm integer DEFAULT NULL::integer,
  p_fit text DEFAULT NULL::text,
  p_print_method text DEFAULT NULL::text,
  p_wash_care text DEFAULT NULL::text,
  p_country_of_origin text DEFAULT NULL::text,
  p_quality_details text DEFAULT NULL::text,
  p_related_product_ids uuid[] DEFAULT NULL::uuid[]
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_caller uuid := auth.uid();
  v_base_slug text;
  v_slug text;
  v_suffix integer := 0;
  v_product_id uuid;
  v_variant_count integer := 0;
  v_image_count integer := 0;
  v_audience text := coalesce(nullif(btrim(coalesce(p_audience, '')), ''), 'unisex');
  v_country text := coalesce(nullif(btrim(coalesce(p_country_of_origin, '')), ''), 'India');
BEGIN
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner','super_admin','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_name IS NULL OR btrim(p_name) !~* '^.{2,120}$' THEN
    RAISE EXCEPTION 'Product name must be 2-120 characters';
  END IF;
  IF p_category_id IS NULL OR NOT EXISTS (SELECT 1 FROM categories WHERE id = p_category_id) THEN
    RAISE EXCEPTION 'Choose a valid category';
  END IF;
  IF p_price IS NULL OR p_price < 0 THEN RAISE EXCEPTION 'Price cannot be negative'; END IF;
  IF p_mrp IS NULL OR p_mrp < p_price THEN RAISE EXCEPTION 'MRP must be at least the selling price'; END IF;
  IF p_sizes IS NULL OR jsonb_typeof(p_sizes) <> 'array' OR jsonb_array_length(p_sizes) = 0 THEN
    RAISE EXCEPTION 'Pick at least one size';
  END IF;
  IF v_audience NOT IN ('men','women','unisex') THEN
    RAISE EXCEPTION 'Audience must be men, women or unisex';
  END IF;
  IF p_gsm IS NOT NULL AND (p_gsm < 0 OR p_gsm > 1000) THEN
    RAISE EXCEPTION 'GSM must be between 0 and 1000';
  END IF;
  IF p_colours IS NOT NULL THEN
    IF jsonb_typeof(p_colours) <> 'array' OR jsonb_array_length(p_colours) > 8 THEN
      RAISE EXCEPTION 'A product can have at most 8 colours';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_colours) AS c(elem)
      WHERE jsonb_typeof(c.elem) <> 'string'
         OR coalesce(btrim(c.elem #>> '{}'), '') = ''
         OR length(btrim(c.elem #>> '{}')) > 40
    ) THEN
      RAISE EXCEPTION 'Each colour needs a name of 1-40 characters';
    END IF;
  END IF;

  IF p_images IS NULL OR jsonb_typeof(p_images) <> 'array' OR jsonb_array_length(p_images) > 8 THEN
    RAISE EXCEPTION 'A product can have at most 8 images';
  END IF;
  v_image_count := jsonb_array_length(p_images);
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_images) AS i(elem)
    WHERE jsonb_typeof(i.elem) <> 'object'
       OR coalesce(btrim(i.elem->>'storage_path'), '') = ''
       OR length(i.elem->>'storage_path') > 500
  ) THEN
    RAISE EXCEPTION 'Each photo needs a valid storage path';
  END IF;

  v_base_slug := btrim(lower(regexp_replace(btrim(p_name), '[^a-zA-Z0-9]+', '-', 'g')), '-');
  IF v_base_slug = '' THEN RAISE EXCEPTION 'Product name must contain letters or numbers'; END IF;
  v_slug := v_base_slug;
  WHILE EXISTS (SELECT 1 FROM products WHERE slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix::text;
  END LOOP;

  INSERT INTO products (
    slug, name, category_id, price, mrp, colour, colours, theme_line, description,
    image_url, hover_image_url, is_published, vrindavan_collection,
    audience, design_story, shloka_text, shloka_transliteration, shloka_translation,
    shloka_source, fabric, gsm, fit, print_method, wash_care, country_of_origin,
    quality_details, related_product_ids
  )
  VALUES (
    v_slug, btrim(p_name), p_category_id, p_price, p_mrp,
    coalesce(btrim(p_colour), ''), coalesce(p_colours, '[]'::jsonb),
    coalesce(btrim(p_theme_line), ''), NULLIF(btrim(coalesce(p_description, '')), ''),
    '', '', false, coalesce(p_vrindavan, false),
    v_audience,
    NULLIF(btrim(coalesce(p_design_story, '')), ''),
    NULLIF(btrim(coalesce(p_shloka_text, '')), ''),
    NULLIF(btrim(coalesce(p_shloka_transliteration, '')), ''),
    NULLIF(btrim(coalesce(p_shloka_translation, '')), ''),
    NULLIF(btrim(coalesce(p_shloka_source, '')), ''),
    NULLIF(btrim(coalesce(p_fabric, '')), ''),
    p_gsm,
    NULLIF(btrim(coalesce(p_fit, '')), ''),
    NULLIF(btrim(coalesce(p_print_method, '')), ''),
    NULLIF(btrim(coalesce(p_wash_care, '')), ''),
    v_country,
    NULLIF(btrim(coalesce(p_quality_details, '')), ''),
    coalesce(p_related_product_ids, '{}'::uuid[])
  )
  RETURNING id INTO v_product_id;

  INSERT INTO product_variants (product_id, size, sku, stock)
  SELECT
    v_product_id,
    s.elem->>'size',
    upper(v_slug) || '-' || (s.elem->>'size') || '-' || substr(md5(random()::text), 1, 4),
    (s.elem->>'stock')::integer
  FROM jsonb_array_elements(p_sizes) AS s(elem)
  WHERE jsonb_typeof(s.elem) = 'object'
    AND s.elem->>'size' IN ('S','M','L','XL')
    AND (s.elem->>'stock') ~ '^[0-9]+$'
    AND (s.elem->>'stock')::integer <= 10000;

  GET DIAGNOSTICS v_variant_count = ROW_COUNT;
  IF v_variant_count = 0 THEN
    RAISE EXCEPTION 'Each size needs to be S, M, L or XL with stock between 0 and 10000';
  END IF;

  IF v_image_count > 0 THEN
    INSERT INTO product_images (product_id, storage_path, alt_text, sort_order)
    SELECT
      v_product_id,
      btrim(i.elem->>'storage_path'),
      coalesce(i.elem->>'alt_text', ''),
      coalesce(NULLIF((i.elem->>'sort_order'), '')::integer, i.ord - 1)
    FROM jsonb_array_elements(p_images) WITH ORDINALITY AS i(elem, ord);

    UPDATE products
    SET image_url = coalesce(p_images -> 0 ->> 'storage_path', ''),
        hover_image_url = CASE WHEN v_image_count > 1 THEN coalesce(p_images -> 1 ->> 'storage_path', '') ELSE '' END
    WHERE id = v_product_id;
  END IF;

  PERFORM public.write_admin_audit(
    v_caller,
    'create_product',
    'product',
    v_product_id,
    NULL,
    'active',
    '',
    jsonb_build_object('name', btrim(p_name), 'slug', v_slug, 'sizes', v_variant_count, 'images', v_image_count)
  );

  RETURN v_product_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.admin_update_product(
  p_product_id uuid,
  p_name text,
  p_price integer,
  p_mrp integer,
  p_is_published boolean,
  p_vrindavan_collection boolean,
  p_image_url text DEFAULT NULL::text,
  p_hover_image_url text DEFAULT NULL::text,
  p_colours jsonb DEFAULT NULL::jsonb,
  p_audience text DEFAULT NULL::text,
  p_theme_line text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text,
  p_design_story text DEFAULT NULL::text,
  p_shloka_text text DEFAULT NULL::text,
  p_shloka_transliteration text DEFAULT NULL::text,
  p_shloka_translation text DEFAULT NULL::text,
  p_shloka_source text DEFAULT NULL::text,
  p_fabric text DEFAULT NULL::text,
  p_gsm integer DEFAULT NULL::integer,
  p_fit text DEFAULT NULL::text,
  p_print_method text DEFAULT NULL::text,
  p_wash_care text DEFAULT NULL::text,
  p_country_of_origin text DEFAULT NULL::text,
  p_quality_details text DEFAULT NULL::text,
  p_related_product_ids uuid[] DEFAULT NULL::uuid[]
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_related uuid[];
BEGIN
  IF auth.uid() IS NULL OR NOT has_admin_role(ARRAY['owner','super_admin','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_name IS NULL OR length(btrim(p_name)) < 2 OR length(btrim(p_name)) > 120 THEN
    RAISE EXCEPTION 'Product name must be 2-120 characters';
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_mrp IS NULL OR p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP must be at least the selling price';
  END IF;
  IF nullif(btrim(coalesce(p_audience, '')), '') IS NOT NULL
     AND nullif(btrim(coalesce(p_audience, '')), '') NOT IN ('men','women','unisex') THEN
    RAISE EXCEPTION 'Audience must be men, women or unisex';
  END IF;
  IF p_gsm IS NOT NULL AND (p_gsm < 0 OR p_gsm > 1000) THEN
    RAISE EXCEPTION 'GSM must be between 0 and 1000';
  END IF;
  IF p_colours IS NOT NULL THEN
    IF jsonb_typeof(p_colours) <> 'array' OR jsonb_array_length(p_colours) > 8 THEN
      RAISE EXCEPTION 'A product can have at most 8 colours';
    END IF;
  END IF;

  IF p_related_product_ids IS NOT NULL THEN
    v_related := ARRAY(SELECT x FROM unnest(p_related_product_ids) AS x WHERE x IS DISTINCT FROM p_product_id);
  END IF;

  UPDATE products
  SET name = btrim(p_name),
      price = p_price,
      mrp = p_mrp,
      is_published = p_is_published,
      vrindavan_collection = coalesce(p_vrindavan_collection, vrindavan_collection),
      colours = coalesce(p_colours, colours),
      image_url = coalesce(p_image_url, image_url),
      hover_image_url = coalesce(p_hover_image_url, hover_image_url),
      audience = CASE WHEN p_audience IS NULL THEN audience WHEN btrim(p_audience) = '' THEN 'unisex' ELSE btrim(p_audience) END,
      theme_line = CASE WHEN p_theme_line IS NULL THEN theme_line ELSE coalesce(btrim(p_theme_line), '') END,
      description = CASE WHEN p_description IS NULL THEN description ELSE NULLIF(btrim(p_description), '') END,
      design_story = CASE WHEN p_design_story IS NULL THEN design_story ELSE NULLIF(btrim(p_design_story), '') END,
      shloka_text = CASE WHEN p_shloka_text IS NULL THEN shloka_text ELSE NULLIF(btrim(p_shloka_text), '') END,
      shloka_transliteration = CASE WHEN p_shloka_transliteration IS NULL THEN shloka_transliteration ELSE NULLIF(btrim(p_shloka_transliteration), '') END,
      shloka_translation = CASE WHEN p_shloka_translation IS NULL THEN shloka_translation ELSE NULLIF(btrim(p_shloka_translation), '') END,
      shloka_source = CASE WHEN p_shloka_source IS NULL THEN shloka_source ELSE NULLIF(btrim(p_shloka_source), '') END,
      fabric = CASE WHEN p_fabric IS NULL THEN fabric ELSE NULLIF(btrim(p_fabric), '') END,
      gsm = coalesce(p_gsm, gsm),
      fit = CASE WHEN p_fit IS NULL THEN fit ELSE NULLIF(btrim(p_fit), '') END,
      print_method = CASE WHEN p_print_method IS NULL THEN print_method ELSE NULLIF(btrim(p_print_method), '') END,
      wash_care = CASE WHEN p_wash_care IS NULL THEN wash_care ELSE NULLIF(btrim(p_wash_care), '') END,
      country_of_origin = CASE WHEN p_country_of_origin IS NULL THEN country_of_origin ELSE coalesce(NULLIF(btrim(p_country_of_origin), ''), 'India') END,
      quality_details = CASE WHEN p_quality_details IS NULL THEN quality_details ELSE NULLIF(btrim(p_quality_details), '') END,
      related_product_ids = COALESCE(v_related, related_product_ids),
      updated_at = now()
  WHERE id = p_product_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

  PERFORM public.write_admin_audit(
    auth.uid(),
    'update_product',
    'product',
    p_product_id,
    NULL,
    NULL,
    '',
    jsonb_build_object('name', btrim(p_name), 'price', p_price, 'published', p_is_published)
  );
END;
$fn$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb,text,text,text,text,text,text,text,integer,text,text,text,text,text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb,text,text,text,text,text,text,text,integer,text,text,text,text,text,uuid[]) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb,text,text,text,text,text,text,text,text,text,integer,text,text,text,text,text,uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb,text,text,text,text,text,text,text,text,text,integer,text,text,text,text,text,uuid[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Update admin_update_business_settings + place_order for pincode rules
-- ---------------------------------------------------------------------------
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
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'Invalid settings payload';
  END IF;
  IF p_patch ? 'upi_vpa' OR p_patch ? 'upi_payee_name' OR p_patch ? 'upi_qr_path' OR p_patch ? 'upi_verified_merchant' OR p_patch ? 'whatsapp_number' THEN
    RAISE EXCEPTION 'Critical UPI and WhatsApp number changes require Super Admin password re-verification';
  END IF;

  SELECT * INTO v_prev FROM public.business_settings WHERE id = true FOR UPDATE;

  v_cod_min := CASE WHEN p_patch ? 'cod_min_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_min_total', '')), '')::integer ELSE v_prev.cod_min_total END;
  v_cod_max := CASE WHEN p_patch ? 'cod_max_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_max_total', '')), '')::integer ELSE v_prev.cod_max_total END;
  v_cod_fee := CASE WHEN p_patch ? 'cod_fee' THEN COALESCE((p_patch->>'cod_fee')::integer, 0) ELSE v_prev.cod_fee END;
  v_ship_fee := CASE WHEN p_patch ? 'shipping_fee' THEN COALESCE((p_patch->>'shipping_fee')::integer, 79) ELSE v_prev.shipping_fee END;
  v_free_limit := CASE WHEN p_patch ? 'free_shipping_threshold' THEN COALESCE((p_patch->>'free_shipping_threshold')::integer, 999) ELSE v_prev.free_shipping_threshold END;
  v_expiry := CASE WHEN p_patch ? 'payment_expiry_minutes' THEN COALESCE((p_patch->>'payment_expiry_minutes')::integer, 30) ELSE v_prev.payment_expiry_minutes END;

  IF v_cod_min IS NOT NULL AND v_cod_min < 0 THEN RAISE EXCEPTION 'Invalid COD minimum'; END IF;
  IF v_cod_max IS NOT NULL AND v_cod_max < 0 THEN RAISE EXCEPTION 'Invalid COD maximum'; END IF;
  IF v_cod_min IS NOT NULL AND v_cod_max IS NOT NULL AND v_cod_max < v_cod_min THEN RAISE EXCEPTION 'COD maximum must be >= minimum'; END IF;
  IF v_cod_fee < 0 OR v_cod_fee > 5000 THEN RAISE EXCEPTION 'Invalid COD fee'; END IF;
  IF v_ship_fee < 0 OR v_ship_fee > 5000 THEN RAISE EXCEPTION 'Invalid shipping fee'; END IF;
  IF v_free_limit < 0 OR v_free_limit > 1000000 THEN RAISE EXCEPTION 'Invalid free shipping threshold'; END IF;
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
    reviews_enabled = CASE WHEN p_patch ? 'reviews_enabled' THEN COALESCE((p_patch->>'reviews_enabled')::boolean, true) ELSE v_prev.reviews_enabled END,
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
    v_actor, 'update_business_settings', 'business_settings', NULL, NULL, NULL, NULL,
    jsonb_build_object('updated_keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(p_patch) k))
  );

  RETURN v_next;
END;
$$;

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
  v_base_shipping integer := 0;
  v_pin_surcharge integer := 0;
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
  v_pin_mode text;
  v_allowed_pins jsonb;
  v_blocked_pins jsonb;
  v_cod_blocked_pins jsonb;
  v_surcharges jsonb;
  v_rule jsonb;
  v_best_len integer := 0;
BEGIN
  PERFORM public.check_rate_limit(public.client_bucket_key('order'), 8, 600);

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;

  IF v_method NOT IN ('upi', 'whatsapp', 'cod') THEN RAISE EXCEPTION 'Invalid payment method'; END IF;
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
  IF jsonb_array_length(p_items) > 50 THEN RAISE EXCEPTION 'Too many items'; END IF;

  IF COALESCE(btrim(p_contact->>'full_name'), '') = ''
     OR COALESCE(btrim(p_contact->>'phone'), '') = ''
     OR COALESCE(btrim(p_contact->>'line1'), '') = ''
     OR COALESCE(btrim(p_contact->>'city'), '') = ''
     OR COALESCE(btrim(p_contact->>'state'), '') = ''
     OR v_pincode = '' THEN
    RAISE EXCEPTION 'Missing address details';
  END IF;
  IF btrim(p_contact->>'phone') !~ '^[6-9][0-9]{9}$' THEN RAISE EXCEPTION 'Invalid phone number'; END IF;
  IF v_pincode !~ '^[1-9][0-9]{5}$' THEN RAISE EXCEPTION 'Invalid pincode'; END IF;

  -- Full Pincode Rules evaluation (mirrors evaluateShippingAndPincode in src/lib/cart.ts)
  v_pin_mode := COALESCE(v_settings.pincode_rules->>'mode', 'all_except_blocked');
  v_allowed_pins := COALESCE(v_settings.pincode_rules->'allowed_pincodes', '[]'::jsonb);
  v_blocked_pins := COALESCE(v_settings.pincode_rules->'blocked_pincodes', '[]'::jsonb);
  v_cod_blocked_pins := COALESCE(v_settings.pincode_rules->'cod_blocked_pincodes', '[]'::jsonb);
  v_surcharges := COALESCE(v_settings.pincode_rules->'surcharges', '[]'::jsonb);

  IF v_pin_mode = 'only_allowed' THEN
    IF jsonb_typeof(v_allowed_pins) <> 'array' OR NOT (v_allowed_pins ? v_pincode) THEN
      RAISE EXCEPTION 'Delivery is currently available only to serviceable pincodes (not %)', v_pincode;
    END IF;
  END IF;
  IF jsonb_typeof(v_blocked_pins) = 'array' AND v_blocked_pins ? v_pincode THEN
    RAISE EXCEPTION 'Delivery is currently unavailable to pincode %', v_pincode;
  END IF;
  IF v_method = 'cod' AND jsonb_typeof(v_cod_blocked_pins) = 'array' AND v_cod_blocked_pins ? v_pincode THEN
    RAISE EXCEPTION 'Cash on Delivery is unavailable for pincode %', v_pincode;
  END IF;

  IF jsonb_typeof(v_surcharges) = 'array' THEN
    FOR v_rule IN SELECT * FROM jsonb_array_elements(v_surcharges) LOOP
      IF jsonb_typeof(v_rule) = 'object' THEN
        DECLARE
          v_pref text := btrim(COALESCE(v_rule->>'prefix_or_pin', ''));
          v_fee integer := GREATEST(0, COALESCE((v_rule->>'fee')::integer, 0));
        BEGIN
          IF v_pref <> '' AND left(v_pincode, length(v_pref)) = v_pref AND length(v_pref) > v_best_len THEN
            v_best_len := length(v_pref);
            v_pin_surcharge := v_fee;
          END IF;
        END;
      END IF;
    END LOOP;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := COALESCE((v_item->>'quantity')::int, 0);
    IF v_qty < 1 OR v_qty > 10 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;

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
    IF NOT FOUND THEN RAISE EXCEPTION 'Coupon code is not valid'; END IF;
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

  v_base_shipping := CASE
    WHEN v_settings.free_shipping_threshold > 0 AND (v_subtotal - v_discount) >= v_settings.free_shipping_threshold THEN 0
    WHEN v_settings.free_shipping_threshold = 0 THEN 0
    ELSE COALESCE(v_settings.shipping_fee, 79)
  END;
  v_shipping := v_base_shipping + COALESCE(v_pin_surcharge, 0);
  v_total := GREATEST(0, v_subtotal - v_discount) + v_shipping + v_cod_fee;

  v_order_number := 'SHJ-' || to_char(now(), 'YYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));
  v_guest_token := gen_random_uuid();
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

  INSERT INTO public.shipment_events (order_id, status, note) VALUES (v_order_id, v_initial_status, v_initial_note);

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

-- ---------------------------------------------------------------------------
-- 5. Design Your Own studio storage & request fields
-- ---------------------------------------------------------------------------
ALTER TABLE public.design_requests
  ADD COLUMN IF NOT EXISTS colour text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS preview_path text,
  ADD COLUMN IF NOT EXISTS original_file_paths text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS design_layers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS upload_rights_confirmed boolean NOT NULL DEFAULT false;

DROP FUNCTION IF EXISTS public.submit_design_request(uuid, text, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.submit_design_request(
  p_product_id uuid,
  p_size text,
  p_placement text,
  p_message text,
  p_email text,
  p_phone text,
  p_image_path text DEFAULT NULL::text,
  p_colour text DEFAULT NULL::text,
  p_preview_path text DEFAULT NULL::text,
  p_original_file_paths text[] DEFAULT '{}'::text[],
  p_design_layers jsonb DEFAULT '[]'::jsonb,
  p_upload_rights_confirmed boolean DEFAULT false
)
RETURNS public.design_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_request public.design_requests;
  v_image text := trim(COALESCE(p_image_path, ''));
  v_preview text := trim(COALESCE(p_preview_path, ''));
  v_orig text[] := COALESCE(p_original_file_paths, '{}'::text[]);
  v_path text;
  v_clean_orig text[] := '{}'::text[];
  v_layers jsonb := COALESCE(p_design_layers, '[]'::jsonb);
BEGIN
  PERFORM public.check_rate_limit(public.client_bucket_key('design'), 6, 3600);

  IF p_size IS NULL OR length(trim(p_size)) = 0 OR length(COALESCE(p_message, '')) > 1000
     OR p_placement NOT IN ('front', 'back', 'front_and_back') THEN
    RAISE EXCEPTION 'Invalid design request parameters';
  END IF;
  IF v_image <> '' AND (length(v_image) > 500 OR left(v_image, 9) <> 'requests/') THEN
    RAISE EXCEPTION 'Invalid reference image path';
  END IF;
  IF v_preview <> '' AND (length(v_preview) > 500 OR left(v_preview, 9) <> 'requests/') THEN
    RAISE EXCEPTION 'Invalid preview path';
  END IF;
  IF array_length(v_orig, 1) > 8 THEN
    RAISE EXCEPTION 'At most 8 artwork files allowed';
  END IF;

  FOREACH v_path IN ARRAY v_orig LOOP
    v_path := btrim(COALESCE(v_path, ''));
    IF v_path <> '' THEN
      IF left(v_path, 9) <> 'requests/' OR length(v_path) > 500 THEN
        RAISE EXCEPTION 'Invalid original artwork path';
      END IF;
      v_clean_orig := array_append(v_clean_orig, v_path);
    END IF;
  END LOOP;

  IF (v_image <> '' OR COALESCE(array_length(v_clean_orig, 1), 0) > 0) AND NOT COALESCE(p_upload_rights_confirmed, false) THEN
    RAISE EXCEPTION 'Please confirm you hold rights/permission to use uploaded artwork';
  END IF;

  IF jsonb_typeof(v_layers) <> 'array' OR length(v_layers::text) > 16000 THEN
    RAISE EXCEPTION 'Invalid design layer payload';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id AND is_published = true) THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  INSERT INTO public.design_requests (
    user_id, product_id, size, colour, placement, message, email, phone,
    image_path, preview_path, original_file_paths, design_layers, upload_rights_confirmed
  )
  VALUES (
    auth.uid(), p_product_id, trim(p_size), left(btrim(COALESCE(p_colour, '')), 40),
    p_placement, trim(COALESCE(p_message, '')), lower(trim(COALESCE(p_email, ''))),
    trim(COALESCE(p_phone, '')),
    COALESCE(NULLIF(v_image, ''), v_clean_orig[1]),
    NULLIF(v_preview, ''),
    v_clean_orig,
    v_layers,
    COALESCE(p_upload_rights_confirmed, false)
  )
  RETURNING * INTO v_request;
  RETURN v_request;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_design_request(uuid, text, text, text, text, text, text, text, text, text[], jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_design_request(uuid, text, text, text, text, text, text, text, text, text[], jsonb, boolean) TO anon, authenticated;
