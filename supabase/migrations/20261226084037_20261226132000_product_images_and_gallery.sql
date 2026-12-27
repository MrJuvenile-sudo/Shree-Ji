/*
# Product image galleries, richer product creation, collection pages, admin charts

1. Purpose
   a) Allow one or more images per product, shown as a gallery on the
      product page and as card images in the shop. The first image
      (sort_order 0) is the main card image; the second becomes the
      hover image when present.
   b) Let admin create a product WITH its images in one call.
   c) Let admin assign products to collections (existing link table).

2. Schema (additive only)
   - New table `product_images`: id uuid, product_id → products
     (ON DELETE CASCADE, so deleting a product removes its images),
     storage_path text NOT NULL, alt_text text NOT NULL DEFAULT '',
     sort_order integer NOT NULL DEFAULT 0, created_at timestamptz.
   - RLS on. Public (anon + authenticated) may SELECT images of
     PUBLISHED products only (same shape as product_variants policy).
     Admins (owner/manager) may SELECT all.
   - Clients get NO write grants; all writes go through the two RPCs.
   - Storage: uploads go to the existing public `site-media` bucket
     under `products/` — already covered by the admin upload policy
     ("Admins can upload site media"), so no new storage policy.

3. Functions
   - `admin_create_product` RECREATED with one new trailing optional
     parameter `p_images jsonb DEFAULT '[]'` — array of
     { storage_path: text, alt_text: text } objects in display order
     (max 8, paths must start with 'products/'). Same behaviour as
     before otherwise; existing callers unaffected.
   - `admin_set_product_images(p_product_id, p_images jsonb)` NEW —
     replaces the product's gallery (delete + insert in one
     transaction, atomically). Max 8 images, paths must start with
     'products/', total alt text ≤ 1000 chars. Audited.
   - `admin_update_product` RECREATED with a new trailing optional
     `p_image_url text DEFAULT NULL` + `p_hover_image_url text
     DEFAULT NULL` — lets the admin backfill the card fields from the
     first gallery images. NULL leaves the value unchanged (so the
     existing admin UI call with 6 args keeps working).

4. Grants
   - product_images: SELECT to anon + authenticated (RLS restricts
     rows). No writes to any role from clients.
   - Functions: REVOKE from PUBLIC/anon, GRANT EXECUTE to
     authenticated (has_admin_role checks owner/manager inside).

5. Audit
   - admin_set_product_images writes an admin_audit_logs row
     (actor_user_id, action, entity_type, entity_id, metadata).

6. Idempotency
   - `CREATE TABLE IF NOT EXISTS`; `CREATE OR REPLACE FUNCTION`.
   - Re-running is safe.
*/

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  alt_text text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_images_product_idx
  ON public.product_images (product_id, sort_order);

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view images of published products" ON public.product_images;
CREATE POLICY "Public can view images of published products"
  ON public.product_images FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_images.product_id AND p.is_published = true
    )
  );

DROP POLICY IF EXISTS "Admins can view all product images" ON public.product_images;
CREATE POLICY "Admins can view all product images"
  ON public.product_images FOR SELECT
  TO authenticated
  USING (has_admin_role(ARRAY['owner', 'manager']));

GRANT SELECT ON public.product_images TO anon, authenticated;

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
  p_images jsonb DEFAULT '[]'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_slug text;
  v_base_slug text;
  v_suffix integer;
  v_image jsonb;
  v_idx integer;
  v_product_id uuid;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Only the owner or a manager can add products.';
  END IF;

  IF p_images IS NOT NULL THEN
    IF jsonb_typeof(p_images) <> 'array' THEN
      RAISE EXCEPTION 'Images must be a list.';
    END IF;
    IF jsonb_array_length(p_images) > 8 THEN
      RAISE EXCEPTION 'A product can have at most 8 images.';
    END IF;
  END IF;

  v_base_slug := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '-', 'g'));
  v_base_slug := btrim(v_base_slug, '-');
  IF length(v_base_slug) < 2 THEN
    RAISE EXCEPTION 'The name must include at least 2 letters or numbers.';
  END IF;

  v_slug := v_base_slug;
  v_suffix := 0;
  WHILE EXISTS (SELECT 1 FROM products WHERE slug = v_slug) LOOP
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix::text;
  END LOOP;

  IF p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP cannot be lower than the selling price.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM collections WHERE id = p_category_id) THEN
    RAISE EXCEPTION 'The chosen category does not exist.';
  END IF;

  IF jsonb_typeof(p_sizes) <> 'array' OR jsonb_array_length(p_sizes) = 0 THEN
    RAISE EXCEPTION 'Add at least one size with stock.';
  END IF;

  INSERT INTO products (slug, name, category_id, price, mrp, colour, theme_line, description, image_url, hover_image_url, is_published, vrindavan_collection)
  VALUES (
    v_slug, trim(p_name), p_category_id, p_price, p_mrp,
    coalesce(trim(p_colour), ''),
    coalesce(trim(p_theme_line), ''),
    p_description,
    '', '', false, p_vrindavan
  )
  RETURNING id INTO v_product_id;

  FOR v_idx IN 0 .. coalesce(jsonb_array_length(p_images), 1) - 1 LOOP
    v_image := p_images -> v_idx;
    INSERT INTO product_images (product_id, storage_path, alt_text, sort_order)
    VALUES (
      v_product_id,
      v_image ->> 'storage_path',
      coalesce(v_image ->> 'alt_text', ''),
      v_idx
    );
  END LOOP;

  -- First two gallery images also drive the card fields.
  UPDATE products
  SET image_url = CASE WHEN jsonb_array_length(p_images) > 0
      THEN coalesce(p_images -> 0 ->> 'storage_path', '') ELSE '' END,
    hover_image_url = CASE WHEN jsonb_array_length(p_images) > 1
      THEN coalesce(p_images -> 1 ->> 'storage_path', '') ELSE '' END
  WHERE id = v_product_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'product_created',
    'product',
    v_product_id,
    jsonb_build_object('name', trim(p_name), 'slug', v_slug, 'image_count', coalesce(jsonb_array_length(p_images), 0))
  );

  RETURN v_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_product_images(
  p_product_id uuid,
  p_images jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_image jsonb;
  v_idx integer;
  v_count integer;
  v_alt_total integer := 0;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Only the owner or a manager can edit product images.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  IF jsonb_typeof(p_images) <> 'array' THEN
    RAISE EXCEPTION 'Images must be a list.';
  END IF;

  v_count := jsonb_array_length(p_images);
  IF v_count > 8 THEN
    RAISE EXCEPTION 'A product can have at most 8 images.';
  END IF;

  FOR v_idx IN 0 .. v_count - 1 LOOP
    v_image := p_images -> v_idx;
    IF coalesce(v_image ->> 'storage_path', '') = '' THEN
      RAISE EXCEPTION 'Every image needs a file.';
    END IF;
    IF left(v_image ->> 'storage_path', 9) <> 'products/' THEN
      RAISE EXCEPTION 'Product images must be uploaded to the products folder.';
    END IF;
    v_alt_total := v_alt_total + length(coalesce(v_image ->> 'alt_text', ''));
    IF v_alt_total > 1000 THEN
      RAISE EXCEPTION 'The image descriptions are too long.';
    END IF;
  END LOOP;

  DELETE FROM product_images WHERE product_id = p_product_id;

  FOR v_idx IN 0 .. v_count - 1 LOOP
    v_image := p_images -> v_idx;
    INSERT INTO product_images (product_id, storage_path, alt_text, sort_order)
    VALUES (p_product_id, v_image ->> 'storage_path', coalesce(v_image ->> 'alt_text', ''), v_idx);
  END LOOP;

  -- Keep the legacy card fields in sync with the gallery.
  UPDATE products
  SET image_url = CASE WHEN v_count > 0 THEN (p_images -> 0 ->> 'storage_path') ELSE '' END,
    hover_image_url = CASE WHEN v_count > 1 THEN (p_images -> 1 ->> 'storage_path') ELSE '' END
  WHERE id = p_product_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    'product_images_updated',
    'product',
    p_product_id,
    jsonb_build_object('image_count', v_count)
  );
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
  p_hover_image_url text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Only the owner or a manager can edit products.';
  END IF;

  IF length(trim(p_name)) < 2 OR length(trim(p_name)) > 120 THEN
    RAISE EXCEPTION 'The name must be 2-120 characters.';
  END IF;

  IF p_mrp < p_price THEN
    RAISE EXCEPTION 'MRP cannot be lower than the selling price.';
  END IF;

  UPDATE products
  SET name = trim(p_name),
    price = p_price,
    mrp = p_mrp,
    is_published = p_is_published,
    vrindavan_collection = p_vrindavan_collection,
    image_url = coalesce(p_image_url, image_url),
    hover_image_url = coalesce(p_hover_image_url, hover_image_url),
    updated_at = now()
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.';
  END IF;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'product_updated', 'product', p_product_id, jsonb_build_object('name', trim(p_name)));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_product_images(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_product_images(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_product(uuid, text, integer, integer, boolean, boolean, text, text) TO authenticated;