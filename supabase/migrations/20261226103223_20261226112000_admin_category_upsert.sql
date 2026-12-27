/*
# Admin category creation and editing

1. Plain-English summary
- Adds one audited server-side action for owners and managers to create or edit product categories.
- This completes the catalogue flow: an admin can create a category first, then create products inside it.

2. New functions
- `admin_upsert_category(p_category_id, p_slug, p_label, p_theme_line, p_cta_label, p_sort_order)` returns the saved `categories` row.
- Passing NULL for `p_category_id` creates a category. Passing an existing id updates that category.

3. Validation
- Slugs must use lowercase letters, numbers, and single dashes, and be 2–60 characters.
- Labels must be 2–60 characters.
- Theme lines and CTA labels are length-limited.
- Sort order cannot be negative.

4. Security
- The function is SECURITY DEFINER with a pinned public search path.
- Only authenticated owners and managers may execute it; direct anonymous execution is revoked.
- Every create or update writes an entry to `admin_audit_logs`.
- No table permissions or public storefront read permissions are widened.

5. Important notes
- This migration does not delete categories or products. Existing category references remain safe.
- It is idempotent and may be safely applied again with this same filename.
*/

CREATE OR REPLACE FUNCTION public.admin_upsert_category(
  p_category_id uuid,
  p_slug text,
  p_label text,
  p_theme_line text,
  p_cta_label text,
  p_sort_order integer
)
RETURNS public.categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_category public.categories;
  v_slug text := lower(trim(coalesce(p_slug, '')));
  v_label text := trim(coalesce(p_label, ''));
  v_theme_line text := trim(coalesce(p_theme_line, ''));
  v_cta_label text := trim(coalesce(p_cta_label, ''));
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(v_slug) < 2 OR length(v_slug) > 60 THEN
    RAISE EXCEPTION 'Use a lowercase URL slug with letters, numbers and dashes';
  END IF;
  IF length(v_label) < 2 OR length(v_label) > 60 THEN
    RAISE EXCEPTION 'Category name must be 2-60 characters';
  END IF;
  IF length(v_theme_line) > 200 OR length(v_cta_label) > 60 THEN
    RAISE EXCEPTION 'Category text is too long';
  END IF;
  IF p_sort_order IS NULL OR p_sort_order < 0 THEN
    RAISE EXCEPTION 'Sort order cannot be negative';
  END IF;

  IF p_category_id IS NULL THEN
    INSERT INTO public.categories (slug, label, theme_line, cta_label, sort_order)
    VALUES (v_slug, v_label, v_theme_line, COALESCE(NULLIF(v_cta_label, ''), 'View all'), p_sort_order)
    RETURNING * INTO v_category;
  ELSE
    UPDATE public.categories
    SET slug = v_slug,
        label = v_label,
        theme_line = v_theme_line,
        cta_label = COALESCE(NULLIF(v_cta_label, ''), 'View all'),
        sort_order = p_sort_order
    WHERE id = p_category_id
    RETURNING * INTO v_category;

    IF v_category.id IS NULL THEN
      RAISE EXCEPTION 'Category not found';
    END IF;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (
    auth.uid(),
    CASE WHEN p_category_id IS NULL THEN 'create' ELSE 'update' END,
    'category',
    v_category.id,
    jsonb_build_object('slug', v_category.slug, 'label', v_category.label)
  );

  RETURN v_category;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_category(uuid, text, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_category(uuid, text, text, text, text, integer) TO authenticated;
