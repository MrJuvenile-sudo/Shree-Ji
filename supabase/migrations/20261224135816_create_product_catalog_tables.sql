/*
# Create product catalogue tables (categories, products, variants)

1. Plain-English summary
This migration creates the SHREEJI product catalogue: product categories
(T-Shirts, Oversized, Hoodies, Bags), products (each with a web address slug,
prices, images, devotional theme text, fabric details and a published flag),
and variants (size/colour combinations with stock). It also seeds the four
base categories. The store reads these tables directly; the admin panel
(Phase 4) will write to them.

2. New Tables
- `categories`
  - `id` (uuid, primary key)
  - `slug` (text, unique) - e.g. "tshirts", used in web addresses
  - `label` (text) - display name, e.g. "T-Shirts"
  - `theme_line` (text) - devotional line shown on category sections
  - `cta_label` (text) - "View all" button text
  - `sort_order` (integer) - display order
  - `created_at` (timestamp)
- `products`
  - `id` (uuid, primary key)
  - `slug` (text, unique) - web address of the product page
  - `name` (text)
  - `category_id` (uuid, references categories) - which category it belongs to
  - `audience` (text) - "men", "women" or "unisex" (a filter, not a duplicate catalogue)
  - `price` (integer, rupees) - selling price
  - `mrp` (integer, rupees) - maximum retail price
  - `colour` (text) - display colour name
  - `theme_line` (text) - short devotional line for cards
  - `description` (text) - long description ("to be added" until real copy exists)
  - `design_story` (text) - meaning behind the design ("to be added")
  - `shloka_text`, `shloka_transliteration`, `shloka_translation`, `shloka_source` (text)
    - only ever filled with owner-verified scripture; null means "to be added"
  - `fabric` (text) - fabric detail, null until verified
  - `gsm` (integer) - fabric weight, null until verified
  - `fit` (text) - fit description, null until verified
  - `print_method` (text) - null until verified
  - `wash_care` (text) - null until verified
  - `country_of_origin` (text, default "India")
  - `image_url`, `hover_image_url` (text) - card images (placeholders in demo)
  - `is_demo` (boolean) - marks demo rows so admin can unpublish all in one action
  - `is_published` (boolean, default true) - unpublished products are hidden from the store
  - `vrindavan_collection` (boolean) - part of the Vrindavan Collection
  - `search_text` (text) - lowercase name + theme + colour for simple search
  - `created_at`, `updated_at` (timestamps)
- `product_variants`
  - `id` (uuid, primary key)
  - `product_id` (uuid, references products, cascade delete)
  - `size` (text) - "S", "M", "L", "XL", "XXL" or "One Size" for bags
  - `sku` (text, unique) - stock keeping unit
  - `stock` (integer) - units on hand
  - `created_at` (timestamp)

3. Security
- RLS is ENABLED on all three tables.
- Catalogue data is public to store visitors: SELECT granted to `anon` and
  `authenticated`, with policies that only expose PUBLISHED products to the
  public. `is_published` and `is_demo` flags are still readable (needed by
  Phase 4 admin), but rows with `is_published = false` return zero rows to
  the storefront.
- Inserts/updates/deletes are NOT granted to `anon`/`authenticated` — the
  storefront only reads. Admin writes (Phase 4) will be added later with
  server-side role checks.
- `service_role` gets SELECT (used by future edge functions).
- Indexes on products.slug, products.category_id, products.is_published,
  variants.product_id for fast storefront queries.

4. Notes
- Prices are integers in rupees to avoid rounding issues.
- Order-item snapshots (Phase 3) will copy name/SKU/price at purchase time,
  so later edits never change old orders.
- `updated_at` is maintained automatically by a trigger.
*/

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  label text NOT NULL,
  theme_line text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT 'View all',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  name text NOT NULL,
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  audience text NOT NULL DEFAULT 'unisex' CHECK (audience IN ('men', 'women', 'unisex')),
  price integer NOT NULL CHECK (price >= 0),
  mrp integer NOT NULL CHECK (mrp >= 0),
  colour text NOT NULL DEFAULT '',
  theme_line text NOT NULL DEFAULT '',
  description text,
  design_story text,
  shloka_text text,
  shloka_transliteration text,
  shloka_translation text,
  shloka_source text,
  fabric text,
  gsm integer,
  fit text,
  print_method text,
  wash_care text,
  country_of_origin text NOT NULL DEFAULT 'India',
  image_url text NOT NULL DEFAULT '',
  hover_image_url text NOT NULL DEFAULT '',
  is_demo boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  vrindavan_collection boolean NOT NULL DEFAULT false,
  search_text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size text NOT NULL,
  sku text UNIQUE NOT NULL,
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_published ON products (is_published);
CREATE INDEX IF NOT EXISTS idx_products_vrindavan ON products (vrindavan_collection);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants (product_id);

-- keep updated_at current
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_updated_at ON products;
CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON categories, products, product_variants TO anon, authenticated;
GRANT SELECT ON categories, products, product_variants TO service_role;

-- public catalogue: only published rows are visible
DROP POLICY IF EXISTS "Public can view categories" ON categories;
CREATE POLICY "Public can view categories" ON categories FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Public can view published products" ON products;
CREATE POLICY "Public can view published products" ON products FOR SELECT TO anon, authenticated USING (is_published = true);

-- variants visible only when their parent product is published
DROP POLICY IF EXISTS "Public can view variants of published products" ON product_variants;
CREATE POLICY "Public can view variants of published products" ON product_variants FOR SELECT TO anon, authenticated
USING (
  EXISTS (SELECT 1 FROM products WHERE products.id = product_variants.product_id AND products.is_published = true)
);

-- seed the four base categories
INSERT INTO categories (slug, label, theme_line, cta_label, sort_order)
VALUES
  ('tshirts', 'T-Shirts', 'Every day begins with bhakti. Let yours begin with what you wear.', 'View all T-Shirts', 1),
  ('oversized', 'Oversized T-Shirts', 'Comfort that carries devotion a little more freely.', 'View all Oversized', 2),
  ('hoodies', 'Hoodies', 'Warmth for early aartis and late-evening walks by the Yamuna.', 'View all Hoodies', 3),
  ('bags', 'Bags', 'Carry your devotion into the world, gently.', 'View all Bags', 4)
ON CONFLICT (slug) DO NOTHING;
