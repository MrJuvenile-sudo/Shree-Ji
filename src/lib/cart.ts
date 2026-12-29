import { effectivePrice, type Product } from '@/lib/products';
import type { PincodeRules } from '@/lib/settings';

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

export interface ShippingRules {
  shippingFee: number;
  freeShippingThreshold: number;
}

const CART_KEY = 'shreeji.cart.v1';
const WISHLIST_KEY = 'shreeji.wishlist.v1';

export const DEFAULT_FREE_SHIPPING_THRESHOLD = 999;
export const DEFAULT_SHIPPING_FEE = 79;

// Keep named exports for legacy callers while dynamic settings override them in UI/StoreContext
export const FREE_SHIPPING_THRESHOLD = DEFAULT_FREE_SHIPPING_THRESHOLD;
export const SHIPPING_FEE = DEFAULT_SHIPPING_FEE;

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

export function computeShipping(
  payableSubtotal: number,
  hasItems: boolean,
  rules: ShippingRules = { shippingFee: DEFAULT_SHIPPING_FEE, freeShippingThreshold: DEFAULT_FREE_SHIPPING_THRESHOLD }
): number {
  if (!hasItems) return 0;
  if (rules.freeShippingThreshold <= 0) return 0;
  return payableSubtotal >= rules.freeShippingThreshold ? 0 : rules.shippingFee;
}

export interface ShippingEvaluation {
  serviceable: boolean;
  serviceabilityReason: string | null;
  codAllowedForPin: boolean;
  baseShipping: number;
  pincodeSurcharge: number;
  shippingTotal: number;
}

/**
 * Unified pincode & shipping evaluation mirrored identically in:
 * ProductDetailPage pincode checker, CartPage/CartDrawer, CheckoutPage, and Postgres `place_order`.
 */
export function evaluateShippingAndPincode(
  payableSubtotal: number,
  hasItems: boolean,
  rawPincode: string,
  shippingRules: ShippingRules,
  pincodeRules?: PincodeRules | null
): ShippingEvaluation {
  const baseShipping = computeShipping(payableSubtotal, hasItems, shippingRules);
  const pin = rawPincode.trim();
  const mode = pincodeRules?.mode ?? 'all_except_blocked';
  const allowed = pincodeRules?.allowed_pincodes ?? [];
  const blocked = pincodeRules?.blocked_pincodes ?? [];
  const codBlocked = pincodeRules?.cod_blocked_pincodes ?? [];
  const surcharges = pincodeRules?.surcharges ?? [];

  if (/^[1-9][0-9]{5}$/.test(pin)) {
    if (mode === 'only_allowed' && !allowed.includes(pin)) {
      return {
        serviceable: false,
        serviceabilityReason: `Delivery is currently available only to serviceable pincodes (not ${pin}).`,
        codAllowedForPin: false,
        baseShipping,
        pincodeSurcharge: 0,
        shippingTotal: baseShipping,
      };
    }
    if (blocked.includes(pin)) {
      return {
        serviceable: false,
        serviceabilityReason: `Delivery is currently unavailable to pincode ${pin}.`,
        codAllowedForPin: false,
        baseShipping,
        pincodeSurcharge: 0,
        shippingTotal: baseShipping,
      };
    }

    let bestLen = 0;
    let surcharge = 0;
    for (const r of surcharges) {
      const pref = (r.prefix_or_pin ?? '').trim();
      if (pref && pin.startsWith(pref) && pref.length > bestLen) {
        bestLen = pref.length;
        surcharge = Math.max(0, Math.round(r.fee || 0));
      }
    }
    return {
      serviceable: true,
      serviceabilityReason: null,
      codAllowedForPin: !codBlocked.includes(pin),
      baseShipping,
      pincodeSurcharge: hasItems ? surcharge : 0,
      shippingTotal: hasItems ? baseShipping + surcharge : 0,
    };
  }

  return {
    serviceable: true,
    serviceabilityReason: null,
    codAllowedForPin: true,
    baseShipping,
    pincodeSurcharge: 0,
    shippingTotal: baseShipping,
  };
}

export function cartTotals(
  items: CartItem[],
  rules: ShippingRules = { shippingFee: DEFAULT_SHIPPING_FEE, freeShippingThreshold: DEFAULT_FREE_SHIPPING_THRESHOLD }
) {
  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const shipping = computeShipping(subtotal, items.length > 0, rules);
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

export const FREE_SHIPPING_PROGRESS = (subtotal: number, threshold = DEFAULT_FREE_SHIPPING_THRESHOLD) =>
  threshold <= 0 ? 100 : Math.min(100, Math.round((subtotal / threshold) * 100));
