/*
# Fix product creation & site-settings saving; add multi-colour products

1. Plain-English summary
- Product creation was failing with "The chosen category does not exist" because TWO versions of
  the product-creator function existed, and the one being used validated the chosen category
  against the COLLECTIONS table instead of the CATEGORIES table, and never created the size/stock
  variants. The wrong 9-argument version is removed; the good version is recreated to validate
  against `categories`, create one variant per size, accept the new optional `p_colours` list,
  and audit correctly.
- Site settings saving was broken: the saver ran an unconditional UPDATE for every settings key,
  writing NULL into keys that were NOT part of the save (saving visibility nulled announcements,
  etc., crashing with a not-null violation). Every settings branch now only writes when that key
  was actually included in the save.
- Multi-colour products: `products` gains a `colours` jsonb column (a list of colour names, e.g.
  ["Ivory","Saffron"]). The creator accepts an optional `p_colours` list (max 8, each 1–40 chars)
  and the updater accepts an optional `p_colours` (NULL = unchanged). The existing single
  `colour` text column is kept untouched for history; the storefront shows the list when present
  and falls back to the single colour otherwise.

2. Modified Tables
- `products`: + `colours jsonb NOT NULL DEFAULT '[]'`. No existing row is modified.

3. Functions replaced/created
- `admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb, jsonb)`
  RETURNS uuid — the 9-argument and 10-argument overloads are dropped first so exactly one
  version remains. Validates name 2–120, category against `categories`, mrp ≥ price, sizes
  S/M/L/XL with stock 0–10000, colours ≤8 × 1–40 chars. Creates the product (unpublished),
  variants per size, gallery images (first two sync to card fields), and an audit row.
- `admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text, jsonb)`
  RETURNS void — same as before plus optional `p_colours` (NULL = unchanged). Old 6- and
  8-argument overloads dropped.
- `admin_update_site_settings(jsonb)` — same validation as before, but each of the five keys
  (announcements, social_links, contact, footer_tagline, section_visibility) is written ONLY
  when present in the payload, so saving one section can never blank the others.

4. Security
- No change to grants: all three functions are SECURITY DEFINER with pinned search_path,
  caller checked via has_admin_role(['owner','manager']), REVOKE from PUBLIC/anon and GRANT
  EXECUTE to authenticated, re-stated below.
- `products.colours` is readable through the existing public product SELECT; no new policy.

5. Important notes
- Additive and idempotent (drops are by exact signature, CREATE OR REPLACE is re-runnable).
- Variants remain size-based: stock is shared across colours, matching the current checkout.
*/
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS colours jsonb NOT NULL DEFAULT '[]';

DROP FUNCTION IF EXISTS public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb);
DROP FUNCTION IF EXISTS public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb);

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
      IF jsonb_typeof(v_colour) <> 'object' OR coalesce(btrim(v_colour->>'name'), '') = ''
        OR length(btrim(v_colour->>'name')) > 40 THEN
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
        (v_image->>'sort_order')::integer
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

DROP FUNCTION IF EXISTS public.admin_update_product(uuid, text, integer, integer, boolean, boolean);
DROP FUNCTION IF EXISTS public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text);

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
      IF jsonb_typeof(v_colour) <> 'object' OR coalesce(btrim(v_colour->>'name'), '') = ''
        OR length(btrim(v_colour->>'name')) > 40 THEN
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

CREATE OR REPLACE FUNCTION public.admin_update_site_settings(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_announcements jsonb;
  v_item jsonb;
  v_text text;
  v_link text;
  v_social jsonb;
  v_contact jsonb;
  v_tagline text;
  v_visibility jsonb;
  v_social_key text;
  v_allowed_social text[] := ARRAY['instagram', 'facebook', 'youtube', 'whatsapp'];
  v_allowed_visibility text[] := ARRAY[
    'announcements', 'hero', 'collections_section', 'story_section',
    'divine_names', 'trending_vrindavan', 'edit_section', 'style_cards',
    'customize_section', 'why_section', 'newsletter', 'footer_social'
  ];
BEGIN
  IF v_actor IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  v_announcements := p_settings->'announcements';
  IF v_announcements IS NOT NULL THEN
    IF jsonb_typeof(v_announcements) <> 'array' OR jsonb_array_length(v_announcements) > 6 THEN
      RAISE EXCEPTION 'Invalid announcements';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_announcements) LOOP
      v_text := v_item->>'text';
      v_link := v_item->>'to';
      IF v_text IS NULL OR length(trim(v_text)) = 0 OR length(v_text) > 120
        OR (v_link IS NOT NULL AND (length(v_link) = 0 OR length(v_link) > 200 OR left(v_link, 1) <> '/')) THEN
        RAISE EXCEPTION 'Invalid announcement item';
      END IF;
    END LOOP;
  END IF;

  v_social := p_settings->'social_links';
  IF v_social IS NOT NULL THEN
    IF jsonb_typeof(v_social) <> 'object' THEN
      RAISE EXCEPTION 'Invalid social links';
    END IF;
    FOR v_social_key IN SELECT jsonb_object_keys(v_social) LOOP
      IF NOT (v_social_key = ANY (v_allowed_social)) THEN
        RAISE EXCEPTION 'Invalid social link key';
      END IF;
      v_text := v_social->>v_social_key;
      IF v_text IS NOT NULL AND length(v_text) > 0
        AND (length(v_text) > 300 OR (left(v_text, 7) <> 'http://' AND left(v_text, 8) <> 'https://')) THEN
        RAISE EXCEPTION 'Invalid social link URL';
      END IF;
    END LOOP;
  END IF;

  v_contact := p_settings->'contact';
  IF v_contact IS NOT NULL THEN
    IF jsonb_typeof(v_contact) <> 'object' THEN
      RAISE EXCEPTION 'Invalid contact details';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_contact) AS k
      WHERE k NOT IN ('email', 'customer_care', 'grievance_name', 'grievance_details', 'business_name_address')
    ) THEN
      RAISE EXCEPTION 'Invalid contact key';
    END IF;
    FOR v_social_key IN SELECT jsonb_object_keys(v_contact) LOOP
      v_text := v_contact->>v_social_key;
      IF v_text IS NOT NULL AND length(v_text) > 200 THEN
        RAISE EXCEPTION 'Contact detail too long';
      END IF;
    END LOOP;
  END IF;

  v_tagline := p_settings->>'footer_tagline';
  IF v_tagline IS NOT NULL AND length(v_tagline) > 300 THEN
    RAISE EXCEPTION 'Tagline too long';
  END IF;

  v_visibility := p_settings->'section_visibility';
  IF v_visibility IS NOT NULL THEN
    IF jsonb_typeof(v_visibility) <> 'object' THEN
      RAISE EXCEPTION 'Invalid section visibility';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_visibility) AS k
      WHERE NOT (k = ANY (v_allowed_visibility))
    ) THEN
      RAISE EXCEPTION 'Invalid section visibility key';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_visibility) AS k
      WHERE jsonb_typeof(v_visibility -> k) <> 'boolean'
    ) THEN
      RAISE EXCEPTION 'Section visibility values must be true or false';
    END IF;
  END IF;

  IF v_announcements IS NOT NULL THEN
    UPDATE public.site_settings SET value = v_announcements, updated_by = v_actor, updated_at = now()
    WHERE key = 'announcements';
    IF NOT FOUND THEN
      INSERT INTO public.site_settings (key, value, updated_by) VALUES ('announcements', v_announcements, v_actor);
    END IF;
  END IF;

  IF v_social IS NOT NULL THEN
    UPDATE public.site_settings SET value = v_social, updated_by = v_actor, updated_at = now()
    WHERE key = 'social_links';
    IF NOT FOUND THEN
      INSERT INTO public.site_settings (key, value, updated_by) VALUES ('social_links', v_social, v_actor);
    END IF;
  END IF;

  IF v_contact IS NOT NULL THEN
    UPDATE public.site_settings SET value = v_contact, updated_by = v_actor, updated_at = now()
    WHERE key = 'contact';
    IF NOT FOUND THEN
      INSERT INTO public.site_settings (key, value, updated_by) VALUES ('contact', v_contact, v_actor);
    END IF;
  END IF;

  IF v_tagline IS NOT NULL THEN
    UPDATE public.site_settings SET value = to_jsonb(v_tagline), updated_by = v_actor, updated_at = now()
    WHERE key = 'footer_tagline';
    IF NOT FOUND THEN
      INSERT INTO public.site_settings (key, value, updated_by) VALUES ('footer_tagline', to_jsonb(v_tagline), v_actor);
    END IF;
  END IF;

  IF v_visibility IS NOT NULL THEN
    UPDATE public.site_settings SET value = v_visibility, updated_by = v_actor, updated_at = now()
    WHERE key = 'section_visibility';
    IF NOT FOUND THEN
      INSERT INTO public.site_settings (key, value, updated_by) VALUES ('section_visibility', v_visibility, v_actor);
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'update_site_settings', 'site_settings', NULL,
    jsonb_build_object('keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(p_settings) AS k)));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_site_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_site_settings(jsonb) TO authenticated;
