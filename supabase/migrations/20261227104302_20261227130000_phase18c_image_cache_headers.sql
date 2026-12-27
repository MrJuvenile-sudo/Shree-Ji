/*
# Long cache for uploaded images

## 1. Why
Browsers were re-downloading every product / site image on each visit because
Supabase Storage's default cache lifetime is short (1 hour). This made the
storefront feel slow for repeat visitors.

## 2. What changes
- Sets the `cacheControl` metadata of every existing object in the
  `site-media`, `design-requests` and `custom-artwork` buckets to
  `31536000` (1 year) seconds.
- Creates an event trigger so EVERY future upload to these buckets
  automatically gets the same long cache lifetime, with no app code change.

## 3. Why this is safe
- Images are never edited in place — every upload gets a unique name
  (`Date.now()` suffix), so a long cache can never show stale content.
- Existing object data, permissions and paths are untouched; only the
  `cacheControl` metadata field inside `storage.objects.metadata` (jsonb)
  is updated (reversible by re-running with the old value `3600`).

## 4. Security
- No RLS, grants, policies or table structures are touched.
- The trigger function is SECURITY DEFINER but callable by nobody — EXECUTE
  was revoked from PUBLIC/anon/authenticated; only the event trigger machinery
  (run as the migration owner, postgres) invokes it.

## 5. Why an event trigger
Supabase's storage API does not expose cacheControl on the JS client's
`.upload()` call in all versions. A database-level hook guarantees the
setting regardless of which client uploads the file.
*/

UPDATE storage.objects
SET metadata = jsonb_set(metadata, '{cacheControl}', '"31536000"'::jsonb, true)
WHERE bucket_id IN ('site-media', 'design-requests', 'custom-artwork')
  AND COALESCE(metadata->>'cacheControl', '') <> '31536000';

CREATE OR REPLACE FUNCTION public.fn_storage_cache_control_after_upload()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.bucket_id IN ('site-media', 'design-requests', 'custom-artwork') THEN
    NEW.metadata = jsonb_set(COALESCE(NEW.metadata, '{}'::jsonb), '{cacheControl}', '"31536000"'::jsonb, true);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_storage_cache_control_after_upload() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.fn_storage_cache_control_after_upload() OWNER TO postgres;

DROP TRIGGER IF EXISTS trg_storage_cache_control ON storage.objects;

CREATE TRIGGER trg_storage_cache_control
BEFORE INSERT ON storage.objects
FOR EACH ROW
EXECUTE FUNCTION public.fn_storage_cache_control_after_upload();