/*
# Remove demo products

1. Purpose
   The catalogue now runs entirely on the 20 real published products.
   The 40 placeholder rows still flagged as demo (all unpublished) are
   dead weight in the admin panel and are removed permanently.

2. Safety check (enforced again at delete time)
   - Deletes only rows with `is_demo = true`.
   - Before deleting, re-checks that no order_items reference any demo
     product. If any exist, the whole migration aborts and nothing is
     deleted (they would be archived instead, never deleted).
   - Stock history for demo variants is removed with them, since those
     rows are only meaningful for real products.

3. Tables modified
   - `stock_history`: rows whose variant belongs to a demo product are
     deleted first (child rows).
   - `products`: demo rows deleted.

4. Audit
   - One audit row is inserted into `admin_audit_logs` recording the
     number of demo products removed. The actor is the store owner
     account (looked up by role, so it stays valid on a rebuilt
     database).

5. Idempotency
   - Re-running is safe: the second run finds no demo rows and deletes
     nothing.
*/

DO $$
DECLARE
  v_removed integer;
  v_blocked integer;
  v_actor uuid;
BEGIN
  SELECT id INTO v_actor FROM profiles WHERE role = 'owner' ORDER BY created_at LIMIT 1;

  SELECT count(*) INTO v_blocked
  FROM order_items
  WHERE product_id IN (SELECT id FROM products WHERE is_demo = true);

  IF v_blocked > 0 THEN
    RAISE EXCEPTION 'Demo products have orders; archive instead of deleting';
  END IF;

  DELETE FROM stock_history
  WHERE variant_id IN (
    SELECT pv.id FROM product_variants pv
    JOIN products p ON p.id = pv.product_id
    WHERE p.is_demo = true
  );

  WITH deleted AS (
    DELETE FROM products
    WHERE is_demo = true
    RETURNING id
  )
  SELECT count(*) INTO v_removed FROM deleted;

  IF v_actor IS NOT NULL THEN
    INSERT INTO admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    VALUES (
      v_actor,
      'demo_products_removed',
      'products',
      NULL,
      jsonb_build_object('removed_count', v_removed)
    );
  END IF;
END;
$$;