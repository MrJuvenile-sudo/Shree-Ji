/*
# Add "Divine names" admin-managed content

1. What this does (plain English)
- Lets the shop owner manage a list of devotional god names (e.g. "श्री राधे",
  "श्री कृष्ण") from the admin dashboard. The storefront shows the published
  names as a devotional strip. Nothing shows until the owner adds names.

2. Modified tables
- `devotional_content`: the `slot` CHECK constraint now also accepts
  'divine_names' (previously only hero_verse / story_verse / vrindavan_verse).
  Existing rows are untouched. Each name is one row: `sanskrit_text` holds the
  name, `translation` holds an optional meaning, `source_text` holds an
  optional tradition/origin note. Many rows may be published at once
  (unlike verses, which are one per slot).

3. New functions (SECURITY DEFINER, pinned search_path)
- `admin_upsert_divine_name(p_id, p_name, p_meaning, p_source_text, p_is_published, p_sort_order)`
  creates/updates one divine-name row; only owner/manager roles; writes an
  admin_audit_logs entry. Unlike the verse upsert it does NOT unpublish
  sibling rows, so a list of many names can be live together.
- `admin_delete_divine_name(p_id)` removes one divine-name row (owner/manager
  only, audit-logged). Safe because divine-name rows have no references.

4. Security
- No new tables, no RLS changes: divine-name rows are covered by the existing
  `devotional_content` RLS policies (public reads published rows).
- EXECUTE on both new functions revoked from PUBLIC and anon, granted to
  `authenticated` (dashboard users with owner/manager role — re-checked
  inside the function body via has_admin_role).

5. Notes
- Fully additive and idempotent: re-running replaces the function definitions
  and re-adds the widened constraint only if missing.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.devotional_content'::regclass
      AND conname = 'devotional_content_slot_check'
      AND pg_get_constraintdef(oid) LIKE '%divine_names%'
  ) THEN
    ALTER TABLE public.devotional_content
      DROP CONSTRAINT devotional_content_slot_check;
    ALTER TABLE public.devotional_content
      ADD CONSTRAINT devotional_content_slot_check
      CHECK (slot = ANY (ARRAY['hero_verse'::text, 'story_verse'::text, 'vrindavan_verse'::text, 'divine_names'::text]));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_upsert_divine_name(
  p_id uuid,
  p_name text,
  p_meaning text,
  p_source_text text,
  p_is_published boolean,
  p_sort_order integer
)
RETURNS public.devotional_content
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_row public.devotional_content;
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF length(trim(p_name)) = 0 OR length(p_name) > 120
     OR length(COALESCE(p_meaning, '')) > 300
     OR length(COALESCE(p_source_text, '')) > 200 THEN
    RAISE EXCEPTION 'Invalid divine name data';
  END IF;

  UPDATE public.devotional_content SET
    sanskrit_text = trim(p_name),
    translation = NULLIF(trim(COALESCE(p_meaning, '')), ''),
    source_text = trim(COALESCE(p_source_text, '')),
    is_published = p_is_published,
    sort_order = COALESCE(p_sort_order, 0),
    updated_at = now()
  WHERE id = p_id AND slot = 'divine_names'
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    INSERT INTO public.devotional_content
      (slot, sanskrit_text, translation, source_text, transliteration, is_published, sort_order)
    VALUES
      ('divine_names', trim(p_name), NULLIF(trim(COALESCE(p_meaning, '')), ''),
       NULLIF(trim(COALESCE(p_source_text, '')), ''), NULL, p_is_published, COALESCE(p_sort_order, 0))
    RETURNING * INTO v_row;
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'upsert_divine_name', 'devotional_content', v_row.id,
    jsonb_build_object('name', trim(p_name), 'is_published', p_is_published));

  RETURN v_row;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_delete_divine_name(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  DELETE FROM public.devotional_content
  WHERE id = p_id AND slot = 'divine_names';

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'delete_divine_name', 'devotional_content', p_id, jsonb_build_object());
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_divine_name(uuid, text, text, text, boolean, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_delete_divine_name(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_divine_name(uuid, text, text, text, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_divine_name(uuid) TO authenticated;
