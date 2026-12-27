-- Phase 12: extend product admin functions so every field shown on the product page
-- can be set at upload time and edited later (Amazon-style), with sensible defaults.
-- New trailing optional params on both functions; existing call positions preserved.
-- Text detail fields: omitted (NULL) = keep existing, empty string = clear.
-- Idempotent; drops the previous overloads it supersedes.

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
  p_country_of_origin text DEFAULT NULL::text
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
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_name IS NULL OR btrim(p_name) !~* '^.{2,120}$' THEN
    RAISE EXCEPTION 'Product name must be 2-120 characters';
  END IF;
  IF p_category_id IS NULL OR NOT EXISTS (SELECT 1 FROM categories WHERE id = p_category_id) THEN
    RAISE EXCEPTION 'Choose a valid category';
  END IF;
  IF p_price IS NULL OR p_price < 0 THEN
    RAISE EXCEPTION 'Price cannot be negative';
  END IF;
  IF p_mrp IS NULL OR p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP must be at least the selling price';
  END IF;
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
  IF v_base_slug = '' THEN
    RAISE EXCEPTION 'Product name must contain letters or numbers';
  END IF;
  v_slug := v_base_slug;
  WHILE EXISTS (SELECT 1 FROM products WHERE slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix::text;
  END LOOP;

  INSERT INTO products (
    slug, name, category_id, price, mrp, colour, colours, theme_line, description,
    image_url, hover_image_url, is_published, vrindavan_collection,
    audience, design_story, shloka_text, shloka_transliteration, shloka_translation,
    shloka_source, fabric, gsm, fit, print_method, wash_care, country_of_origin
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
    v_country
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

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_caller,
    'create_product',
    'product',
    v_product_id,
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
  p_country_of_origin text DEFAULT NULL::text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT has_admin_role(ARRAY['owner','manager']::text[]) THEN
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
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_colours) AS c(elem)
      WHERE jsonb_typeof(c.elem) <> 'string'
         OR coalesce(btrim(c.elem #>> '{}'), '') = ''
         OR length(btrim(c.elem #>> '{}')) > 40
    ) THEN
      RAISE EXCEPTION 'Each colour needs a name of 1-40 characters';
    END IF;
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
      audience = CASE
        WHEN p_audience IS NULL THEN audience
        WHEN btrim(p_audience) = '' THEN 'unisex'
        ELSE btrim(p_audience) END,
      theme_line = CASE
        WHEN p_theme_line IS NULL THEN theme_line
        ELSE coalesce(btrim(p_theme_line), '') END,
      description = CASE
        WHEN p_description IS NULL THEN description
        ELSE NULLIF(btrim(p_description), '') END,
      design_story = CASE
        WHEN p_design_story IS NULL THEN design_story
        ELSE NULLIF(btrim(p_design_story), '') END,
      shloka_text = CASE
        WHEN p_shloka_text IS NULL THEN shloka_text
        ELSE NULLIF(btrim(p_shloka_text), '') END,
      shloka_transliteration = CASE
        WHEN p_shloka_transliteration IS NULL THEN shloka_transliteration
        ELSE NULLIF(btrim(p_shloka_transliteration), '') END,
      shloka_translation = CASE
        WHEN p_shloka_translation IS NULL THEN shloka_translation
        ELSE NULLIF(btrim(p_shloka_translation), '') END,
      shloka_source = CASE
        WHEN p_shloka_source IS NULL THEN shloka_source
        ELSE NULLIF(btrim(p_shloka_source), '') END,
      fabric = CASE
        WHEN p_fabric IS NULL THEN fabric
        ELSE NULLIF(btrim(p_fabric), '') END,
      gsm = coalesce(p_gsm, gsm),
      fit = CASE
        WHEN p_fit IS NULL THEN fit
        ELSE NULLIF(btrim(p_fit), '') END,
      print_method = CASE
        WHEN p_print_method IS NULL THEN print_method
        ELSE NULLIF(btrim(p_print_method), '') END,
      wash_care = CASE
        WHEN p_wash_care IS NULL THEN wash_care
        ELSE NULLIF(btrim(p_wash_care), '') END,
      country_of_origin = CASE
        WHEN p_country_of_origin IS NULL THEN country_of_origin
        ELSE coalesce(NULLIF(btrim(p_country_of_origin), ''), 'India') END,
      updated_at = now()
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'update_product',
    'product',
    p_product_id,
    jsonb_build_object('name', btrim(p_name), 'price', p_price, 'published', p_is_published)
  );
END;
$fn$;

DROP FUNCTION IF EXISTS public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb);
DROP FUNCTION IF EXISTS public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb);

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb,text,text,text,text,text,text,text,integer,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb,text,text,text,text,text,text,text,integer,text,text,text,text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb,text,text,text,text,text,text,text,text,text,integer,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid,text,integer,integer,boolean,boolean,text,text,jsonb,text,text,text,text,text,text,text,text,text,integer,text,text,text,text) TO authenticated;