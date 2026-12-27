import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Package, MapPin, MessageCircle, ShieldCheck, ChevronRight, Truck, LogOut, User, Printer } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { useAuth } from '@/lib/auth';
import { usePaymentSettings } from '@/lib/settings';
import { buildGeneralWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import { fetchProducts, type Product } from '@/lib/products';
import { DbProductCard, ProductGridSkeleton, CarouselSkeleton } from '@/components/CatalogUI';

export function WishlistPage() {
  const { wishlist, isWishlisted, toggleWishlist } = useStore();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wishlist.length === 0) {
      setProducts([]);
      return;
    }
    let cancelled = false;
    // wishlist stores only ids/details; refetch live catalogue data for the saved ids
    fetchProducts({ limit: 40 })
      .then((all) => {
        if (cancelled) return;
        const ids = new Set(wishlist.map((w) => w.productId));
        setProducts(all.filter((p) => ids.has(p.id)));
      })
      .catch(() => !cancelled && setError('Could not load your wishlist. Please refresh the page.'));
    return () => {
      cancelled = true;
    };
  }, [wishlist]);

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site flex flex-col items-center py-14 text-center sm:py-20">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-400/15 text-gold-300">
            <Heart className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">
            Your Wishlist
          </h1>
          <span className="divider-gold mt-5" aria-hidden="true" />
          <p className="mt-5 max-w-xl text-sm text-ivory-200/80 sm:text-base">
            Designs you love, saved in one place on this device.
          </p>
        </div>
      </div>

      <div className="container-site py-14">
        {error && (
          <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-500" role="alert">
            {error}
          </p>
        )}

        {!error && products === null && <ProductGridSkeleton count={8} />}

        {!error && products !== null && products.length === 0 && (
          <div className="mx-auto max-w-xl border border-gold-400/40 bg-ivory-100 p-8 text-center sm:p-10">
            <h2 className="font-heading text-2xl text-indigo-800">Nothing saved yet</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-indigo-500">
              Tap the heart on any design and it will wait for you here.
            </p>
            <Link to="/shop" className="btn-outline mt-6">Browse the collection</Link>
          </div>
        )}

        {!error && products !== null && products.length > 0 && (
          <>
            <p className="mb-6 text-sm text-indigo-500">
              {products.length} saved design{products.length === 1 ? '' : 's'}
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
              {products.map((p) => (
                <div key={p.id} className="relative">
                  <DbProductCard product={p} />
                  {isWishlisted(p.id) && (
                    <button
                      onClick={() => toggleWishlist(p)}
                      aria-label={`Remove ${p.name} from wishlist`}
                      className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-ivory-100/90 text-rust-400 shadow-sm transition-colors hover:text-rust-500"
                    >
                      <Heart className="h-4 w-4 fill-current" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface OrderSummary {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total: number;
  created_at: string;
  full_name?: string;
  phone?: string;
  line1?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

interface SavedDraftAddress {
  full_name?: string;
  phone?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
}

function loadSavedAddress(): SavedDraftAddress | null {
  try {
    const raw = localStorage.getItem('shreeji.checkoutDraft');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { form?: SavedDraftAddress };
    if (parsed?.form?.line1 && parsed?.form?.city) return parsed.form;
    return null;
  } catch {
    return null;
  }
}

const STATUS_LABELS: Record<string, string> = {
  new: 'Order Placed',
  payment_verification: 'Payment Verification',
  confirmed: 'Confirmed',
  printing: 'Printing',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  return_requested: 'Return Requested',
  exchanged: 'Exchanged',
  refunded: 'Refunded',
};

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function AccountPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const { count, wishlist } = useStore();
  const paymentSettings = usePaymentSettings();
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [ordersError, setOrdersError] = useState(false);
  const [savedDraftAddress] = useState<SavedDraftAddress | null>(() => loadSavedAddress());

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase
      .from('orders')
      .select('id, order_number, status, payment_status, payment_method, total, created_at, full_name, phone, line1, city, state, pincode')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setOrdersError(true);
        else setOrders(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (authLoading) {
    return (
      <div className="container-site py-20" aria-busy="true">
        <div className="mx-auto h-48 max-w-md animate-pulse bg-ivory-300" />
      </div>
    );
  }

  if (!user) {
    return <AuthPanel />;
  }

  const displayName =
    (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    user.email?.split('@')[0] ||
    'SHREEJI Member';
  const initial = displayName.charAt(0).toUpperCase();
  const latestOrderAddress = orders?.find((o) => o.line1 && o.city);
  const displayAddress = savedDraftAddress ?? latestOrderAddress ?? null;
  const waSupportUrl = paymentSettings?.whatsapp_number
    ? buildWhatsAppChatUrl(paymentSettings.whatsapp_number, buildGeneralWhatsAppMessage())
    : '';

  return (
    <div className="animate-fade-in">
      {/* Profile Hero Header */}
      <div className="bg-gradient-to-br from-indigo-900 via-indigo-800 to-peacock">
        <div className="container-site py-8 sm:py-12">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-gold-400/70 bg-gold-400/20 font-heading text-2xl font-bold text-gold-300 shadow-sm sm:h-18 sm:w-18">
                {initial}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-gold-400/20 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-gold-300">
                    SHREEJI Member
                  </span>
                </div>
                <h1 className="mt-1.5 truncate font-heading text-2xl font-bold text-ivory-100 sm:text-4xl">
                  Hello, {displayName}
                </h1>
                <p className="mt-0.5 truncate text-xs text-ivory-200/80 sm:text-sm">{user.email}</p>
              </div>
            </div>

            {/* Quick Account Metrics */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <Link
                to="/account/orders"
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-xs transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {orders ? orders.length : '—'}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/85">Orders</p>
              </Link>
              <Link
                to="/wishlist"
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-xs transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {wishlist.length}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/85">Wishlist</p>
              </Link>
              <Link
                to="/cart"
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-xs transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {count}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/85">In Bag</p>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="container-site max-w-5xl space-y-10 py-8 sm:py-12">
        {/* Amazon / Flipkart Style Account Hub Grid */}
        <section aria-label="Account shortcuts">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link
              to="/account/orders"
              className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                <Package className="h-5 w-5 text-gold-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                  Your Orders
                </p>
                <p className="mt-0.5 text-xs text-indigo-500">
                  Track packages, download GST invoices &amp; reorder
                </p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            </Link>

            <Link
              to="/track-order"
              className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                <Truck className="h-5 w-5 text-gold-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                  Track Any Order
                </p>
                <p className="mt-0.5 text-xs text-indigo-500">
                  Live 8-step dispatch &amp; delivery updates
                </p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            </Link>

            <Link
              to="/wishlist"
              className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                <Heart className="h-5 w-5 text-pink-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                  Saved Wishlist ({wishlist.length})
                </p>
                <p className="mt-0.5 text-xs text-indigo-500">
                  View designs you loved &amp; move them to bag
                </p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            </Link>

            <Link
              to="/cart"
              className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                <ShoppingBag className="h-5 w-5 text-gold-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                  Shopping Bag ({count})
                </p>
                <p className="mt-0.5 text-xs text-indigo-500">
                  Review items &amp; proceed to UPI, WhatsApp, or COD
                </p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            </Link>

            <Link
              to="/checkout"
              className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                <MapPin className="h-5 w-5 text-gold-600" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                  Delivery Address
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs text-indigo-500">
                  {displayAddress
                    ? `${displayAddress.line1}, ${displayAddress.city} - ${displayAddress.pincode}`
                    : 'Add or update your shipping address at checkout'}
                </p>
              </div>
              <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            </Link>

            {waSupportUrl ? (
              <a
                href={waSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-3.5 border border-green-700/25 bg-green-50/60 p-4 transition-all hover:border-green-700 hover:shadow-sm"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-green-700 text-white">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-green-800">
                    WhatsApp Support
                  </p>
                  <p className="mt-0.5 text-xs text-indigo-600">
                    Instant help with orders, sizing &amp; returns
                  </p>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
              </a>
            ) : (
              <Link
                to="/contact"
                className="group flex items-start gap-3.5 border border-gold-400/30 bg-ivory-100 p-4 transition-all hover:border-gold-400 hover:shadow-sm"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-cream-200 text-indigo-800">
                  <MessageCircle className="h-5 w-5 text-gold-600" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-base font-semibold text-indigo-900 group-hover:text-gold-600">
                    Customer Support
                  </p>
                  <p className="mt-0.5 text-xs text-indigo-500">
                    Contact our team or view return policy
                  </p>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>

        {/* Recent Orders Section */}
        <section aria-labelledby="orders-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="orders-heading" className="font-heading text-2xl font-semibold text-indigo-900">
                Recent Orders
              </h2>
              <span className="mt-2 block h-px w-12 bg-gold-400" aria-hidden="true" />
            </div>
            <Link
              to="/account/orders"
              className="btn-outline min-h-[40px] px-4 text-xs"
            >
              View All Orders
            </Link>
          </div>

          {ordersError && (
            <p className="mt-5 border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-500" role="alert">
              Could not load your orders. Please refresh the page.
            </p>
          )}

          {orders !== null && orders.length === 0 && (
            <div className="mt-5 border border-gold-400/30 bg-ivory-100 p-8 text-center">
              <ShoppingBag className="mx-auto h-7 w-7 text-gold-600" aria-hidden="true" />
              <p className="mt-3 font-heading text-lg text-indigo-800">No orders placed under this account yet</p>
              <p className="mt-1 text-xs text-indigo-500">
                Guest orders can always be tracked via your confirmation link or Track Order page.
              </p>
              <Link to="/shop" className="btn-primary mt-5">Start Shopping</Link>
            </div>
          )}

          {orders !== null && orders.length > 0 && (
            <ul className="mt-5 space-y-3">
              {orders.slice(0, 5).map((o) => (
                <li
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-4 border border-gold-400/30 bg-ivory-100 p-4 sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-heading text-base font-semibold text-indigo-900">{o.order_number}</p>
                      <span className="rounded-sm bg-cream-200 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-indigo-800">
                        {STATUS_LABELS[o.status] ?? o.status}
                      </span>
                      <span
                        className={`rounded-sm px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider ${
                          o.payment_status === 'paid'
                            ? 'bg-green-100 text-green-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {o.payment_status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-indigo-500">
                      Placed on {new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })} ·{' '}
                      {o.payment_method.toUpperCase()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="mr-2 font-heading text-base font-bold tabular-nums text-indigo-900">
                      {inr(o.total)}
                    </p>
                    <Link
                      to={`/orders/${o.id}`}
                      className="btn-outline min-h-[38px] px-3 text-xs"
                    >
                      Order Details
                    </Link>
                    <Link
                      to={`/invoice/${o.id}`}
                      className="btn-outline inline-flex min-h-[38px] items-center gap-1 px-3 text-xs"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Invoice
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Login & Security Card */}
        <section className="flex flex-wrap items-center justify-between gap-4 border border-gold-400/30 bg-cream-200/50 p-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-green-700" aria-hidden="true" />
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-indigo-900">
                <User className="h-4 w-4 text-gold-600" aria-hidden="true" /> Account &amp; Security
              </p>
              <p className="mt-0.5 text-xs text-indigo-600">
                Signed in as <span className="font-medium">{user.email}</span> · Guest checkout is also always available.
              </p>
            </div>
          </div>
          <button
            onClick={() => signOut()}
            className="btn-outline inline-flex min-h-[42px] items-center gap-2 border-rust-200 text-xs text-rust-600 hover:border-rust-400 hover:bg-rust-50 hover:text-rust-700"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign Out
          </button>
        </section>
      </div>
    </div>
  );
}

function AuthPanel() {
  const { count, wishlist } = useStore();
  return (
    <div className="animate-fade-in">
      <div className="bg-gradient-to-br from-indigo-900 via-indigo-800 to-peacock">
        <div className="container-site flex flex-col items-center py-10 text-center sm:py-14">
          <span className="rounded-full bg-gold-400/20 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-widest2 text-gold-300">
            SHREEJI Account
          </span>
          <h1 className="mt-3 font-heading text-3xl font-bold text-ivory-100 sm:text-5xl">Welcome Back</h1>
          <p className="mt-3 max-w-md text-xs text-ivory-200/85 sm:text-sm">
            Sign in to manage your orders, GST invoices, and saved address — or track any guest order below.
          </p>
        </div>
      </div>
      <div className="container-site max-w-md py-8 sm:py-10">
        <div className="border border-gold-400/35 bg-ivory-100 p-5 shadow-sm sm:p-8">
          <AuthForm />
        </div>
      </div>
      <div className="container-site max-w-2xl pb-14">
        <div className="grid gap-3 border-t border-gold-400/25 pt-8 sm:grid-cols-3">
          <Link to="/track-order" className="border border-gold-400/30 bg-ivory-100 p-4 text-center transition-all hover:-translate-y-0.5 hover:border-gold-400 hover:shadow-sm">
            <Truck className="mx-auto h-5 w-5 text-gold-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-indigo-900">Track Guest Order</p>
            <p className="mt-0.5 text-xs text-indigo-500">Check live delivery status</p>
          </Link>
          <Link to="/wishlist" className="border border-gold-400/30 bg-ivory-100 p-4 text-center transition-all hover:-translate-y-0.5 hover:border-gold-400 hover:shadow-sm">
            <Heart className="mx-auto h-5 w-5 text-pink-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-indigo-900">Wishlist ({wishlist.length})</p>
            <p className="mt-0.5 text-xs text-indigo-500">Saved on this device</p>
          </Link>
          <Link to="/cart" className="border border-gold-400/30 bg-ivory-100 p-4 text-center transition-all hover:-translate-y-0.5 hover:border-gold-400 hover:shadow-sm">
            <ShoppingBag className="mx-auto h-5 w-5 text-gold-600" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-indigo-900">Shopping Bag ({count})</p>
            <p className="mt-0.5 text-xs text-indigo-500">Review &amp; checkout</p>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function AuthForm() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName.trim() } },
        });
        if (error) throw error;
        setDone(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not complete sign-in. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="container-site max-w-md py-16 text-center">
        <h2 className="font-heading text-2xl text-indigo-800">Welcome to SHREEJI</h2>
        <p className="mt-3 text-sm text-indigo-500">
          Your account is created. You are now signed in — your orders will appear here after your
          first purchase.
        </p>
        <Link to="/shop" className="btn-primary mt-6">Browse the Collection</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {mode === 'signup' && (
        <div>
          <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-indigo-600">
            Full name
          </label>
          <input
            id="auth-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="name"
            className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 focus:border-gold-400 focus:outline-none"
          />
        </div>
      )}
      <div>
        <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-indigo-600">
          Email
        </label>
        <input
          id="auth-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 focus:border-gold-400 focus:outline-none"
        />
      </div>
      <div>
        <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-indigo-600">
          Password
        </label>
        <input
          id="auth-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 focus:border-gold-400 focus:outline-none"
        />
      </div>

      {error && (
        <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-500" role="alert">
          {error}
        </p>
      )}

      <button type="submit" disabled={busy} className="btn-gold w-full">
        {busy ? 'Please wait…' : mode === 'signup' ? 'Create Account' : 'Sign In'}
      </button>
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'signin' ? 'signup' : 'signin');
          setError(null);
        }}
        className="w-full py-2 text-center text-sm text-indigo-600 underline-offset-4 hover:underline"
      >
        {mode === 'signin'
          ? 'New to SHREEJI? Create an account'
          : 'Already have an account? Sign in'}
      </button>
    </form>
  );
}

export function NotFoundPage() {
  const [suggestions, setSuggestions] = useState<Product[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 8 })
      .then((p) => !cancelled && setSuggestions(p))
      .catch(() => !cancelled && setSuggestions([]));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="animate-fade-in">
      <div className="container-site flex flex-col items-center py-20 text-center sm:py-28">
        <p className="font-devanagari text-xl text-gold-600">॥ राधे राधे ॥</p>
        <h1 className="mt-4 font-heading text-6xl text-indigo-800 sm:text-7xl">404</h1>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-indigo-500 sm:text-base">
          This page seems to have wandered off into the kunj. Let us walk you back to familiar paths.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Link to="/" className="btn-primary min-w-[180px]">Back to Home</Link>
          <Link to="/shop" className="btn-outline min-w-[180px]">Browse the Shop</Link>
        </div>
      </div>
      <div className="container-site pb-20">
        <h2 className="text-center font-heading text-2xl text-indigo-800">Perhaps you were looking for</h2>
        <div className="mt-8">
          {!suggestions && <CarouselSkeleton />}
          {suggestions && suggestions.length > 0 && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
              {suggestions.map((p) => (
                <DbProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
