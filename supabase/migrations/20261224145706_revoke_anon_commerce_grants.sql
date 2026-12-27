/*
# Revoke unused anon grants on commerce tables

1. Plain-English summary
Supabase's default privileges give the anonymous (`anon`) role broad grants on
every new table. All commerce tables are protected by row-level security with
policies that only ever match signed-in owners (or nothing at all), so these
anon grants are dead surface area. Guests never touch these tables directly —
they go exclusively through the `place_order` and `get_order_for_token`
SECURITY DEFINER functions. This migration removes the unneeded anon grants.

2. Security changes
- REVOKE ALL on orders, order_items, payments, shipment_events, coupons,
  addresses, profiles FROM anon.
- No policy changes; authenticated owner policies and service_role grants
  remain exactly as they were.
*/

REVOKE ALL ON orders, order_items, payments, shipment_events, coupons, addresses, profiles FROM anon;
