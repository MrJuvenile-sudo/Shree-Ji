# MISSION
Make my EXISTING SHREEJI store (https://shreeji-alpha.vercel.app) safe and ready to launch. Act as principal full-stack engineer, database and security engineer, product designer and QA lead.
SHREEJI: devotional clothing, "Divine Craft, Timeless Grace.", maroon #64152F, ivory #FFF9F1, gold #C6A15B. Keep the current design identity.

# RULES
- First read the whole codebase and write down the real stack, database, auth, routes and hosting. Do not assume Next.js or any schema.
- Save this prompt as SPEC.md and reread it before each stage.
- For every bug: reproduce, find the root cause, fix, add a test, retest in the browser.
- Do not rebuild. Ask before migrations on live data or deploying to production. Test on a preview or staging copy. Mark test orders and remove them only with my approval.
- Custom code; no third-party payment gateway.
- No invented reviews, claims, discounts, numbers or credentials.
- Never call something working unless you ran it.

# STAGE 1: LAUNCH BLOCKERS

## 1. Admin Approve, Reject, Cancel fail
Error: null value in column "data" of relation "admin_audit_logs" violates not-null constraint.
Find every insert path, including database triggers and functions. Always write a JSON object with actor, action, previous status, new status, reason and time; coalesce null to an empty object where the row is inserted. A column default alone does not fix an explicit NULL. Keep NOT NULL.

## 2. "Order Not Found" on UPI Continue and Pay Now
Trace the ID from order creation to the payment route. Check order number versus UUID, database access rules for guests and users, and redirect before the row is saved. Save the order first, then open the payment page using a long random token verified on the server. Old unpaid orders must open from My Orders and tracking. Give clear states for paid, cancelled and expired.

## 3. Track Order shows nothing
Fix the query and access rules. Require order number plus phone, rate-limit it, trim spaces and ignore letter case. Show status timeline, payment status, items, courier and tracking number, or a clear "not found".

## 4. One order system
All changes go through one server-side transaction: check the change is allowed, update order and payment status, adjust stock, write the audit log. Customer, admin, stock and payments screens update without reload, and roll back visibly on failure.
Order: Pending, Confirmed, Packed, Shipped, Delivered, Cancelled, Returned.
Payment: Unpaid, Pending Verification, Paid, Rejected, Refund Due, Refunded.
- Stock is reserved once and released once; double clicks and repeated cancel or reject must not add stock twice.
- Customers can cancel only before Packed. Cancelling a paid order creates Refund Due.
- Replace browser alert and confirm with branded dialogs asking a reason, and clear success or error messages. Hide Pay Now and Cancel when not allowed.

## 5. Payments
UPI: separate SHREEJI payment page; QR created when tapped; app buttons only for a verified merchant UPI ID; Copy UPI ID; 12-digit reference; duplicates rejected; Pending Verification until an admin checks the bank credit. There is no webhook or automatic confirmation with direct UPI. Rejection shows the reason and allows retry. Unpaid orders expire after an admin-set time.
COD: eligibility and charge from admin; confirm before dispatch; Mark as Paid only when cash is received; handle returned-to-origin.
WhatsApp: a separate admin queue; reserve stock only on confirmation; admin records payment manually.
Payments screen lists every payment and refund and matches orders.

## 6. WhatsApp messages
The number comes only from admin settings; never hard-code it. Build from the order saved on the server, encode with encodeURIComponent, and keep long carts short with an order link. Browsers block pop-ups opened after a save request, so use same-tab navigation or a visible "Open WhatsApp" link. Tell the customer to press Send. Links use random tokens, never guessable order numbers, and expose no personal data.

New order:
*॥ श्री राधारमणो विजयते ॥*
*SHREEJI | New Order*

*Order:* #{number}
*Date:* {date}

*Items*
1. {name} | Size {size} | {colour} | Qty {qty} | ₹{line}

Subtotal: ₹{subtotal}
Discount: -₹{discount}
Shipping: {shipping}
*Total: ₹{total}*

*Name:* {name}
*Phone:* {phone}
*Address:* {address}, {pincode}

Please confirm my order.
(Omit empty lines such as Discount or Size.)

Also create short matching templates for: UPI reference shared, custom design request, admin order confirmed, dispatched (courier, tracking number, link), cancelled, payment not verified. Admin sends these with one click.

## 7. Security
Access rules on every table. Customers cannot read others' data or change price, status, stock or role. Admin actions are checked on the server. No service keys in the browser. Server calculates totals. Rate limits and safe private uploads.

## 8. Homepage text flash
The devotional line shows a default, then changes to my setting. Include the saved setting in the first render if the stack supports it; otherwise reserve the space with a neutral loader. Never show the old default. Saving in admin must refresh it.

## 9. Storefront cleanup (verify each on the live site)
"Huddie" spelling, "Top girls wear" tab name, empty Vrindavan section (hide until it has products), "The collection is being prepared", demo product text, duplicate or empty social links, footer year, support email, festive banner dates.
Sale labels: show a discount only with a real earlier price (lowest in the previous 30 days). Policy pages complete, with grievance officer details; complaints acknowledged in 48 hours and resolved within one month.

## 10. One source for all business settings (Stage 1)
Keep these in one admin-editable settings record: UPI ID, payee name, UPI QR, verified merchant switch, WhatsApp number and message header, support email and phone, business name and address, grievance officer, GSTIN, COD rules, shipping charges, payment expiry, social links, and on/off for each payment method.
- Checkout, UPI page, QR, app links, every WhatsApp button and message, footer, contact and policy pages, invoices, emails and admin templates read from this record. Policy wording stays in code; contact details and values come from settings.
- Search the code and database and remove every hard-coded or old UPI ID, phone number, email and QR.
- A saved change applies immediately, with no redeploy or stale cache, including for unpaid orders opened again.
- Generate the QR from the current UPI ID and amount. Disable any uploaded QR image that does not match the current UPI ID.
- Changing the UPI ID switches the verified merchant setting off until confirmed again.
- Record on each payment the UPI ID and payee the customer was shown, so the admin checks the right bank account. Old orders keep this history.
- Validate the UPI ID and number formats. Before saving, show a preview with a test QR and a test WhatsApp link.
- Only Super Admin can change UPI details and the WhatsApp number, after re-entering the password. Log the old and new value and email an alert.
- If a value is empty, hide that option.

# STAGE 2: REQUIRED FEATURES
- Reviews: logged-in buyers of a delivered item can rate 1 to 5, write text and add photos; one per order item, editable; admin sidebar page to approve, reject, reply, and switch reviews on globally or per product; product page shows average, star breakdown, verified badge, sort and filter. Start empty.
- Related products: admin-chosen, else same collection or category; exclude current and out-of-stock.
- Product page description, design story, theme line, fabric, care and quality details all come from the product form. Empty fields are hidden.
- Shipping charge, free limit and pincode rules managed in admin and applied identically in cart, checkout and server.
- Design Your Own: choose product, colour, size, front or back; upload own image or reference, pick stickers, add text and idea notes; drag, resize and rotate inside a print area with live preview on the garment; works by touch. Save the preview, original files, layer positions and notes. It becomes a request that admin reviews and quotes; 50% UPI advance, balance before dispatch; no COD. Show that the preview is approximate and ask for upload rights.

# STAGE 3: STORE UPGRADES
Check each first; fix or build only what is broken or missing.
- Shop page: short banner, category chips, filters, sorting, clean product cards; 2 columns on phones, 4 on desktop.
- Fast images: WebP or AVIF in several sizes, lazy loading, fixed ratios; mobile LCP 2.5s or less.
- Mobile top bar: slim and sticky, menu left, logo centre, search and cart right.
- Login and sign up: clean devotional design, Google and email, password reset; never forced for browsing or buying.
- My Account, Wishlist, Cart, My Orders: redesigned with status timeline and helpful empty states.
- About page: Our Story and Our Craft editable in admin. One default product description, editable per product.
- Vrindavan dropdown in the menu, with products chosen and ordered from admin; works by touch and keyboard.
- SEO: page titles, link previews with product image, structured data, sitemap.

# STAGE 4: ADMIN SIMPLICITY
Use plain words and one clear action per screen.
- Dashboard: today's verified sales, open orders, payments to verify, low stock, a Needs Attention list, sales line, order status donut, payment method pie.
- Add Product wizard: Basics and Photos; Price, Sizes and Stock; Page Details; Preview and Publish. Autosave draft.
- Orders: tabs by status and method; a side panel with steps Items, Payment, Shipping, History; show only the next valid action.
- Simplify categories, collections, coupons, festive offers, payments, POS, design requests, website settings, notifications and staff. POS shares the same stock and order system.
- Staff roles: Super Admin, Admin, Staff. Admin runs the store but cannot manage Super Admins. Staff see only assigned modules. Enforce on the server.

# FINAL TEST (desktop and 360, 390, 768, 1440px)
Run and record each: register, login, guest checkout; search, product, cart, coupon; UPI submit, verify, reject, retry, expire; COD to paid; WhatsApp message; Pay Now; track; cancel and stock return; admin approve and reject; last-item race; double click; review; design request; product create to live page; POS sale; staff permission limits; direct API tampering; production build; no console errors.

Settings test: change the UPI ID, WhatsApp number and shipping charge in admin, then confirm the new values on checkout, UPI page, scanned QR, WhatsApp message, footer and policy pages without redeploying.

# REPORT
Table: workflow, pass or fail, evidence, fix. Then a GO or NO-GO decision with every remaining blocker. Do not say GO while any Stage 1 item fails.
Start with Stage 1.
