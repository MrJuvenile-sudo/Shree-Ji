/*
# Admin product creation + admin-editable info pages

1. Plain-English summary
- Shop owners previously could not CREATE a product from the dashboard (only edit/archive existing ones). This migration adds a safe database function `admin_create_product` so a signed-in owner/manager can add a new product together with its size variants in one step.
- The eight informational pages (Size Guide, Fabric & Wash Care, FAQs, Shipping, Returns, Privacy, Terms, Grievance) were hardcoded in the app. They now live in a new `info_pages` table so the owner can write their real text from the dashboard. The site falls back to the built-in wording when a page has no saved text yet (nothing goes blank).

2. New Tables
- `info_pages`
  - `slug` (text, primary key) — stable identifier, e.g. 'shipping'
  - `title` (text, nullable) — page title override
  - `intro` (text, nullable) — line under the title
  - `body` (text, nullable) — the page's main text (plain text, blank line = new paragraph)
  - `updated_by` (uuid, nullable) — the admin who last saved
  - `created_at`, `updated_at` (timestamps)
  - CHECK: title/intro/body each at most 10,000 characters when set.

3. Modified Tables
- None. No existing table is altered.

4. New Functions (all SECURITY DEFINER, search_path pinned, write to admin_audit_logs, caller must have owner or manager role)
- `admin_create_product(p_name, p_category_id, p_price, p_mrp, p_colour, p_theme_line, p_description, p_vrindavan, p_sizes)` → returns the new product's id. Server-side validation: name 2–120 chars, price ≥ 0, mrp ≥ price, category must exist, sizes must be a non-empty array from S/M/L/XL with stock 0–10000. Generates the URL slug from the name (uniquified with a numeric suffix if taken). Creates one variant row per requested size. Leaves the product unpublished (is_published = false) so the owner can review and publish after adding imagery.
- `admin_upsert_info_page(p_slug, p_title, p_intro, p_body)` → inserts or updates one page (slug whitelisted to the eight known paths). Empty strings are stored as NULL so the site falls back to defaults.

5. Security
- RLS enabled on `info_pages`.
- Public read policy (anon + authenticated): anyone may SELECT — these are public pages. Only owner/manager may write, and only through the function above (no direct table write grants for anyone, matching homepage_content).
- Grants: SELECT on info_pages to anon + authenticated; service_role gets SELECT for completeness. admin_audit_logs keeps its existing admin-only grants (the function runs as definer).
- admin_create_product / admin_upsert_info_page: REVOKE from PUBLIC and anon, GRANT EXECUTE to authenticated. Existing tables (products, product_variants) already have the grants the function needs via definer rights; nothing new granted on them.

6. Important notes
- Fully additive and idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE). Re-running is safe.
- Products are never deleted here — creation only. Archiving behaviour is unchanged.
*/

CREATE TABLE IF NOT EXISTS public.info_pages (
  slug text PRIMARY KEY,
  title text,
  intro text,
  body text,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT info_pages_title_len CHECK (char_length(title) <= 10000),
  CONSTRAINT info_pages_intro_len CHECK (char_length(intro) <= 10000),
  CONSTRAINT info_pages_body_len CHECK (char_length(body) <= 10000)
);

ALTER TABLE public.info_pages ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.info_pages TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "info_pages_public_read" ON public.info_pages;
CREATE POLICY "info_pages_public_read"
ON public.info_pages FOR SELECT
TO anon, authenticated
USING (true);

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
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']::admin_role[]) THEN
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
    coalesce(btrim(p_description), NULLIF(btrim(p_description), '')::text),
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

  INSERT INTO admin_audit_logs (actor_id, action, entity_type, entity_id, details)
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
  IF v_caller IS NULL OR NOT has_admin_role(ARRAY['owner', 'manager']::admin_role[]) THEN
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

  INSERT INTO admin_audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (v_caller, 'upsert_info_page', 'info_page', p_slug, NULL);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_upsert_info_page(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_product(text, uuid, integer, integer, text, text, text, boolean, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_info_page(text, text, text, text) TO authenticated;
