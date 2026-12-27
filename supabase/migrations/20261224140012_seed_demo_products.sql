/*
# Seed 40 demo products with variants

1. Plain-English summary
Seeds the SHREEJI catalogue with 40 DEMO products (10 per category) using the
placeholder images chosen in Phase 1. Each apparel product gets variants for
sizes S/M/L/XL/XXL with deterministic demo stock counts; bags get a "One
Size" variant. Every row is flagged `is_demo = true` so the admin panel can
unpublish all demo content in one action before launch. Fabric, GSM, print
method, wash care and all shloka fields are left NULL — real details are only
ever added by the owner, never invented.

2. Tables modified
- `products`: 40 new rows (10 tshirts, 10 oversized, 10 hoodies, 10 bags)
- `product_variants`: 5 variants per apparel product, 1 per bag (~170 rows)
- `categories`: unchanged (matched by slug)

3. Security
- No policy changes; seeded rows inherit the published-products SELECT policy.
- Rows are visible immediately on the storefront because `is_published` defaults to true.

4. Notes
- Idempotent: re-running inserts nothing new (conflict on slug/sku does nothing).
- search_text is precomputed lowercase name/theme/colour for storefront search.
- Stock values are demo numbers derived from a hash of the slug; three apparel
  products are intentionally all-zero stock to demo the out-of-stock state.
*/

WITH data(name, slug, cat, audience, price, mrp, colour, theme, img, hover, vrindavan) AS (
  VALUES
  -- T-Shirts
  ('Mangala Aarti Tee','morning-mangala-tshirt','tshirts','unisex',799,999,'Ivory','Begin the day with bhakti','https://images.pexels.com/photos/8217291/pexels-photo-8217291.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/18906870/pexels-photo-18906870.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Kanha Forest Tee','kanha-forest-tee','tshirts','men',799,999,'Forest','The forests of Braj, on your chest','https://images.pexels.com/photos/9594692/pexels-photo-9594692.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37650566/pexels-photo-37650566.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Sunset Flame Tee','sunset-flame-tee','tshirts','unisex',849,1099,'Rust','Evening lights of Vrindavan','https://images.pexels.com/photos/8148577/pexels-photo-8148577.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/33922968/pexels-photo-33922968.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Phoolon Ki Tee','phoolon-ki-tee','tshirts','women',799,999,'Blush','Garlands offered with love','https://images.pexels.com/photos/9558699/pexels-photo-9558699.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36887683/pexels-photo-36887683.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Shayan Aarti Tee','shayan-aarti-tee','tshirts','men',849,1099,'Midnight','The temple after dark','https://images.pexels.com/photos/9558766/pexels-photo-9558766.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37637643/pexels-photo-37637643.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Gulabi Gali Tee','gulabi-gali-tee','tshirts','women',799,999,'Rose','The pink lanes of Braj','https://images.pexels.com/photos/9558761/pexels-photo-9558761.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36749162/pexels-photo-36749162.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Shuddh Safed Tee','shuddh-safed-tee','tshirts','unisex',749,949,'White','Simple. Pure. Devoted.','https://images.pexels.com/photos/18257675/pexels-photo-18257675.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/39597585/pexels-photo-39597585.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Braj Ki Holi Tee','braj-ki-holi-tee','tshirts','unisex',849,1099,'Multicolour','Colours that celebrate Him','https://images.pexels.com/photos/18265937/pexels-photo-18265937.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/33922968/pexels-photo-33922968.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Vraj Bhoomi Tee','vraj-bhoomi-tee','tshirts','men',799,999,'Ivory','The sacred land of Vraj','https://images.pexels.com/photos/8217291/pexels-photo-8217291.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/27960358/pexels-photo-27960358.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Seva Tee','seva-tee','tshirts','women',749,949,'Ivory','Service is devotion','https://images.pexels.com/photos/18257675/pexels-photo-18257675.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/32673642/pexels-photo-32673642.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  -- Oversized
  ('Banke Bihari Oversized Tee','banke-bihari-oversized','oversized','unisex',999,1299,'Ivory','The beloved of Vrindavan','https://images.pexels.com/photos/8217291/pexels-photo-8217291.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37650566/pexels-photo-37650566.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Yamuna Kinara Oversized Tee','yamuna-kinara-oversized','oversized','men',999,1299,'Indigo','Evenings by the Yamuna','https://images.pexels.com/photos/9558766/pexels-photo-9558766.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/11969919/pexels-photo-11969919.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Kunj Gali Oversized Tee','kunj-gali-oversized','oversized','unisex',999,1299,'Rose','Where the divine met','https://images.pexels.com/photos/9558761/pexels-photo-9558761.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/38515433/pexels-photo-38515433.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Morning Mist Oversized Tee','morning-mist-oversized','oversized','women',949,1249,'Blush','First light over Braj','https://images.pexels.com/photos/9558699/pexels-photo-9558699.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/18906870/pexels-photo-18906870.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Geet Govind Oversized Tee','geet-govind-oversized','oversized','men',1049,1349,'Forest','Song of the Divine','https://images.pexels.com/photos/9594692/pexels-photo-9594692.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37637643/pexels-photo-37637643.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Nikunj Leela Oversized Tee','nikunj-leela-oversized','oversized','unisex',1049,1349,'Midnight','A secret shared with the sky','https://images.pexels.com/photos/9558766/pexels-photo-9558766.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36887683/pexels-photo-36887683.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Chandan Tilak Oversized Tee','chandan-tilak-oversized','oversized','women',949,1249,'White','The mark of remembrance','https://images.pexels.com/photos/18257675/pexels-photo-18257675.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36749162/pexels-photo-36749162.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Raas Leela Oversized Tee','raas-leela-oversized','oversized','unisex',1049,1349,'Rust','The dance of devotion','https://images.pexels.com/photos/8148577/pexels-photo-8148577.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/33922968/pexels-photo-33922968.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Peepul Chhaya Oversized Tee','peepul-chhaya-oversized','oversized','men',999,1299,'Forest','Resting in sacred shade','https://images.pexels.com/photos/9594692/pexels-photo-9594692.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/8414877/pexels-photo-8414877.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Shanti Oversized Tee','shanti-oversized','oversized','unisex',949,1249,'Ivory','Peace that stays','https://images.pexels.com/photos/8217291/pexels-photo-8217291.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/39597585/pexels-photo-39597585.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  -- Hoodies
  ('Braj Sham Hoodie','braj-sham-hoodie','hoodies','unisex',1699,2199,'Charcoal','Evenings that feel like prayer','https://images.pexels.com/photos/19359150/pexels-photo-19359150.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37637643/pexels-photo-37637643.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Vrindavan Rain Hoodie','vrindavan-rain-hoodie','hoodies','men',1799,2299,'Indigo','The season of devotion','https://images.pexels.com/photos/6537359/pexels-photo-6537359.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/11969919/pexels-photo-11969919.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Sarovar Hoodie','sarovar-hoodie','hoodies','women',1699,2199,'Sage','Waters that remember','https://images.pexels.com/photos/6995867/pexels-photo-6995867.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37650566/pexels-photo-37650566.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Gokul Hoodie','gokul-hoodie','hoodies','unisex',1799,2299,'Terracotta','Where His childhood lived','https://images.pexels.com/photos/12555806/pexels-photo-12555806.png?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/18906870/pexels-photo-18906870.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Parikrama Hoodie','parikrama-hoodie','hoodies','men',1849,2349,'Charcoal','Walk the sacred circle','https://images.pexels.com/photos/31052880/pexels-photo-31052880.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/29329320/pexels-photo-29329320.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Morning Bell Hoodie','morning-bell-hoodie','hoodies','women',1699,2199,'Oat','The sound that wakes the soul','https://images.pexels.com/photos/6995867/pexels-photo-6995867.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/8414877/pexels-photo-8414877.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Deep Daan Hoodie','deep-daan-hoodie','hoodies','unisex',1849,2349,'Marigold','A lamp offered at dusk','https://images.pexels.com/photos/12555806/pexels-photo-12555806.png?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/33922968/pexels-photo-33922968.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Giri Govardhan Hoodie','giri-govardhan-hoodie','hoodies','men',1899,2399,'Stone','A mountain lifted in love','https://images.pexels.com/photos/19359150/pexels-photo-19359150.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/39597585/pexels-photo-39597585.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Radha Naam Hoodie','radha-naam-hoodie','hoodies','women',1849,2349,'Blush','Her name, worn gently','https://images.pexels.com/photos/31052880/pexels-photo-31052880.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36887683/pexels-photo-36887683.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Chauthi Ka Chand Hoodie','chauthi-ka-chand-hoodie','hoodies','unisex',1799,2299,'Sage','The moon over the Yamuna','https://images.pexels.com/photos/18404159/pexels-photo-18404159.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/11969919/pexels-photo-11969919.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  -- Bags
  ('Prasad Pouch Tote','prasad-pouch-tote','bags','unisex',699,899,'Canvas','Carry what is offered with love','https://images.pexels.com/photos/17836626/pexels-photo-17836626.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37637643/pexels-photo-37637643.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Braj Yatra Tote','braj-yatra-tote','bags','men',799,999,'Canvas','For the pilgrim in you','https://images.pexels.com/photos/19245662/pexels-photo-19245662.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/29329320/pexels-photo-29329320.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Phool Mandi Tote','phool-mandi-tote','bags','women',749,949,'Canvas','Fresh from the flower market','https://images.pexels.com/photos/34393372/pexels-photo-34393372.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/36887683/pexels-photo-36887683.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Yamuna Walk Tote','yamuna-walk-tote','bags','unisex',699,899,'Canvas','Slow walks, still waters','https://images.pexels.com/photos/19245736/pexels-photo-19245736.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/11969919/pexels-photo-11969919.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Kunj Beech Sling','kunj-beech-sling','bags','women',849,1099,'Canvas','Small joys, close at hand','https://images.pexels.com/photos/17849287/pexels-photo-17849287.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/18906870/pexels-photo-18906870.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Sankirtan Tote','sankirtan-tote','bags','men',799,999,'Canvas','Carry the song','https://images.pexels.com/photos/19245662/pexels-photo-19245662.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/33922968/pexels-photo-33922968.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Gau Shala Tote','gau-shala-tote','bags','unisex',749,949,'Canvas','In service of the cows','https://images.pexels.com/photos/17836626/pexels-photo-17836626.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/39597585/pexels-photo-39597585.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Tulsi Van Tote','tulsi-van-tote','bags','women',799,999,'Canvas','A garden you carry','https://images.pexels.com/photos/34393372/pexels-photo-34393372.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/8414877/pexels-photo-8414877.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',false),
  ('Dhoom Ghat Tote','dhoom-ghat-tote','bags','unisex',749,949,'Canvas','Where the river meets prayer','https://images.pexels.com/photos/19245736/pexels-photo-19245736.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/27960358/pexels-photo-27960358.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true),
  ('Bihari Ji Tote','bihari-ji-tote','bags','unisex',849,1099,'Canvas','His name, everywhere you go','https://images.pexels.com/photos/19091736/pexels-photo-19091736.jpeg?auto=compress&cs=tinysrgb&h=900&w=720','https://images.pexels.com/photos/37650566/pexels-photo-37650566.jpeg?auto=compress&cs=tinysrgb&h=900&w=720',true)
),
inserted AS (
  INSERT INTO products (slug, name, category_id, audience, price, mrp, colour, theme_line, image_url, hover_image_url, is_demo, vrindavan_collection, search_text)
  SELECT
    d.slug, d.name, c.id, d.audience, d.price, d.mrp, d.colour, d.theme,
    d.img, d.hover, true, d.vrindavan,
    lower(d.name || ' ' || d.theme || ' ' || d.colour)
  FROM data d
  JOIN categories c ON c.slug = d.cat
  ON CONFLICT (slug) DO NOTHING
  RETURNING id, slug, category_id
)
INSERT INTO product_variants (product_id, size, sku, stock)
SELECT i.id,
  s.size,
  upper(replace(i.slug, '-', '')) || '-' || replace(s.size, ' ', ''),
  CASE WHEN i.slug IN ('braj-ki-holi-tee', 'raas-leela-oversized', 'giri-govardhan-hoodie')
       THEN 0
       ELSE GREATEST(1, (abs(hashtext(i.slug || s.size)) % 12) - 2) END
FROM inserted i
JOIN categories c ON c.id = i.category_id
JOIN (VALUES ('S'), ('M'), ('L'), ('XL'), ('XXL')) AS s(size) ON c.slug <> 'bags'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO product_variants (product_id, size, sku, stock)
SELECT p.id, 'One Size', upper(replace(p.slug, '-', '')) || '-OS',
  CASE WHEN p.slug = 'tulsi-van-tote' THEN 0
       ELSE GREATEST(1, abs(hashtext(p.slug)) % 40) END
FROM products p
JOIN categories c ON c.id = p.category_id
WHERE c.slug = 'bags'
ON CONFLICT (sku) DO NOTHING;
