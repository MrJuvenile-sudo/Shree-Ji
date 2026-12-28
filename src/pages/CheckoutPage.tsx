import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, AlertCircle, Smartphone, MessageCircle, Banknote, TicketPercent, Check, X } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { supabase } from '@/lib/supabase';
import { usePaymentSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import { FREE_SHIPPING_THRESHOLD, SHIPPING_FEE } from '@/lib/cart';

interface FormState {
  full_name: string;
  phone: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
}

const EMPTY: FormState = {
  full_name: '',
  phone: '',
  email: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
};

const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Jammu & Kashmir', 'Ladakh', 'Puducherry', 'Chandigarh',
  'Andaman & Nicobar Islands', 'Dadra & Nagar Haveli and Daman & Diu',
];

type PaymentMethod = 'upi' | 'whatsapp' | 'cod';

interface CouponState {
  status: 'idle' | 'checking' | 'valid' | 'invalid';
  message: string;
  discount: number;
  code: string;
}

function validate(form: FormState): Partial<Record<keyof FormState, string>> {
  const errors: Partial<Record<keyof FormState, string>> = {};
  if (form.full_name.trim().length < 2) errors.full_name = 'Please enter your full name.';
  if (!/^[6-9][0-9]{9}$/.test(form.phone)) errors.phone = 'Enter a 10-digit Indian mobile number.';
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) errors.email = 'Enter a valid email (optional but recommended).';
  if (form.line1.trim().length < 3) errors.line1 = 'Enter a house number and street.';
  if (!form.city.trim()) errors.city = 'Enter your city.';
  if (!form.state) errors.state = 'Select your state.';
  if (!/^[1-9][0-9]{5}$/.test(form.pincode)) errors.pincode = 'Enter a valid 6-digit pincode.';
  return errors;
}

const CHECKOUT_DRAFT_KEY = 'shreeji.checkoutDraft';

interface CheckoutDraft {
  form: FormState;
  coupon: string;
  couponState: CouponState;
  method: PaymentMethod;
}

function loadCheckoutDraft(): Partial<CheckoutDraft> {
  try {
    const raw = localStorage.getItem(CHECKOUT_DRAFT_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<CheckoutDraft>;
  } catch {
    return {};
  }
}

export default function CheckoutPage() {
  const { cart, totals, clearCart } = useStore();
  const navigate = useNavigate();
  const paymentSettings = usePaymentSettings();
  const [initialDraft] = useState(() => loadCheckoutDraft());
  const [form, setForm] = useState<FormState>(() => ({ ...EMPTY, ...(initialDraft.form ?? {}) }));
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [coupon, setCoupon] = useState(() => initialDraft.coupon ?? '');
  const [couponState, setCouponState] = useState<CouponState>(
    () => initialDraft.couponState ?? { status: 'idle', message: '', discount: 0, code: '' }
  );
  const [method, setMethod] = useState<PaymentMethod>(() => initialDraft.method ?? 'upi');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        CHECKOUT_DRAFT_KEY,
        JSON.stringify({ form, coupon, couponState, method })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [form, coupon, couponState, method]);

  const upiAvailable = (paymentSettings?.upi_enabled ?? false) && Boolean(paymentSettings?.upi_vpa.trim());
  const whatsappAvailable = (paymentSettings?.whatsapp_enabled ?? false) && Boolean(paymentSettings?.whatsapp_number.trim());
  const codAvailable = paymentSettings?.cod_enabled ?? false;

  // Server computes shipping and the COD minimum on the POST-DISCOUNT amount.
  const discount = couponState.status === 'valid' ? couponState.discount : 0;
  const payable = Math.max(0, totals.subtotal - discount);
  const shipping = payable >= FREE_SHIPPING_THRESHOLD ? 0 : totals.subtotal > 0 ? SHIPPING_FEE : 0;
  const displayTotals = { subtotal: totals.subtotal, discount, shipping, total: payable + shipping };
  const codBlocked =
    codAvailable &&
    paymentSettings?.cod_min_total != null &&
    payable < (paymentSettings.cod_min_total as number);

  const fallbackMethod: PaymentMethod | null = upiAvailable
    ? 'upi'
    : whatsappAvailable
      ? 'whatsapp'
      : codAvailable && !codBlocked
        ? 'cod'
        : null;

  useEffect(() => {
    const methodAvailable =
      (method === 'upi' && upiAvailable) ||
      (method === 'whatsapp' && whatsappAvailable) ||
      (method === 'cod' && codAvailable && !codBlocked);
    if (!methodAvailable && fallbackMethod && method !== fallbackMethod) setMethod(fallbackMethod);
  }, [method, upiAvailable, whatsappAvailable, codAvailable, codBlocked, fallbackMethod]);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let value = e.target.value;
    if (key === 'phone') value = value.replace(/[^0-9]/g, '').slice(0, 10);
    if (key === 'pincode') value = value.replace(/[^0-9]/g, '').slice(0, 6);
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const changeCoupon = (value: string) => {
    setCoupon(value.toUpperCase());
    if (couponState.status !== 'idle') setCouponState({ status: 'idle', message: '', discount: 0, code: '' });
  };

  const applyCoupon = async () => {
    const code = coupon.trim();
    if (!code) {
      setCouponState({ status: 'invalid', message: 'Type a coupon code first.', discount: 0, code: '' });
      return;
    }
    setCouponState((s) => ({ ...s, status: 'checking', message: '' }));
    const { data, error } = await supabase.rpc('preview_coupon', {
      p_code: code,
      p_subtotal: totals.subtotal,
    });
    const result = (data ?? null) as { valid?: boolean; message?: string; discount?: number; code?: string } | null;
    if (error || !result) {
      setCouponState({ status: 'invalid', message: 'Could not check this code right now. You can still place the order.', discount: 0, code: '' });
      return;
    }
    if (result.valid) {
      setCouponState({ status: 'valid', message: `Coupon applied — you save Rs ${(result.discount ?? 0).toLocaleString('en-IN')}`, discount: result.discount ?? 0, code: result.code ?? code });
    } else {
      setCouponState({ status: 'invalid', message: result.message ?? 'That code is not valid.', discount: 0, code: '' });
    }
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    setServerError(null);
    const errs = validate(form);
    setErrors(errs);
    const firstErrKey = Object.keys(errs)[0] as keyof FormState | undefined;
    if (firstErrKey) {
      const el = document.getElementById(`checkout-${firstErrKey}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus();
      setServerError('Please fill in the highlighted contact and delivery fields above.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('place_order', {
        p_items: cart.map((i) => ({ variant_id: i.variantId, quantity: i.quantity })),
        p_contact: {
          full_name: form.full_name.trim(),
          phone: form.phone,
          email: form.email.trim(),
          line1: form.line1.trim(),
          line2: form.line2.trim(),
          city: form.city.trim(),
          state: form.state,
          pincode: form.pincode,
        },
        p_coupon_code: coupon.trim() || null,
        p_payment_method: method,
      });
      if (error) throw new Error(error.message);

      const result = data as { guest_token?: string };
      if (!result?.guest_token) throw new Error('unexpected');

      try {
        sessionStorage.setItem('shreeji.lastOrderToken', result.guest_token);
        localStorage.removeItem(CHECKOUT_DRAFT_KEY);
      } catch {
        // ignore storage failures
      }

      clearCart();
      if (method === 'upi') {
        navigate(`/pay/${result.guest_token}`);
      } else {
        navigate(`/order-confirmation?order=${result.guest_token}&method=${method}`);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      const knownProblem =
        message.includes('Too many requests') ||
        message.includes('not available') ||
        message.includes('not configured') ||
        message.includes('stock') ||
        message.includes('Coupon') ||
        message.includes('coupon') ||
        message.includes('Cash on Delivery') ||
        message.includes('no longer available') ||
        message.includes('Invalid') ||
        message.includes('Missing');
      setServerError(
        knownProblem
          ? message.charAt(0).toUpperCase() + message.slice(1)
          : 'Could not place the order. Please check your details and try again.'
      );
      setSubmitting(false);
    }
  };

  if (cart.length === 0 && !submitting) {
    return (
      <div className="animate-fade-in">
        <div className="bg-indigo-800">
          <div className="container-site py-12 sm:py-16">
            <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">Checkout</h1>
          </div>
        </div>
        <div className="container-site py-16 text-center">
          <p className="text-sm text-indigo-500">Your cart is empty.</p>
          <Link to="/shop" className="btn-primary mt-6">Browse the Collection</Link>
        </div>
      </div>
    );
  }

  const field = (key: keyof FormState, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, optional = false) => (
    <div>
      <label htmlFor={`checkout-${key}`} className="mb-1 block text-xs font-medium text-indigo-600">
        {label} {optional && <span className="text-indigo-400">(optional)</span>}
      </label>
      <input
        id={`checkout-${key}`}
        value={form[key]}
        onChange={set(key)}
        aria-invalid={!!errors[key]}
        className={`min-h-[48px] w-full border bg-ivory-100 px-3 text-sm text-indigo-800 placeholder:text-indigo-400/60 focus:outline-none ${
          errors[key] ? 'border-rust-400' : 'border-indigo-700/30 focus:border-gold-400'
        }`}
        {...props}
      />
      {errors[key] && <p className="mt-1 text-xs text-rust-400">{errors[key]}</p>}
    </div>
  );

  const methodOptions: { id: PaymentMethod; label: string; hint: string; Icon: typeof Smartphone }[] = [];
  if (upiAvailable) methodOptions.push({ id: 'upi', label: 'UPI', hint: 'Pay via QR Code, Google Pay, PhonePe, Amazon Pay or any UPI app', Icon: Smartphone });
  if (whatsappAvailable) methodOptions.push({ id: 'whatsapp', label: 'WhatsApp order', hint: 'Place your order and confirm directly with our team on WhatsApp', Icon: MessageCircle });
  if (codAvailable) methodOptions.push({ id: 'cod', label: 'Cash on Delivery', hint: paymentSettings?.cod_note || 'Pay via cash or UPI when your order is delivered', Icon: Banknote });

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12 sm:py-16">
          <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">Checkout</h1>
          <p className="mt-3 text-sm text-ivory-200/80">
            Guest checkout — no account needed. All charges shown before you confirm.
          </p>
        </div>
      </div>

      <form id="checkout-form" onSubmit={submit} className="container-site pb-28 pt-10 sm:py-14 lg:pb-14" noValidate>
        {/* Mobile summary first */}
        <div className="mb-8 lg:hidden">
          <CheckoutSummary
            cart={cart}
            totals={displayTotals}
            coupon={coupon}
            setCoupon={changeCoupon}
            onApplyCoupon={applyCoupon}
            couponState={couponState}
            submitting={submitting}
            canSubmit={Boolean(fallbackMethod)}
            method={method}
            upiAvailable={upiAvailable}
            showPlaceButton={false}
          />
        </div>

        <div className="grid gap-10 lg:grid-cols-3 lg:gap-16">
          <div className="space-y-6 lg:col-span-2">
          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="font-heading text-2xl text-indigo-800">Contact</h2>
            <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {field('full_name', 'Full name', { autoComplete: 'name', placeholder: 'Your name' })}
              {field('phone', 'Mobile number', { inputMode: 'numeric', autoComplete: 'tel', placeholder: '10-digit mobile' })}
              {field('email', 'Email', { type: 'email', autoComplete: 'email', placeholder: 'you@example.com' }, true)}
            </div>
          </section>

          <section aria-labelledby="address-heading">
            <h2 id="address-heading" className="font-heading text-2xl text-indigo-800">Delivery Address</h2>
            <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {field('line1', 'Address line 1', { autoComplete: 'address-line1', placeholder: 'House / street' })}
              {field('line2', 'Address line 2', { autoComplete: 'address-line2', placeholder: 'Landmark, area' }, true)}
              {field('city', 'City', { autoComplete: 'address-level2' })}
              <div>
                <label htmlFor="checkout-state" className="mb-1 block text-xs font-medium text-indigo-600">State</label>
                <select
                  id="checkout-state"
                  value={form.state}
                  onChange={set('state')}
                  aria-invalid={!!errors.state}
                  className={`min-h-[48px] w-full border bg-ivory-100 px-3 text-sm text-indigo-800 focus:outline-none ${
                    errors.state ? 'border-rust-400' : 'border-indigo-700/30 focus:border-gold-400'
                  }`}
                >
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {errors.state && <p className="mt-1 text-xs text-rust-400">{errors.state}</p>}
              </div>
              {field('pincode', 'Pincode', { inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '6-digit pincode' })}
            </div>
          </section>

          <section aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="font-heading text-2xl text-indigo-800">Payment</h2>
            <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
            {methodOptions.length === 0 ? (
              <p className="mt-5 border border-gold-400/30 bg-cream-200 px-4 py-3 text-sm text-indigo-600">
                Online payment methods are being set up. Please check back shortly — Radhe Radhe.
              </p>
            ) : (
              <div className="mt-5 space-y-2" role="radiogroup" aria-label="Payment method">
                {methodOptions.map(({ id, label, hint, Icon }) => (
                  <label
                    key={id}
                    className={`flex cursor-pointer items-start gap-3 border p-4 transition-colors ${
                      method === id ? 'border-gold-400 bg-cream-200/70' : 'border-indigo-700/25 bg-ivory-100 hover:border-gold-400/60'
                    } ${id === 'cod' && codBlocked ? 'opacity-50' : ''}`}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      value={id}
                      checked={method === id}
                      onChange={() => setMethod(id)}
                      disabled={id === 'cod' && codBlocked}
                      className="mt-1 accent-indigo-700"
                    />
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" aria-hidden="true" />
                    <span>
                      <span className="block text-sm font-medium text-indigo-800">{label}</span>
                      <span className="mt-0.5 block text-xs text-indigo-500">
                        {id === 'cod' && codBlocked
                          ? codBlocked && couponState.status === 'valid'
                            ? `Available on orders above ₹${paymentSettings?.cod_min_total?.toLocaleString('en-IN')} after discounts — remove the coupon to use COD`
                            : `Available on orders above ₹${paymentSettings?.cod_min_total?.toLocaleString('en-IN')}`
                          : hint}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            {paymentSettings?.payment_instructions && (
              <p className="mt-3 text-xs text-indigo-500">{paymentSettings.payment_instructions}</p>
            )}
          </section>

          {serverError && (
            <div className="flex items-start gap-2 border border-rust-200 bg-rust-50 px-4 py-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rust-400" aria-hidden="true" />
              <p className="text-sm text-rust-500">{serverError}</p>
            </div>
          )}
        </div>

        {/* Summary */}
        <aside className="hidden lg:block">
          <CheckoutSummary
            cart={cart}
            totals={displayTotals}
            coupon={coupon}
            setCoupon={changeCoupon}
            onApplyCoupon={applyCoupon}
            couponState={couponState}
            submitting={submitting}
            canSubmit={Boolean(fallbackMethod)}
            method={method}
            upiAvailable={upiAvailable}
            showPlaceButton
          />
        </aside>
        </div>
      </form>

      {/* Sticky mobile order bar — flush at bottom like Amazon/Flipkart */}
      {!submitting && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-gold-400/40 bg-white/98 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(49,10,24,0.10)] backdrop-blur lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              <p className="text-[0.68rem] uppercase tracking-widest2 text-indigo-500">Total</p>
              <p className="font-heading text-lg font-bold leading-tight tabular-nums text-indigo-900">
                ₹{displayTotals.total.toLocaleString('en-IN')}
                {discount > 0 && (
                  <span className="ml-1.5 text-xs font-normal text-gold-600 line-through">
                    ₹{(totals.subtotal + displayTotals.shipping).toLocaleString('en-IN')}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={submitting || !fallbackMethod}
              className="btn-gold shrink-0 flex-1 font-semibold disabled:opacity-50"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Placing…' : 'Place Order'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface CartLine {
  variantId: string;
  imageUrl: string;
  name: string;
  size: string;
  price: number;
  quantity: number;
}

interface SummaryTotals {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

function CheckoutSummary({
  cart,
  totals,
  coupon,
  setCoupon,
  onApplyCoupon,
  couponState,
  submitting,
  canSubmit,
  method,
  upiAvailable,
  showPlaceButton,
}: {
  cart: CartLine[];
  totals: SummaryTotals;
  coupon: string;
  setCoupon: (value: string) => void;
  onApplyCoupon: () => void;
  couponState: CouponState;
  submitting: boolean;
  canSubmit: boolean;
  method: PaymentMethod;
  upiAvailable: boolean;
  showPlaceButton: boolean;
}) {
  return (
    <div className="border border-gold-400/30 bg-ivory-100 p-6 lg:sticky lg:top-32">
      <h2 className="font-heading text-2xl text-indigo-800">Your Order</h2>
      <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
      <ul className="mt-4 space-y-3">
        {cart.map((i) => (
          <li key={i.variantId} className="flex gap-3">
            <img
              src={productImageUrl(i.imageUrl)}
              alt=""
              width={44}
              height={56}
              loading="lazy"
              className="h-14 w-11 rounded-sm object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-indigo-800">{i.name}</p>
              <p className="text-xs text-indigo-500">
                {i.size} × {i.quantity}
              </p>
            </div>
            <p className="text-sm text-indigo-700">₹{(i.price * i.quantity).toLocaleString('en-IN')}</p>
          </li>
        ))}
      </ul>

      <div className="mt-5">
        <label htmlFor="coupon" className="mb-1 block text-xs font-medium text-indigo-600">
          Coupon code <span className="text-indigo-400">(if you have one)</span>
        </label>
        <div className="flex gap-2">
          <input
            id="coupon"
            value={coupon}
            onChange={(e) => setCoupon(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onApplyCoupon();
              }
            }}
            placeholder="e.g. RADHE10"
            className="min-h-[44px] w-full min-w-0 border border-indigo-700/30 bg-ivory-200 px-3 text-sm uppercase text-indigo-800 placeholder:normal-case placeholder:text-indigo-400/60 focus:border-gold-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onApplyCoupon}
            disabled={couponState.status === 'checking' || !coupon.trim()}
            className="btn-outline inline-flex shrink-0 items-center gap-1.5 px-4 disabled:opacity-50"
          >
            {couponState.status === 'checking' ? (
              'Checking…'
            ) : couponState.status === 'valid' ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" /> Applied
              </>
            ) : (
              <>
                <TicketPercent className="h-4 w-4" aria-hidden="true" /> Apply
              </>
            )}
          </button>
        </div>
        {couponState.status === 'valid' && (
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-green-700" role="status">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {couponState.message} ({couponState.code})
          </p>
        )}
        {couponState.status === 'invalid' && (
          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-rust-500" role="alert">
            <X className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {couponState.message}
          </p>
        )}
        {couponState.status === 'idle' && (
          <p className="mt-1 text-[0.68rem] text-indigo-400">Tap Apply to check your code before ordering.</p>
        )}
        {couponState.status === 'valid' && (
          <button
            type="button"
            onClick={() => {
              setCoupon('');
            }}
            className="mt-1 text-[0.68rem] text-indigo-500 underline underline-offset-2 hover:text-rust-400"
          >
            Remove coupon
          </button>
        )}
      </div>

      <dl className="mt-5 space-y-2 border-t border-gold-400/20 pt-4 text-sm">
        <div className="flex justify-between text-indigo-600">
          <dt>Subtotal</dt>
          <dd>₹{totals.subtotal.toLocaleString('en-IN')}</dd>
        </div>
        {totals.discount > 0 && (
          <div className="flex justify-between font-medium text-green-700">
            <dt>Coupon discount</dt>
            <dd>-₹{totals.discount.toLocaleString('en-IN')}</dd>
          </div>
        )}
        <div className="flex justify-between text-indigo-600">
          <dt>Shipping</dt>
          <dd>{totals.shipping === 0 ? 'Free' : `₹${totals.shipping}`}</dd>
        </div>
        <div className="flex justify-between border-t border-gold-400/20 pt-3 text-base font-medium text-indigo-800">
          <dt>Total</dt>
          <dd>
            ₹{totals.total.toLocaleString('en-IN')}
            {totals.discount > 0 && (
              <span className="ml-2 text-xs font-normal text-indigo-400 line-through">
                ₹{(totals.subtotal + totals.shipping).toLocaleString('en-IN')}
              </span>
            )}
          </dd>
        </div>
      </dl>

      {showPlaceButton && (
        <>
          <button
            type="submit"
            disabled={submitting || !canSubmit}
            className="btn-gold mt-5 w-full disabled:opacity-50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Placing your order…' : 'Place Order'}
          </button>
          <p className="mt-3 text-center text-[0.68rem] text-indigo-400">
            {method === 'upi' && upiAvailable
              ? 'After placing the order you will be taken to our secure UPI payment gateway (QR, GPay, PhonePe, Amazon Pay & more).'
              : method === 'whatsapp'
                ? 'Your order will be saved and you can send it on WhatsApp in one tap.'
                : 'Your order is confirmed immediately — pay when your order arrives at your doorstep.'}
          </p>
        </>
      )}
    </div>
  );
}
