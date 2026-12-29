import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight, Lock, MapPin } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { evaluateShippingAndPincode, FREE_SHIPPING_PROGRESS } from '@/lib/cart';
import { useBusinessSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import { useSeo } from '@/lib/seo';

export default function CartPage() {
  useSeo({
    title: 'Shopping Bag — SHREEJI',
    description: 'Review your SHREEJI shopping bag and check delivery shipping by pincode.',
    canonicalPath: '/cart',
    noindex: true,
  });
  const { cart, updateQuantity, removeFromCart, totals, count, clearCart } = useStore();
  const { settings } = useBusinessSettings();
  const [pinCheck, setPinCheck] = useState('');
  const navigate = useNavigate();

  if (cart.length === 0) {
    return (
      <div className="min-h-[70vh] bg-slate-50/70 py-14 animate-fade-in">
        <div className="container-site max-w-lg">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-800">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900">Your Shopping Bag is Empty</h1>
            <p className="mt-2 text-sm text-slate-500">
              Every journey begins with a single piece — explore our latest devotional collection.
            </p>
            <Link to="/shop" className="btn-primary mt-6 rounded-lg">Browse the Collection</Link>
          </div>
        </div>
      </div>
    );
  }

  const freeThreshold = settings.free_shipping_threshold;
  const remaining = Math.max(0, freeThreshold - totals.subtotal);
  const progress = FREE_SHIPPING_PROGRESS(totals.subtotal, freeThreshold);
  const validPin = /^[1-9][0-9]{5}$/.test(pinCheck.trim());
  const pinEval = evaluateShippingAndPincode(
    totals.subtotal,
    cart.length > 0,
    validPin ? pinCheck.trim() : '',
    { shippingFee: settings.shipping_fee, freeShippingThreshold: settings.free_shipping_threshold },
    settings.pincode_rules
  );
  const displayShipping = validPin ? pinEval.shippingTotal : totals.shipping;
  const displayTotal = totals.subtotal + displayShipping;

  return (
    <div className="min-h-screen bg-slate-50/70 pb-36 animate-fade-in lg:pb-14">
      <div className="border-b border-slate-200 bg-white">
        <div className="container-site flex flex-wrap items-center justify-between gap-2 py-4 sm:py-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
              Shopping Bag
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              {count} item{count === 1 ? '' : 's'} ready for checkout
            </p>
          </div>
          <button
            onClick={clearCart}
            className="text-xs font-medium text-slate-500 underline-offset-4 hover:text-rose-600 hover:underline"
          >
            Clear bag
          </button>
        </div>
      </div>

      <div className="container-site grid gap-6 py-6 lg:grid-cols-3 lg:gap-10 sm:py-8">
        <div className="lg:col-span-2">
          {/* Free shipping progress */}
          <div className="mb-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
            {remaining > 0 ? (
              <p className="text-sm text-slate-700">
                Add <span className="font-bold text-slate-900">₹{remaining.toLocaleString('en-IN')}</span> more to unlock{' '}
                <span className="font-semibold text-emerald-700">FREE delivery</span>
              </p>
            ) : (
              <p className="text-sm font-semibold text-emerald-700">You have unlocked FREE Pan-India shipping!</p>
            )}
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gold-500 transition-all duration-500" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {cart.map((item) => (
              <li key={item.variantId} className="flex gap-4 p-4 sm:gap-5 sm:p-5">
                <Link to={`/products/${item.slug}`} className="shrink-0">
                  <img
                    src={productImageUrl(item.imageUrl)}
                    alt={item.name}
                    width={96}
                    height={128}
                    loading="lazy"
                    decoding="async"
                    className="h-28 w-20 rounded-lg border border-slate-100 object-cover sm:h-36 sm:w-28"
                  />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.slug}`}
                        className="font-heading text-base font-bold text-slate-900 hover:text-indigo-800 sm:text-lg"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                        Size {item.size} · ₹{item.price.toLocaleString('en-IN')} each
                      </p>
                      {item.quantity >= item.maxStock && (
                        <p className="mt-1 text-xs font-medium text-rose-600">
                          Maximum available quantity reached
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 font-heading text-base font-bold tabular-nums text-slate-900">
                      ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                    <div className="flex items-center overflow-hidden rounded-lg border border-slate-300 bg-slate-50">
                      <button
                        onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-white hover:text-indigo-900"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold text-slate-900" aria-live="polite">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                        disabled={item.quantity >= item.maxStock}
                        aria-label="Increase quantity"
                        className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-white hover:text-indigo-900 disabled:opacity-30"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.variantId)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4">
            <Link
              to="/shop"
              className="inline-flex min-h-[40px] items-center text-sm font-medium text-indigo-800 underline-offset-4 hover:underline"
            >
              ← Continue shopping
            </Link>
          </div>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-1">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:sticky lg:top-24">
            <h2 className="border-b border-slate-100 pb-3 font-heading text-lg font-bold text-slate-900">
              Order Summary
            </h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="tabular-nums">₹{totals.subtotal.toLocaleString('en-IN')}</dd>
              </div>
              <div className="flex justify-between text-slate-600">
                <dt>Shipping{pinEval.pincodeSurcharge > 0 ? ' (incl. pincode rule)' : ''}</dt>
                <dd className={displayShipping === 0 ? 'font-semibold text-emerald-700' : 'tabular-nums'}>
                  {displayShipping === 0 ? 'FREE' : `₹${displayShipping}`}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                <dt>Total Payable</dt>
                <dd className="tabular-nums">₹{displayTotal.toLocaleString('en-IN')}</dd>
              </div>
            </dl>
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <label htmlFor="cart-pin" className="flex items-center gap-1.5 text-[0.68rem] font-semibold text-slate-600">
                <MapPin className="h-3.5 w-3.5 text-[#64152F]" aria-hidden="true" />
                Check Pincode Shipping &amp; COD
              </label>
              <input
                id="cart-pin"
                inputMode="numeric"
                maxLength={6}
                value={pinCheck}
                onChange={(e) => setPinCheck(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                placeholder="Enter 6-digit pincode"
                className="mt-1.5 min-h-[36px] w-full rounded border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
              />
              {validPin && (
                <p className={`mt-1.5 text-[0.68rem] ${pinEval.serviceable ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {!pinEval.serviceable
                    ? pinEval.serviceabilityReason
                    : pinEval.codAllowedForPin
                      ? 'Delivery available (UPI, WhatsApp & COD eligible).'
                      : 'Delivery available (COD unavailable for this pincode).'}
                </p>
              )}
            </div>
            <p className="mt-2.5 text-xs text-slate-500">
              All taxes included. Coupon codes can be applied on the next step.
            </p>
            <button onClick={() => navigate('/checkout')} className="btn-gold mt-5 w-full rounded-lg font-bold">
              <Lock className="h-4 w-4" aria-hidden="true" />
              Proceed to Checkout <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </div>

      {/* Sticky mobile checkout bar — solid white background above bottom nav */}
      <div className="fixed inset-x-0 bottom-[58px] z-40 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-6px_20px_rgba(15,23,42,0.10)] md:bottom-0 lg:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-500">
              Bag Total ({count})
            </p>
            <p className="font-heading text-lg font-bold leading-tight tabular-nums text-slate-900">
              ₹{totals.total.toLocaleString('en-IN')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/checkout')}
            className="btn-gold shrink-0 flex-1 rounded-lg font-bold"
          >
            Proceed to Checkout <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
