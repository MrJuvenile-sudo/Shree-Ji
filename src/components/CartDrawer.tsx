import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { X, Minus, Plus, Trash2, ShoppingBag } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { FREE_SHIPPING_PROGRESS } from '@/lib/cart';
import { useBusinessSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';

export default function CartDrawer() {
  const { cart, cartOpen, setCartOpen, updateQuantity, removeFromCart, totals, count } = useStore();
  const { settings } = useBusinessSettings();
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCartOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCartOpen]);

  useEffect(() => {
    if (!cartOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [cartOpen]);

  if (!cartOpen) return null;

  const freeThreshold = settings.free_shipping_threshold;
  const remaining = Math.max(0, freeThreshold - totals.subtotal);
  const progress = FREE_SHIPPING_PROGRESS(totals.subtotal, freeThreshold);

  return (
    <div className="fixed inset-0 z-60">
      <div
        className="absolute inset-0 bg-indigo-900/60 animate-fade-in"
        onClick={() => setCartOpen(false)}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        className="absolute inset-y-0 right-0 flex w-full max-w-md animate-slide-in-right flex-col bg-ivory-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gold-400/30 px-5 py-4">
          <h2 className="flex items-center gap-2 font-heading text-2xl text-indigo-800">
            <ShoppingBag className="h-5 w-5 text-gold-600" aria-hidden="true" />
            Your Cart {count > 0 && <span className="text-sm text-indigo-500">({count})</span>}
          </h2>
          <button
            onClick={() => setCartOpen(false)}
            aria-label="Close cart"
            className="flex h-11 w-11 items-center justify-center text-indigo-700 hover:text-indigo-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {cart.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <p className="font-heading text-2xl text-indigo-800">Your cart awaits</p>
            <p className="text-sm text-indigo-500">
              Add pieces that speak to you — your devotion, delivered gently.
            </p>
            <button
              onClick={() => {
                setCartOpen(false);
                navigate('/shop');
              }}
              className="btn-primary"
            >
              Start shopping
            </button>
          </div>
        ) : (
          <>
            {/* Free shipping progress (real, honest) */}
            <div className="border-b border-gold-400/20 px-5 py-3">
              {remaining > 0 ? (
                <p className="text-xs text-indigo-600">
                  Add <span className="font-medium">₹{remaining.toLocaleString('en-IN')}</span> more for
                  free shipping
                </p>
              ) : (
                <p className="text-xs font-medium text-gold-600">You have unlocked free shipping</p>
              )}
              <div className="mt-2 h-1.5 w-full bg-ivory-300">
                <div
                  className="h-full bg-gold-400 transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <ul className="flex-1 divide-y divide-gold-400/15 overflow-y-auto px-5">
              {cart.map((item) => (
                <li key={item.variantId} className="flex gap-4 py-4">
                  <Link
                    to={`/products/${item.slug}`}
                    onClick={() => setCartOpen(false)}
                    className="shrink-0"
                  >
                    <img
                      src={productImageUrl(item.imageUrl)}
                      alt={item.name}
                      width={72}
                      height={96}
                      loading="lazy"
                      decoding="async"
                      className="h-24 w-[72px] rounded-sm object-cover"
                    />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-heading text-base text-indigo-800">{item.name}</p>
                        <p className="text-xs text-indigo-500">
                          {item.size} · ₹{item.price.toLocaleString('en-IN')}
                        </p>
                      </div>
                      <button
                        onClick={() => removeFromCart(item.variantId)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="flex h-9 w-9 items-center justify-center text-indigo-400 hover:text-rust-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <div className="flex items-center border border-indigo-700/25">
                        <button
                          onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                          aria-label="Decrease quantity"
                          className="flex h-9 w-9 items-center justify-center text-indigo-700 hover:text-gold-600"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-7 text-center text-sm text-indigo-800">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                          disabled={item.quantity >= item.maxStock}
                          aria-label="Increase quantity"
                          className="flex h-9 w-9 items-center justify-center text-indigo-700 hover:text-gold-600 disabled:opacity-30"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="text-sm font-medium text-indigo-800">
                        ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="border-t border-gold-400/30 px-5 py-4">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-indigo-600">
                  <span>Subtotal</span>
                  <span>₹{totals.subtotal.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-indigo-600">
                  <span>Shipping</span>
                  <span>{totals.shipping === 0 ? 'Free' : `₹${totals.shipping}`}</span>
                </div>
                <div className="flex justify-between border-t border-gold-400/20 pt-2 font-medium text-indigo-800">
                  <span>Total</span>
                  <span>₹{totals.total.toLocaleString('en-IN')}</span>
                </div>
              </div>
              <button
                onClick={() => {
                  setCartOpen(false);
                  navigate('/checkout');
                }}
                className="btn-gold mt-4 w-full"
              >
                Proceed to Checkout
              </button>
              <button
                onClick={() => {
                  setCartOpen(false);
                  navigate('/cart');
                }}
                className="mt-2 w-full py-2 text-center text-sm text-indigo-600 underline-offset-4 hover:underline"
              >
                View full cart
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
