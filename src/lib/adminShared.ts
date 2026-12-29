import type { Category } from '@/lib/products';

export function friendlyError(error?: { message?: string } | null): string {
  if (error?.message) return error.message;
  return 'That action could not be completed. Please refresh and change something and try again.';
}

export function formatMoney(value: number): string {
  return `₹${value.toLocaleString('en-IN')}`;
}

export type AdminVariantRow = {
  id: string;
  size: string;
  sku: string;
  stock: number;
};

export type AdminProductRow = {
  id: string;
  category_id?: string | null;
  image_url?: string | null;
  name: string;
  slug: string;
  price: number;
  mrp: number;
  sale_price: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  is_published: boolean;
  vrindavan_collection: boolean;
  colours: string[] | null;
  status: 'active' | 'archived';
  audience: string;
  theme_line: string | null;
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
  product_variants: AdminVariantRow[] | null;
  product_collections: {
    collection_id: string;
    show_in_menu: boolean;
    menu_order: number;
    is_featured: boolean;
  }[] | null;
};

export type AdminCollectionRow = {
  id: string;
  slug: string;
  label: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
};

export type AdminCategoryRow = Category;

export type AdminMobileNumberRow = {
  id: string;
  phone: string;
  phone_normalized: string;
  full_name: string;
  email: string;
  city: string;
  state: string;
  pincode: string;
  address_line: string;
  user_id: string | null;
  source: string;
  sources: string[];
  orders_count: number;
  total_spent: number;
  last_order_number: string;
  notes: string;
  whatsapp_opt_in: boolean;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
};
