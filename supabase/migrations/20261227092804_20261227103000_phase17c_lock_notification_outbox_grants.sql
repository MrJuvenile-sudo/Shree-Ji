/*
# Phase 17 security hardening — lock the notification outbox to the service role

1. Summary (plain English)
- The notification queue table was created with default broad grants (every role could
  see/insert rows at the SQL privilege level). Row-level security was already on and no
  policies existed, so no browser request could actually read rows — but the grants were
  wider than needed.
- This migration revokes ALL privileges from anon, authenticated and PUBLIC on the outbox
  and keeps SELECT/INSERT/UPDATE only for service_role (the dispatcher edge function that
  sends the messages). The table stays fully private to server code.

2. Security changes
- REVOKE ALL ON notification_outbox FROM anon, authenticated, PUBLIC.
- Explicit service_role grant remains (SELECT/INSERT/UPDATE).
- RLS stays enabled with no policies: even service_role bypasses RLS, other roles now
  have no grant at all.
*/

REVOKE ALL ON public.notification_outbox FROM anon;
REVOKE ALL ON public.notification_outbox FROM authenticated;
REVOKE ALL ON public.notification_outbox FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON public.notification_outbox TO service_role;
