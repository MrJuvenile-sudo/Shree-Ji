import { effectivePrice, type Product } from '@/lib/products';

export interface CartItem {
  variantId: string;
  productId: string;
  name: string;
  slug: string;
  size: string;
  sku: string;
  price: number;
  mrp: number;
  imageUrl: string;
  quantity: number;
  maxStock: number;
}

export interface WishlistEntry {
  productId: string;
  slug: string;
  name: string;
  price: number;
  imageUrl: string;
}

const CART_KEY = 'shreeji.cart.v1';
const WISHLIST_KEY = 'shreeji.wishlist.v1';

export const FREE_SHIPPING_THRESHOLD = 999;
export const SHIPPING_FEE = 79;

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable — cart lives in memory only for this session
  }
}

export function loadCart(): CartItem[] {
  return readJSON<CartItem[]>(CART_KEY, []);
}

export function saveCart(items: CartItem[]) {
  writeJSON(CART_KEY, items);
}

export function loadWishlist(): WishlistEntry[] {
  return readJSON<WishlistEntry[]>(WISHLIST_KEY, []);
}

export function saveWishlist(items: WishlistEntry[]) {
  writeJSON(WISHLIST_KEY, items);
}

export function cartTotals(items: CartItem[]) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const shipping = items.length === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  return { subtotal, shipping, total: subtotal + shipping };
}

export function cartCount(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + i.quantity, 0);
}

export function productToCartItem(product: Product, variantId: string, quantity: number): CartItem | null {
  const variant = (product.product_variants ?? []).find((v) => v.id === variantId);
  if (!variant || variant.stock <= 0) return null;
  return {
    variantId: variant.id,
    productId: product.id,
    name: product.name,
    slug: product.slug,
    size: variant.size,
    sku: variant.sku,
    price: effectivePrice(product),
    mrp: product.mrp,
    imageUrl: product.image_url,
    quantity: Math.min(quantity, variant.stock),
    maxStock: variant.stock,
  };
}

export const FREE_SHIPPING_PROGRESS = (subtotal: number) =>
  Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));
