/*
# Tighten site_settings write access

1. Plain-English
- Visitors and signed-in customers must be able to READ site settings (announcement bar, social
  links, contact details) but must never write rows directly. All changes go through the
  `admin_update_site_settings` function, which checks the caller's role and writes an audit entry.
- This migration revokes the platform-default INSERT/UPDATE/DELETE grants from anon and
  authenticated so a crafted direct write fails with a permission error before RLS even applies.
2. Security changes
- REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER on `site_settings` from anon and
  authenticated; SELECT stays granted (public read policy unchanged).
3. Important Notes
- No data is touched; RLS was already denying writes (no write policy). This is defence in depth.
*/

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.site_settings FROM anon, authenticated;
