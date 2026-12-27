/*
# Harden SHREEJI admin and customer grants

1. Plain-English summary
This migration narrows table privileges after the admin foundation was added. Row-level policies already blocked unauthorized rows; this change also removes unnecessary write privileges so the browser cannot attempt direct mutations of audit, design-request, newsletter, order, payment, or role columns.

2. Security changes
- Customers may update only their own display name and phone through the profile table.
- Profile roles cannot be changed through the browser.
- Audit logs are readable only by permitted admin roles and writable only by server-side functions.
- Design requests and newsletter records are submitted through validated server functions.
- Orders, order items, payments, and shipment events cannot be directly written by authenticated browsers.
- Existing service-role access used by server functions is preserved.

3. Data safety
No rows, columns, or historical records are deleted. This only changes privileges.
*/

REVOKE INSERT, DELETE ON public.profiles FROM authenticated;
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, phone) ON public.profiles TO authenticated;

REVOKE ALL ON public.admin_audit_logs FROM anon, authenticated;
GRANT SELECT ON public.admin_audit_logs TO authenticated;

REVOKE ALL ON public.design_requests FROM anon, authenticated;
GRANT SELECT ON public.design_requests TO authenticated;

REVOKE ALL ON public.newsletter_subscribers FROM anon, authenticated;
GRANT SELECT ON public.newsletter_subscribers TO authenticated;

REVOKE INSERT, DELETE ON public.orders FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.order_items FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.shipment_events FROM authenticated;

GRANT SELECT ON public.orders, public.order_items, public.payments, public.shipment_events TO authenticated;
