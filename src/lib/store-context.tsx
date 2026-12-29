import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { effectivePrice, type Product } from '@/lib/products';
import {
  loadCart,
  saveCart,
  loadWishlist,
  saveWishlist,
  cartTotals,
  cartCount,
  productToCartItem,
  type CartItem,
  type WishlistEntry,
} from '@/lib/cart';
import { useBusinessSettings } from '@/lib/settings';

interface StoreContextValue {
  cart: CartItem[];
  wishlist: WishlistEntry[];
  addToCart: (product: Product, variantId: string, quantity: number, openDrawer?: boolean) => boolean;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeFromCart: (variantId: string) => void;
  clearCart: () => void;
  toggleWishlist: (product: Product) => void;
  isWishlisted: (productId: string) => boolean;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  totals: { subtotal: number; shipping: number; total: number };
  count: number;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => loadCart());
  const [wishlist, setWishlist] = useState<WishlistEntry[]>(() => loadWishlist());
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => saveCart(cart), [cart]);
  useEffect(() => saveWishlist(wishlist), [wishlist]);

  // Sync cart & wishlist across browser tabs so switching tabs never loses or overwrites items
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'shreeji.cart') setCart(loadCart());
      if (e.key === 'shreeji.wishlist') setWishlist(loadWishlist());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // keep cart quantities honest when stock changes between sessions
  useEffect(() => {
    setCart((items) => items.map((i) => ({ ...i, quantity: Math.min(i.quantity, i.maxStock) })));
  }, []);

  const addToCart = useCallback((product: Product, variantId: string, quantity: number, openDrawer = true) => {
    const item = productToCartItem(product, variantId, quantity);
    if (!item) return false;
    setCart((items) => {
      const existing = items.find((i) => i.variantId === item.variantId);
      if (existing) {
        return items.map((i) =>
          i.variantId === item.variantId
            ? { ...i, quantity: Math.min(i.quantity + item.quantity, i.maxStock) }
            : i
        );
      }
      return [...items, item];
    });
    setCartOpen(openDrawer);
    return true;
  }, []);

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    setCart((items) =>
      quantity <= 0
        ? items.filter((i) => i.variantId !== variantId)
        : items.map((i) =>
            i.variantId === variantId
              ? { ...i, quantity: Math.min(quantity, Math.max(1, i.maxStock)) }
              : i
          )
    );
  }, []);

  const removeFromCart = useCallback((variantId: string) => {
    setCart((items) => items.filter((i) => i.variantId !== variantId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const toggleWishlist = useCallback((product: Product) => {
    setWishlist((items) => {
      if (items.some((w) => w.productId === product.id)) {
        return items.filter((w) => w.productId !== product.id);
      }
      return [
        ...items,
        {
          productId: product.id,
          slug: product.slug,
          name: product.name,
          price: effectivePrice(product),
          imageUrl: product.image_url,
        },
      ];
    });
  }, []);

  const isWishlisted = useCallback(
    (productId: string) => wishlist.some((w) => w.productId === productId),
    [wishlist]
  );

  const { settings } = useBusinessSettings();
  const totals = useMemo(
    () =>
      cartTotals(cart, {
        shippingFee: settings.shipping_fee,
        freeShippingThreshold: settings.free_shipping_threshold,
      }),
    [cart, settings.shipping_fee, settings.free_shipping_threshold]
  );
  const count = useMemo(() => cartCount(cart), [cart]);

  const value: StoreContextValue = {
    cart,
    wishlist,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    toggleWishlist,
    isWishlisted,
    cartOpen,
    setCartOpen,
    totals,
    count,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
