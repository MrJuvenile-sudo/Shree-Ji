/*
# Make site-media bucket publicly viewable

1. Plain-English summary
Artwork in the site-media bucket is displayed to every visitor on the storefront, so the bucket itself must allow public viewing (read-only). Uploading, changing, or deleting files stays restricted to admin roles (owner/manager) through the storage policies added in the previous migration.

2. Security changes
- storage.buckets: site-media public flag set to true (public read of individual files by URL).
- No table or policy changes; admin-only write policies remain in force.
- Removes a blanket storage-schema grant that is not needed.

3. Important notes
- Public view access is the standard pattern for site artwork; files are not listed or indexed, only served by exact path.
*/

UPDATE storage.buckets SET public = true WHERE id = 'site-media';

REVOKE USAGE ON SCHEMA storage FROM anon, authenticated;
