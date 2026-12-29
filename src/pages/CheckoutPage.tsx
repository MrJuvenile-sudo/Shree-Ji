import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, AlertCircle, Smartphone, MessageCircle, Banknote, TicketPercent, Check, X, ShieldCheck, ShoppingBag } from 'lucide-react';
import { AmazonPayLogo, GPayLogo, PaytmLogo, PhonePeLogo, UpiAppsLogo } from '@/components/PaymentAppLogos';
import { useStore } from '@/lib/store-context';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { isValidUpiVpa, useBusinessSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import { evaluateShippingAndPincode } from '@/lib/cart';
import { useSeo } from '@/lib/seo';
import { triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import {
  EMPTY_ADDRESS_FIELDS,
  INDIAN_STATES,
  fetchUserAddresses,
  normalizeIndianPhone,
  saveUserAddress,
  validateAddressFields,
  type SavedAddress,
} from '@/lib/addresses';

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
  ...EMPTY_ADDRESS_FIELDS,
  email: '',
};

type PaymentMethod = 'upi' | 'whatsapp' | 'cod';

interface CouponState {
  status: 'idle' | 'checking' | 'valid' | 'invalid';
  message: string;
  discount: number;
  code: string;
}

function validate(form: FormState): Partial<Record<keyof FormState, string>> {
  const errors: Partial<Record<keyof FormState, string>> = {
    ...validateAddressFields(form),
  };
  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Enter a valid email (optional but recommended).';
  }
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
  useSeo({
    title: 'Checkout — SHREEJI',
    description: 'Complete delivery details and choose UPI, WhatsApp, or Cash on Delivery.',
    canonicalPath: '/checkout',
    noindex: true,
  });
  const { user, loading: authLoading } = useAuth();
  const { cart, totals, clearCart } = useStore();
  const navigate = useNavigate();
  const { settings } = useBusinessSettings();
  const [initialDraft] = useState(() => loadCheckoutDraft());
  const [form, setForm] = useState<FormState>(() => ({ ...EMPTY, ...(initialDraft.form ?? {}) }));
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [coupon, setCoupon] = useState(() => initialDraft.coupon ?? '');
  const [couponState, setCouponState] = useState<CouponState>(
    () => initialDraft.couponState ?? { status: 'idle', message: '', discount: 0, code: '' }
  );
  const [method, setMethod] = useState<PaymentMethod>(() => initialDraft.method ?? 'upi');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [saveAddressChecked, setSaveAddressChecked] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  // Auto-prefill empty checkout fields from saved addresses, account profile & latest order
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const metaName = typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
      const metaPhone = typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone.trim() : '';
      const userEmail = user.email ?? '';

      const [addrList, profileRes, lastOrderRes] = await Promise.all([
        fetchUserAddresses(user.id).catch(() => [] as SavedAddress[]),
        supabase.from('profiles').select('display_name, phone').eq('id', user.id).maybeSingle(),
        supabase
          .from('orders')
          .select('full_name, phone, email, line1, line2, city, state, pincode')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (cancelled) return;

      setSavedAddresses(addrList);
      const defAddr = addrList.find((a) => a.is_default) ?? addrList[0] ?? null;
      if (defAddr) setSelectedAddressId(defAddr.id);

      const p = profileRes.data as { display_name?: string; phone?: string } | null;
      const o = lastOrderRes.data as Partial<FormState> | null;
      const preferred = defAddr ?? o;

      setForm((prev) => ({
        full_name: prev.full_name || preferred?.full_name || p?.display_name || metaName || '',
        phone: prev.phone || normalizeIndianPhone(preferred?.phone || p?.phone || metaPhone || ''),
        email: prev.email || o?.email || userEmail || '',
        line1: prev.line1 || preferred?.line1 || '',
        line2: prev.line2 || preferred?.line2 || '',
        city: prev.city || preferred?.city || '',
        state: prev.state || preferred?.state || '',
        pincode: prev.pincode || preferred?.pincode || '',
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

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

  const upiAvailable = settings.upi_enabled && isValidUpiVpa(settings.upi_vpa);
  const whatsappAvailable = settings.whatsapp_enabled && Boolean(settings.whatsapp_number.trim());
  const codAvailable = settings.cod_enabled;

  const discount = couponState.status === 'valid' ? couponState.discount : 0;
  const payable = Math.max(0, totals.subtotal - discount);
  const shippingEval = evaluateShippingAndPincode(
    payable,
    totals.subtotal > 0,
    form.pincode,
    {
      shippingFee: settings.shipping_fee,
      freeShippingThreshold: settings.free_shipping_threshold,
    },
    settings.pincode_rules
  );
  const shipping = shippingEval.shippingTotal;
  const codTooLow =
    codAvailable && settings.cod_min_total != null && payable < settings.cod_min_total;
  const codTooHigh =
    codAvailable && settings.cod_max_total != null && payable > settings.cod_max_total;
  const codBlockedByPin = codAvailable && !shippingEval.codAllowedForPin;
  const codBlocked = codTooLow || codTooHigh || codBlockedByPin;
  const codFee = method === 'cod' && codAvailable && !codBlocked ? settings.cod_fee : 0;
  const displayTotals = {
    subtotal: totals.subtotal,
    discount,
    shipping,
    codFee,
    total: payable + shipping + codFee,
  };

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
    if (key === 'line1' || key === 'line2' || key === 'city' || key === 'state' || key === 'pincode') {
      setSelectedAddressId(null);
    }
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
    if (!errs.pincode && !shippingEval.serviceable) {
      errs.pincode = shippingEval.serviceabilityReason ?? `Delivery is currently unavailable to pincode ${form.pincode.trim()}.`;
    }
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
      triggerOwnerNotificationDispatch();

      if (user && saveAddressChecked && !selectedAddressId) {
        await saveUserAddress(user.id, {
          label: 'Home',
          full_name: form.full_name.trim(),
          phone: form.phone,
          line1: form.line1.trim(),
          line2: form.line2.trim(),
          city: form.city.trim(),
          state: form.state,
          pincode: form.pincode,
          is_default: savedAddresses.length === 0,
        }).catch(() => undefined);
      }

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
        message.includes('Delivery is currently unavailable') ||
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

  if (authLoading) {
    return (
      <div className="min-h-[70vh] bg-slate-50/70 py-14 animate-fade-in" aria-busy="true">
        <div className="container-site max-w-lg">
          <div className="h-56 animate-pulse rounded-xl bg-slate-200/70" />
        </div>
      </div>
    );
  }

  if (cart.length === 0 && !submitting) {
    return (
      <div className="min-h-[70vh] bg-slate-50/70 py-14 animate-fade-in">
        <div className="container-site max-w-lg">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-800">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </span>
            <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900">Your shopping bag is empty</h1>
            <p className="mt-2 text-sm text-slate-500">Add items to your bag to continue to checkout.</p>
            <Link to="/shop" className="btn-primary mt-6 rounded-lg">Browse the Collection</Link>
          </div>
        </div>
      </div>
    );
  }

  const field = (key: keyof FormState, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, optional = false) => (
    <div>
      <label htmlFor={`checkout-${key}`} className="mb-1.5 block text-xs font-semibold text-slate-700">
        {label} {optional && <span className="font-normal text-slate-400">(optional)</span>}
      </label>
      <input
        id={`checkout-${key}`}
        value={form[key]}
        onChange={set(key)}
        aria-invalid={!!errors[key]}
        className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
          errors[key]
            ? 'border-rose-400 focus:ring-rose-200'
            : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/10'
        }`}
        {...props}
      />
      {errors[key] && <p className="mt-1 text-xs text-rose-600">{errors[key]}</p>}
    </div>
  );

  const methodOptions: { id: PaymentMethod; label: string; badge: string; hint: string; Icon: typeof Smartphone }[] = [];
  if (upiAvailable) methodOptions.push({ id: 'upi', label: 'UPI Payment', badge: 'Zero Fee', hint: 'QR Code & verified UPI options', Icon: Smartphone });
  if (whatsappAvailable) methodOptions.push({ id: 'whatsapp', label: 'WhatsApp Order', badge: 'Personal Support', hint: 'Send order directly to our WhatsApp desk', Icon: MessageCircle });
  if (codAvailable) methodOptions.push({
    id: 'cod',
    label: 'Cash on Delivery',
    badge: settings.cod_fee > 0 ? `+₹${settings.cod_fee} COD Fee` : 'Pay at Door',
    hint: settings.cod_note || 'Pay via cash or UPI when your order is delivered',
    Icon: Banknote,
  });

  return (
    <div className="min-h-screen bg-slate-50/80 animate-fade-in">
      {/* Minimal Amazon/Flipkart-style 3-step Checkout Stepper */}
      <div className="border-b border-slate-200 bg-white">
        <div className="container-site py-3">
          <ol className="mx-auto flex max-w-md items-center justify-between text-xs" aria-label="Checkout progress">
            <li className="flex items-center gap-1.5 font-medium text-emerald-700">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[0.65rem] text-white">✓</span>
              <span>Bag</span>
            </li>
            <span className="h-px flex-1 mx-3 bg-emerald-500/40" aria-hidden="true" />
            <li className="flex items-center gap-1.5 font-semibold text-indigo-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-900 text-[0.65rem] font-bold text-white">2</span>
              <span>Address &amp; Review</span>
            </li>
            <span className="h-px flex-1 mx-3 bg-slate-200" aria-hidden="true" />
            <li className="flex items-center gap-1.5 font-medium text-slate-400">
              <span className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white text-[0.65rem]">3</span>
              <span>Payment</span>
            </li>
          </ol>
        </div>
      </div>

      <form id="checkout-form" onSubmit={submit} className="container-site pb-28 pt-5 sm:py-8 lg:pb-14" noValidate>
        {/* Mobile summary first */}
        <div className="mb-5 lg:hidden">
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

        <div className="grid gap-6 lg:grid-cols-3 lg:gap-10">
          <div className="space-y-5 lg:col-span-2">
          <section aria-labelledby="contact-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 id="contact-heading" className="font-heading text-lg font-bold text-slate-900">1. Contact Details</h2>
              {user ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[0.68rem] font-semibold text-emerald-700">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Signed in ({user.email})
                </span>
              ) : (
                <Link to="/account" className="text-xs font-semibold text-[#64152F] hover:underline">
                  Guest Checkout · Sign in
                </Link>
              )}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field('full_name', 'Full name', { autoComplete: 'name', placeholder: 'Your name' })}
              {field('phone', 'Mobile number', { inputMode: 'numeric', autoComplete: 'tel', placeholder: '10-digit mobile' })}
              {field('email', 'Email', { type: 'email', autoComplete: 'email', placeholder: 'you@example.com' }, true)}
            </div>
          </section>

          <section aria-labelledby="address-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 id="address-heading" className="font-heading text-lg font-bold text-slate-900">2. Delivery Address</h2>
              {user && (
                <Link to="/account/addresses" className="text-xs font-semibold text-[#64152F] hover:underline">
                  Manage Saved Addresses
                </Link>
              )}
            </div>

            {user && savedAddresses.length > 0 && (
              <div className="mt-4 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Saved Addresses
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {savedAddresses.map((addr) => {
                    const isSelected = selectedAddressId === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setSelectedAddressId(addr.id);
                          setForm((prev) => ({
                            ...prev,
                            full_name: addr.full_name,
                            phone: normalizeIndianPhone(addr.phone),
                            line1: addr.line1,
                            line2: addr.line2 || '',
                            city: addr.city,
                            state: addr.state,
                            pincode: addr.pincode,
                          }));
                          setErrors({});
                        }}
                        className={`rounded-lg border p-3 text-left text-xs transition-all ${
                          isSelected
                            ? 'border-[#64152F] bg-[#FFF9F1] ring-1 ring-[#64152F]'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {addr.full_name}{' '}
                            <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase text-slate-600">
                              {addr.label}
                            </span>
                          </span>
                          {addr.is_default && (
                            <span className="text-[0.62rem] font-semibold text-[#64152F]">Default</span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-slate-600">
                          {addr.line1}{addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} — {addr.pincode}
                        </p>
                        <p className="mt-0.5 font-medium text-slate-500">+91 {normalizeIndianPhone(addr.phone)}</p>
                      </button>
                    );
                  })}
                </div>
                {selectedAddressId && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAddressId(null);
                      setForm((prev) => ({ ...prev, line1: '', line2: '', city: '', state: '', pincode: '' }));
                    }}
                    className="text-xs font-semibold text-indigo-700 hover:underline"
                  >
                    + Use a different delivery address
                  </button>
                )}
              </div>
            )}

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field('line1', 'Address line 1', { autoComplete: 'address-line1', placeholder: 'House no., building, street' })}
              {field('line2', 'Address line 2', { autoComplete: 'address-line2', placeholder: 'Landmark, area' }, true)}
              {field('city', 'City', { autoComplete: 'address-level2', placeholder: 'City' })}
              <div>
                <label htmlFor="checkout-state" className="mb-1.5 block text-xs font-semibold text-slate-700">State</label>
                <select
                  id="checkout-state"
                  value={form.state}
                  onChange={set('state')}
                  aria-invalid={!!errors.state}
                  className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                    errors.state
                      ? 'border-rose-400 focus:ring-rose-200'
                      : 'border-slate-300 focus:border-indigo-700 focus:ring-indigo-700/10'
                  }`}
                >
                  <option value="">Select state</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {errors.state && <p className="mt-1 text-xs text-rose-600">{errors.state}</p>}
              </div>
              {field('pincode', 'Pincode', { inputMode: 'numeric', autoComplete: 'postal-code', placeholder: '6-digit pincode' })}
            </div>

            {user && !selectedAddressId && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={saveAddressChecked}
                  onChange={(e) => setSaveAddressChecked(e.target.checked)}
                  className="h-4 w-4 accent-[#64152F]"
                />
                <span>Save this address to My Account for future orders</span>
              </label>
            )}
          </section>

          <section aria-labelledby="payment-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 id="payment-heading" className="font-heading text-lg font-bold text-slate-900">3. Payment Method</h2>
              <span className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Safe &amp; Encrypted
              </span>
            </div>
            {methodOptions.length === 0 ? (
              <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-slate-700">
                Online payment methods are being set up. Please check back shortly — Radhe Radhe.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Payment method">
                {methodOptions.map(({ id, label, badge, hint, Icon }) => {
                  const active = method === id;
                  return (
                    <label
                      key={id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
                        active
                          ? 'border-indigo-800 bg-indigo-50/40 ring-1 ring-indigo-800'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      } ${id === 'cod' && codBlocked ? 'cursor-not-allowed opacity-50' : ''}`}
                    >
                      <input
                        type="radio"
                        name="payment-method"
                        value={id}
                        checked={active}
                        onChange={() => setMethod(id)}
                        disabled={id === 'cod' && codBlocked}
                        className="mt-1 accent-indigo-800"
                      />
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-indigo-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">{label}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[0.62rem] font-semibold ${id === 'upi' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                            {badge}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {id === 'cod' && codBlocked
                            ? codBlockedByPin
                              ? `Cash on Delivery is unavailable for pincode ${form.pincode}`
                              : codTooHigh
                                ? `Available up to ₹${settings.cod_max_total?.toLocaleString('en-IN')}`
                                : `Available on orders ₹${settings.cod_min_total?.toLocaleString('en-IN')}+`
                            : hint}
                        </span>
                        {id === 'upi' && settings.upi_verified_merchant && (
                          <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <GPayLogo className="h-7 w-11 px-1" />
                            <PhonePeLogo className="h-7 w-9 px-1" />
                            <PaytmLogo className="h-7 w-11 px-1" />
                            <AmazonPayLogo className="h-7 w-11 px-1" />
                            <UpiAppsLogo className="h-7 w-11 px-1" />
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {settings.payment_instructions && (
              <p className="mt-3 text-xs text-slate-500">{settings.payment_instructions}</p>
            )}
          </section>

          {serverError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <p className="text-sm text-rose-700">{serverError}</p>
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

      {/* Sticky mobile order bar — solid white background, flush at bottom like Amazon/Flipkart */}
      {!submitting && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-6px_24px_rgba(15,23,42,0.12)] lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-500">Total Payable</p>
              <p className="font-heading text-lg font-bold leading-tight tabular-nums text-slate-900">
                ₹{displayTotals.total.toLocaleString('en-IN')}
                {discount > 0 && (
                  <span className="ml-1.5 text-xs font-normal text-slate-400 line-through">
                    ₹{(totals.subtotal + displayTotals.shipping).toLocaleString('en-IN')}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={submitting || !fallbackMethod}
              className="btn-gold shrink-0 flex-1 rounded-lg font-bold disabled:opacity-50"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Placing…' : method === 'upi' ? 'Continue to Pay' : 'Place Order'}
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
  codFee?: number;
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
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:sticky lg:top-20">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="font-heading text-lg font-bold text-slate-900">Order Summary</h2>
        <span className="text-xs font-medium text-slate-500">{cart.reduce((s, i) => s + i.quantity, 0)} item(s)</span>
      </div>
      <ul className="mt-4 space-y-3">
        {cart.map((i) => (
          <li key={i.variantId} className="flex items-center gap-3">
            <img
              src={productImageUrl(i.imageUrl)}
              alt=""
              width={44}
              height={56}
              loading="lazy"
              className="h-14 w-11 rounded-md border border-slate-100 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900">{i.name}</p>
              <p className="text-xs text-slate-500">
                Size {i.size} × {i.quantity}
              </p>
            </div>
            <p className="text-sm font-semibold tabular-nums text-slate-900">₹{(i.price * i.quantity).toLocaleString('en-IN')}</p>
          </li>
        ))}
      </ul>

      <div className="mt-5">
        <label htmlFor="coupon" className="mb-1.5 block text-xs font-semibold text-slate-700">
          Coupon code <span className="font-normal text-slate-400">(optional)</span>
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
            className="min-h-[42px] w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-indigo-700 focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={onApplyCoupon}
            disabled={couponState.status === 'checking' || !coupon.trim()}
            className="btn-outline inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold disabled:opacity-50"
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
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-700" role="status">
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {couponState.message} ({couponState.code})
          </p>
        )}
        {couponState.status === 'invalid' && (
          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600" role="alert">
            <X className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {couponState.message}
          </p>
        )}
        {couponState.status === 'idle' && (
          <p className="mt-1 text-[0.68rem] text-slate-400">Tap Apply to check your code before ordering.</p>
        )}
        {couponState.status === 'valid' && (
          <button
            type="button"
            onClick={() => {
              setCoupon('');
            }}
            className="mt-1 text-[0.68rem] text-slate-500 underline underline-offset-2 hover:text-rose-600"
          >
            Remove coupon
          </button>
        )}
      </div>

      <dl className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm">
        <div className="flex justify-between text-slate-600">
          <dt>Subtotal</dt>
          <dd className="tabular-nums">₹{totals.subtotal.toLocaleString('en-IN')}</dd>
        </div>
        {totals.discount > 0 && (
          <div className="flex justify-between font-medium text-emerald-700">
            <dt>Coupon discount</dt>
            <dd className="tabular-nums">-₹{totals.discount.toLocaleString('en-IN')}</dd>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <dt>Delivery</dt>
          <dd className={totals.shipping === 0 ? 'font-medium text-emerald-700' : 'tabular-nums'}>
            {totals.shipping === 0 ? 'FREE' : `₹${totals.shipping}`}
          </dd>
        </div>
        {(totals.codFee ?? 0) > 0 && (
          <div className="flex justify-between text-slate-600">
            <dt>Cash on Delivery Fee</dt>
            <dd className="tabular-nums">₹{totals.codFee}</dd>
          </div>
        )}
        <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
          <dt>Total Payable</dt>
          <dd className="tabular-nums">
            ₹{totals.total.toLocaleString('en-IN')}
            {totals.discount > 0 && (
              <span className="ml-2 text-xs font-normal text-slate-400 line-through">
                ₹{(totals.subtotal + totals.shipping + (totals.codFee ?? 0)).toLocaleString('en-IN')}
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
            className="btn-gold mt-5 w-full rounded-lg font-bold disabled:opacity-50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'Placing your order…' : method === 'upi' ? 'Continue to UPI Payment' : 'Place Order'}
          </button>
          <p className="mt-3 text-center text-[0.7rem] text-slate-500">
            {method === 'upi' && upiAvailable
              ? 'Next: Pay via QR, GPay, PhonePe, Paytm or Amazon Pay on our secure UPI gateway.'
              : method === 'whatsapp'
                ? 'Your order will be saved and ready to send on WhatsApp in one tap.'
                : 'Your order is confirmed immediately — pay when your order arrives.'}
          </p>
        </>
      )}
    </div>
  );
}
