/*
# Tighten catalogue grants to read-only

1. Plain-English summary
The catalogue tables (categories, products, product_variants) were granting
write access (INSERT/UPDATE/DELETE) to the public roles. The storefront only
ever reads, so this migration removes those write grants. Row-level security
policies are unchanged — this only narrows what the database allows.

2. Security changes
- REVOKE INSERT, UPDATE, DELETE on the three catalogue tables from `anon` and
  `authenticated`.
- SELECT grants remain, so the store keeps working.
- service_role keeps its SELECT grant for future edge functions.
- Admin writes in Phase 4 will be re-granted only through server-side
  permission-checked paths.

3. Notes
- No data is modified. Idempotent.
*/

REVOKE INSERT, UPDATE, DELETE ON categories FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON products FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON product_variants FROM anon, authenticated;
