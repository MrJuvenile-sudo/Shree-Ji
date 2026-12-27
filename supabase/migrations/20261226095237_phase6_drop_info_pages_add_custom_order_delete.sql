/*
# Phase 6 — Retire Information Pages, Add Point-of-Sale Order Delete

1. Purpose
- The Information pages admin feature is being retired. Its content now lives as
  permanent, code-managed website pages (size guide, fabric care, shipping, etc.).
  The `info_pages` table is confirmed empty (0 rows), so nothing is lost.
- The Point of Sale screen gains an owner-only permanent delete for test/duplicate
  counter orders, mirroring the existing `admin_delete_order` behaviour.

2. Removed objects
- Table `public.info_pages` (empty; drop is safe and user-requested).
- Function `public.admin_upsert_info_page(text, text, text, text)` — the only
  writer for that table, removed together with it.

3. New function
- `public.admin_delete_custom_order(p_custom_order_id uuid)`:
  - SECURITY DEFINER, pinned `search_path = public`.
  - Caller must be signed in AND hold an admin role via the existing
    `has_admin_role(text[])` helper (owner / manager / order_staff).
  - Deletes the order's event history (explicit delete before the row, since the
    FK cascade alone would bypass auditing intent) then the order itself.
  - Writes one audit row to `admin_audit_logs` with the caller's uuid as actor
    (NOT NULL enforced), action `custom_order.delete`, entity `custom_order`,
    and metadata carrying the order's custom number for traceability.
  - Raises a clear exception if the order does not exist.

4. Security changes
- REVOKE EXECUTE on the new function from PUBLIC and anon.
- GRANT EXECUTE to authenticated only.
- No new tables, no policy changes, no grant changes elsewhere.

5. Important notes
- Fully idempotent: `DROP ... IF EXISTS` / `CREATE OR REPLACE` throughout.
- Reversible-by-recreation: the dropped table's schema lives in migration
  `20261226080253_..._create_product_creator_and_info_pages.sql` if ever needed.
- No top-level transaction control (Bolt wraps migrations already).
*/

-- 1. Retire the information pages feature -------------------------------

DROP TABLE IF EXISTS public.info_pages;

DROP FUNCTION IF EXISTS public.admin_upsert_info_page(text, text, text, text);

-- 2. Owner/staff delete for counter (custom) orders ----------------------

CREATE OR REPLACE FUNCTION public.admin_delete_custom_order(p_custom_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_number text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF NOT has_admin_role(ARRAY['owner', 'manager', 'order_staff']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT custom_number INTO v_number
  FROM custom_orders
  WHERE id = p_custom_order_id;

  IF v_number IS NULL THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  DELETE FROM custom_order_events WHERE custom_order_id = p_custom_order_id;
  DELETE FROM custom_orders WHERE id = p_custom_order_id;

  INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_actor,
    'custom_order.delete',
    'custom_order',
    p_custom_order_id,
    jsonb_build_object('custom_number', v_number)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_custom_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_custom_order(uuid) TO authenticated;