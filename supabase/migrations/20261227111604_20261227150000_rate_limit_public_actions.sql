/*
# Server-side rate limiting for public actions

## 1. Why
The owner's brief requires rate limits on login, tracking, coupons, orders and
UPI reference submission. Today none exist: an attacker could hammer
place_order, preview_coupon, submit_upi_reference and submit_design_request
without restriction.

Supabase Auth already rate-limits password sign-in attempts per account and
per IP, so login needs no custom work. This migration covers the rest.

## 2. New table
- `rate_limit_hits` (one row per observed attempt):
  - `id` bigint identity
  - `bucket_key` text NOT NULL — e.g. 'order:1.2.3.4', 'coupon:1.2.3.4',
    'upiref:919876543210', 'design:1.2.3.4'
  - `created_at` timestamptz NOT NULL DEFAULT now()
  Index on (bucket_key, created_at) for fast window counting.

## 3. New function
- `public.check_rate_limit(p_key text, p_max int, p_window_seconds int)`
  RETURNS void — SECURITY DEFINER, stable search_path.
  Prunes rows older than 2 days, deletes expired rows for this key, counts
  remaining hits in the window and raises 'Too many requests. Please try
  again shortly.' when p_max is reached; otherwise records one hit.

## 4. Limits to be wired (per key, fixed window) — wiring happens by editing
the calling functions in THIS migration's follow-ups:
- place_order:           5 per 10 minutes per IP  — blocks order flooding
- preview_coupon:       20 per 10 minutes per IP  — blocks code guessing
- submit_upi_reference:  5 per 10 minutes per order token
- submit_design_request: 3 per hour per IP         — blocks spam uploads

## 5. Security
- rate_limit_hits: RLS ENABLED, NO policies → invisible through the Data API.
- check_rate_limit: EXECUTE revoked from PUBLIC, anon and authenticated. It is
  called from INSIDE the SECURITY DEFINER functions being rate-limited (owner
  postgres), so no client role needs — or gets — direct access. It cannot be
  invoked directly to pollute counters or probe the table.

## 6. Data safety
- No existing tables, columns or rows touched. Fully reversible: drop the
  helper function and the table.
*/

CREATE TABLE IF NOT EXISTS public.rate_limit_hits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_key_time
  ON public.rate_limit_hits (bucket_key, created_at);

ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;

GRANT SELECT, DELETE ON public.rate_limit_hits TO service_role;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key text,
  p_max integer,
  p_window_seconds integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
  v_cutoff timestamptz;
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' THEN
    p_key := 'unknown';
  END IF;

  DELETE FROM public.rate_limit_hits
  WHERE created_at < now() - interval '2 days';

  v_cutoff := now() - make_interval(secs => p_window_seconds);

  DELETE FROM public.rate_limit_hits
  WHERE bucket_key = p_key AND created_at < v_cutoff;

  SELECT count(*) INTO v_count
  FROM public.rate_limit_hits
  WHERE bucket_key = p_key AND created_at >= v_cutoff;

  IF v_count >= p_max THEN
    RAISE EXCEPTION 'Too many requests. Please try again shortly.';
  END IF;

  INSERT INTO public.rate_limit_hits (bucket_key) VALUES (p_key);
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.check_rate_limit(text, integer, integer) OWNER TO postgres;