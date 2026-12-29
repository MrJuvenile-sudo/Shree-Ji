-- Ensure DB-generated SEO meta descriptions always end cleanly at a word boundary (<= 158 chars)
CREATE OR REPLACE FUNCTION public.build_specialist_product_seo_description(
  p_name text,
  p_price integer,
  p_colour text DEFAULT NULL,
  p_fabric text DEFAULT NULL,
  p_gsm integer DEFAULT NULL,
  p_fit text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_vrindavan boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_parts text[] := ARRAY[]::text[];
  v_specs text := '';
  v_out text;
BEGIN
  IF p_gsm IS NOT NULL AND p_gsm > 0 THEN
    v_parts := array_append(v_parts, p_gsm::text || ' GSM');
  END IF;
  IF nullif(btrim(coalesce(p_fabric, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_fabric));
  END IF;
  IF nullif(btrim(coalesce(p_fit, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_fit));
  END IF;
  IF nullif(btrim(coalesce(p_colour, '')), '') IS NOT NULL THEN
    v_parts := array_append(v_parts, btrim(p_colour));
  END IF;

  IF array_length(v_parts, 1) IS NOT NULL THEN
    v_specs := ' (' || array_to_string(v_parts, ', ') || ')';
  END IF;

  v_out := 'Shop ' || btrim(coalesce(p_name, 'SHREEJI devotional piece')) || v_specs ||
    CASE WHEN coalesce(p_price, 0) > 0 THEN ' at Rs ' || p_price::text ELSE '' END ||
    '. ' ||
    CASE WHEN coalesce(p_vrindavan, false)
      THEN 'Vrindavan bhakti edit, pan-India delivery.'
      ELSE 'Devotional craft by SHREEJI, pan-India delivery.'
    END;

  IF length(v_out) > 158 AND v_specs <> '' THEN
    v_specs := ' (' || array_to_string(v_parts[1:2], ', ') || ')';
    v_out := 'Shop ' || btrim(coalesce(p_name, 'SHREEJI devotional piece')) || v_specs ||
      CASE WHEN coalesce(p_price, 0) > 0 THEN ' at Rs ' || p_price::text ELSE '' END ||
      '. Devotional craft by SHREEJI, pan-India delivery.';
  END IF;

  IF length(v_out) < 110 AND nullif(btrim(coalesce(p_description, '')), '') IS NOT NULL THEN
    v_out := v_out || ' ' || btrim(p_description);
  END IF;

  v_out := regexp_replace(v_out, '\s+', ' ', 'g');
  IF length(v_out) <= 158 THEN
    RETURN v_out;
  END IF;
  RETURN btrim(regexp_replace(left(v_out, 158), '\s+\S*$', ''));
END;
$$;

-- Recompute any existing auto-generated seo_description that ended mid-word
UPDATE public.products
SET seo_description = ''
WHERE seo_description LIKE '%pan-India del'
   OR seo_description LIKE '%with pan-India ';
