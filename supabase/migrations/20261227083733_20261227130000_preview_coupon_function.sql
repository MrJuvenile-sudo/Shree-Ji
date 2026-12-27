-- Coupon preview for checkout: computes the discount a code gives on a subtotal
-- without placing an order. Guests get an authenticated-equivalent preview via
-- the existing checkout path; grants below follow the place_order model.
-- NOTE: grant to anon + authenticated because checkout is guest checkout.

CREATE OR REPLACE FUNCTION public.preview_coupon(p_code text, p_subtotal integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_coupon public.coupons%ROWTYPE;
  v_discount integer := 0;
BEGIN
  IF p_code IS NULL OR btrim(p_code) = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Enter a coupon code.');
  END IF;
  IF p_subtotal IS NULL OR p_subtotal < 0 THEN
    RETURN jsonb_build_object('valid', false, 'message', 'Could not check this coupon.');
  END IF;

  SELECT * INTO v_coupon FROM public.coupons
  WHERE upper(code) = upper(btrim(p_code)) AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'message', 'That code is not valid or has expired.');
  END IF;

  IF p_subtotal < v_coupon.min_order_value THEN
    RETURN jsonb_build_object(
      'valid', false,
      'message', 'This code needs a minimum order of Rs ' || v_coupon.min_order_value::text
    );
  END IF;

  IF v_coupon.kind = 'percent' THEN
    v_discount := floor(p_subtotal * v_coupon.value / 100);
  ELSE
    v_discount := least(v_coupon.value, p_subtotal);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_coupon.code,
    'kind', v_coupon.kind,
    'discount', v_discount
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.preview_coupon(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_coupon(text, integer) TO anon, authenticated;
