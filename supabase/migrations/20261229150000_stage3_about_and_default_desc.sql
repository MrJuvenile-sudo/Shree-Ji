-- Stage 3: About Story/Craft & Default Product Description in unified business_settings

ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS about_story_title text NOT NULL DEFAULT 'Bhakti in every thread. Grace in every design.',
  ADD COLUMN IF NOT EXISTS about_story_body text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS about_craft_title text NOT NULL DEFAULT 'Made with Care',
  ADD COLUMN IF NOT EXISTS about_craft_body text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS default_product_description text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.admin_update_business_settings(p_patch jsonb)
RETURNS public.business_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_prev public.business_settings%ROWTYPE;
  v_next public.business_settings%ROWTYPE;
  v_cod_min integer;
  v_cod_max integer;
  v_cod_fee integer;
  v_ship_fee integer;
  v_free_limit integer;
  v_expiry integer;
BEGIN
  IF v_actor IS NULL OR NOT public.has_admin_role(ARRAY['owner', 'super_admin', 'manager']) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'Invalid settings payload';
  END IF;
  IF p_patch ? 'upi_vpa' OR p_patch ? 'upi_payee_name' OR p_patch ? 'upi_qr_path' OR p_patch ? 'upi_verified_merchant' OR p_patch ? 'whatsapp_number' THEN
    RAISE EXCEPTION 'Critical UPI and WhatsApp number changes require Super Admin password re-verification';
  END IF;

  SELECT * INTO v_prev FROM public.business_settings WHERE id = true FOR UPDATE;

  v_cod_min := CASE WHEN p_patch ? 'cod_min_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_min_total', '')), '')::integer ELSE v_prev.cod_min_total END;
  v_cod_max := CASE WHEN p_patch ? 'cod_max_total' THEN NULLIF(btrim(COALESCE(p_patch->>'cod_max_total', '')), '')::integer ELSE v_prev.cod_max_total END;
  v_cod_fee := CASE WHEN p_patch ? 'cod_fee' THEN COALESCE((p_patch->>'cod_fee')::integer, 0) ELSE v_prev.cod_fee END;
  v_ship_fee := CASE WHEN p_patch ? 'shipping_fee' THEN COALESCE((p_patch->>'shipping_fee')::integer, 79) ELSE v_prev.shipping_fee END;
  v_free_limit := CASE WHEN p_patch ? 'free_shipping_threshold' THEN COALESCE((p_patch->>'free_shipping_threshold')::integer, 999) ELSE v_prev.free_shipping_threshold END;
  v_expiry := CASE WHEN p_patch ? 'payment_expiry_minutes' THEN COALESCE((p_patch->>'payment_expiry_minutes')::integer, 30) ELSE v_prev.payment_expiry_minutes END;

  IF v_cod_min IS NOT NULL AND v_cod_min < 0 THEN RAISE EXCEPTION 'Invalid COD minimum'; END IF;
  IF v_cod_max IS NOT NULL AND v_cod_max < 0 THEN RAISE EXCEPTION 'Invalid COD maximum'; END IF;
  IF v_cod_min IS NOT NULL AND v_cod_max IS NOT NULL AND v_cod_max < v_cod_min THEN RAISE EXCEPTION 'COD maximum must be >= minimum'; END IF;
  IF v_cod_fee < 0 OR v_cod_fee > 5000 THEN RAISE EXCEPTION 'Invalid COD fee'; END IF;
  IF v_ship_fee < 0 OR v_ship_fee > 5000 THEN RAISE EXCEPTION 'Invalid shipping fee'; END IF;
  IF v_free_limit < 0 OR v_free_limit > 1000000 THEN RAISE EXCEPTION 'Invalid free shipping threshold'; END IF;
  IF v_expiry < 5 OR v_expiry > 10080 THEN RAISE EXCEPTION 'Payment expiry must be between 5 minutes and 7 days'; END IF;

  UPDATE public.business_settings SET
    upi_enabled = CASE WHEN p_patch ? 'upi_enabled' THEN COALESCE((p_patch->>'upi_enabled')::boolean, false) ELSE v_prev.upi_enabled END,
    whatsapp_enabled = CASE WHEN p_patch ? 'whatsapp_enabled' THEN COALESCE((p_patch->>'whatsapp_enabled')::boolean, false) ELSE v_prev.whatsapp_enabled END,
    whatsapp_message_header = CASE WHEN p_patch ? 'whatsapp_message_header' THEN left(btrim(COALESCE(p_patch->>'whatsapp_message_header', '')), 160) ELSE v_prev.whatsapp_message_header END,
    cod_enabled = CASE WHEN p_patch ? 'cod_enabled' THEN COALESCE((p_patch->>'cod_enabled')::boolean, false) ELSE v_prev.cod_enabled END,
    cod_min_total = v_cod_min,
    cod_max_total = v_cod_max,
    cod_fee = v_cod_fee,
    cod_note = CASE WHEN p_patch ? 'cod_note' THEN left(btrim(COALESCE(p_patch->>'cod_note', '')), 300) ELSE v_prev.cod_note END,
    shipping_fee = v_ship_fee,
    free_shipping_threshold = v_free_limit,
    pincode_rules = CASE WHEN p_patch ? 'pincode_rules' AND jsonb_typeof(p_patch->'pincode_rules') = 'object' THEN p_patch->'pincode_rules' ELSE v_prev.pincode_rules END,
    payment_expiry_minutes = v_expiry,
    payment_instructions = CASE WHEN p_patch ? 'payment_instructions' THEN left(btrim(COALESCE(p_patch->>'payment_instructions', '')), 500) ELSE v_prev.payment_instructions END,
    support_email = CASE WHEN p_patch ? 'support_email' THEN left(btrim(COALESCE(p_patch->>'support_email', '')), 150) ELSE v_prev.support_email END,
    support_phone = CASE WHEN p_patch ? 'support_phone' THEN left(btrim(COALESCE(p_patch->>'support_phone', '')), 40) ELSE v_prev.support_phone END,
    business_name = CASE WHEN p_patch ? 'business_name' THEN left(btrim(COALESCE(p_patch->>'business_name', 'SHREEJI')), 120) ELSE v_prev.business_name END,
    business_address = CASE WHEN p_patch ? 'business_address' THEN left(btrim(COALESCE(p_patch->>'business_address', '')), 300) ELSE v_prev.business_address END,
    grievance_officer_name = CASE WHEN p_patch ? 'grievance_officer_name' THEN left(btrim(COALESCE(p_patch->>'grievance_officer_name', '')), 120) ELSE v_prev.grievance_officer_name END,
    grievance_officer_contact = CASE WHEN p_patch ? 'grievance_officer_contact' THEN left(btrim(COALESCE(p_patch->>'grievance_officer_contact', '')), 200) ELSE v_prev.grievance_officer_contact END,
    gstin = CASE WHEN p_patch ? 'gstin' THEN upper(left(btrim(COALESCE(p_patch->>'gstin', '')), 20)) ELSE v_prev.gstin END,
    reviews_enabled = CASE WHEN p_patch ? 'reviews_enabled' THEN COALESCE((p_patch->>'reviews_enabled')::boolean, true) ELSE v_prev.reviews_enabled END,
    about_story_title = CASE WHEN p_patch ? 'about_story_title' THEN left(btrim(COALESCE(p_patch->>'about_story_title', '')), 160) ELSE v_prev.about_story_title END,
    about_story_body = CASE WHEN p_patch ? 'about_story_body' THEN left(btrim(COALESCE(p_patch->>'about_story_body', '')), 3000) ELSE v_prev.about_story_body END,
    about_craft_title = CASE WHEN p_patch ? 'about_craft_title' THEN left(btrim(COALESCE(p_patch->>'about_craft_title', '')), 160) ELSE v_prev.about_craft_title END,
    about_craft_body = CASE WHEN p_patch ? 'about_craft_body' THEN left(btrim(COALESCE(p_patch->>'about_craft_body', '')), 1500) ELSE v_prev.about_craft_body END,
    default_product_description = CASE WHEN p_patch ? 'default_product_description' THEN left(btrim(COALESCE(p_patch->>'default_product_description', '')), 1500) ELSE v_prev.default_product_description END,
    social_links = CASE WHEN p_patch ? 'social_links' AND jsonb_typeof(p_patch->'social_links') = 'object' THEN p_patch->'social_links' ELSE v_prev.social_links END,
    announcements = CASE WHEN p_patch ? 'announcements' AND jsonb_typeof(p_patch->'announcements') = 'array' THEN p_patch->'announcements' ELSE v_prev.announcements END,
    footer_tagline = CASE WHEN p_patch ? 'footer_tagline' THEN left(btrim(COALESCE(p_patch->>'footer_tagline', '')), 300) ELSE v_prev.footer_tagline END,
    section_visibility = CASE WHEN p_patch ? 'section_visibility' AND jsonb_typeof(p_patch->'section_visibility') = 'object' THEN p_patch->'section_visibility' ELSE v_prev.section_visibility END,
    notifications = CASE WHEN p_patch ? 'notifications' AND jsonb_typeof(p_patch->'notifications') = 'object' THEN p_patch->'notifications' ELSE v_prev.notifications END,
    updated_by = v_actor,
    updated_at = now()
  WHERE id = true
  RETURNING * INTO v_next;

  PERFORM public.write_admin_audit(
    v_actor, 'update_business_settings', 'business_settings', NULL, NULL, NULL, NULL,
    jsonb_build_object('updated_keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(p_patch) k))
  );

  RETURN v_next;
END;
$$;
