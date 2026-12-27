# SHREEJI — Master Specification

**Tagline:** "Wear Your Devotion" · **Line:** "Bhakti in every thread. Grace in every design."

Premium, custom-coded devotional fashion e-commerce for India, inspired by Radha Rani,
Shri Krishna and Vrindavan. Goals: (1) memorable devotional experience, (2) easy confident
buying, (3) shareable products, (4) an admin panel that runs the business without a developer.

## Working rules
- Build in phases; build only the current phase, test it, report what works and what is pending, then wait.
- No dead buttons or links. Features from later phases are hidden, not stubbed with fake content.
- NEVER invent: reviews, ratings, sales numbers, stock urgency, shlokas, translations, fabric
  claims, policies, business details. Use clear "To be added" placeholders.
- Ask the owner before changing the stack or removing a requirement.

## Stack
- React + TypeScript + Tailwind (Bolt default), one modular codebase for store, admin and server logic.
- Supabase (Bolt-managed) for database, auth and storage from Phase 2 onward.
- Razorpay for payments (test mode first). Courier integration behind an adapter (Shiprocket later).
- Secrets stay on the server.

## Brand
- Character: divine, elegant, calm, modern, authentic. Spiritual luxury — a fashion house with
  the peace of a temple. Never loud, cluttered or cheap.
- Voice: warm, respectful, simple English with Hindi devotional phrases ("Radhe Radhe") sparingly.
- Sacred imagery is respected: never crop through a face, never cover a face with text or buttons,
  never use sacred images as repeating backgrounds. All artwork is the owner's; never copy other
  sites' images, text or logos.

## Design system
- Colours: Royal Indigo `#17264B` (primary), Antique Gold `#C5A15B` (accent), Temple Ivory
  `#F5F0E6` (background), Vrindavan Rust `#8D4738` (highlight). WCAG AA contrast. No small gold
  text on ivory.
- Type: Cormorant Garamond (headings), Inter (body), Noto Serif Devanagari (Hindi/Sanskrit).
- Layout: generous space, large photography, 4:5 product images, thin gold dividers, restrained
  peacock-feather and lotus line details.
- Motion: soft fades and gentle zoom; respect reduced motion; no autoplay sound.
- Mobile first: bottom bar (Home, Shop, Wishlist, Cart, Account), swipeable carousels, 44px+ tap
  targets. Tablet and desktop fully designed.

## Sitemap
Store: Home, Shop All, T-Shirts, Oversized T-Shirts, Hoodies, Bags, Vrindavan Collection, Product
Detail, Search Results, Wishlist, Cart, Checkout, Order Confirmation, Order Tracking, Login, My
Account, About, Contact.
Information: Size Guide, Fabric & Wash Care, FAQs, Shipping, Returns/Refunds/Exchanges, Privacy,
Terms, Grievance Redressal, 404.
Menu: Home, Shop (Men, Women, Unisex — filters on ONE catalogue, never duplicate products),
Collections (Vrindavan), About.

## Homepage order
1. Announcement bar (devotional line, offer, shipping note)
2. Sticky header (social icons incl. YouTube, logo, menu, search, account, wishlist, cart count)
3. Hero (one very large central Shri Ji image, uncluttered; tagline; "Shop Collection" + "Explore Vrindavan")
4. Shop by Collections (four large image cards)
5. "Shop Directly" tabs All / T-Shirts / Oversized / Hoodies / Bags with product carousel, Quick View, Add to Cart
6. A separate section per category, each with its own theme line, carousel and "View all"
7. Vrindavan Collection: immersive indigo-and-gold storytelling section (all Radha Rani & Krishna themed products)
8. The Meaning Behind the Design: shloka, Hindi + English meaning, linked product (placeholder until owner supplies authentic text + source)
9. Why SHREEJI: verified fabric, print, delivery and support facts (no invented claims)
10. Customer photos and verified reviews — HIDDEN until real ones exist
11. Newsletter + WhatsApp opt-in, both unchecked
12. Full footer: brand story, shop links, search, all information pages, Track Order, Instagram/Facebook/YouTube/WhatsApp, email, legal business details, grievance officer, payment methods (all "To be added" until provided)

## Listings and product pages (Phase 2+)
- Filters: category, fit, size, colour, price, availability; sorting; search by name, design, shloka;
  second image on hover; wishlist; quick view; helpful empty states.
- Product page /products/[slug]: 5–7 images (front, back, print close-up, worn) + zoom + optional video;
  MRP, selling price, tax note, stock state, colour, size, quantity; size guide with real measurements;
  Add to Cart, Buy Now, Wishlist, Share; sticky mobile buy bar; pincode delivery check + return terms;
  description, design story, shloka block (owner-supplied only); fabric/GSM/fit/print/wash care/origin;
  verified reviews with photos; FAQs; related and recently viewed.
- Unpublished products return 404. Changed slugs redirect.

## Cart, checkout, account (Phase 3)
- Cart drawer + cart page: quantities, coupon, real free-shipping progress, one optional add-on.
- Guest checkout, minimal fields, Indian address/phone validation, all charges visible before payment.
- Razorpay (UPI, cards, net banking) test mode; COD controlled by pincode + order value.
- Account: profile, addresses, orders, invoices, tracking, wishlist, returns/exchanges, data deletion request.
- Guest cart and wishlist persist and merge on login.

## Admin panel /admin (Phase 4)
Roles: owner, manager, order staff — server-side permission checks, MFA.
Modules: dashboard (real revenue, orders, low stock, top products); products & variants (add, edit,
duplicate, draft, preview, publish, archive, bulk edit, SEO fields); categories & collections;
artwork library; shloka manager; inventory with movement history; orders; customers; coupons; review
moderation; returns & refunds; homepage manager (hero, announcement, banners, carousels, section order);
policy & FAQ editor; settings (shipping, COD, GST, support contacts); sales reports with CSV export; audit log.
Store and admin share one database — changes appear on the store immediately.

## Data and order rules (Phase 2+)
Tables: profiles, roles, addresses, products, variants, categories, collections, artworks, shlokas,
media, inventory movements, carts, wishlists, orders, order items, payments, shipments, coupons,
reviews, returns, price history, content blocks, audit logs, consents.
- Order items snapshot name, SKU, price and tax so later edits never change old orders.
- Order states: New → Payment Verification → Confirmed → Printing → Packed → Shipped → Out for
  Delivery → Delivered; plus Cancelled, Return, Exchange, Refunded.
- Prices and coupons calculated on the server. Verify payment signatures and webhooks; handle repeated
  webhooks idempotently; reserve stock and prevent overselling.

## Security
RLS on every table, input validation, rate limiting, secure sessions, private storage for master
artwork, upload checks (type/content/size), no secrets in the client, backups and error monitoring.

## Buying psychology (honest only)
- First screen: feeling and identity. Then easy choice by category. Product page: meaning, quality,
  fit, then delivery and returns.
- Real festival drops for Janmashtami, Radhashtami and Holi.
- Back-in-stock alerts; cart reminders only with consent.
- NO fake timers, fake scarcity, fake discounts, pre-ticked boxes, hidden fees or guilt pop-ups.

## Sharing (Phase 5)
WhatsApp share + copy link on products and wishlist; server-rendered link previews (image + price);
downloadable shloka card with product link; gift message; referral reward admin can disable;
post-delivery invitation to add a photo review.

## India compliance
- Price reductions show the lowest price in the 30 days before the reduction (from price history).
- Show legal name, address, customer care and grievance officer email, landline and mobile (owner supplies).
- Grievances: acknowledge within 48h, customer gets a copy of the recorded complaint, resolve within
  one month, ticket tracking in admin.
- Label sponsored listings. Slot for the annual dark-pattern self-audit certificate — never generate one.
- Clear consent and privacy notice for every kind of data collected.

## SEO, speed, accessibility, analytics
Unique titles/descriptions, product structured data, sitemap, robots.txt, canonical URLs, OG images,
alt text. Mobile targets: LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1. Lazy images. Keyboard navigation,
visible focus, labelled forms. Track view, search, add to cart, checkout, purchase, share; GA4 and
Meta Pixel only after consent.

## Demo data
10 demo products per category (40 total) with variants and stock, marked DEMO, placeholder images.
Admin can unpublish all in one action before launch.

## Phases and acceptance checks
1. Design system, navigation, footer, complete homepage. Check: looks premium at 360px and desktop.
2. Database, demo data, listings, search, product pages. Check: a new product gets its own page without code.
3. Cart, wishlist, checkout, payments, account, tracking. Check: test order succeeds; failed payment is not marked paid.
4. Admin panel. Check: price/stock edits appear on the store; staff cannot reach owner functions.
5. Policies, grievance flow, sharing, SEO, security, speed. Check: full mobile journey from browsing to delivered order.
After each phase: list what was built, what was tested, what failed, and which keys or content are needed from the owner.

## Future features (data model ready, nothing shown)
Marketplace selling (Amazon, Flipkart) and customer design customisation.

## Phase 1 status (current)
Built: design system, announcement bar, sticky header, mobile bottom bar, complete homepage (sections
1–9, 11, 12 — section 10 hidden per honesty rule), placeholder info pages so no link is dead, 404.
Placeholder stock photos are used ONLY as temporary visual placeholders; all real artwork will be the
owner's. Pending from owner: real Shri Ji artwork, authentic shlokas with source + translation,
announcement offer, legal/business details, review photos.
