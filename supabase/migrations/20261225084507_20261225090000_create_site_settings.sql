/*
# Create site settings (admin-managed storefront content)

1. New Tables
- `site_settings`: one row per setting.
  - `key` (text, primary key; allowed keys: 'announcements', 'social_links', 'contact', 'footer_tagline')
  - `value` (jsonb, the setting payload)
  - `updated_by` (uuid, last admin who saved it)
  - `created_at` / `updated_at` (timestamps)
2. Modified Tables
- None.
3. Security
- RLS enabled on `site_settings`.
- Public read policy (anon + authenticated, USING true): visitors must read the announcement bar,
  social links, and contact details; the table holds no sensitive data and writes go only through RPC.
- New SECURITY DEFINER RPC `admin_update_site_settings(p_settings jsonb)`:
  checks the caller has an owner/manager role via `has_admin_role`, validates every field
  (announcement count/length, social URLs, contact lengths), upserts each key, and writes one
  audit entry. Revoked from PUBLIC/anon, granted to authenticated.
4. Important Notes
- Existing tables and data are untouched.
- Announcements payload shape: [{"text": "...", "to": "/path" or null}] (max 6 items).
- Social links payload: {"instagram","facebook","youtube","whatsapp"} (URLs or empty strings).
- Contact payload: {"email","customer_care","grievance_name","grievance_details","business_name_address"}.
- Footer tagline payload: a plain string.
*/

CREATE TABLE IF NOT EXISTS public.site_settings (
  key text PRIMARY KEY CHECK (key IN ('announcements', 'social_links', 'contact', 'footer_tagline')),
  value jsonb NOT NULL,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view site settings" ON public.site_settings;
CREATE POLICY "Public can view site settings"
ON public.site_settings FOR SELECT
TO anon, authenticated
USING (true);

GRANT SELECT ON public.site_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_settings TO service_role;

CREATE OR REPLACE FUNCTION public.admin_update_site_settings(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_announcements jsonb;
  v_item jsonb;
  v_text text;
  v_link text;
  v_social jsonb;
  v_contact jsonb;
  v_tagline text;
  v_social_key text;
  v_allowed_social text[] := ARRAY['instagram', 'facebook', 'youtube', 'whatsapp'];
BEGIN
  IF NOT has_admin_role(ARRAY['owner', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Announcements: array of at most 6 items {text, to}
  v_announcements := p_settings->'announcements';
  IF v_announcements IS NOT NULL THEN
    IF jsonb_typeof(v_announcements) <> 'array' OR jsonb_array_length(v_announcements) > 6 THEN
      RAISE EXCEPTION 'Invalid announcements';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_announcements) LOOP
      v_text := v_item->>'text';
      v_link := v_item->>'to';
      IF v_text IS NULL OR length(trim(v_text)) = 0 OR length(v_text) > 120
        OR (v_link IS NOT NULL AND (length(v_link) = 0 OR length(v_link) > 200 OR left(v_link, 1) <> '/')) THEN
        RAISE EXCEPTION 'Invalid announcement item';
      END IF;
    END LOOP;
  END IF;

  -- Social links: known keys only, http(s) URLs or empty
  v_social := p_settings->'social_links';
  IF v_social IS NOT NULL THEN
    IF jsonb_typeof(v_social) <> 'object' THEN
      RAISE EXCEPTION 'Invalid social links';
    END IF;
    FOR v_social_key IN SELECT jsonb_object_keys(v_social) LOOP
      IF NOT (v_social_key = ANY (v_allowed_social)) THEN
        RAISE EXCEPTION 'Invalid social link key';
      END IF;
      v_text := v_social->>v_social_key;
      IF v_text IS NOT NULL AND length(v_text) > 0
        AND (length(v_text) > 300 OR (left(v_text, 7) <> 'http://' AND left(v_text, 8) <> 'https://')) THEN
        RAISE EXCEPTION 'Invalid social link URL';
      END IF;
    END LOOP;
  END IF;

  -- Contact: known keys only, bounded lengths
  v_contact := p_settings->'contact';
  IF v_contact IS NOT NULL THEN
    IF jsonb_typeof(v_contact) <> 'object' THEN
      RAISE EXCEPTION 'Invalid contact details';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_contact) AS k
      WHERE k NOT IN ('email', 'customer_care', 'grievance_name', 'grievance_details', 'business_name_address')
    ) THEN
      RAISE EXCEPTION 'Invalid contact key';
    END IF;
    FOR v_social_key IN SELECT jsonb_object_keys(v_contact) LOOP
      v_text := v_contact->>v_social_key;
      IF v_text IS NOT NULL AND length(v_text) > 200 THEN
        RAISE EXCEPTION 'Contact detail too long';
      END IF;
    END LOOP;
  END IF;

  -- Footer tagline: plain string
  v_tagline := p_settings->>'footer_tagline';
  IF v_tagline IS NOT NULL AND length(v_tagline) > 300 THEN
    RAISE EXCEPTION 'Tagline too long';
  END IF;

  UPDATE public.site_settings SET
    value = v_announcements, updated_by = v_actor, updated_at = now()
  WHERE key = 'announcements';
  IF NOT FOUND AND v_announcements IS NOT NULL THEN
    INSERT INTO public.site_settings (key, value, updated_by) VALUES ('announcements', v_announcements, v_actor);
  END IF;

  UPDATE public.site_settings SET
    value = v_social, updated_by = v_actor, updated_at = now()
  WHERE key = 'social_links';
  IF NOT FOUND AND v_social IS NOT NULL THEN
    INSERT INTO public.site_settings (key, value, updated_by) VALUES ('social_links', v_social, v_actor);
  END IF;

  UPDATE public.site_settings SET
    value = v_contact, updated_by = v_actor, updated_at = now()
  WHERE key = 'contact';
  IF NOT FOUND AND v_contact IS NOT NULL THEN
    INSERT INTO public.site_settings (key, value, updated_by) VALUES ('contact', v_contact, v_actor);
  END IF;

  UPDATE public.site_settings SET
    value = to_jsonb(v_tagline), updated_by = v_actor, updated_at = now()
  WHERE key = 'footer_tagline';
  IF NOT FOUND AND v_tagline IS NOT NULL THEN
    INSERT INTO public.site_settings (key, value, updated_by) VALUES ('footer_tagline', to_jsonb(v_tagline), v_actor);
  END IF;

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_actor, 'update_site_settings', 'site_settings', NULL,
          jsonb_build_object('keys_updated', (SELECT jsonb_object_keys(p_settings))));
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_update_site_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_site_settings(jsonb) TO authenticated;
