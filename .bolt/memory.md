# Project memory

## Product intent & audience

- SHREEJI: premium devotional fashion e-commerce store (React + Vite + Tailwind + Supabase). Tagline "Divine Craft, Timeless Grace". Radha Rani / Shri Krishna / Vrindavan theme, Gen-Z appeal, India market.
- Owner: shubhankparihar4@gmail.com — confirmed signed up AND auto-crowned owner (profiles.role = owner, verified 2026-12-25). Staff tab grants manager/order_staff roles.
- Catalogue: 4 categories (tshirts, oversized, hoodies, bags — each with theme_line used in Shop dropdown). Phase 5g CLEARED CATALOGUE at owner request (2026-12-26): 16 order-free products DELETED, 1 product with orders ARCHIVED (status='archived', is_published=false) per the never-delete rule. Storefront shows zero products until owner re-adds stock via Catalogue → + New product.
- Dashboard tabs (all live): Overview, Catalogue, Categories, Collections, Orders, Payments, Point of Sale, Coupons, Design requests, Homepage, Devotional Content, Media, Site Settings, Staff. Information pages tab REMOVED in Phase 6 — policy content is code-managed static pages.

## Master roadmap (owner's engineering brief — accepted 2026-12-25)

- Binding rules: audit before change; one phase at a time then report; no invented content ("to be added" placeholders); no dead buttons; never claim unrun tests — give manual checklist; reversible migrations via Supabase MCP apply_migration ONLY (markdown header, idempotent, on failure re-apply the SAME filename); products with orders are archived never hard-deleted; Edit tool for file edits (bash sed blocked); respond in English.
- Payments: NO gateway (owner refused Stripe). 3-method manual checkout (UPI recommended / WhatsApp enquiry / COD — all admin-toggled, UPI reference 12-digit dedupe, pending-verification workflow) — live since Phase 3.
- Money: integer rupees; effective price decided by ONE server function; sale ≤ selling ≤ MRP.
- Acceptance: tampered price rejected; double-submit → one order; duplicate UPI reference rejected; no Paid without admin verification; custom order can't produce before advance / dispatch before balance; staff can't open owner functions.

## Durable technical facts (verified, still true)

- admin_audit_logs columns: actor_user_id (NOT NULL), action, entity_type, entity_id (uuid-only), metadata (jsonb). has_admin_role takes text[].
- Multiple function overloads can silently coexist — PostgREST calls the LATEST pg_proc match. Before recreating an RPC, drop ALL overloads (pg_proc introspection via pg_get_functiondef).
- products.colours: jsonb array of plain strings (max 8), legacy `colour` text column kept as fallback. Sizes S/M/L/XL; stock per size, shared across colours.
- site_settings writes go through admin_update_site_settings(jsonb) — every key written ONLY when present in payload (unconditional writes null out unvisited keys; that 23502 bug was fixed 2026-12-26).
- Lint baseline: 2 accepted react-refresh warnings (auth.tsx:51, store-context.tsx:128); unused vars are errors; tsconfig lib < es2021 → NO replaceAll (use .replace(/_/g, ' ')).
- Supabase MCP only for DDL (apply_migration); RLS + 4 separate policies per table; grants in the same migration.

## Phase 8 results — multi-colour products, product-save fix, site-settings save fix, sidebar footer polish (2026-12-26, complete)

- ROOT CAUSE (products never saved): pg_proc showed TWO admin_create_product overloads; the latest match validated the category against `collections` instead of `categories` → every create failed with "The chosen category does not exist" (P0001), and no variants were made. Migration `20261226105831_20261226120500_fix_product_creator_and_settings_and_colours.sql` dropped BOTH old overloads (9- and 10-arg) and created ONE canonical 11-arg admin_create_product (validates against categories, creates size variants with stock 0–10000, inserts gallery images, first two sync image_url/hover_image_url, audited) + one 9-arg admin_update_product (trailing optional p_colours, NULL = unchanged) + recreated admin_update_site_settings with per-key IF v_x IS NOT NULL guards (fixes the 23502 null violation on section_visibility — saving one section no longer blanks the others).
- Migration `20261226105905_20261226120600_simplify_product_colours_to_text_list.sql`: p_colours is a plain jsonb ARRAY OF STRINGS (validated jsonb_typeof = string, extracted via #>> '{}'), not objects.
- Multi-colour feature: products.colours jsonb NOT NULL DEFAULT '[]'; admin NewProductForm + ProductEditor each have a colour chip editor (Enter or Add, case-insensitive dedupe, max 8, × to remove); create passes p_colour = first colour (legacy column) + p_colours; product page shows "Colours: A, B" with fallback to legacy "Colour: X" when the list is empty; Product type in products.ts gained colours?: string[] | null. Stock stays per-size (shared across colours) — no cart/checkout change.
- Sidebar footer polished: desktop footer card = full-width bordered "View storefront" link with Store + ArrowRight icons (hover: gold border, arrow nudges, icons go pink) + avatar initial block with role workspace label and truncated email (title attr). NEW mobile "View storefront" link spans both nav columns (lg:hidden) — previously the storefront link was desktop-only.
- Removed the redundant single "Colour" input from the create form (multi-colour editor replaces it); removed now-unused colour/setColour state and its reset call.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green (679.85 kB JS; existing large-chunk warning remains).

## Phase 8 manual test checklist (owner should run)

1. Admin → Catalogue → + New product: pick a category, add colours "Ivory" + "Saffron" (Enter or Add), enter stock, Create → product must appear (this previously always failed). Publish it.
2. Open the product on the storefront → colour line reads "Colours: Ivory, Saffron". Edit the product, remove a colour, save → product page updates.
3. Admin → Site settings: save ONLY the visibility section → announcements/social/contact must keep their saved values (no more blanking). Then edit announcements alone → visibility stays intact.
4. Admin sidebar (desktop): footer shows a bordered "View storefront" button with icons + an "Owner workspace / your email" block; on phone width the nav grid shows a full-width View storefront link.
5. Legacy products with only the old single colour still show "Colour: …" (no crash on empty colours list).

## Phase 9 results — storefront image sync fix, sidebar pin fix, real error messages (2026-12-26, complete)

- ROOT CAUSE (pictures not synchronized): the admin pipeline stores STORAGE PATHS (e.g. products/tee-123.jpg) in products.image_url/hover_image_url, but most storefront render sites used the raw value as an <img src> — paths are not URLs, so pictures never displayed even though saves succeeded. NEW helper `productImageUrl(value)` in products.ts (passes through real http/data URLs, otherwise builds the site-media public URL via createMediaUrl). Applied at EVERY render site: CatalogUI card (main + hover), Header Vrindavan menu thumbs + trending, QuickViewModalDb, SearchOverlay, CustomizePage picker, CustomOrdersAdmin (list + ticket), OrderPages line items, ProductDetailPage fallback. ProductDetailPage gallery/product_images + admin editors already used createMediaUrl correctly.
- DB verified sound this phase: exactly ONE definition each of admin_create_product (11-arg, validates categories, creates variants), admin_update_product, admin_update_site_settings; EXECUTE granted to anon(?)—actually 3 grantees incl. authenticated; 5 categories exist (incl. owner-added 'topgirls'); 0 products/variants/images. A psql-level smoke test of admin_create_product fails 'Not authorized' — EXPECTED (test session cannot impersonate the owner's auth.uid()); do not treat as a bug.
- adminShared.friendlyError(error?) now surfaces the server's real message when given the error object (AdminPage local wrapper forwards it; create-product + save-product wired first). Generic message only when no error passed. This makes any future save failure diagnosable on screen instead of a dead-end.
- Sidebar glitch fixed: nav was sticky but the storefront/owner footer below it scrolled independently (they drifted apart). The WHOLE aside is now one sticky unit (lg:sticky lg:top-0 lg:max-h-[calc(100vh-81px)] lg:overflow-y-auto lg:self-start); nav's own lg:sticky removed. Mobile nav + View storefront link unchanged.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 9 manual test checklist (owner should run)

1. Hard-refresh the admin page (Ctrl+Shift+R) — the "does not provide an export named productImageUrl" browser error is gone.
2. Catalogue → + New product → create with a photo, 2 colours, stock → then tick Published → open /shop: the product appears WITH its picture (this was the broken sync).
3. Scroll the admin page up and down: nav, "View storefront" button, and Owner workspace block now move together as one fixed sidebar; footer never drifts out of view.
4. If a product save ever fails again, the message now shows the real server reason instead of a generic line — send that text if you need help.

## Phase 10 results — product creation actually fixed (server crash), media pipeline confirmed working (2026-12-27, complete)

- ROOT CAUSE (products still not added, found by impersonated end-to-end test): admin_create_product crashed INSIDE the FOR-loop variant insert with `42883: operator does not exist: text ->> unknown` (plpgsql loop-variable over jsonb_array_elements misbehaving on this server, even though the function text looked correct). Audit trail showed ZERO create_product attempts ever succeeded — every owner attempt died at this crash and the form showed only a generic error. Migration `20261227100000_rebuild_admin_create_product_setbased.sql` rebuilds the function with identical name/args/validation but SET-BASED `INSERT ... SELECT` over `jsonb_array_elements` (validation in WHERE clauses, GET DIAGNOSTICS for row count) — the loop pattern is gone. Also dropped the temporary zz_loop_probe helper and re-asserted REVOKE/GRANT hygiene.
- VERIFIED with the owner's identity in-session (BEGIN ... ROLLBACK, nothing persisted): create succeeds, returns an id, variants + gallery + audit written. Products can now actually be saved from the admin form.
- Media tab pipeline CONFIRMED WORKING end-to-end: audit log shows the owner's four collection-slot set_media saves reached the DB (collection_tshirts/hoodies/oversized/bags + home_hero + story_image + vrindavan_banner, all is_active=true), site-media bucket is public=true, RLS policies allow admin writes, and homepage reads them via createMediaUrl. If a slot image "is not updated" on the site, it is display-position mapping (e.g. which homepage section uses which slot), NOT a save failure.
- LESSON (add to durable facts): a migration whose function body LOOKS right can still crash at runtime — always smoke-test admin RPCs impersonating the owner (set_config request.jwt.claims + SET LOCAL ROLE authenticated inside BEGIN/ROLLBACK) before reporting a save path as fixed.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 10 manual test checklist (owner should run)

1. Admin → Catalogue → + New product → fill name, category, price, colours, stock, optional photo → Create → SUCCESS message and the product appears in the list (this is the fix — previously always failed).
2. Tick Published → Save → open /shop → the product and its picture appear.
3. Media tab: re-save any slot image → hard-refresh the homepage (Ctrl+Shift+R) → the new picture shows in its section. If a section does not change, tell me WHICH section — that would be a slot-mapping issue, not a save issue.
4. Site settings: save announcements / social / contact / visibility separately → reload the site → each change appears and nothing else blanks out.

## Phase 11 results — demo white tee created, scroll reveal animations (2026-12-27, complete)

- Demo product created server-side as the owner via the REAL RPC path (proves the Phase 10 fix end-to-end): 'Pure White Tee (Demo)', slug pure-white-tee-demo, tshirts category, ₹799 / MRP ₹1099, colour White, sizes S/M/L/XL with stock, published. Photos are full Pexels URLs stored in image_url/hover_image_url — productImageUrl passes URLs through unchanged, so they render correctly. Initial create wrote colour text into image_url (update-RPC arg order: after p_vrindavan_collection come p_image_url/p_hover_image_url, NOT colour/theme_line) and left gallery rows with URL paths (gallery only supports storage paths) — both repaired, bad gallery rows deleted.
- NEW src/components/Reveal.tsx: IntersectionObserver scroll-reveal wrapper (fade + rise 24px, 700ms, stagger via delay prop, degrades to visible if IO unavailable, respects prefers-reduced-motion via global rule).
- HomePage: sections below the fold now reveal on scroll — collections heading + 4 cards (staggered 90ms), The edit heading, customize split (140ms on preview), style cards (staggered 110ms) + placeholder note, Vrindavan band + product panel, story split (staggered), why cards (staggered 90ms), newsletter panel. Hero keeps its existing fade-up choreography.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 11 manual test checklist (owner should run)

1. Open /shop: 'Pure White Tee (Demo)' appears with its photo; hover shows the second photo. Open its product page — picture, ₹799, White colour, all four sizes with stock.
2. Scroll the homepage slowly: sections and cards now fade-and-rise into view as you reach them, cards stagger one after another; respect reduced-motion (system setting) = content appears instantly.
3. Remove the demo any time: Admin → Catalogue → find 'Pure White Tee (Demo)' → Delete.

## Phase 12 results — Amazon-style full product upload/edit (2026-12-27, complete)

- Migration `20261227120000_extend_product_functions_all_fields.sql`: BOTH product RPCs extended with trailing optional params (audience, design_story, shloka_text, shloka_transliteration, shloka_translation, shloka_source, fabric, gsm, fit, print_method, wash_care, country_of_origin; theme_line/description also added to update). Existing argument positions UNCHANGED — all prior callers keep working. Create defaults: audience 'unisex', country 'India'; text blank → NULL; update semantics: OMITTED (NULL) = keep existing, EMPTY STRING = clear the field (owner can remove a line from the product page). Validation: audience in men/women/unisex, GSM 0–1000. Old overloads dropped; REVOKE/GRANT hygiene re-asserted.
- LESSON (first apply attempt failed): a grant statement listing one param short of the function's real signature fails with 42883 "function does not exist" AFTER the CREATE ran — the whole migration rolled back cleanly. Count grant-signature params against the CREATE every time.
- Smoke-tested BOTH RPCs impersonating the owner inside BEGIN/ROLLBACK: create with all detail fields OK (audience/country/colours/slug/variants verified), update with empty-string shloka_text cleared it, omitted fabric/gsm kept, audience switch men OK, no test data left behind.
- Admin UI: NewProductForm gains "Who is it for" select (default Unisex) and two collapsible sections — Sacred details (design story, shloka + transliteration/translation/source) and Specifications (fabric, GSM, fit, print method, wash care, country default India). ProductEditor gains a collapsible "Product page details" panel editing ALL the same fields, seeded from the product row; save passes all fields to admin_update_product (empty box = clears the field on the page). Admin products query + ProductRow type extended with the new columns.
- ProductDetailPage needs NO changes — it already renders every one of these fields with sensible fallbacks (fit 'Regular — see size guide' / 'One size tote' for bags; hidden sections when blank).
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 12 manual test checklist (owner should run)

1. Admin → Catalogue → + New product: open the Sacred details and Specifications fold-outs, fill shloka + fabric + GSM, create → then Edit the product → every value you entered appears in the details panel; save unchanged → product page shows the shloka section and fabric/GSM rows.
2. Edit the product, EMPTY the wash care box, Save → open the product page: the Wash care row is gone (empty box = remove that line).
3. Change "Who is it for" to Women → product page audience label updates.
4. Leave a new product's optional sections untouched → page still renders fine with defaults (Unisex, India, "Regular — see size guide", description fallback "Full description to be added.").

## Image sync fix — homepage media and product gallery (2026-12-27, complete)

- ROOT CAUSE 1: homepage collection image lookup rebuilt the storage slot from the editable card label (`collection_${label}`), so changing a card label made its uploaded image disappear and fall back to the placeholder. It now always uses the fixed `card.slot` (`collection_tshirts`, `collection_oversized`, `collection_hoodies`, `collection_bags`) while labels remain editable.
- ROOT CAUSE 2: product detail gallery trusted `product_images` rows before the current `products.image_url` and `hover_image_url` fields. If those sources drifted, the page could show an old photo after a replacement. The page now puts the current main and second product image fields first, removes duplicate gallery entries, appends any additional gallery images, and resolves both storage paths and direct URLs consistently.
- Database audit confirmed the current Radha Rani White Tee has the two expected current image paths in both product fields and gallery rows; no database migration was needed.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Image sync manual test checklist

1. Admin → Media: replace T-Shirts or Oversized image, then open the homepage and confirm the matching card changes even if its homepage label has been edited.
2. Admin → Catalogue → Edit a product → Photos: replace or reorder the first two photos, save, then hard-refresh the product page. Main image and second thumbnail must match the current first and second photos.
3. Confirm extra photos beyond the first two still appear after the current main and second images.

## Phase 13 results — Vrindavan homepage shopping and trust experience (2026-12-27, complete)

- The homepage Vrindavan block now uses the uploaded `vrindavan_banner` media asset; previously it always used the built-in fallback image and ignored the owner-uploaded banner.
- Redesigned the block for an easier shopping decision: devotional message and verse on the left, a focused featured-products panel on the right, one primary collection action, a secondary delivery-information link, and a clear empty state when no products are flagged for Vrindavan.
- Added an honest trust strip driven by real store capabilities: Pan-India delivery and returns links always show; UPI verification, WhatsApp support, and COD appear only when enabled in payment settings. No fake reviews, ratings, urgency, or unsupported guarantees were added.
- Product cards retain real images, prices, MRP, sale/stock indicators, wishlist, quick view, and product-page links. The full collection remains available through the “See all” action.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 13 manual test checklist

1. Admin → Media → replace “Vrindavan section banner”; open the homepage and confirm the new artwork appears behind the Vrindavan section.
2. Mark one or more products as Vrindavan in Catalogue; confirm the block shows their real images, price, MRP, stock state, Quick view, wishlist, and working product links.
3. Open the block on a phone-width screen; confirm the message, products, collection button, and trust links are easy to read and tap.
4. Admin → Payments: toggle UPI, WhatsApp, or COD; refresh the homepage and confirm each corresponding trust item appears or disappears accurately.
5. Remove the Vrindavan flag from all products; confirm the block shows the helpful “collection is being prepared” state and the Browse the shop button works.

## Phase 14 results — order-flow image sync, UPI QR codes, image loading speed (2026-12-27, complete)

- ROOT CAUSE (cart/checkout/confirmation pictures missing): cart items save the RAW storage path in imageUrl (set in productToCartItem), and CartPage, CartDrawer, CheckoutSummary, and OrderPages line items rendered it directly — no productImageUrl translation. Fixed at ALL four sites; also CustomizePage base-product picker (was raw p.image_url) and explicit width/height added to CatalogUI cards, cart/checkout/confirmation thumbs, CustomizePage, and the homepage hero (prevents layout jump while loading).
- NEW src/lib/upi.ts: buildUpiIntentLink(vpa, payee, amount, note) — the single UPI intent builder (was duplicated inline in OrderPages).
- NEW src/components/UpiQr.tsx: UpiQrCard renders a real scannable UPI QR (qrcode lib, generated client-side to a data URL, maroon-on-white, errorCorrectionLevel M). Amount comes from the server order total / checkout totals; VPA + payee from admin payment settings. Graceful loading skeleton and failure state ("use the pay button below").
- Checkout: selecting UPI (and UPI enabled + VPA present) shows UpiQrCard inline in the payment section with the order total encoded. Summary thumbs use productImageUrl.
- Order confirmation: UpiReferencePanel now shows UpiQrCard (note = order_number) above the 12-digit reference form, plus the existing "Open a UPI app to pay" intent link. WhatsApp/COD flows unchanged. Track-order page shares OrderView, so item images are fixed there too.
- Image speed: product-detail main image and homepage hero load eager + fetchPriority="high"; everything below the fold already lazy-loads. Browser reuses cached images across pages because URLs are stable.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings (UpiQr's helper moved to lib/upi.ts to stay in baseline), build green. qrcode + @types/qrcode added to dependencies.

## Phase 14 manual test checklist (owner should run)

1. Admin → Payments: turn UPI ON and fill UPI ID + payee name; enable WhatsApp/COD as desired.
2. Add any product to the cart → open the cart drawer and the full cart page → product photo shows correctly in both (previously broken).
3. Go to Checkout → the "Your Order" summary shows the photo; select UPI → the QR code appears immediately with the order total.
4. Fill name / 10-digit mobile (starts 6–9) / address / pincode → Place Order → confirmation page shows the QR again with the exact amount and order number.
5. Scan the QR with any UPI app (GPay/PhonePe/Paytm) → app opens with SHREEJI's UPI ID and amount pre-filled (complete or cancel — order stays).
6. Enter any 12 digits → Submit reference → "Reference received." Enter the SAME 12 digits again → rejected (one reference per order).
7. Admin → Orders: the order appears with payment method UPI and status pending until you verify.
8. Repeat once each with WhatsApp and COD selected → confirmation shows the WhatsApp button / COD message instead of the UPI panel.
9. Browse /shop and open product pages → pictures appear quickly, page does not jump while loading.

## Phase 15 results — coupon Apply button, honest totals, payment-flow hardening, mobile checkout (2026-12-27, complete)

- Migration `20261227130000_preview_coupon_function.sql`: new SECURITY DEFINER `preview_coupon(p_code, p_subtotal)` returns jsonb {valid, message, discount, code, kind}. Same validation rules as place_order's coupon block (active, case-insensitive, min_order_value on subtotal, floor for percent, capped at subtotal). REVOKE PUBLIC; GRANT anon + authenticated (guest checkout). Smoke-tested impersonating anon: valid (RAM 99% on 1200 → 1188), lowercase 'ram' works, invalid code and below-minimum return friendly messages.
- Checkout coupon UI rebuilt: input + Apply button (Enter key works, ticket icon, Checking…/Applied states), green success line with the code, red friendly error line, Remove coupon link. Coupon discount now shows as its own green row, total shows struck-through pre-discount amount.
- IMPORTANT: display totals now mirror the server exactly — shipping (free ≥ 999) and the COD minimum are computed on the POST-DISCOUNT payable amount (server computes COD min on subtotal − discount). Previously UI showed shipping on pre-discount subtotal, which could disagree with the server's total and block COD wrongly. UPI QR at checkout now encodes the discounted total.
- place_order error messages now surface verbatim when they are customer-actionable (stock, coupon, COD minimum, availability, invalid phone/pincode) instead of the blanket "could not place order" — capitalised first letter. Unknown errors keep the generic message (no internal leakage).
- Mobile checkout: sticky bottom bar (above the site nav, lg:hidden) always shows the live Total (with strike-through when discounted) + Place Order button; the in-summary Place button renders only on desktop. Form gets bottom padding so nothing is hidden under the bar. Cart/checkout/confirmation pages fully responsive at all widths.
- UPI/WhatsApp/COD flows verified against the server function: all three validated per payment_settings toggles, COD min enforced server-side on post-discount amount, WhatsApp confirmation link prefilled on the confirmation page, UPI QR + 12-digit dedupe on confirmation. No server changes needed this phase beyond preview_coupon.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green. Server smoke test of preview_coupon passed (no data left behind; existing coupon 'RAM' untouched).

## Phase 15 manual test checklist (owner should run)

1. Checkout with something in the cart: type RAM in the coupon box → Apply → green "Coupon applied — you save ₹…" appears, discount row shows, total drops, QR (if UPI selected) encodes the discounted total.
2. Type a wrong code → Apply → friendly red message; the order can still be placed (server re-validates).
3. Remove coupon → totals return to pre-discount.
4. COD: set a COD minimum in Admin → Payments higher than the payable total → COD radio is disabled with the reason shown; lower it → COD selectable and ordering works end to end (confirmation shows the COD message).
5. WhatsApp: place an order with WhatsApp selected → confirmation page shows the "Open WhatsApp" button with order details prefilled.
6. UPI: place an order → QR shows at checkout AND on confirmation; submit a 12-digit reference → accepted; same digits again → rejected.
7. Phone width: checkout shows the summary on top, sticky Total + Place Order bar at the bottom at all times; nothing hidden; place an order from the sticky bar.
8. Server-side trust check: try ordering with an out-of-stock quantity (edit quantity after another tab buys out stock) → clear message naming the product, no silent failure.

## Phase 16 results — order placement fixes for UPI, WhatsApp and COD (2026-12-27, complete)

- Migration `20261227084750_20261227140000_harden_order_payment_handoffs.sql` (applied): place_order recreated with (1) configuration guard — UPI order when upi_vpa empty or WhatsApp order when whatsapp_number empty raises '… is not configured yet' (enabled-but-unconfigured methods can no longer create dead-end orders); (2) coupon code btrim'd in both the lookup and the stored value. get_order_for_token recreated to ALSO return payment_method in its jsonb (needed by the confirmation page). Grants unchanged: place_order → anon + authenticated; get_order_for_token → service_role only.
- CheckoutPage fixes: address line 1 rule relaxed to trim().length < 3 (the screenshot bug — "1220" was rejected because the client demanded 5+ chars while the server only requires non-empty; message now "Enter a house number and street."). Availability = enabled AND configured (upiAvailable/whatsappAvailable require non-empty VPA/number; codAvailable = toggle). fallbackMethod chain upi → whatsapp → cod(!codBlocked); useEffect re-routes only when the current method is unavailable AND a fallback exists. COD radio hint when blocked by a valid coupon: "Available on orders above ₹X after discounts — remove the coupon to use COD". 'not configured yet' added to the known customer-actionable error map. canSubmit = Boolean(fallbackMethod) on both summaries + sticky mobile bar.
- OrderPages fixes: confirmation page now keys UPI panel / WhatsApp panel / COD message off the SAVED order.payment_method (returned by the lookup) instead of the URL ?method= param — editing the URL can no longer show the wrong payment step; the now-unused URL read was deleted. WhatsApp wa.me link prefixes 91 ONLY for 10-digit stored numbers (admin may store 12+ digit format). "Track this Order" button now carries the token (was a dead link to /track-order?order=).
- Verified server-side with impersonated anon smoke tests inside BEGIN/ROLLBACK (nothing persisted): UPI order OK (699+79 shipping), WhatsApp OK, COD OK, address line1 "1220" accepted; coupon 'ram' (lowercase, spaces) path validated via preview_coupon; COD with coupon RAM on a ₹699 cart correctly REJECTED ("minimum 499" — post-discount ₹7 is below the floor) while the same cart without coupon passed; coupon+UPI on a 2-item cart OK (subtotal 1398, discount 1384, total 93).
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 16 manual test checklist (owner should run)

1. Retry the exact order from the screenshot: address line "1220" (+ city/state/pincode) → accepted, order places.
2. Place one order per method — UPI (QR at checkout + confirmation, 12-digit reference accepted, duplicate rejected), WhatsApp (Open WhatsApp opens chat to 8959578460 with order text), COD (confirmation shows the keep-₹X-ready message).
3. On any confirmation page, edit the URL to add &method=upi (or the other values) → the payment panel shown does NOT change (it follows the saved order).
4. With a 99% coupon (RAM): any cart whose payable after discount falls below ₹499 → COD radio disabled with the "remove the coupon" hint; UPI still selectable and works with the coupon.
5. Admin → Payments: leave UPI enabled but CLEAR the UPI ID → checkout shows only WhatsApp/COD; place_order still refuses a direct UPI attempt server-side. Restore the UPI ID afterwards.
6. Confirmation page → "Track this Order" opens the tracking page pre-filled with this order.

## Phase 17 results — order history, printable invoice, notification pipeline (2026-12-27, complete)

- Migrations: `20261227090349_20261227100000_phase17_order_history_notifications_outbox.sql` (notification_outbox table + queue_order_notification trigger on shipment_events + 'notifications' settings row; extended site_settings_key_check allowlist to accept 'notifications' — first apply failed on that check and rolled back clean, re-applied same filename); `20261227091700_20261227101500_phase17b_enrich_order_lookup_invoice_fields.sql` (get_order_for_token now returns email, payment_reference, per-item mrp + sku; first apply failed on jsonb_agg ORDER BY placement — ORDER BY goes AFTER the closing paren of jsonb_build_object, re-applied same filename); `20261227103000_phase17c_lock_notification_outbox_grants.sql` (REVOKE ALL from anon/authenticated/PUBLIC on the outbox — default broad grants existed despite RLS; now service_role only, verified via role_table_grants).
- Notification pipeline: every shipment_events INSERT (order placed, payment verified, packed, shipped, out for delivery, delivered, cancelled, return, exchange, refund — fires for ALL writers incl. admin_update_order_status / admin_verify_payment) queues a row in notification_outbox with normalized customer phone (91 prefix for 10-digit mobiles) and payload {order_number, status, note, customer_name, total, courier_name, tracking_number}. Unique dedupe index (customer_phone, md5(kind|order|status|note)) + ON CONFLICT DO NOTHING → replays never double-send. notify-dispatch edge function (DEPLOYED, verify_jwt=false, entry in config.toml) claims up to 25 oldest undelivered rows, composes friendly per-status messages, sends via SMS provider (SMS_PROVIDER_API_KEY/URL/TEMPLATE_ID/SENDER_ID env vars, Msg91-style flow API) and/or WhatsApp Cloud API (WHATSAPP_API_TOKEN/WHATSAPP_PHONE_NUMBER_ID) and a [Owner copy] WhatsApp to settings.owner_whatsapp_number; marks dispatched_at, retries failures (attempts < 8), generic error responses only. CRON: NO scheduler is wired yet — dispatch runs when the function is POSTed (needs a Supabase cron schedule or external ping later).
- Notifications settings row in site_settings (key 'notifications'): customer_sms_enabled true, customer_whatsapp_enabled false, owner_whatsapp_enabled true, owner_whatsapp_number '' (owner sets own number + toggles later; dashboard UI for it NOT built this phase).
- Order history: NEW src/pages/OrderAccountPages.tsx with OrderHistoryPage (/account/orders), OrderDetailPage (/orders/:orderId), InvoicePage (/invoice/:orderId). History reads orders + nested order_items via existing owner-scoped RLS (no schema change); each card shows number, date, payment method, StatusPill, total, item thumbs, tracking line; actions: View details, Invoice, Cancel order (only status new/payment_verification AND unpaid — matches existing UPDATE policy; friendly error otherwise). Detail page shows the 8-step timeline, updates list (status + note + time), tracking, items, address. Routes registered in App.tsx; header top bar + mobile menu + account page link to /account/orders ("Open full order history" button on /account).
- Invoice: printable paper-style invoice (SHREEJI brand header, TAX INVOICE, order number + date, billed-to block with email, payment method/status/UPI ref/courier/tracking, item table with SKU + GST-inclusive amounts (prices treated as GST-inclusive at 5% — provisional, revisit before real GST filing), totals with discount/coupon/shipping, GST breakdown line, footer). /invoice/:id accepts BOTH the order id (signed-in, RLS-scoped) AND the guest_token (from confirmation link, via order-lookup edge function) — guest confirmation page now has an Invoice button. Browser print dialog auto-opens after load; "Print / Save as PDF" button; print CSS strips chrome.
- Smoke-tested end-to-end (test rows then DELETED incl. order, items, payments, events, outbox rows; stock restored +1): order created via place_order → 'new' notification queued automatically; shipment_events INSERT 'packed' → second notification queued; duplicate INSERT deduped; phone normalized 9876543210 → 919876543210. LESSON: execute_sql single statements auto-commit — BEGIN/ROLLBACK does NOT span tool calls; multi-step tests that mutate data must run as ONE statement (DO block) or be cleaned up manually.
- NOTE for owner: SMS/WhatsApp will NOT actually send until (1) SMS/WhatsApp provider secrets exist (ask Bolt support to set SMS_PROVIDER_API_KEY etc. or use the dashboard), (2) a cron schedule POSTs /functions/v1/notify-dispatch every few minutes, (3) owner_whatsapp_number is set in site_settings 'notifications'. Until then outbox rows queue safely and retry.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings (OrderAccountPages has eslint-disable react-refresh header for its exported StatusPill/labels), build green (753 kB JS).

## Phase 17 manual test checklist (owner should run)

1. Sign in → Account → "Open full order history" (or header "My Orders") → /account/orders lists your orders with thumbnails, status pills, totals.
2. Open any order → View details → timeline, updates, tracking, items, address all render; "View invoice" opens the paper invoice; "Print / Save as PDF" opens the browser print dialog (choose Save as PDF).
3. Guest flow: place an order (or use an old confirmation link) → confirmation page now has an Invoice button → opens the same printable invoice without signing in.
4. History card "Cancel order" on a new/unpaid order → status flips to cancelled; on a paid/shipped order the button does not appear; a direct tamper attempt server-rejects.
5. Notifications: place any order → a row appears in notification_outbox (service-role only). It will actually SEND only after the SMS/WhatsApp provider secrets + a cron ping to /functions/v1/notify-dispatch exist — until then rows just queue (this is expected, not a bug).
6. Admin → change an order status (e.g. Packed) → a second notification queues automatically with the new status and any courier/tracking in the payload.

## Phase 18 results — festival/offer campaigns, notifications admin + real scheduler (2026-12-27, complete)

- Migrations: `20261227101646/20261227101831_...phase18_campaigns_notifications_scheduler.sql` (two timestamp prefixes because the re-apply after a function-body bug got a fresh MCP filename — SAME migration, applied twice; treat the later one as canonical). `campaigns` (title/subtitle/festival_name/banner_path/cta_label/cta_href/start_at/end_at/sort_order/is_active) + `campaign_products` (position, CASCADE delete, PK campaign+product). RLS: anon+authenticated read only ACTIVE + IN-WINDOW campaigns (owner/manager read all via has_admin_role); campaign_products readable by all; NO direct write policies — writes only via SECURITY DEFINER RPCs; grants SELECT-only to anon/authenticated/service_role. RPCs (owner/manager gated, audited): admin_upsert_campaign (12 args, validates title ≤120, cta_href starts '/', end>start, 1–24 products all existing, DEDUPES duplicate picks keeping first position, replaces selection atomically), admin_delete_campaign, admin_update_notification_settings (dedicated writer for site_settings 'notifications' — admin_update_site_settings still rejects that key; per-key update-if-present, WhatsApp number 10–15 digits after stripping spaces/dashes/+, sender ≤60 chars). LESSON: first apply failed 42703 "column e.raw does not exist" (bad alias in the DISTINCT ON dedupe subquery) — rolled back clean, re-applied same filename with corrected query.
- SCHEDULER IS NOW WIRED (closes Phase 17 follow-up): pg_cron was ALREADY installed; enabled pg_net (CREATE EXTENSION, linter notes it's in public schema — acceptable). pg_cron job `shreeji_notify_dispatch` runs `*/5 * * * *` and uses net.http_post(url, body, params, headers, timeout_ms — that exact 5-arg signature) to POST the notify-dispatch function; URL read AT RUN TIME from site_settings 'notifications' field `dispatch_url`; empty = safe no-op. Job id 1 confirmed in cron.job. To finish setup the owner pastes `https://<project-ref>.supabase.co/functions/v1/notify-dispatch` into the Notifications panel (Phase 18b migration `20261227120000_phase18b_dispatch_url_setting.sql` added dispatch_url handling with a strict regex `^https://[a-z0-9]{20}\.supabase\.co/functions/v1/notify-dispatch# Project memory

## Product intent & audience

- SHREEJI: premium devotional fashion e-commerce store (React + Vite + Tailwind + Supabase). Tagline "Divine Craft, Timeless Grace". Radha Rani / Shri Krishna / Vrindavan theme, Gen-Z appeal, India market.
- Owner: shubhankparihar4@gmail.com — confirmed signed up AND auto-crowned owner (profiles.role = owner, verified 2026-12-25). Staff tab grants manager/order_staff roles.
- Catalogue: 4 categories (tshirts, oversized, hoodies, bags — each with theme_line used in Shop dropdown). Phase 5g CLEARED CATALOGUE at owner request (2026-12-26): 16 order-free products DELETED, 1 product with orders ARCHIVED (status='archived', is_published=false) per the never-delete rule. Storefront shows zero products until owner re-adds stock via Catalogue → + New product.
- Dashboard tabs (all live): Overview, Catalogue, Categories, Collections, Orders, Payments, Point of Sale, Coupons, Design requests, Homepage, Devotional Content, Media, Site Settings, Staff. Information pages tab REMOVED in Phase 6 — policy content is code-managed static pages.

## Master roadmap (owner's engineering brief — accepted 2026-12-25)

- Binding rules: audit before change; one phase at a time then report; no invented content ("to be added" placeholders); no dead buttons; never claim unrun tests — give manual checklist; reversible migrations via Supabase MCP apply_migration ONLY (markdown header, idempotent, on failure re-apply the SAME filename); products with orders are archived never hard-deleted; Edit tool for file edits (bash sed blocked); respond in English.
- Payments: NO gateway (owner refused Stripe). 3-method manual checkout (UPI recommended / WhatsApp enquiry / COD — all admin-toggled, UPI reference 12-digit dedupe, pending-verification workflow) — live since Phase 3.
- Money: integer rupees; effective price decided by ONE server function; sale ≤ selling ≤ MRP.
- Acceptance: tampered price rejected; double-submit → one order; duplicate UPI reference rejected; no Paid without admin verification; custom order can't produce before advance / dispatch before balance; staff can't open owner functions.

## Durable technical facts (verified, still true)

- admin_audit_logs columns: actor_user_id (NOT NULL), action, entity_type, entity_id (uuid-only), metadata (jsonb). has_admin_role takes text[].
- Multiple function overloads can silently coexist — PostgREST calls the LATEST pg_proc match. Before recreating an RPC, drop ALL overloads (pg_proc introspection via pg_get_functiondef).
- products.colours: jsonb array of plain strings (max 8), legacy `colour` text column kept as fallback. Sizes S/M/L/XL; stock per size, shared across colours.
- site_settings writes go through admin_update_site_settings(jsonb) — every key written ONLY when present in payload (unconditional writes null out unvisited keys; that 23502 bug was fixed 2026-12-26).
- Lint baseline: 2 accepted react-refresh warnings (auth.tsx:51, store-context.tsx:128); unused vars are errors; tsconfig lib < es2021 → NO replaceAll (use .replace(/_/g, ' ')).
- Supabase MCP only for DDL (apply_migration); RLS + 4 separate policies per table; grants in the same migration.

## Phase 8 results — multi-colour products, product-save fix, site-settings save fix, sidebar footer polish (2026-12-26, complete)

- ROOT CAUSE (products never saved): pg_proc showed TWO admin_create_product overloads; the latest match validated the category against `collections` instead of `categories` → every create failed with "The chosen category does not exist" (P0001), and no variants were made. Migration `20261226105831_20261226120500_fix_product_creator_and_settings_and_colours.sql` dropped BOTH old overloads (9- and 10-arg) and created ONE canonical 11-arg admin_create_product (validates against categories, creates size variants with stock 0–10000, inserts gallery images, first two sync image_url/hover_image_url, audited) + one 9-arg admin_update_product (trailing optional p_colours, NULL = unchanged) + recreated admin_update_site_settings with per-key IF v_x IS NOT NULL guards (fixes the 23502 null violation on section_visibility — saving one section no longer blanks the others).
- Migration `20261226105905_20261226120600_simplify_product_colours_to_text_list.sql`: p_colours is a plain jsonb ARRAY OF STRINGS (validated jsonb_typeof = string, extracted via #>> '{}'), not objects.
- Multi-colour feature: products.colours jsonb NOT NULL DEFAULT '[]'; admin NewProductForm + ProductEditor each have a colour chip editor (Enter or Add, case-insensitive dedupe, max 8, × to remove); create passes p_colour = first colour (legacy column) + p_colours; product page shows "Colours: A, B" with fallback to legacy "Colour: X" when the list is empty; Product type in products.ts gained colours?: string[] | null. Stock stays per-size (shared across colours) — no cart/checkout change.
- Sidebar footer polished: desktop footer card = full-width bordered "View storefront" link with Store + ArrowRight icons (hover: gold border, arrow nudges, icons go pink) + avatar initial block with role workspace label and truncated email (title attr). NEW mobile "View storefront" link spans both nav columns (lg:hidden) — previously the storefront link was desktop-only.
- Removed the redundant single "Colour" input from the create form (multi-colour editor replaces it); removed now-unused colour/setColour state and its reset call.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green (679.85 kB JS; existing large-chunk warning remains).

## Phase 8 manual test checklist (owner should run)

1. Admin → Catalogue → + New product: pick a category, add colours "Ivory" + "Saffron" (Enter or Add), enter stock, Create → product must appear (this previously always failed). Publish it.
2. Open the product on the storefront → colour line reads "Colours: Ivory, Saffron". Edit the product, remove a colour, save → product page updates.
3. Admin → Site settings: save ONLY the visibility section → announcements/social/contact must keep their saved values (no more blanking). Then edit announcements alone → visibility stays intact.
4. Admin sidebar (desktop): footer shows a bordered "View storefront" button with icons + an "Owner workspace / your email" block; on phone width the nav grid shows a full-width View storefront link.
5. Legacy products with only the old single colour still show "Colour: …" (no crash on empty colours list).

## Phase 9 results — storefront image sync fix, sidebar pin fix, real error messages (2026-12-26, complete)

- ROOT CAUSE (pictures not synchronized): the admin pipeline stores STORAGE PATHS (e.g. products/tee-123.jpg) in products.image_url/hover_image_url, but most storefront render sites used the raw value as an <img src> — paths are not URLs, so pictures never displayed even though saves succeeded. NEW helper `productImageUrl(value)` in products.ts (passes through real http/data URLs, otherwise builds the site-media public URL via createMediaUrl). Applied at EVERY render site: CatalogUI card (main + hover), Header Vrindavan menu thumbs + trending, QuickViewModalDb, SearchOverlay, CustomizePage picker, CustomOrdersAdmin (list + ticket), OrderPages line items, ProductDetailPage fallback. ProductDetailPage gallery/product_images + admin editors already used createMediaUrl correctly.
- DB verified sound this phase: exactly ONE definition each of admin_create_product (11-arg, validates categories, creates variants), admin_update_product, admin_update_site_settings; EXECUTE granted to anon(?)—actually 3 grantees incl. authenticated; 5 categories exist (incl. owner-added 'topgirls'); 0 products/variants/images. A psql-level smoke test of admin_create_product fails 'Not authorized' — EXPECTED (test session cannot impersonate the owner's auth.uid()); do not treat as a bug.
- adminShared.friendlyError(error?) now surfaces the server's real message when given the error object (AdminPage local wrapper forwards it; create-product + save-product wired first). Generic message only when no error passed. This makes any future save failure diagnosable on screen instead of a dead-end.
- Sidebar glitch fixed: nav was sticky but the storefront/owner footer below it scrolled independently (they drifted apart). The WHOLE aside is now one sticky unit (lg:sticky lg:top-0 lg:max-h-[calc(100vh-81px)] lg:overflow-y-auto lg:self-start); nav's own lg:sticky removed. Mobile nav + View storefront link unchanged.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 9 manual test checklist (owner should run)

1. Hard-refresh the admin page (Ctrl+Shift+R) — the "does not provide an export named productImageUrl" browser error is gone.
2. Catalogue → + New product → create with a photo, 2 colours, stock → then tick Published → open /shop: the product appears WITH its picture (this was the broken sync).
3. Scroll the admin page up and down: nav, "View storefront" button, and Owner workspace block now move together as one fixed sidebar; footer never drifts out of view.
4. If a product save ever fails again, the message now shows the real server reason instead of a generic line — send that text if you need help.

## Phase 10 results — product creation actually fixed (server crash), media pipeline confirmed working (2026-12-27, complete)

- ROOT CAUSE (products still not added, found by impersonated end-to-end test): admin_create_product crashed INSIDE the FOR-loop variant insert with `42883: operator does not exist: text ->> unknown` (plpgsql loop-variable over jsonb_array_elements misbehaving on this server, even though the function text looked correct). Audit trail showed ZERO create_product attempts ever succeeded — every owner attempt died at this crash and the form showed only a generic error. Migration `20261227100000_rebuild_admin_create_product_setbased.sql` rebuilds the function with identical name/args/validation but SET-BASED `INSERT ... SELECT` over `jsonb_array_elements` (validation in WHERE clauses, GET DIAGNOSTICS for row count) — the loop pattern is gone. Also dropped the temporary zz_loop_probe helper and re-asserted REVOKE/GRANT hygiene.
- VERIFIED with the owner's identity in-session (BEGIN ... ROLLBACK, nothing persisted): create succeeds, returns an id, variants + gallery + audit written. Products can now actually be saved from the admin form.
- Media tab pipeline CONFIRMED WORKING end-to-end: audit log shows the owner's four collection-slot set_media saves reached the DB (collection_tshirts/hoodies/oversized/bags + home_hero + story_image + vrindavan_banner, all is_active=true), site-media bucket is public=true, RLS policies allow admin writes, and homepage reads them via createMediaUrl. If a slot image "is not updated" on the site, it is display-position mapping (e.g. which homepage section uses which slot), NOT a save failure.
- LESSON (add to durable facts): a migration whose function body LOOKS right can still crash at runtime — always smoke-test admin RPCs impersonating the owner (set_config request.jwt.claims + SET LOCAL ROLE authenticated inside BEGIN/ROLLBACK) before reporting a save path as fixed.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 10 manual test checklist (owner should run)

1. Admin → Catalogue → + New product → fill name, category, price, colours, stock, optional photo → Create → SUCCESS message and the product appears in the list (this is the fix — previously always failed).
2. Tick Published → Save → open /shop → the product and its picture appear.
3. Media tab: re-save any slot image → hard-refresh the homepage (Ctrl+Shift+R) → the new picture shows in its section. If a section does not change, tell me WHICH section — that would be a slot-mapping issue, not a save issue.
4. Site settings: save announcements / social / contact / visibility separately → reload the site → each change appears and nothing else blanks out.

## Phase 11 results — demo white tee created, scroll reveal animations (2026-12-27, complete)

- Demo product created server-side as the owner via the REAL RPC path (proves the Phase 10 fix end-to-end): 'Pure White Tee (Demo)', slug pure-white-tee-demo, tshirts category, ₹799 / MRP ₹1099, colour White, sizes S/M/L/XL with stock, published. Photos are full Pexels URLs stored in image_url/hover_image_url — productImageUrl passes URLs through unchanged, so they render correctly. Initial create wrote colour text into image_url (update-RPC arg order: after p_vrindavan_collection come p_image_url/p_hover_image_url, NOT colour/theme_line) and left gallery rows with URL paths (gallery only supports storage paths) — both repaired, bad gallery rows deleted.
- NEW src/components/Reveal.tsx: IntersectionObserver scroll-reveal wrapper (fade + rise 24px, 700ms, stagger via delay prop, degrades to visible if IO unavailable, respects prefers-reduced-motion via global rule).
- HomePage: sections below the fold now reveal on scroll — collections heading + 4 cards (staggered 90ms), The edit heading, customize split (140ms on preview), style cards (staggered 110ms) + placeholder note, Vrindavan band + product panel, story split (staggered), why cards (staggered 90ms), newsletter panel. Hero keeps its existing fade-up choreography.
- Verified: typecheck clean, lint 0 errors / 2 accepted Fast Refresh warnings, build green.

## Phase 11 manual test checklist (owner should run)

1. Open /shop: 'Pure White Tee (Demo)' appears with its photo; hover shows the second photo. Open its product page — picture, ₹799, White colour, all four sizes with stock.
2. Scroll the homepage slowly: sections and cards now fade-and-rise into view as you reach them, cards stagger one after another; respect reduced-motion (system setting) = content appears instantly.
3. Remove the demo any time: Admin → Catalogue → find 'Pure White Tee (Demo)' → Delete.

## Phase 12 results — Amazon-style full product upload/edit (2026-12-27, complete)

- Migration `20261227120000_extend_product_functions_all_fields.sql`: BOTH product RPCs extended with trailing optional params (audience, design_story, shloka_text, shloka_transliteration, shloka_translation, shloka_source, fabric, gsm, fit, print_method, wash_care, country_of_origin; theme_line/description also added to update). Existing argument positions UNCHANGED — all prior callers keep working. Create defaults: audience 'unisex', country 'India'; text blank → NULL; update semantics: OMITTED (NULL) = keep existing, EMPTY STRING = clear the field (owner can remove a line from the product page). Validation: audience in men/women/unisex, GSM 0–1000. Old overloads dropped; REVOKE/GRANT hygiene re-asserted.
- LESSON (first apply attempt failed): a grant statement listing one param short of the function's real signature fails with 42883 "function does not exist" AFTER the CREATE ran — the whole migration rolled back cleanly. Count grant-signature params against the CREATE every time.
- Smoke-tested BOTH RPCs impersonating the owner inside BEGIN/ROLLBACK: create with all detail fields OK (audience/country/colours/slug/variants verified), update with empty-string shloka_text cleared it, omitted fabric/gsm kept, audience switch men OK, no test data left behind.
- Admin UI: NewProductForm gains "Who is it for" select (default Unisex) and two collapsible sections — Sacred details (design story, shloka + transliteration/translation/source) and Specifications (fabric, GSM, fit, print method, wash care, country default India). ProductEditor gains a collapsible "Product page details" panel editing ALL the same fields, seeded from the product row; save passes all fields to admin_update_product (empty box = clears the field on the page). Admin products query + ProductRow type extended with the new columns.
- ProductDetailPage needs NO changes — it already renders every one of these fields with sensible fallbacks (fit 'Regular — see size guide' / 'One size tote' for bags; hidden sections when blank).
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 12 manual test checklist (owner should run)

1. Admin → Catalogue → + New product: open the Sacred details and Specifications fold-outs, fill shloka + fabric + GSM, create → then Edit the product → every value you entered appears in the details panel; save unchanged → product page shows the shloka section and fabric/GSM rows.
2. Edit the product, EMPTY the wash care box, Save → open the product page: the Wash care row is gone (empty box = remove that line).
3. Change "Who is it for" to Women → product page audience label updates.
4. Leave a new product's optional sections untouched → page still renders fine with defaults (Unisex, India, "Regular — see size guide", description fallback "Full description to be added.").

## Image sync fix — homepage media and product gallery (2026-12-27, complete)

- ROOT CAUSE 1: homepage collection image lookup rebuilt the storage slot from the editable card label (`collection_${label}`), so changing a card label made its uploaded image disappear and fall back to the placeholder. It now always uses the fixed `card.slot` (`collection_tshirts`, `collection_oversized`, `collection_hoodies`, `collection_bags`) while labels remain editable.
- ROOT CAUSE 2: product detail gallery trusted `product_images` rows before the current `products.image_url` and `hover_image_url` fields. If those sources drifted, the page could show an old photo after a replacement. The page now puts the current main and second product image fields first, removes duplicate gallery entries, appends any additional gallery images, and resolves both storage paths and direct URLs consistently.
- Database audit confirmed the current Radha Rani White Tee has the two expected current image paths in both product fields and gallery rows; no database migration was needed.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Image sync manual test checklist

1. Admin → Media: replace T-Shirts or Oversized image, then open the homepage and confirm the matching card changes even if its homepage label has been edited.
2. Admin → Catalogue → Edit a product → Photos: replace or reorder the first two photos, save, then hard-refresh the product page. Main image and second thumbnail must match the current first and second photos.
3. Confirm extra photos beyond the first two still appear after the current main and second images.

## Phase 13 results — Vrindavan homepage shopping and trust experience (2026-12-27, complete)

- The homepage Vrindavan block now uses the uploaded `vrindavan_banner` media asset; previously it always used the built-in fallback image and ignored the owner-uploaded banner.
- Redesigned the block for an easier shopping decision: devotional message and verse on the left, a focused featured-products panel on the right, one primary collection action, a secondary delivery-information link, and a clear empty state when no products are flagged for Vrindavan.
- Added an honest trust strip driven by real store capabilities: Pan-India delivery and returns links always show; UPI verification, WhatsApp support, and COD appear only when enabled in payment settings. No fake reviews, ratings, urgency, or unsupported guarantees were added.
- Product cards retain real images, prices, MRP, sale/stock indicators, wishlist, quick view, and product-page links. The full collection remains available through the “See all” action.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 13 manual test checklist

1. Admin → Media → replace “Vrindavan section banner”; open the homepage and confirm the new artwork appears behind the Vrindavan section.
2. Mark one or more products as Vrindavan in Catalogue; confirm the block shows their real images, price, MRP, stock state, Quick view, wishlist, and working product links.
3. Open the block on a phone-width screen; confirm the message, products, collection button, and trust links are easy to read and tap.
4. Admin → Payments: toggle UPI, WhatsApp, or COD; refresh the homepage and confirm each corresponding trust item appears or disappears accurately.
5. Remove the Vrindavan flag from all products; confirm the block shows the helpful “collection is being prepared” state and the Browse the shop button works.

## Phase 14 results — order-flow image sync, UPI QR codes, image loading speed (2026-12-27, complete)

- ROOT CAUSE (cart/checkout/confirmation pictures missing): cart items save the RAW storage path in imageUrl (set in productToCartItem), and CartPage, CartDrawer, CheckoutSummary, and OrderPages line items rendered it directly — no productImageUrl translation. Fixed at ALL four sites; also CustomizePage base-product picker (was raw p.image_url) and explicit width/height added to CatalogUI cards, cart/checkout/confirmation thumbs, CustomizePage, and the homepage hero (prevents layout jump while loading).
- NEW src/lib/upi.ts: buildUpiIntentLink(vpa, payee, amount, note) — the single UPI intent builder (was duplicated inline in OrderPages).
- NEW src/components/UpiQr.tsx: UpiQrCard renders a real scannable UPI QR (qrcode lib, generated client-side to a data URL, maroon-on-white, errorCorrectionLevel M). Amount comes from the server order total / checkout totals; VPA + payee from admin payment settings. Graceful loading skeleton and failure state ("use the pay button below").
- Checkout: selecting UPI (and UPI enabled + VPA present) shows UpiQrCard inline in the payment section with the order total encoded. Summary thumbs use productImageUrl.
- Order confirmation: UpiReferencePanel now shows UpiQrCard (note = order_number) above the 12-digit reference form, plus the existing "Open a UPI app to pay" intent link. WhatsApp/COD flows unchanged. Track-order page shares OrderView, so item images are fixed there too.
- Image speed: product-detail main image and homepage hero load eager + fetchPriority="high"; everything below the fold already lazy-loads. Browser reuses cached images across pages because URLs are stable.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings (UpiQr's helper moved to lib/upi.ts to stay in baseline), build green. qrcode + @types/qrcode added to dependencies.

## Phase 14 manual test checklist (owner should run)

1. Admin → Payments: turn UPI ON and fill UPI ID + payee name; enable WhatsApp/COD as desired.
2. Add any product to the cart → open the cart drawer and the full cart page → product photo shows correctly in both (previously broken).
3. Go to Checkout → the "Your Order" summary shows the photo; select UPI → the QR code appears immediately with the order total.
4. Fill name / 10-digit mobile (starts 6–9) / address / pincode → Place Order → confirmation page shows the QR again with the exact amount and order number.
5. Scan the QR with any UPI app (GPay/PhonePe/Paytm) → app opens with SHREEJI's UPI ID and amount pre-filled (complete or cancel — order stays).
6. Enter any 12 digits → Submit reference → "Reference received." Enter the SAME 12 digits again → rejected (one reference per order).
7. Admin → Orders: the order appears with payment method UPI and status pending until you verify.
8. Repeat once each with WhatsApp and COD selected → confirmation shows the WhatsApp button / COD message instead of the UPI panel.
9. Browse /shop and open product pages → pictures appear quickly, page does not jump while loading.

## Phase 15 results — coupon Apply button, honest totals, payment-flow hardening, mobile checkout (2026-12-27, complete)

- Migration `20261227130000_preview_coupon_function.sql`: new SECURITY DEFINER `preview_coupon(p_code, p_subtotal)` returns jsonb {valid, message, discount, code, kind}. Same validation rules as place_order's coupon block (active, case-insensitive, min_order_value on subtotal, floor for percent, capped at subtotal). REVOKE PUBLIC; GRANT anon + authenticated (guest checkout). Smoke-tested impersonating anon: valid (RAM 99% on 1200 → 1188), lowercase 'ram' works, invalid code and below-minimum return friendly messages.
- Checkout coupon UI rebuilt: input + Apply button (Enter key works, ticket icon, Checking…/Applied states), green success line with the code, red friendly error line, Remove coupon link. Coupon discount now shows as its own green row, total shows struck-through pre-discount amount.
- IMPORTANT: display totals now mirror the server exactly — shipping (free ≥ 999) and the COD minimum are computed on the POST-DISCOUNT payable amount (server computes COD min on subtotal − discount). Previously UI showed shipping on pre-discount subtotal, which could disagree with the server's total and block COD wrongly. UPI QR at checkout now encodes the discounted total.
- place_order error messages now surface verbatim when they are customer-actionable (stock, coupon, COD minimum, availability, invalid phone/pincode) instead of the blanket "could not place order" — capitalised first letter. Unknown errors keep the generic message (no internal leakage).
- Mobile checkout: sticky bottom bar (above the site nav, lg:hidden) always shows the live Total (with strike-through when discounted) + Place Order button; the in-summary Place button renders only on desktop. Form gets bottom padding so nothing is hidden under the bar. Cart/checkout/confirmation pages fully responsive at all widths.
- UPI/WhatsApp/COD flows verified against the server function: all three validated per payment_settings toggles, COD min enforced server-side on post-discount amount, WhatsApp confirmation link prefilled on the confirmation page, UPI QR + 12-digit dedupe on confirmation. No server changes needed this phase beyond preview_coupon.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green. Server smoke test of preview_coupon passed (no data left behind; existing coupon 'RAM' untouched).

## Phase 15 manual test checklist (owner should run)

1. Checkout with something in the cart: type RAM in the coupon box → Apply → green "Coupon applied — you save ₹…" appears, discount row shows, total drops, QR (if UPI selected) encodes the discounted total.
2. Type a wrong code → Apply → friendly red message; the order can still be placed (server re-validates).
3. Remove coupon → totals return to pre-discount.
4. COD: set a COD minimum in Admin → Payments higher than the payable total → COD radio is disabled with the reason shown; lower it → COD selectable and ordering works end to end (confirmation shows the COD message).
5. WhatsApp: place an order with WhatsApp selected → confirmation page shows the "Open WhatsApp" button with order details prefilled.
6. UPI: place an order → QR shows at checkout AND on confirmation; submit a 12-digit reference → accepted; same digits again → rejected.
7. Phone width: checkout shows the summary on top, sticky Total + Place Order bar at the bottom at all times; nothing hidden; place an order from the sticky bar.
8. Server-side trust check: try ordering with an out-of-stock quantity (edit quantity after another tab buys out stock) → clear message naming the product, no silent failure.

## Phase 16 results — order placement fixes for UPI, WhatsApp and COD (2026-12-27, complete)

- Migration `20261227084750_20261227140000_harden_order_payment_handoffs.sql` (applied): place_order recreated with (1) configuration guard — UPI order when upi_vpa empty or WhatsApp order when whatsapp_number empty raises '… is not configured yet' (enabled-but-unconfigured methods can no longer create dead-end orders); (2) coupon code btrim'd in both the lookup and the stored value. get_order_for_token recreated to ALSO return payment_method in its jsonb (needed by the confirmation page). Grants unchanged: place_order → anon + authenticated; get_order_for_token → service_role only.
- CheckoutPage fixes: address line 1 rule relaxed to trim().length < 3 (the screenshot bug — "1220" was rejected because the client demanded 5+ chars while the server only requires non-empty; message now "Enter a house number and street."). Availability = enabled AND configured (upiAvailable/whatsappAvailable require non-empty VPA/number; codAvailable = toggle). fallbackMethod chain upi → whatsapp → cod(!codBlocked); useEffect re-routes only when the current method is unavailable AND a fallback exists. COD radio hint when blocked by a valid coupon: "Available on orders above ₹X after discounts — remove the coupon to use COD". 'not configured yet' added to the known customer-actionable error map. canSubmit = Boolean(fallbackMethod) on both summaries + sticky mobile bar.
- OrderPages fixes: confirmation page now keys UPI panel / WhatsApp panel / COD message off the SAVED order.payment_method (returned by the lookup) instead of the URL ?method= param — editing the URL can no longer show the wrong payment step; the now-unused URL read was deleted. WhatsApp wa.me link prefixes 91 ONLY for 10-digit stored numbers (admin may store 12+ digit format). "Track this Order" button now carries the token (was a dead link to /track-order?order=).
- Verified server-side with impersonated anon smoke tests inside BEGIN/ROLLBACK (nothing persisted): UPI order OK (699+79 shipping), WhatsApp OK, COD OK, address line1 "1220" accepted; coupon 'ram' (lowercase, spaces) path validated via preview_coupon; COD with coupon RAM on a ₹699 cart correctly REJECTED ("minimum 499" — post-discount ₹7 is below the floor) while the same cart without coupon passed; coupon+UPI on a 2-item cart OK (subtotal 1398, discount 1384, total 93).
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings, build green.

## Phase 16 manual test checklist (owner should run)

1. Retry the exact order from the screenshot: address line "1220" (+ city/state/pincode) → accepted, order places.
2. Place one order per method — UPI (QR at checkout + confirmation, 12-digit reference accepted, duplicate rejected), WhatsApp (Open WhatsApp opens chat to 8959578460 with order text), COD (confirmation shows the keep-₹X-ready message).
3. On any confirmation page, edit the URL to add &method=upi (or the other values) → the payment panel shown does NOT change (it follows the saved order).
4. With a 99% coupon (RAM): any cart whose payable after discount falls below ₹499 → COD radio disabled with the "remove the coupon" hint; UPI still selectable and works with the coupon.
5. Admin → Payments: leave UPI enabled but CLEAR the UPI ID → checkout shows only WhatsApp/COD; place_order still refuses a direct UPI attempt server-side. Restore the UPI ID afterwards.
6. Confirmation page → "Track this Order" opens the tracking page pre-filled with this order.

## Phase 17 results — order history, printable invoice, notification pipeline (2026-12-27, complete)

- Migrations: `20261227090349_20261227100000_phase17_order_history_notifications_outbox.sql` (notification_outbox table + queue_order_notification trigger on shipment_events + 'notifications' settings row; extended site_settings_key_check allowlist to accept 'notifications' — first apply failed on that check and rolled back clean, re-applied same filename); `20261227091700_20261227101500_phase17b_enrich_order_lookup_invoice_fields.sql` (get_order_for_token now returns email, payment_reference, per-item mrp + sku; first apply failed on jsonb_agg ORDER BY placement — ORDER BY goes AFTER the closing paren of jsonb_build_object, re-applied same filename); `20261227103000_phase17c_lock_notification_outbox_grants.sql` (REVOKE ALL from anon/authenticated/PUBLIC on the outbox — default broad grants existed despite RLS; now service_role only, verified via role_table_grants).
- Notification pipeline: every shipment_events INSERT (order placed, payment verified, packed, shipped, out for delivery, delivered, cancelled, return, exchange, refund — fires for ALL writers incl. admin_update_order_status / admin_verify_payment) queues a row in notification_outbox with normalized customer phone (91 prefix for 10-digit mobiles) and payload {order_number, status, note, customer_name, total, courier_name, tracking_number}. Unique dedupe index (customer_phone, md5(kind|order|status|note)) + ON CONFLICT DO NOTHING → replays never double-send. notify-dispatch edge function (DEPLOYED, verify_jwt=false, entry in config.toml) claims up to 25 oldest undelivered rows, composes friendly per-status messages, sends via SMS provider (SMS_PROVIDER_API_KEY/URL/TEMPLATE_ID/SENDER_ID env vars, Msg91-style flow API) and/or WhatsApp Cloud API (WHATSAPP_API_TOKEN/WHATSAPP_PHONE_NUMBER_ID) and a [Owner copy] WhatsApp to settings.owner_whatsapp_number; marks dispatched_at, retries failures (attempts < 8), generic error responses only. CRON: NO scheduler is wired yet — dispatch runs when the function is POSTed (needs a Supabase cron schedule or external ping later).
- Notifications settings row in site_settings (key 'notifications'): customer_sms_enabled true, customer_whatsapp_enabled false, owner_whatsapp_enabled true, owner_whatsapp_number '' (owner sets own number + toggles later; dashboard UI for it NOT built this phase).
- Order history: NEW src/pages/OrderAccountPages.tsx with OrderHistoryPage (/account/orders), OrderDetailPage (/orders/:orderId), InvoicePage (/invoice/:orderId). History reads orders + nested order_items via existing owner-scoped RLS (no schema change); each card shows number, date, payment method, StatusPill, total, item thumbs, tracking line; actions: View details, Invoice, Cancel order (only status new/payment_verification AND unpaid — matches existing UPDATE policy; friendly error otherwise). Detail page shows the 8-step timeline, updates list (status + note + time), tracking, items, address. Routes registered in App.tsx; header top bar + mobile menu + account page link to /account/orders ("Open full order history" button on /account).
- Invoice: printable paper-style invoice (SHREEJI brand header, TAX INVOICE, order number + date, billed-to block with email, payment method/status/UPI ref/courier/tracking, item table with SKU + GST-inclusive amounts (prices treated as GST-inclusive at 5% — provisional, revisit before real GST filing), totals with discount/coupon/shipping, GST breakdown line, footer). /invoice/:id accepts BOTH the order id (signed-in, RLS-scoped) AND the guest_token (from confirmation link, via order-lookup edge function) — guest confirmation page now has an Invoice button. Browser print dialog auto-opens after load; "Print / Save as PDF" button; print CSS strips chrome.
- Smoke-tested end-to-end (test rows then DELETED incl. order, items, payments, events, outbox rows; stock restored +1): order created via place_order → 'new' notification queued automatically; shipment_events INSERT 'packed' → second notification queued; duplicate INSERT deduped; phone normalized 9876543210 → 919876543210. LESSON: execute_sql single statements auto-commit — BEGIN/ROLLBACK does NOT span tool calls; multi-step tests that mutate data must run as ONE statement (DO block) or be cleaned up manually.
- NOTE for owner: SMS/WhatsApp will NOT actually send until (1) SMS/WhatsApp provider secrets exist (ask Bolt support to set SMS_PROVIDER_API_KEY etc. or use the dashboard), (2) a cron schedule POSTs /functions/v1/notify-dispatch every few minutes, (3) owner_whatsapp_number is set in site_settings 'notifications'. Until then outbox rows queue safely and retry.
- Verified: typecheck clean, lint 0 errors / 2 accepted warnings (OrderAccountPages has eslint-disable react-refresh header for its exported StatusPill/labels), build green (753 kB JS).

## Phase 17 manual test checklist (owner should run)

1. Sign in → Account → "Open full order history" (or header "My Orders") → /account/orders lists your orders with thumbnails, status pills, totals.
2. Open any order → View details → timeline, updates, tracking, items, address all render; "View invoice" opens the paper invoice; "Print / Save as PDF" opens the browser print dialog (choose Save as PDF).
3. Guest flow: place an order (or use an old confirmation link) → confirmation page now has an Invoice button → opens the same printable invoice without signing in.
4. History card "Cancel order" on a new/unpaid order → status flips to cancelled; on a paid/shipped order the button does not appear; a direct tamper attempt server-rejects.
5. Notifications: place any order → a row appears in notification_outbox (service-role only). It will actually SEND only after the SMS/WhatsApp provider secrets + a cron ping to /functions/v1/notify-dispatch exist — until then rows just queue (this is expected, not a bug).
6. Admin → change an order status (e.g. Packed) → a second notification queues automatically with the new status and any courier/tracking in the payload.

 — the sandbox cannot read VITE_SUPABASE_URL, so the URL could not be auto-filled; could not verify the field-value regex matches the real ref length, owner should confirm paste succeeds).
- Admin UI: NEW src/components/CampaignsAdmin.tsx — "Festivals & Offers" tab (Catalogue nav group, PartyPopper icon, manager+): create/edit form (title, festival name, subtitle, CTA label+link, datetime-local start/end with empty = always-on, position, live toggle, banner upload via uploadCampaignBanner to site-media `campaigns/` folder) + product picker (search, checkbox add, up/down reorder, × remove, max 24, shows price/stock/hidden flag) + list with Live/Off pills, window label, product count, delete confirm. AdminPage: Tab union + TAB_TITLES + navGroups + ternary renderer extended; CampaignsAdmin gets products from existing loadData ProductRow[]. NEW src/components/NotificationsAdmin.tsx — "Notifications" tab (Website group, BellRing): three toggles (customer SMS, customer WhatsApp, owner WhatsApp copy), owner_whatsapp_number, sender_name, dispatch_url field with dashboard instructions; loads site_settings row 'notifications' directly (public read), saves via admin_update_notification_settings.
- Storefront: NEW src/lib/campaigns.ts — fetchActiveCampaigns (campaigns + campaign_products(product_id, position)), fetchAdminCampaigns (nested products for the picker), uploadCampaignBanner, resolveCampaignProducts (position order, only published+active products), isCampaignLive, campaignWindowLabel, campaignBannerUrl (URL passthrough or createMediaUrl). HomePage: fetchActiveCampaigns added to the Promise.all (catch → [] so homepage never breaks on campaign errors); liveCampaigns memo filters to campaigns with ≥1 resolvable product; renders AFTER "The edit" section, BEFORE customize: indigo band with optional banner image at 30% opacity + gradient, festival eyebrow, title, subtitle, window label, optional CTA button, ProductCarousel of the picks with existing quick-view. Campaigns with zero available products render nothing (no empty section).
- Smoke-tested impersonating the owner (NOTICE output confirmed; single auto-committing DO block — cleaned up manually after): create → row + 2 product links positions 0,1; update with a duplicate pick → deduped to 2 rows; bad link/bad window/empty products/ghost product all rejected with friendly messages; notification settings partial update normalized '+91 98765-43210' → '919876543210' and preserved other keys; short number rejected. Test campaign + test audit rows DELETED; notifications row restored to defaults (owner_whatsapp_number '', sender_name 'SHREEJI').
- Verified: typecheck clean, lint 0 errors / 2 accepted baseline warnings, build green (778 kB JS).
- Still REQUIRED before messages actually send: (1) paste dispatch_url in Notifications panel, (2) provider secrets (SMS_PROVIDER_*, WHATSAPP_*), (3) owner_whatsapp_number. Until then outbox rows queue and retry — the cron job no-ops on empty dispatch_url.

## Phase 18 manual test checklist (owner should run)

1. Admin → Festivals & Offers → + New campaign: title "Janmashtami Grace", pick 2–3 products (search box, arrows to reorder), set Shows from yesterday / Shows until next month, Save → "Campaign created" and the block appears Live in the list.
2. Open the homepage: between "The edit" and "Design your own" the campaign band shows with your title, products in the order you set, quick view and product links working, CTA button (if set) navigating.
3. Edit the campaign: change position number to 0 → homepage order of multiple campaigns changes; toggle Campaign is live OFF → the block disappears from the homepage but stays in the admin list as Off.
4. Set Shows until to a past date → block disappears (window over) and the list pill shows Off.
5. Delete the campaign (confirm) → gone from admin AND homepage; its products are untouched.
6. Notifications tab: toggle "WhatsApp to customers" on + save → reload the page, toggle still on; enter a bad number (e.g. 123) → clear red error, nothing saved; enter 919876543210 + save → accepted.
7. Dispatch address: paste a WRONG URL → red error with the exact expected format; paste the real one from Supabase dashboard → saved, and within 5 minutes any queued notification rows get dispatched_at set (once provider secrets exist).
8. Campaign with a product later archived/unpublished → that product silently drops out of the homepage block (never a broken card).

## Pending owner content

- Real product artwork (Media tab), shlokas with sources (Devotional Content tab), policy/legal texts (static code pages), UPI ID + WhatsApp number + COD rules (Admin → Payments), courier + SMS provider decisions.

## Phase 18c results — image loading speed pass (2026-12-27, complete)

- Preconnects: index.html now preconnects + dns-prefetches https://images.pexels.com (placeholder art) BEFORE the font stylesheet, so the first Pexels image request no longer pays a DNS+TLS penalty. Title also corrected from "Wear Your Devotion" to "Divine Craft, Timeless Grace" (SPEC brand rule).
- NEW src/lib/perf.ts: warmStorageConnection() — injects a <link rel="preconnect"> for the Supabase storage origin (derived from VITE_SUPABASE_URL at runtime) in main.tsx before React mounts; try/catch, idempotent via querySelector guard.
- On-demand hover image (BIGGEST WIN): DbProductCard previously downloaded the hover photo for EVERY card on page load (~2x image traffic on shop/home). Now hoverArmed state (set on first mouseenter/touchstart) gates rendering of the hover <img>, plus a warm-up via new Image() so the crossfade stays instant on first hover. Touch devices arm only when touched — phones no longer pay for hover photos at all.
- decoding="async" added to all storefront content images: product cards (main+hover), Header menu banner + thumbs + trending panel, homepage collection cards, campaign banner, style cards, Vrindavan banner, story image, product gallery thumbnails, QuickView modal, search results, cart drawer, cart page. Missing width/height added (menu thumbs 40x40, trending 200x200, search 56x70, quick view 800x1000, homepage cards 800x1026/800x1000) to stop layout shift. Hero + product-detail main image kept eager + fetchPriority="high".
- CACHING (migration `20261227130000_phase18c_image_cache_headers.sql`): first apply failed 42703 (cache_control is NOT a column of storage.objects on this server — it lives INSIDE the metadata jsonb as 'cacheControl'); re-applied SAME filename using jsonb_set(metadata,'{cacheControl}','"31536000"'). Existing objects in site-media/design-requests/custom-artwork set to 1-year immutable cache; BEFORE INSERT trigger trg_storage_cache_control (SECURITY DEFINER fn, EXECUTE revoked from PUBLIC/anon/authenticated, owner postgres) gives every future upload the same. Safe because every upload uses a unique filename (Date.now suffix) — immutable never serves stale images. Reversible by re-running with the old value '3600'.
- Deliberately NOT adopted: Supabase image transformations / srcset (cannot verify transformations are enabled without probing the project URL from the sandbox; would risk breaking every product image blind). Candidate for a carefully-tested later phase.
- Verified: typecheck clean, lint 0 errors / 2 accepted baseline warnings, build green.
- NOTE: .bolt/memory.md has a mid-file duplication (phase-18 section header repeats ~line 214 with the whole file content re-embedded) — pre-existing from a prior session's streaming failure, harmless to app, worth a cleanup pass someday.

## Phase 18c manual test checklist (owner should run)

1. Hard-refresh the homepage (Ctrl+Shift+R) twice — second load should feel noticeably faster; DevTools Network tab shows images served from cache (no re-download) on repeat visits.
2. Open /shop with several products: Network tab initially downloads ONE photo per card (not two). Hover a card on desktop → second photo appears with the same crossfade as before; touch a card on mobile → photo appears without scrolling jank.
3. Scroll the homepage and shop grid — no visible layout jumping as images arrive.
4. Open a product page — main photo loads first and sharp, gallery thumbnails lazy-load below.
5. Cart drawer and cart page thumbnails still show correctly after the attribute changes.

## Phase 18d results — SEO: page titles, link previews, structured data, sitemap/robots (2026-12-27, complete)

- NEW src/lib/seo.ts: useSeo({title, description, image?, jsonLd?}) hook — sets document.title, meta description, og:title/description/url/image, twitter:title/description/image and a canonical link (upsert idempotent, per-route); jsonLd injected as a <script type="application/ld+json"> REMOVED on unmount so navigating away cleans up.
- ProductDetailPage: title "{Product name} — SHREEJI"; description from product.description with brand fallback; og:image = main product photo; JSON-LD schema.org Product (name, description, image, brand SHREEJI, colour, Offer INR price = server effective price, InStock/OutOfStock from stockState, NewCondition). Shop listing pages (all category/audience/Vrindavan/collection/search routes render through ProductListing): title "{Page title} — SHREEJI" or Search query variant; description from the page intro. HomePage: brand title + tagline description.
- public/sitemap.xml: 22 static URLs (home, shop, vrindavan, 4 categories, 3 audiences, customize, about, contact, all policy pages) with changefreq/priority — product URLs intentionally NOT listed because the catalogue is empty and slugs change; add them when products ship. public/robots.txt: allows all, disallows /admin, /cart, /checkout, /account, /orders/, /invoice/, /order-confirmation, /track-order, /wishlist; Sitemap line points at the bolt.host domain.
- Static index.html og:image still points at bolt.new default — replaceable later with a real brand banner (needs an owner-uploaded image).
- Verified: typecheck clean, lint 0 errors / 2 accepted baseline warnings, build green (sitemap.xml + robots.txt land in dist/).

## Phase 18d manual test checklist (owner should run)

1. Visit the shop, open a product, go back to the homepage — the browser tab title changes per page ("Shop All — SHREEJI", product name, brand on home) and never stays stuck on an old title.
2. Paste a product page URL into WhatsApp or a social post — the link preview should show the product name, description and its photo (some platforms cache previews; use their debug/refresh tools if an old preview shows).
3. Open view-source on a product page and search "ld+json" — a Product block with the INR price is present; navigate away and it is gone.
4. Visit /sitemap.xml and /robots.txt — both load; robots.txt lists the private pages as Disallow.

## Brand color cleanup (2026-12-27, complete)

- Verified the palette was ALREADY migrated: tailwind "indigo" class names map to --theme-maroon CSS variables (100 21 47 = #64152F SPEC maroon), so all indigo-* classes render maroon — no mass rename needed; peacock (22 60 72 = #163C48), gold, pink, ivory/cream all from SPEC values.
- FIXED the last real leftovers in index.html: theme-color #17264B (old dark indigo) → #64152F maroon; description "Wear Your Devotion" → "Divine Craft, Timeless Grace"; og/twitter image replaced bolt.new default with the shipped Shreeji_Divine_Craft_Logo.png (absolute URL on the bolt.host domain); og:title/description + twitter:title/description added. Per-page useSeo overrides these at runtime on every storefront route.
- Build green after the change.


## Phase 18e: Server-side rate limiting (2026-12-27, complete)

- SPEC security section requires rate limits on login, tracking, coupons, orders and UPI reference submission. Login is already covered by Supabase Auth's built-in password sign-in throttling; tracking (order-lookup) is an edge function behind auth/token, left as-is.
- Migration 20261227150000_rate_limit_public_actions.sql: rate_limit_hits table (id identity, bucket_key text, created_at) with index on (bucket_key, created_at); RLS ENABLED with NO policies (invisible via Data API); GRANT SELECT, DELETE to service_role only. check_rate_limit(p_key, p_max, p_window_seconds) SECURITY DEFINER — prunes >2-day-old rows, deletes expired rows for the key, counts hits in window, RAISES 'Too many requests. Please try again shortly.' at p_max, else inserts one hit. EXECUTE revoked from PUBLIC/anon/authenticated — only callable from inside other SECURITY DEFINER functions, so clients cannot pollute counters.
- Migration 20261227151000_wire_rate_limits_into_public_functions.sql: client_bucket_key(p_scope) SECURITY DEFINER helper (reads x-forwarded-for first entry from request.headers; falls back to bare scope = global bucket when no IP, e.g. direct SQL/edge calls), EXECUTE revoked from all client roles. Wired limits into the four public write functions (limiter call at very top of each body): place_order 5/10min per IP; preview_coupon 20/10min per IP; submit_upi_reference 5/10min per guest token (key 'upiref:<token>'); submit_design_request 3/hour per IP. Also DROPPED legacy overloads (3-arg place_order, 6-arg submit_design_request) and recreated only the canonical signatures, then re-asserted REVOKE ALL FROM PUBLIC, anon + GRANT EXECUTE TO anon, authenticated per function. Post-apply verified: exactly one overload of each of the four functions.
- Smoke-tested via execute_sql DO block with set_config('request.headers',...) simulated IPs: 21st coupon call for one IP raised the exact error, a second IP was unaffected; test rows DELETEd afterwards (execute_sql single statements AUTO-COMMIT — test rows persist and must be cleaned manually; RAISE NOTICE output is not shown, success = no exception).
- Frontend friendly messages: CheckoutPage knownProblem allowlist now matches 'Too many requests' (shows server message verbatim, capitalized); OrderPages UPI-reference handler branches on it ("Too many attempts. Please wait a few minutes and try again."); CustomizePage catch now surfaces "Too many requests from your network. Please wait a little while and send again." for the design-request limiter, generic message otherwise.
- Verified: typecheck clean, lint 0 errors / 2 accepted baseline warnings, build green.

## Phase 18e manual test checklist (owner should run)

1. Normal flows unaffected: place one order, apply one valid coupon, submit one design request, submit one UPI reference — all should succeed normally.
2. Coupon burst test: apply a wrong coupon code 21 times within 10 minutes — the 21st attempt should show the friendly "Too many requests" style message instead of a generic error; wait ~10 minutes and it works again.
3. Login still works normally (Supabase Auth handles its own throttling).

## Phase 19: Own payment gateway page (2026-12-27, complete)

- New src/pages/PaymentPage.tsx — dedicated payment page at /pay/:token (guest_token). Shows order summary (number, total, item count, delivery city/state) and branches by payment_method: UPI → pay-to panel (VPA/payee/amount with per-field copy buttons, UPI intent link, QR via UpiQrCard) + 12-digit reference submit form calling submit_upi_reference RPC; WhatsApp → prefilled wa.me message (order number, amount, link back to /pay/:token); COD → keep-amount-ready note. States: loading, invalid token ("Order not found" with track/shop links), already paid/verification ("Payment received" + track links), cancelled. Refresh-status button re-fetches via order-lookup edge function. Security note displayed: SHREEJI never asks for the UPI PIN on the site — payment happens inside the customer's own UPI app. Rate-limit "Too many requests" error surfaced friendly.
- New src/lib/orderLookup.ts — shared Order interface + lookupOrder() via the order-lookup edge function; OrderPages.tsx now imports it (duplicate local copy + local lookup removed).
- Entry points wired: checkout redirects UPI orders straight to /pay/:token (WhatsApp/COD still go to /order-confirmation); confirmation page UPI panel is now a teaser with "Go to secure payment" button + a "Secure payment page" link for any pending non-paid order; WhatsApp share link in WhatsAppPanel now points at /pay/:token; My Orders (signed-in) shows a "Pay now" button for pending UPI/WhatsApp orders (fetches guest_token via RLS-scoped select) → /pay/:token.
- robots.txt: Disallow /pay/ added.
- Verified: typecheck clean, lint 0 errors / 2 accepted baseline warnings, build green.

## Phase 19 manual test checklist (owner should run)

1. Place a UPI order — after checkout you should land on the payment page with the QR, your UPI ID, amount and the reference box; submitting a 12-digit reference shows "Reference received" and the page flips to the received state after refresh.
2. From the confirmation page, the "Go to secure payment" button opens the same payment page.
3. Signed-in: a pending order in My Orders shows "Pay now" and opens the payment page.
4. WhatsApp order: confirmation shows the WhatsApp panel; the prefilled message includes the payment-page link.
5. Payment page with a wrong/used link shows "Order not found"; a paid order shows "Payment received".

## Phase 20: Payment flow fixes + three-method verification (2026-12-27, complete)

- Bug 1 (25006, browser-reported): preview_coupon was recreated STABLE in the rate-limit wiring migration; PostgREST runs STABLE functions in read-only transactions, so the limiter's writes failed — every coupon check at checkout errored. FIXED in 20261227160000 (recreated volatile, identical body). Also added simulate_upi_payment(p_guest_token) — owner-only (has_admin_role(['owner']) guard, EXECUTE to authenticated only) SECURITY DEFINER that marks a pending UPI order paid/confirmed with a shipment_event + audit row tagged simulated:true. Payment page shows "Simulate payment (mark as paid)" button inside the UPI form only when the signed-in profile role is owner (PaymentPage now reads profiles.role via useAuth).
- Bug 2 (real customer impact — the "UPI/WhatsApp order not working" report): submit_upi_reference inserted into admin_audit_logs with actor_user_id = auth.uid(); GUESTS have auth.uid() NULL and the column is NOT NULL (23502), so every guest's reference submission failed and orders stayed stuck in 'new'. The stuck customer order observed: 'Hello', 878 INR, UPI. FIXED in 20261227170000: audit insert wrapped in IF auth.uid() IS NOT NULL; guests fully traced via the shipment_events row. Audited all other guest-callable functions for the same pattern — custom_submit_payment/custom_approve_artwork write NO audit rows, admin_* functions are signed-in-only. This was the ONLY remaining guest-path break.
- End-to-end DB tests (throwaway orders, cleaned up, stock restored): place_order UPI/WhatsApp/COD all create correct state; guest UPI reference submit now passes (order → payment_verification + reference stored + event logged); double-submit rejected; simulate refuses anon with 'Not authorized'; preview_coupon('ram', 799) returns valid 791 discount (RAM coupon is 99 PERCENT — flagged to owner as possibly unintended).
- place_order signature note: the function takes p_items as a jsonb ARRAY of {variant_id, quantity} (earlier test harness wrongly wrapped in {'items': [...]}; frontend call shape is correct).
- Verified: typecheck clean, lint 0 errors / 2 baseline warnings, build green.

## Phase 20 manual test checklist (owner should run)

1. Place a UPI order end-to-end as a guest: order → payment page → submit any 12-digit reference → "Reference received" and status flips to Payment Verification; the order shows up in Admin → Orders.
2. Use "Simulate payment (mark as paid)" while signed in as owner on a fresh pending UPI order — order should jump to Confirmed/Paid immediately and show in Admin → Payments.
3. Place WhatsApp and COD test orders — confirmation page shows the right panel; WhatsApp opens with prefilled text.
4. Apply coupon RAM at checkout — the error from this morning should be gone; verify you actually want 99% off (change it in Admin → Coupons if not).
5. Tell the customer with the stuck 878-rupee order (name "Hello") to resubmit their UPI reference — it will work now.
