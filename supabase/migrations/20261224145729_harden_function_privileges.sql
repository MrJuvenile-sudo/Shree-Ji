/*
# Harden function privileges and search path

1. Plain-English summary
Two database-function hygiene fixes from the security scan:
- `set_updated_at` (a trigger helper that stamps update times) did not pin
  its search path; pinning it prevents any trickery with schema lookup order.
- `handle_new_user` (auto-creates a profile row when an account is created)
  is only ever called by the auth system's trigger. The public must not be
  able to call it directly, so its execute permission is removed from every
  role; the trigger itself still runs it because triggers bypass role grants.

2. Security changes
- ALTER FUNCTION set_updated_at SET search_path = public.
- REVOKE EXECUTE ON handle_new_user FROM PUBLIC, anon, authenticated.
- No data or policy changes.
*/

ALTER FUNCTION public.set_updated_at() SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
