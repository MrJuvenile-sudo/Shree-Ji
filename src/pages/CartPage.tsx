import { Link, useNavigate } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { FREE_SHIPPING_THRESHOLD, FREE_SHIPPING_PROGRESS } from '@/lib/cart';
import { productImageUrl } from '@/lib/products';

export default function CartPage() {
  const { cart, updateQuantity, removeFromCart, totals, count, clearCart } = useStore();
  const navigate = useNavigate();

  if (cart.length === 0) {
    return (
      <div className="animate-fade-in">
        <div className="bg-indigo-800">
          <div className="container-site flex flex-col items-center py-14 text-center sm:py-20">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-400/15 text-gold-300">
              <ShoppingBag className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-5 font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">
              Your Cart
            </h1>
            <span className="divider-gold mt-5" aria-hidden="true" />
            <p className="mt-5 max-w-xl text-sm text-ivory-200/80 sm:text-base">
              Your cart is empty — every journey begins with a single piece.
            </p>
          </div>
        </div>
        <div className="container-site py-14 text-center">
          <Link to="/shop" className="btn-primary">Browse the Collection</Link>
        </div>
      </div>
    );
  }

  const remaining = FREE_SHIPPING_THRESHOLD - totals.subtotal;
  const progress = FREE_SHIPPING_PROGRESS(totals.subtotal);

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">
            Your Cart {count > 0 && <span className="text-xl text-ivory-200/70">({count} items)</span>}
          </h1>
        </div>
      </div>

      <div className="container-site grid gap-10 py-10 lg:grid-cols-3 lg:gap-16 sm:py-14">
        <div className="lg:col-span-2">
          {/* Free shipping progress */}
          <div className="mb-6 border border-gold-400/30 bg-ivory-100 px-5 py-4">
            {remaining > 0 ? (
              <p className="text-sm text-indigo-600">
                Add <span className="font-medium">₹{remaining.toLocaleString('en-IN')}</span> more for
                free shipping
              </p>
            ) : (
              <p className="text-sm font-medium text-gold-600">You have unlocked free shipping</p>
            )}
            <div className="mt-2 h-1.5 w-full bg-ivory-300">
              <div className="h-full bg-gold-400 transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <ul className="divide-y divide-gold-400/20">
            {cart.map((item) => (
              <li key={item.variantId} className="flex gap-5 py-6">
                <Link to={`/products/${item.slug}`} className="shrink-0">
                  <img
                    src={productImageUrl(item.imageUrl)}
                    alt={item.name}
                    width={96}
                    height={128}
                    loading="lazy"
                    decoding="async"
                    className="h-32 w-24 rounded-sm object-cover sm:h-40 sm:w-32"
                  />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.slug}`}
                        className="font-heading text-xl text-indigo-800 hover:text-gold-600"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 text-sm text-indigo-500">
                        Size {item.size} · ₹{item.price.toLocaleString('en-IN')} each
                      </p>
                      {item.quantity >= item.maxStock && (
                        <p className="mt-1 text-xs text-rust-400">
                          Maximum available quantity reached
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 font-medium text-indigo-800">
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center gap-4 pt-3">
                    <div className="flex items-center border border-indigo-700/25">
                      <button
                        onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="flex h-10 w-10 items-center justify-center text-indigo-700 hover:text-gold-600"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span className="w-8 text-center text-sm text-indigo-800" aria-live="polite">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                        disabled={item.quantity >= item.maxStock}
                        aria-label="Increase quantity"
                        className="flex h-10 w-10 items-center justify-center text-indigo-700 hover:text-gold-600 disabled:opacity-30"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.variantId)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-indigo-500 hover:text-rust-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex justify-between">
            <Link
              to="/shop"
              className="inline-flex min-h-[44px] items-center text-sm text-indigo-600 underline-offset-4 hover:underline"
            >
              Continue shopping
            </Link>
            <button
              onClick={clearCart}
              className="inline-flex min-h-[44px] items-center text-sm text-indigo-400 hover:text-rust-400"
            >
              Clear cart
            </button>
          </div>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-1">
          <div className="border border-gold-400/30 bg-ivory-100 p-6 lg:sticky lg:top-32">
            <h2 className="font-heading text-2xl text-indigo-800">Order Summary</h2>
            <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
            <div className="mt-4 border border-gold-400/30 bg-cream-200/60 p-3 text-xs">
              {totals.subtotal >= FREE_SHIPPING_THRESHOLD ? (
                <p className="font-semibold text-green-800">You&apos;ve unlocked FREE Pan-India delivery!</p>
              ) : (
                <>
                  <p className="text-indigo-700">
                    Add <span className="font-semibold text-indigo-900">₹{(FREE_SHIPPING_THRESHOLD - totals.subtotal).toLocaleString('en-IN')}</span> more for <span className="font-semibold text-green-800">FREE delivery</span>
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-ivory-300">
                    <div
                      className="h-full bg-gold-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.round((totals.subtotal / FREE_SHIPPING_THRESHOLD) * 100))}%` }}
                    />
                  </div>
                </>
              )}
            </div>
            <dl className="mt-5 space-y-2.5 text-sm">
              <div className="flex justify-between text-indigo-600">
                <dt>Subtotal</dt>
                <dd>₹{totals.subtotal.toLocaleString('en-IN')}</dd>
              </div>
              <div className="flex justify-between text-indigo-600">
                <dt>Shipping</dt>
                <dd>{totals.shipping === 0 ? 'Free' : `₹${totals.shipping}`}</dd>
              </div>
              <div className="flex justify-between border-t border-gold-400/20 pt-3 text-base font-medium text-indigo-800">
                <dt>Total</dt>
                <dd>₹{totals.total.toLocaleString('en-IN')}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-indigo-400">
              All charges shown before payment. Taxes included; coupon codes applied at checkout.
            </p>
            <button onClick={() => navigate('/checkout')} className="btn-gold mt-5 w-full">
              Proceed to Checkout <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
