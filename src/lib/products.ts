import { supabase } from '@/lib/supabase';
import { createMediaUrl } from '@/lib/content';
import { scoreProductMatch } from '@/lib/search';

const CATALOG_TTL_MS = 15_000;
let cachedCategories: { data: Category[]; ts: number } | null = null;
let inflightCategories: Promise<Category[]> | null = null;
const cachedProductQueries = new Map<string, { data: Product[]; ts: number }>();
const inflightProductQueries = new Map<string, Promise<Product[]>>();

export function invalidateCatalogCache(): void {
  cachedCategories = null;
  inflightCategories = null;
  cachedProductQueries.clear();
  inflightProductQueries.clear();
}

export interface Category {
  id: string;
  slug: string;
  label: string;
  theme_line: string;
  cta_label: string;
  sort_order: number;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  size: string;
  sku: string;
  stock: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  category_id: string;
  audience: 'men' | 'women' | 'unisex';
  price: number;
  mrp: number;
  colour: string;
  colours?: string[] | null;
  theme_line: string;
  description: string | null;
  design_story: string | null;
  shloka_text: string | null;
  shloka_transliteration: string | null;
  shloka_translation: string | null;
  shloka_source: string | null;
  fabric: string | null;
  gsm: number | null;
  fit: string | null;
  print_method: string | null;
  wash_care: string | null;
  country_of_origin: string;
  quality_details?: string | null;
  reviews_enabled?: boolean;
  related_product_ids?: string[] | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  image_url: string;
  hover_image_url: string;
  is_demo: boolean;
  is_published: boolean;
  vrindavan_collection: boolean;
  sale_price: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  status: 'active' | 'archived';
  categories?: Pick<Category, 'id' | 'slug' | 'label'> | null;
  product_variants?: ProductVariant[] | null;
  product_images?: ProductImage[] | null;
  product_collections?: { collection_id: string }[] | null;
}

export interface ProductImage {
  id: string;
  product_id: string;
  storage_path: string;
  alt_text: string;
  sort_order: number;
}

export interface StoreCollection {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  is_active: boolean;
}

export interface ProductFilters {
  categoryId?: string;
  collectionId?: string;
  audience?: 'men' | 'women' | 'unisex';
  vrindavan?: boolean;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  sort?: 'featured' | 'price_asc' | 'price_desc' | 'name_asc';
  limit?: number;
}

function stockLabel(totalStock: number): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (totalStock <= 0) return 'out_of_stock';
  if (totalStock <= 10) return 'low_stock';
  return 'in_stock';
}

export function productImageUrl(value: string | null | undefined): string {
  if (!value) return '';
  if (/^(https?:)?\/\//i.test(value) || value.startsWith('data:')) return value;
  return createMediaUrl(value);
}

export function imageSrcSet(
  resolvedUrl: string | null | undefined,
  widths: number[] = [320, 480, 720, 960]
): string | undefined {
  if (!resolvedUrl) return undefined;
  try {
    const parsed = new URL(resolvedUrl);
    if (!parsed.hostname.includes('images.pexels.com')) return undefined;
    return widths
      .map((w) => {
        const next = new URL(parsed.toString());
        next.searchParams.set('auto', 'compress');
        next.searchParams.set('cs', 'tinysrgb');
        next.searchParams.set('fm', 'webp');
        next.searchParams.set('w', String(w));
        next.searchParams.delete('h');
        return `${next.toString()} ${w}w`;
      })
      .join(', ');
  } catch {
    return undefined;
  }
}

export async function fetchCategories(): Promise<Category[]> {
  if (cachedCategories && Date.now() - cachedCategories.ts < CATALOG_TTL_MS) {
    return cachedCategories.data;
  }
  if (inflightCategories) return inflightCategories;

  inflightCategories = (async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('sort_order');
    if (error) throw new Error(`Could not load categories: ${error.message}`);
    const rows = data ?? [];
    cachedCategories = { data: rows, ts: Date.now() };
    return rows;
  })();

  try {
    return await inflightCategories;
  } finally {
    inflightCategories = null;
  }
}

export async function fetchCollectionBySlug(slug: string): Promise<StoreCollection | null> {
  const { data, error } = await supabase
    .from('collections')
    .select('id, slug, label, description, is_active')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error('Could not load the collection.');
  return (data as StoreCollection | null) ?? null;
}

export async function fetchAdminProductImages(productId: string): Promise<ProductImage[]> {
  const { data, error } = await supabase
    .from('product_images')
    .select('id, product_id, storage_path, alt_text, sort_order')
    .eq('product_id', productId)
    .order('sort_order');
  if (error) throw new Error('Could not load the product images.');
  return (data ?? []) as ProductImage[];
}

export async function uploadProductImage(file: File, productName: string): Promise<{ path: string; alt: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPG, PNG or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('That image is larger than 5 MB. Please choose a smaller file.');
  }
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'jpg';
  const safeName = productName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
  const path = `products/${safeName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const { error } = await supabase.storage.from('site-media').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error('The image could not be uploaded. Please try again.');
  return { path, alt: productName.trim() };
}

async function runFetchProducts(filters: ProductFilters): Promise<Product[]> {
  let query = supabase
    .from('products')
    .select('*, categories:category_id (id, slug, label), product_variants (id, product_id, size, sku, stock)')
    .eq('is_published', true)
    .eq('status', 'active');

  if (filters.categoryId) query = query.eq('category_id', filters.categoryId);
  if (filters.collectionId) {
    const links = await supabase
      .from('product_collections')
      .select('product_id')
      .eq('collection_id', filters.collectionId);
    if (links.error) throw new Error('Could not load the collection products.');
    const ids = (links.data ?? []).map((row) => row.product_id as string);
    if (ids.length === 0) return [];
    query = query.in('id', ids);
  }
  if (filters.audience) query = query.eq('audience', filters.audience);
  if (filters.vrindavan) query = query.eq('vrindavan_collection', true);
  if (filters.minPrice != null) query = query.gte('price', filters.minPrice);
  if (filters.maxPrice != null) query = query.lte('price', filters.maxPrice);

  switch (filters.sort) {
    case 'price_asc':
      query = query.order('price', { ascending: true });
      break;
    case 'price_desc':
      query = query.order('price', { ascending: false });
      break;
    case 'name_asc':
      query = query.order('name', { ascending: true });
      break;
    default:
      query = query.order('created_at', { ascending: true });
  }

  if (filters.limit && !filters.search) query = query.limit(filters.limit);

  const { data, error } = await query;
  if (error) throw new Error(`Could not load products: ${error.message}`);

  let products: Product[] = data ?? [];
  if (filters.search?.trim()) {
    const q = filters.search.trim();
    const ranked = products
      .map((p) => ({ p, score: scoreProductMatch(p, q) }))
      .filter((entry) => entry.score > 0);
    if (!filters.sort || filters.sort === 'featured') {
      ranked.sort((a, b) => b.score - a.score);
    }
    products = ranked.map((entry) => entry.p);
  }
  if (filters.inStockOnly) {
    products = products.filter((p) =>
      (p.product_variants ?? []).some((v) => v.stock > 0)
    );
  }
  if (filters.limit && filters.search) {
    products = products.slice(0, filters.limit);
  }
  return products;
}

export async function fetchProducts(filters: ProductFilters = {}): Promise<Product[]> {
  const isUnfilteredLimit =
    !filters.categoryId &&
    !filters.collectionId &&
    !filters.audience &&
    !filters.vrindavan &&
    !filters.search?.trim() &&
    filters.minPrice == null &&
    filters.maxPrice == null &&
    !filters.inStockOnly &&
    (!filters.sort || filters.sort === 'featured');

  if (isUnfilteredLimit && filters.limit && filters.limit <= 120) {
    const fullEntry = cachedProductQueries.get('{"limit":120}');
    if (fullEntry && Date.now() - fullEntry.ts < CATALOG_TTL_MS) {
      return fullEntry.data.slice(0, filters.limit);
    }
    const fullInflight = inflightProductQueries.get('{"limit":120}');
    if (fullInflight) {
      const all = await fullInflight;
      return all.slice(0, filters.limit);
    }
  }

  const key = JSON.stringify(filters);
  const cached = cachedProductQueries.get(key);
  if (cached && Date.now() - cached.ts < CATALOG_TTL_MS) {
    return cached.data;
  }
  const existingInflight = inflightProductQueries.get(key);
  if (existingInflight) return existingInflight;

  const promise = runFetchProducts(filters).then((rows) => {
    cachedProductQueries.set(key, { data: rows, ts: Date.now() });
    return rows;
  });
  inflightProductQueries.set(key, promise);

  try {
    return await promise;
  } finally {
    inflightProductQueries.delete(key);
  }
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  const { data, error } = await supabase
    .from('products')
    .select('*, categories:category_id (id, slug, label), product_variants (id, product_id, size, sku, stock), product_collections (collection_id)')
    .eq('slug', slug)
    .eq('is_published', true)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw new Error(`Could not load product: ${error.message}`);
  return data ?? null;
}

export async function fetchRelatedProducts(
  productOrCategoryId: Product | string,
  excludeId?: string,
  limit = 8
): Promise<Product[]> {
  const productObj = typeof productOrCategoryId === 'string' ? null : productOrCategoryId;
  const selfId = productObj ? productObj.id : (excludeId ?? '');
  const chosenIds = (productObj?.related_product_ids ?? []).filter((id) => id && id !== selfId);

  // 1. Admin-chosen related products (exclude current and out-of-stock)
  if (chosenIds.length > 0) {
    const { data, error } = await supabase
      .from('products')
      .select('*, categories:category_id (id, slug, label), product_variants (id, product_id, size, sku, stock)')
      .in('id', chosenIds)
      .eq('is_published', true)
      .eq('status', 'active');
    if (error) throw new Error(`Could not load related products: ${error.message}`);
    const byId = new Map<string, Product>();
    for (const row of (data ?? []) as Product[]) {
      if (row.id !== selfId && totalStock(row) > 0) {
        byId.set(row.id, row);
      }
    }
    const ordered = chosenIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
    if (ordered.length > 0) return ordered.slice(0, limit);
  }

  // 2. Fallback: same collection(s) first, then same category; exclude current and out-of-stock
  const collectionIds = (productObj?.product_collections ?? []).map((c) => c.collection_id).filter(Boolean);
  const categoryId = productObj ? productObj.category_id : (typeof productOrCategoryId === 'string' ? productOrCategoryId : '');
  const seen = new Set<string>(selfId ? [selfId] : []);
  const out: Product[] = [];

  if (collectionIds.length > 0) {
    const { data: colRows } = await supabase
      .from('products')
      .select('*, categories:category_id (id, slug, label), product_variants (id, product_id, size, sku, stock), product_collections!inner(collection_id)')
      .in('product_collections.collection_id', collectionIds)
      .eq('is_published', true)
      .eq('status', 'active')
      .neq('id', selfId)
      .limit(limit * 2);
    for (const row of (colRows ?? []) as Product[]) {
      if (!seen.has(row.id) && totalStock(row) > 0) {
        seen.add(row.id);
        out.push(row);
      }
    }
  }

  if (out.length < limit && categoryId) {
    const { data, error } = await supabase
      .from('products')
      .select('*, categories:category_id (id, slug, label), product_variants (id, product_id, size, sku, stock)')
      .eq('is_published', true)
      .eq('status', 'active')
      .eq('category_id', categoryId)
      .neq('id', selfId)
      .limit(limit * 2);
    if (error) throw new Error(`Could not load related products: ${error.message}`);
    for (const row of (data ?? []) as Product[]) {
      if (!seen.has(row.id) && totalStock(row) > 0) {
        seen.add(row.id);
        out.push(row);
      }
    }
  }

  return out.slice(0, limit);
}

export function totalStock(product: Product): number {
  return (product.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0);
}

export function isOnSale(product: Product): boolean {
  if (product.sale_price === null || product.sale_price >= product.price) return false;
  const now = Date.now();
  if (product.sale_starts_at && new Date(product.sale_starts_at).getTime() > now) return false;
  if (product.sale_ends_at && new Date(product.sale_ends_at).getTime() < now) return false;
  return true;
}

export function effectivePrice(product: Product): number {
  return isOnSale(product) ? (product.sale_price as number) : product.price;
}

/**
 * Fetches verified 30-day lowest prior prices from `product_price_history`.
 * Sale/discount labels should only appear when a prior price strictly > current effective price exists.
 */
export async function fetchVerifiedPriorPrices(): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabase.rpc('get_verified_prior_30d_prices');
    if (error || !Array.isArray(data)) return {};
    const map: Record<string, number> = {};
    for (const row of data as { product_id?: string; lowest_prior_price?: number }[]) {
      if (row.product_id && typeof row.lowest_prior_price === 'number') {
        map[row.product_id] = row.lowest_prior_price;
      }
    }
    return map;
  } catch {
    return {};
  }
}

export interface VrindavanMenuItem {
  productId: string;
  menuOrder: number;
  isFeatured: boolean;
  product: Product;
}

export async function fetchVrindavanMenu(limit = 6): Promise<VrindavanMenuItem[]> {
  const { data, error } = await supabase
    .from('product_collections')
    .select(
      'menu_order, is_featured, products!inner(id, slug, name, image_url, price, mrp, sale_price, sale_starts_at, sale_ends_at, status, is_published)'
    )
    .eq('show_in_menu', true)
    .eq('products.is_published', true)
    .eq('products.status', 'active')
    .order('menu_order')
    .limit(limit);
  if (error) throw new Error(`Could not load Vrindavan menu: ${error.message}`);
  const rows = (data ?? []) as unknown as { menu_order: number; is_featured: boolean; products: Product }[];
  if (rows.length > 0) {
    return rows.map((row) => ({
      productId: row.products.id,
      menuOrder: row.menu_order,
      isFeatured: row.is_featured,
      product: row.products,
    }));
  }
  // fallback while the owner has not picked menu items: newest Vrindavan pieces
  const fallback = await fetchProducts({ vrindavan: true, limit });
  return fallback.map((product, index) => ({
    productId: product.id,
    menuOrder: index,
    isFeatured: false,
    product,
  }));
}

export function stockState(product: Product): 'in_stock' | 'low_stock' | 'out_of_stock' {
  return stockLabel(totalStock(product));
}
