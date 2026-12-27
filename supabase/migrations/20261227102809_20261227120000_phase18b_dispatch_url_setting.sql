-- ============================================================================
-- PHASE 18b — allow admins to save the dispatch_url for the cron sender
-- ============================================================================
-- The pg_cron job `shreeji_notify_dispatch` (every 5 minutes) POSTs the
-- notify-dispatch edge function using the URL stored in site_settings
-- key 'notifications', field 'dispatch_url'. This migration extends
-- admin_update_notification_settings so the owner can paste that URL from the
-- Notifications admin panel. Validation: must be exactly
--   https://<project-ref>.supabase.co/functions/v1/notify-dispatch
-- Empty string clears it (job then no-ops safely). Everything else unchanged.
-- Idempotent: CREATE OR REPLACE on the same signature.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_update_notification_settings(p_settings jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid;
  v_current jsonb;
  v_next jsonb;
  v_phone text;
  v_sender text;
  v_url text;
  v_raw text;
BEGIN
  IF NOT public.has_admin_role(ARRAY['owner','manager']::text[]) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  v_caller := auth.uid();
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Invalid settings payload';
  END IF;

  SELECT value INTO v_current FROM public.site_settings WHERE key = 'notifications';
  IF v_current IS NULL THEN
    v_current := jsonb_build_object(
      'customer_sms_enabled', true,
      'customer_whatsapp_enabled', false,
      'owner_whatsapp_enabled', true,
      'owner_whatsapp_number', '',
      'sender_name', 'SHREEJI'
    );
  END IF;
  v_next := v_current;

  IF p_settings ? 'customer_sms_enabled' THEN
    IF jsonb_typeof(p_settings->'customer_sms_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The customer SMS toggle must be on or off';
    END IF;
    v_next := jsonb_set(v_next, '{customer_sms_enabled}',
      to_jsonb((p_settings->>'customer_sms_enabled')::boolean));
  END IF;

  IF p_settings ? 'customer_whatsapp_enabled' THEN
    IF jsonb_typeof(p_settings->'customer_whatsapp_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The customer WhatsApp toggle must be on or off';
    END IF;
    v_next := jsonb_set(v_next, '{customer_whatsapp_enabled}',
      to_jsonb((p_settings->>'customer_whatsapp_enabled')::boolean));
  END IF;

  IF p_settings ? 'owner_whatsapp_enabled' THEN
    IF jsonb_typeof(p_settings->'owner_whatsapp_enabled') <> 'boolean' THEN
      RAISE EXCEPTION 'The owner WhatsApp toggle must be on or off';
    END IF;
    v_next := jsonb_set(v_next, '{owner_whatsapp_enabled}',
      to_jsonb((p_settings->>'owner_whatsapp_enabled')::boolean));
  END IF;

  IF p_settings ? 'owner_whatsapp_number' THEN
    v_raw := coalesce(p_settings->>'owner_whatsapp_number', '');
    v_phone := regexp_replace(v_raw, '[\s\-\+]', '', 'g');
    IF v_phone <> '' AND v_phone !~ '^[0-9]{10,15}$' THEN
      RAISE EXCEPTION 'Enter a valid WhatsApp number (10–15 digits, country code allowed)';
    END IF;
    v_next := jsonb_set(v_next, '{owner_whatsapp_number}', to_jsonb(v_phone));
  END IF;

  IF p_settings ? 'sender_name' THEN
    v_sender := btrim(coalesce(p_settings->>'sender_name', ''));
    IF length(v_sender) > 60 THEN
      RAISE EXCEPTION 'The sender name must be 60 characters or fewer';
    END IF;
    v_next := jsonb_set(v_next, '{sender_name}', to_jsonb(v_sender));
  END IF;

  IF p_settings ? 'dispatch_url' THEN
    v_url := btrim(coalesce(p_settings->>'dispatch_url', ''));
    IF v_url <> '' AND v_url !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/notify-dispatch$' THEN
      RAISE EXCEPTION 'Paste the exact function URL: https://YOUR-PROJECT-REF.supabase.co/functions/v1/notify-dispatch';
    END IF;
    v_next := jsonb_set(v_next, '{dispatch_url}', to_jsonb(v_url));
  END IF;

  INSERT INTO public.site_settings (key, value, updated_by, updated_at)
  VALUES ('notifications', v_next, v_caller, now())
  ON CONFLICT (key) DO UPDATE
    SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now();

  INSERT INTO public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (v_caller, 'update_notification_settings', 'site_settings', NULL,
    jsonb_build_object(
      'keys_changed', (SELECT jsonb_agg(k) FROM jsonb_object_keys(p_settings) k)
    ));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_notification_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_notification_settings(jsonb) TO authenticated;
