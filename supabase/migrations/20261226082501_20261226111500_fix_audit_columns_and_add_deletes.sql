/*
# Fix audit-log columns in admin functions; add product & order deletion

1. Plain-English summary
- Two functions added earlier today (`admin_create_product`, `admin_upsert_info_page`) wrote their audit records to columns that do not exist (`actor_id`, `details`), and one tried to store a text page-slug in a uuid column. Both failed at runtime whenever used. They are recreated with the correct audit columns (`actor_user_id`, `metadata`), fixing product creation and page saving.
- New `admin_delete_product(p_product_id)`: owner or manager may permanently delete a product ONLY when it has no orders. If any order references it, the function refuses with a clear message — those products are archived instead (existing rule). Deleting removes the product, its size/stock variants and their stock-history entries in one atomic step. Everything is audit-logged.
- New `admin_delete_order(p_order_id)`: owner only. Permanently removes an order together with its items, payment record and tracking events (intended for test orders and spam). Restores nothing to stock (documented: deleted orders are records, not returns). Audit-logged.

2. Modified Tables
- None. No table or column is added or changed.

3. Functions replaced/created (all SECURITY DEFINER, search_path pinned, caller role checked, audit rows written)
- `admin_create_product` (same signature as before) — audit insert fixed.
- `admin_upsert_info_page` (same signature) — audit insert fixed (slug goes in metadata; entity_id is NULL because that column only holds uuids).
- `admin_delete_product(uuid)` returns void.
- `admin_delete_order(uuid)` returns void.

4. Security
- admin_delete_product: REVOKE from PUBLIC/anon, GRANT EXECUTE to authenticated (role checked inside: owner or manager).
- admin_delete_order: REVOKE from PUBLIC/anon, GRANT EXECUTE to authenticated (role checked inside: owner only).
- No new grants on tables: the functions run with definer rights.

5. Important notes
- Fully additive and idempotent (CREATE OR REPLACE). Re-running is safe.
- Deletion of orders is permanent and cannot be undone; the UI asks for confirmation first.
- Products with ANY order history are never deleted (the function raises an exception); use the existing Archive control for those.
- has_admin_role takes text[] (no custom admin_role type exists) — role arrays are passed as plain text arrays.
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
  p_sizes jsonb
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

  INSERT INTO products (slug, name, category_id, price, mrp, colour, theme_line, description, image_url, hover_image_url, is_published, vrindavan_collection)
  VALUES (
    v_slug,
    btrim(p_name),
    p_category_id,
    p_price,
    p_mrp,
    coalesce(btrim(p_colour), ''),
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

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'create_product', 'product', v_product_id,
    jsonb_build_object('name', btrim(p_name), 'slug', v_slug, 'sizes', v_variant_count));

  RETURN v_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_info_page(
  p_slug text,
  p_title text,
  p_intro text,
  p_body text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_slug NOT IN ('size-guide', 'fabric-care', 'faqs', 'shipping', 'returns', 'privacy', 'terms', 'grievance') THEN
    RAISE EXCEPTION 'Unknown page';
  END IF;

  INSERT INTO info_pages (slug, title, intro, body, updated_by)
  VALUES (
    p_slug,
    NULLIF(btrim(coalesce(p_title, '')), ''),
    NULLIF(btrim(coalesce(p_intro, '')), ''),
    NULLIF(btrim(coalesce(p_body, '')), ''),
    v_caller
  )
  ON CONFLICT (slug) DO UPDATE
  SET title = EXCLUDED.title,
      intro = EXCLUDED.intro,
      body = EXCLUDED.body,
      updated_by = v_caller,
      updated_at = now();

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'upsert_info_page', 'info_page', NULL, jsonb_build_object('slug', p_slug));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_product(p_product_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_name text;
  v_order_count integer;
BEGIN
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT name INTO v_name FROM products WHERE id = p_product_id;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  SELECT count(*) INTO v_order_count
  FROM order_items
  WHERE product_id = p_product_id;

  IF v_order_count > 0 THEN
    RAISE EXCEPTION 'This product has orders, so it cannot be deleted. Archive it instead — its order history stays safe.';
  END IF;

  DELETE FROM stock_history WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = p_product_id);
  DELETE FROM products WHERE id = p_product_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'delete_product', 'product', p_product_id, jsonb_build_object('name', v_name));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_number text;
BEGIN
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner']) THEN
    RAISE EXCEPTION 'Only the owner can delete orders';
  END IF;

  SELECT order_number INTO v_number FROM orders WHERE id = p_order_id;
  IF v_number IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  DELETE FROM payments WHERE order_id = p_order_id;
  DELETE FROM order_items WHERE order_id = p_order_id;
  DELETE FROM shipment_events WHERE order_id = p_order_id;
  DELETE FROM orders WHERE id = p_order_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'delete_order', 'order', p_order_id, jsonb_build_object('order_number', v_number));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_upsert_info_page(text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_delete_product(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_delete_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_info_page(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_product(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_order(uuid) TO authenticated;
