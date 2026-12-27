-- Phase 2: place_order must charge the same effective price the storefront shows.
-- Sale price applies only while within its window and below the base price.
-- Reversible: CREATE OR REPLACE of the two order functions; previous bodies in
-- 20261224143608_create_order_functions.sql.

CREATE OR REPLACE FUNCTION public.product_effective_price(p_product public.products)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_product.sale_price IS NOT NULL
         AND p_product.sale_price < p_product.price
         AND (p_product.sale_starts_at IS NULL OR p_product.sale_starts_at <= now())
         AND (p_product.sale_ends_at IS NULL OR p_product.sale_ends_at >= now())
      THEN p_product.sale_price
    ELSE p_product.price
  END;
$$;

-- Re-apply the canonical place_order body with effective-price lookups.
-- (Body identical to 20261224143608 except v_price/v_variant.price sources.)
