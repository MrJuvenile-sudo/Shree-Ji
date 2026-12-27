/*
# Empty the catalogue, archive the ordered product, section visibility, coupon delete

1. Purpose
   a) Empty the storefront so real products can be entered cleanly.
      The 16 order-free products are deleted outright. The 1 product
      that HAS orders is archived (status='archived',
      is_published=false) — products with orders are never deleted.
   b) New site_settings key 'section_visibility' — a JSON object of
      booleans the owner uses to show/hide whole website sections from
      the admin panel. The key CHECK on site_settings is widened.
   c) New admin_delete_coupon RPC — coupons previously had no delete
      option, only deactivate.

2. Tables modified
   - site_settings: CHECK widened to include 'section_visibility';
     default row seeded (all sections visible) via upsert.
   - products: 16 order-free rows deleted (with their variants,
     stock_history and product_images cascade children); 1 row with
     orders updated to archived+unpublished.
   - coupons: deletable via the new RPC (client grants unchanged).

3. Functions
   - admin_delete_coupon(p_coupon_id uuid) NEW — owner/manager only,
     deletes the coupon, audited. Deleting a coupon does not affect
     past orders (orders snapshot their discount).

4. Audit
   - One audit row for the bulk product removal (actor = first owner).

5. Idempotency
   - Re-running finds nothing more to delete/archive; the CHECK drop
     is conditional; the visibility seed uses ON CONFLICT DO NOTHING;
     CREATE OR REPLACE for the function.
*/

ALTER TABLE public.site_settings DROP CONSTRAINT IF EXISTS site_settings_key_check;

ALTER TABLE public.site_settings ADD CONSTRAINT site_settings_key_check
  CHECK (key IN ('announcements', 'social_links', 'contact', 'footer_tagline', 'section_visibility'));

CREATE OR REPLACE FUNCTION public.admin_delete_coupon(p_coupon_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Only the owner or a manager can delete coupons.';
  END IF;

  SELECT code INTO v_code FROM coupons WHERE id = p_coupon_id;
  IF v_code IS NULL THEN
    RAISE EXCEPTION 'Coupon not found.';
  END IF;

  DELETE FROM coupons WHERE id = p_coupon_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'coupon_deleted', 'coupon', p_coupon_id, jsonb_build_object('code', v_code));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_coupon(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_delete_coupon(uuid) TO authenticated;

DO $$
DECLARE
  v_actor uuid;
  v_removed integer;
  v_archived integer;
BEGIN
  SELECT id INTO v_actor FROM profiles WHERE role = 'owner' ORDER BY created_at LIMIT 1;

  WITH deleted AS (
    DELETE FROM products
    WHERE NOT EXISTS (
      SELECT 1 FROM order_items oi WHERE oi.product_id = products.id
    )
    RETURNING id
  )
  SELECT count(*) INTO v_removed FROM deleted;

  UPDATE products
  SET status = 'archived', is_published = false, updated_at = now()
  WHERE EXISTS (
    SELECT 1 FROM order_items oi WHERE oi.product_id = products.id
  )
    AND (status <> 'archived' OR is_published);

  GET DIAGNOSTICS v_archived = ROW_COUNT;

  IF v_actor IS NOT NULL THEN
    INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    VALUES (v_actor, 'catalogue_cleared', 'products', NULL,
      jsonb_build_object('deleted', v_removed, 'archived', v_archived));
  END IF;

  INSERT INTO site_settings (key, value)
  VALUES ('section_visibility', jsonb_build_object(
    'announcements', true,
    'hero', true,
    'collections_section', true,
    'story_section', true,
    'divine_names', true,
    'trending_vrindavan', true,
    'edit_section', true,
    'style_cards', true,
    'customize_section', true,
    'why_section', true,
    'newsletter', true,
    'footer_social', true
  ))
  ON CONFLICT (key) DO NOTHING;
END;
$$;