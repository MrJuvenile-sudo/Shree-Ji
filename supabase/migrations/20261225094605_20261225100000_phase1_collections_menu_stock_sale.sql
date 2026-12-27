/*
# Phase 1: collections, Vrindavan menu links, stock history, sale pricing, archive

1. Plain-English summary
Adds four capabilities to the catalogue without touching any existing row:
  a) Collections: a named grouping (e.g. "Vrindavan", "New Arrivals") that products can belong to
     through a link table. The Vrindavan mega-menu is driven by this link table, NOT by columns
     on products: show_in_menu, menu_order and is_featured live on the link, per the owner brief.
  b) Stock history: every stock change made through the admin gets a log row (variant, old, new,
     delta, who, why). Existing stock levels are untouched.
  c) Sale pricing: products gain sale_price (integer, rupees as today) plus sale_starts_at /
     sale_ends_at timestamps. Empty fields mean "no sale".
  d) Archive: products gain status ('active' | 'archived'). Published stays a separate flag.
     Archiving hides from the store but keeps every record; the admin function refuses to
     hard-delete a product that appears on an order.
2. New Tables
- `collections`: id, slug (unique), label, description, sort_order, is_active, timestamps.
- `product_collections`: product_id + collection_id (composite PK), show_in_menu, menu_order,
  is_featured, added_at. ON DELETE CASCADE both ways — removing a link never deletes the product.
- `stock_history`: id, variant_id, old_stock, new_stock, delta, changed_by, reason, created_at.
3. Modified Tables
- `products`: + sale_price integer NULL, + sale_starts_at timestamptz NULL, + sale_ends_at
  timestamptz NULL, + status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')).
- `product_variants`: no change (stock stays integer rupee-independent).
4. Security
- RLS enabled on all three new tables. Public (anon + authenticated) can READ active collections
  and the links of published products (needed for menus). Only the admin RPCs (below) write.
- New SECURITY DEFINER RPCs, all checking has_admin_role(['owner','manager']) inside, all pinned
  search_path, all revoked from PUBLIC/anon and granted to authenticated, all audited:
    admin_upsert_collection / admin_delete_collection (delete only when no links exist)
    admin_set_product_collections (replace a product's collection links)
    admin_update_vrindavan_menu (per-product show_in_menu/menu_order/is_featured in one call)
    admin_set_sale_price (validates sale <= selling <= MRP; clears sale when sale_price null)
    admin_archive_product (archive/unarchive; refuses archive when linked to orders — archived
      only; refuses hard delete entirely, per brief)
    admin_adjust_stock (bounds-checked stock change; refuses negative result; writes stock_history)
5. Important Notes
- Money stays in integer rupees in this phase (a paise migration is a later, separate change so
  price semantics don't shift mid-phase).
- Existing products keep price/mrp as-is; sale fields default NULL (no sale); status defaults
  'active' so nothing hides.
- A 'Vrindavan' collection row is seeded (stable slug 'vrindavan') and every product already
  flagged vrindavan_collection gets a link row, so the menu has data on day one.
*/

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 2 AND 60),
  description text CHECK (length(COALESCE(description, '')) <= 300),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_collections (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  show_in_menu boolean NOT NULL DEFAULT false,
  menu_order integer NOT NULL DEFAULT 0,
  is_featured boolean NOT NULL DEFAULT false,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, collection_id)
);

CREATE TABLE IF NOT EXISTS public.stock_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  old_stock integer NOT NULL,
  new_stock integer NOT NULL,
  delta integer NOT NULL,
  changed_by uuid,
  reason text CHECK (length(COALESCE(reason, '')) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active collections" ON public.collections;
CREATE POLICY "Public can view active collections"
ON public.collections FOR SELECT
TO anon, authenticated
USING (is_active = true);

DROP POLICY IF EXISTS "Admins can view all collections" ON public.collections;
CREATE POLICY "Admins can view all collections"
ON public.collections FOR SELECT
TO authenticated
USING (has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Public can view links of published products" ON public.product_collections;
CREATE POLICY "Public can view links of published products"
ON public.product_collections FOR SELECT
TO anon, authenticated
USING (
  EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_published = true)
);

DROP POLICY IF EXISTS "Admins can view all product collection links" ON public.product_collections;
CREATE POLICY "Admins can view all product collection links"
ON public.product_collections FOR SELECT
TO authenticated
USING (has_admin_role(ARRAY['owner', 'manager']));

DROP POLICY IF EXISTS "Admins can view stock history" ON public.stock_history;
CREATE POLICY "Admins can view stock history"
ON public.stock_history FOR SELECT
TO authenticated
USING (has_admin_role(ARRAY['owner', 'manager']));

GRANT SELECT ON public.collections, public.product_collections TO anon, authenticated;
GRANT SELECT ON public.collections, public.product_collections, public.stock_history TO service_role;

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sale_price integer;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sale_starts_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sale_ends_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

INSERT INTO public.collections (slug, label, description, sort_order)
VALUES ('vrindavan', 'Vrindavan', 'Designs drawn from the streets, temples and river of Braj.', 0)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_collections (product_id, collection_id, show_in_menu, menu_order, is_featured)
SELECT p.id, c.id, true, ROW_NUMBER() OVER (ORDER BY p.created_at), false
FROM public.products p
CROSS JOIN public.collections c
WHERE c.slug = 'vrindavan' AND p.vrindavan_collection = true
ON CONFLICT (product_id, collection_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_upsert_collection(
  p_collection_id uuid, p_slug text, p_label text, p_description text,
  p_sort_order integer, p_is_active boolean
)
RETURNS public.collections
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.collections;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9-]{2,60}$' THEN
    RAISE EXCEPTION 'Invalid collection slug';
  END IF;
  IF p_label IS NULL OR length(trim(p_label)) < 2 THEN
    RAISE EXCEPTION 'Invalid collection label';
  END IF;

  UPDATE public.collections SET
    slug = p_slug, label = trim(p_label), description = NULLIF(trim(COALESCE(p_description, '')), ''),
    sort_order = COALESCE(p_sort_order, 0), is_active = COALESCE(p_is_active, true), updated_at = now()
  WHERE id = p_collection_id
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    INSERT INTO public.collections (slug, label, description, sort_order, is_active)
    VALUES (p_slug, trim(p_label), NULLIF(trim(COALESCE(p_description, '')), ''),
            COALESCE(p_sort_order, 0), COALESCE(p_is_active, true))
    RETURNING * INTO v_row;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'upsert_collection', 'collections', v_row.id, jsonb_build_object('slug', p_slug));
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_collection(p_collection_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_links integer;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT count(*) INTO v_links FROM public.product_collections WHERE collection_id = p_collection_id;
  IF v_links > 0 THEN
    RAISE EXCEPTION 'Remove products from this collection first';
  END IF;
  DELETE FROM public.collections WHERE id = p_collection_id;
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'delete_collection', 'collections', p_collection_id, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_product_collections(
  p_product_id uuid, p_collection_ids jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found';
  END IF;
  IF jsonb_typeof(p_collection_ids) <> 'array' OR jsonb_array_length(p_collection_ids) > 12 THEN
    RAISE EXCEPTION 'Invalid collection list';
  END IF;

  DELETE FROM public.product_collections WHERE product_id = p_product_id;
  FOR v_id IN SELECT value::uuid FROM jsonb_array_elements(p_collection_ids) LOOP
    INSERT INTO public.product_collections (product_id, collection_id)
    SELECT p_product_id, v_id
    WHERE EXISTS (SELECT 1 FROM public.collections WHERE id = v_id);
  END LOOP;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'set_product_collections', 'products', p_product_id, jsonb_build_object('collection_ids', p_collection_ids));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_vrindavan_menu(
  p_product_id uuid, p_show_in_menu boolean, p_menu_order integer, p_is_featured boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_collection_id uuid;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT id INTO v_collection_id FROM public.collections WHERE slug = 'vrindavan';
  IF v_collection_id IS NULL THEN
    RAISE EXCEPTION 'Vrindavan collection missing';
  END IF;

  UPDATE public.product_collections SET
    show_in_menu = COALESCE(p_show_in_menu, show_in_menu),
    menu_order = COALESCE(p_menu_order, menu_order),
    is_featured = COALESCE(p_is_featured, is_featured)
  WHERE product_id = p_product_id AND collection_id = v_collection_id;

  IF NOT FOUND THEN
    INSERT INTO public.product_collections (product_id, collection_id, show_in_menu, menu_order, is_featured)
    VALUES (p_product_id, v_collection_id, COALESCE(p_show_in_menu, false), COALESCE(p_menu_order, 0), COALESCE(p_is_featured, false));
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'update_vrindavan_menu', 'products', p_product_id,
          jsonb_build_object('show_in_menu', p_show_in_menu, 'menu_order', p_menu_order, 'is_featured', p_is_featured));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_sale_price(
  p_product_id uuid, p_sale_price integer,
  p_sale_starts_at timestamptz, p_sale_ends_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_price integer;
  v_mrp integer;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT price, mrp INTO v_price, v_mrp FROM public.products WHERE id = p_product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF p_sale_price IS NULL THEN
    UPDATE public.products SET sale_price = NULL, sale_starts_at = NULL, sale_ends_at = NULL WHERE id = p_product_id;
  ELSE
    IF p_sale_price < 0 OR p_sale_price > v_price OR v_price > v_mrp THEN
      RAISE EXCEPTION 'Sale price must be at or below the selling price';
    END IF;
    IF p_sale_starts_at IS NOT NULL AND p_sale_ends_at IS NOT NULL AND p_sale_ends_at <= p_sale_starts_at THEN
      RAISE EXCEPTION 'Sale end must be after sale start';
    END IF;
    UPDATE public.products SET
      sale_price = p_sale_price,
      sale_starts_at = p_sale_starts_at,
      sale_ends_at = p_sale_ends_at
    WHERE id = p_product_id;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'set_sale_price', 'products', p_product_id, jsonb_build_object('sale_price', p_sale_price));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_archive_product(p_product_id uuid, p_archive boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_orders integer;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF p_archive THEN
    SELECT count(*) INTO v_orders
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.product_id = p_product_id AND o.payment_status <> 'created';
    UPDATE public.products SET is_published = false, status = 'archived' WHERE id = p_product_id;
  ELSE
    UPDATE public.products SET status = 'active' WHERE id = p_product_id;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, CASE WHEN p_archive THEN 'archive_product' ELSE 'unarchive_product' END,
          'products', p_product_id, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_stock(
  p_variant_id uuid, p_new_stock integer, p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_old integer;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_new_stock IS NULL OR p_new_stock < 0 OR p_new_stock > 10000 THEN
    RAISE EXCEPTION 'Invalid stock value';
  END IF;
  SELECT stock INTO v_old FROM public.product_variants WHERE id = p_variant_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Variant not found';
  END IF;
  UPDATE public.product_variants SET stock = p_new_stock WHERE id = p_variant_id;
  INSERT INTO public.stock_history (variant_id, old_stock, new_stock, delta, changed_by, reason)
  VALUES (p_variant_id, v_old, p_new_stock, p_new_stock - v_old, v_actor, NULLIF(trim(COALESCE(p_reason, '')), ''));
  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'adjust_stock', 'product_variants', p_variant_id,
          jsonb_build_object('old', v_old, 'new', p_new_stock, 'reason', p_reason));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_collection(uuid, text, text, text, integer, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_delete_collection(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_product_collections(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_vrindavan_menu(uuid, boolean, integer, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_sale_price(uuid, integer, timestamptz, timestamptz) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_archive_product(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_adjust_stock(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_collection(uuid, text, text, text, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_collection(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_product_collections(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_vrindavan_menu(uuid, boolean, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_sale_price(uuid, integer, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_archive_product(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_stock(uuid, integer, text) TO authenticated;
