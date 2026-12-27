-- Rebuild admin_create_product with set-based variant/image inserts.
-- Purpose: the FOR-loop INSERT crashed with "operator does not exist: text ->> unknown",
-- so products could never be saved. Same name/args/validation; set-based INSERT ... SELECT.
-- Idempotent, additive, reversible by re-applying the previous definition.
-- Also drops the temporary zz_loop_probe diagnostic helper.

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
  p_colours jsonb DEFAULT NULL::jsonb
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

  INSERT INTO products (slug, name, category_id, price, mrp, colour, colours, theme_line, description, image_url, hover_image_url, is_published, vrindavan_collection)
  VALUES (
    v_slug,
    btrim(p_name),
    p_category_id,
    p_price,
    p_mrp,
    coalesce(btrim(p_colour), ''),
    coalesce(p_colours, '[]'::jsonb),
    coalesce(btrim(p_theme_line), ''),
    NULLIF(btrim(coalesce(p_description, '')), ''),
    '', '',
    false,
    coalesce(p_vrindavan, false)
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

DROP FUNCTION IF EXISTS public.zz_loop_probe(jsonb);

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text,uuid,integer,integer,text,text,text,boolean,jsonb,jsonb,jsonb) TO authenticated;