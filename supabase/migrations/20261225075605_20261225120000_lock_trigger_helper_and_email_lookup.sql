/*
# Revoke EXECUTE on trigger helper and email lookup from non-admins

1. Plain-English summary
This migration closes two function-permission warnings found in a security scan:
- claim_ownership_if_reserved: an internal trigger helper that should never be callable from the outside.
- profile_id_by_email: an email-to-account lookup used by the Staff tab; it should only be callable by admins, because it reveals whether an email has an account.
The admin RPCs that remain callable by all signed-in users are intentional: each one checks the caller's role inside the function and refuses non-admins.

2. Security changes
- REVOKE EXECUTE on claim_ownership_if_reserved from PUBLIC, anon, authenticated (trigger still fires; triggers do not use EXECUTE).
- REVOKE EXECUTE on profile_id_by_email from PUBLIC and anon; GRANT to authenticated admins only is enforced by inner role check; grant stays with authenticated but the function itself verifies has_admin_role(['owner','manager']) before returning.

3. Important notes
- No data changes. Fully re-runnable.
*/

REVOKE EXECUTE ON FUNCTION public.claim_ownership_if_reserved() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.profile_id_by_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_id_by_email(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.profile_id_by_email(p_email text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE
    has_admin_role(ARRAY['owner', 'manager'])
    AND lower(trim(u.email)) = lower(trim(p_email))
  LIMIT 1;
$$;
