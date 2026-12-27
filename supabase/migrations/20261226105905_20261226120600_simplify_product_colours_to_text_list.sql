/*
# Simplify product colours to a plain text list

1. Plain-English summary
- The previous migration stored each colour as a JSON object with a "name" field. This recreates
  the two product functions so colours are stored as a plain list of text names instead
  (e.g. ["Ivory","Saffron"]) — simpler for the storefront. No rows stored yet, so nothing to
  convert.

2. Modified Tables
- None. `products.colours` (jsonb, default []) stays as is.

3. Functions replaced/created
- `admin_create_product` (same 11-arg signature) — colour validation now accepts 1–8 plain text
  names of 1–40 characters.
- `admin_update_product` (same 9-arg signature) — same change for p_colours.

4. Security
- Unchanged: SECURITY DEFINER, pinned search_path, has_admin_role(['owner','manager']),
  REVOKE PUBLIC/anon, GRANT authenticated (re-stated).

5. Important notes
- Additive/idempotent; safe to re-run.
*/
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
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_base_slug text;
  v_slug text;
  v_suffix integer := 0;
  v_product_id uuid;
  v_size jsonb;
  v_variant_count integer := 0;
  v_colour jsonb;
  v_colour_count integer := 0;
  v_image jsonb;
  v_image_count integer := 0;
BEGIN
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']) THEN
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
    FOR v_colour IN SELECT * FROM jsonb_array_elements(p_colours) LOOP
      IF jsonb_typeof(v_colour) <> 'string' OR coalesce(btrim(v_colour #>> '{}'), '') = ''
        OR length(btrim(v_colour #>> '{}')) > 40 THEN
        RAISE EXCEPTION 'Each colour needs a name of 1-40 characters';
      END IF;
      v_colour_count := v_colour_count + 1;
    END LOOP;
  END IF;
  IF p_images IS NOT NULL THEN
    IF jsonb_typeof(p_images) <> 'array' OR jsonb_array_length(p_images) > 8 THEN
      RAISE EXCEPTION 'A product can have at most 8 images';
    END IF;
    v_image_count := jsonb_array_length(p_images);
  END IF;

  v_base_slug := lower(regexp_replace(btrim(p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  v_base_slug := btrim(v_base_slug, '-');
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
    COALESCE(p_colours, '[]'::jsonb),
    coalesce(btrim(p_theme_line), ''),
    NULLIF(btrim(coalesce(p_description, '')), ''),
    '', '',
    false,
    coalesce(p_vrindavan, false)
  )
  RETURNING id INTO v_product_id;

  FOR v_size IN SELECT * FROM jsonb_array_elements(p_sizes) LOOP
    IF jsonb_typeof(v_size) <> 'object'
      OR v_size->>'size' NOT IN ('S', 'M', 'L', 'XL')
      OR (v_size->>'stock')::integer IS NULL
      OR (v_size->>'stock')::integer < 0
      OR (v_size->>'stock')::integer > 10000 THEN
      RAISE EXCEPTION 'Each size needs to be S, M, L or XL with stock between 0 and 10000';
    END IF;
    INSERT INTO product_variants (product_id, size, sku, stock)
    VALUES (
      v_product_id,
      v_size->>'size',
      upper(v_slug) || '-' || v_size->>'size' || '-' || substr(md5(random()::text), 1, 4),
      (v_size->>'stock')::integer
    );
    v_variant_count := v_variant_count + 1;
  END LOOP;

  IF v_variant_count = 0 THEN
    RAISE EXCEPTION 'Pick at least one size';
  END IF;

  IF v_image_count > 0 THEN
    FOR v_image IN SELECT * FROM jsonb_array_elements(p_images) LOOP
      INSERT INTO product_images (product_id, storage_path, alt_text, sort_order)
      VALUES (
        v_product_id,
        coalesce(v_image->>'storage_path', ''),
        coalesce(v_image->>'alt_text', ''),
        coalesce((v_image->>'sort_order')::integer, 0)
      );
    END LOOP;
    UPDATE products
    SET image_url = coalesce(p_images -> 0 ->> 'storage_path', ''),
        hover_image_url = CASE WHEN v_image_count > 1 THEN coalesce(p_images -> 1 ->> 'storage_path', '') ELSE '' END
    WHERE id = v_product_id;
  END IF;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'create_product', 'product', v_product_id,
    jsonb_build_object('name', btrim(p_name), 'slug', v_slug, 'sizes', v_variant_count,
      'colours', v_colour_count, 'images', v_image_count));

  RETURN v_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_product(
  p_product_id uuid,
  p_name text,
  p_price integer,
  p_mrp integer,
  p_is_published boolean,
  p_vrindavan_collection boolean,
  p_image_url text DEFAULT NULL,
  p_hover_image_url text DEFAULT NULL,
  p_colours jsonb DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_colour jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_name IS NULL OR length(btrim(p_name)) < 2 OR length(btrim(p_name)) > 120 THEN
    RAISE EXCEPTION 'Product name must be 2-120 characters';
  END IF;
  IF p_price IS NULL OR p_price < 0 OR p_mrp IS NULL OR p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP must be at least the selling price';
  END IF;
  IF p_colours IS NOT NULL THEN
    IF jsonb_typeof(p_colours) <> 'array' OR jsonb_array_length(p_colours) > 8 THEN
      RAISE EXCEPTION 'A product can have at most 8 colours';
    END IF;
    FOR v_colour IN SELECT * FROM jsonb_array_elements(p_colours) LOOP
      IF jsonb_typeof(v_colour) <> 'string' OR coalesce(btrim(v_colour #>> '{}'), '') = ''
        OR length(btrim(v_colour #>> '{}')) > 40 THEN
        RAISE EXCEPTION 'Each colour needs a name of 1-40 characters';
      END IF;
    END LOOP;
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
      updated_at = now()
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'update_product', 'product', p_product_id,
    jsonb_build_object('name', btrim(p_name), 'price', p_price, 'published', p_is_published,
      'colours_changed', p_colours IS NOT NULL));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text, jsonb) TO authenticated;
