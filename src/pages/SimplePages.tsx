import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, ShoppingBag, Package, MapPin, MessageCircle, ShieldCheck, ChevronRight, Truck, LogOut, User, Printer, Eye, EyeOff, Mail, KeyRound, ArrowLeft } from 'lucide-react';
import { useStore } from '@/lib/store-context';
import { useAuth } from '@/lib/auth';
import { usePaymentSettings } from '@/lib/settings';
import { buildGeneralWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import { fetchProducts, type Product } from '@/lib/products';
import { DbProductCard, ProductGridSkeleton, CarouselSkeleton } from '@/components/CatalogUI';
import QuickViewModal from '@/components/QuickViewModalDb';

export function WishlistPage() {
  const { wishlist } = useStore();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quickView, setQuickView] = useState<Product | null>(null);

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
    <div className="min-h-screen bg-slate-50/70 animate-fade-in">
      <div className="border-b border-slate-200 bg-white">
        <div className="container-site flex flex-wrap items-center justify-between gap-2 py-4 sm:py-6">
          <div>
            <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
              My Wishlist
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Designs you saved, ready whenever you are
            </p>
          </div>
          {products && products.length > 0 && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {products.length} saved
            </span>
          )}
        </div>
      </div>

      <div className="container-site py-8 sm:py-10">
        {error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
            {error}
          </p>
        )}

        {!error && products === null && <ProductGridSkeleton count={8} />}

        {!error && products !== null && products.length === 0 && (
          <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-50 text-pink-600">
              <Heart className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-heading text-xl font-bold text-slate-900">Your wishlist is empty</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
              Tap the heart on any design while browsing to save it here.
            </p>
            <Link to="/shop" className="btn-primary mt-6 rounded-lg">Browse the Collection</Link>
          </div>
        )}

        {!error && products !== null && products.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {products.map((p) => (
              <DbProductCard key={p.id} product={p} onQuickView={setQuickView} />
            ))}
          </div>
        )}
      </div>
      {quickView && <QuickViewModal product={quickView} onClose={() => setQuickView(null)} />}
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
    const fetchRecentOrders = async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, status, payment_status, payment_method, total, created_at, full_name, phone, line1, city, state, pincode')
        .order('created_at', { ascending: false });
      if (cancelled) return;
      if (error) setOrdersError(true);
      else {
        setOrdersError(false);
        setOrders(data ?? []);
      }
    };
    void fetchRecentOrders();

    const channel = supabase
      .channel(`account-orders-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` },
        () => {
          void fetchRecentOrders();
        }
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchRecentOrders();
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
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
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-sm transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {orders ? orders.length : '—'}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/90">Orders</p>
              </Link>
              <Link
                to="/wishlist"
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-sm transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {wishlist.length}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/90">Wishlist</p>
              </Link>
              <Link
                to="/cart"
                className="rounded-sm border border-gold-400/35 bg-ivory-100/10 px-3.5 py-3 text-center backdrop-blur-sm transition-colors hover:border-gold-300 hover:bg-ivory-100/15"
              >
                <p className="font-heading text-xl font-bold tabular-nums text-gold-300 sm:text-2xl">
                  {count}
                </p>
                <p className="text-[0.65rem] font-medium uppercase tracking-wider text-ivory-200/90">In Bag</p>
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
  const navigate = useNavigate();
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate('/');
  };

  return (
    <div className="min-h-screen animate-fade-in bg-cream-200/50 pb-8 lg:py-12">
      {/* Mobile full-screen Sign-In top bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <button
          type="button"
          onClick={goBack}
          aria-label="Go back"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </button>
        <span className="text-xs font-semibold text-emerald-700">100% Secure Sign In</span>
      </div>

      <div className="container-site max-w-4xl pt-4 lg:pt-0">
        <div className="grid overflow-hidden rounded-xl border border-gold-400/35 bg-white shadow-[0_12px_40px_rgba(49,10,24,0.08)] md:grid-cols-[0.9fr_1.1fr]">
          {/* Left Brand & Value Panel */}
          <div className="flex flex-col justify-between bg-indigo-900 p-6 text-ivory-100 sm:p-9">
            <div>
              <Link
                to="/"
                className="mb-4 inline-flex rounded-lg bg-white px-3 py-1.5 shadow-sm"
                aria-label="SHREEJI Home"
              >
                <img
                  src="/Shreeji_Divine_Craft_Logo.png"
                  alt="SHREEJI — Divine Craft, Timeless Grace"
                  className="h-9 w-auto object-contain"
                />
              </Link>
              <h1 className="mt-1 font-heading text-2xl font-bold leading-snug text-ivory-100 sm:text-3xl">
                Bhakti in every thread.
              </h1>
              <p className="mt-2.5 text-xs leading-relaxed text-ivory-200/80 sm:text-sm">
                Sign in to manage your orders, download GST invoices, and speed through checkout.
              </p>

              <ul className="mt-6 hidden space-y-3 border-t border-ivory-200/15 pt-6 text-xs text-ivory-200/90 md:block">
                <li className="flex items-center gap-2.5">
                  <Truck className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                  Live 8-step order &amp; dispatch tracking
                </li>
                <li className="flex items-center gap-2.5">
                  <Printer className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                  Instant GST invoice downloads
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-gold-300" aria-hidden="true" />
                  Saved delivery details for faster checkout
                </li>
              </ul>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2 border-t border-ivory-200/15 pt-5 text-center md:mt-8">
              <Link to="/track-order" className="rounded-md bg-ivory-100/10 px-2 py-2.5 transition-colors hover:bg-ivory-100/15">
                <Truck className="mx-auto h-4 w-4 text-gold-300" aria-hidden="true" />
                <span className="mt-1 block text-[0.65rem] font-medium text-ivory-100">Track Order</span>
              </Link>
              <Link to="/wishlist" className="rounded-md bg-ivory-100/10 px-2 py-2.5 transition-colors hover:bg-ivory-100/15">
                <Heart className="mx-auto h-4 w-4 text-pink-300" aria-hidden="true" />
                <span className="mt-1 block text-[0.65rem] font-medium text-ivory-100">Wishlist ({wishlist.length})</span>
              </Link>
              <Link to="/cart" className="rounded-md bg-ivory-100/10 px-2 py-2.5 transition-colors hover:bg-ivory-100/15">
                <ShoppingBag className="mx-auto h-4 w-4 text-gold-300" aria-hidden="true" />
                <span className="mt-1 block text-[0.65rem] font-medium text-ivory-100">Bag ({count})</span>
              </Link>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="p-6 sm:p-9">
            <AuthForm />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthForm({ context = 'store' }: { context?: 'store' | 'admin' } = {}) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'otp' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { external?: { google?: boolean } } | null) => {
        if (!cancelled && data?.external?.google === true) setGoogleEnabled(true);
      })
      .catch(() => {
        // ignore settings check errors
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signInWithGoogle = async () => {
    setError(null);
    setInfoMsg(null);
    setOauthBusy(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/account` },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in is currently unavailable. Please sign in with email.'
      );
      setOauthBusy(false);
    }
  };

  const resendConfirmation = async () => {
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    setInfoMsg(null);
    try {
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/account` },
      });
      if (resendErr) throw resendErr;
      setInfoMsg('Confirmation email sent! Please check your inbox and spam folder.');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not resend confirmation email.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setNeedsConfirmation(false);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setBusy(true);
      try {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/account`,
        });
        if (resetError) throw resetError;
        setInfoMsg('Password reset link sent! Check your email inbox (and spam folder).');
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : 'Could not send reset email.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'otp') {
      setBusy(true);
      try {
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: `${window.location.origin}/account` },
        });
        if (otpError) throw otpError;
        setInfoMsg('Magic sign-in link sent! Open the link in your email to sign in instantly.');
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : 'Could not send sign-in link.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'signup' && fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: `${window.location.origin}/account`,
          },
        });
        if (signUpError) throw signUpError;
        // If auto-confirm is enabled, session is active immediately and AccountPage renders the signed-in dashboard.
        if (!signUpData.session) {
          setDone(true);
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          if (signInError.message.toLowerCase().includes('email not confirmed')) {
            setNeedsConfirmation(true);
            throw new Error('Your email is not confirmed yet. Click the link in your inbox or resend it below.');
          }
          throw signInError;
        }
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
      <div className="py-6 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-green-700" aria-hidden="true" />
        <h2 className="mt-3 font-heading text-2xl font-bold text-indigo-900">Confirm your email</h2>
        <p className="mt-2 text-sm text-indigo-600">
          We sent a confirmation link to <span className="font-medium text-indigo-900">{email}</span>.
          Open that link in your email, then sign in below.
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => {
              setDone(false);
              setMode('signin');
            }}
            className="btn-primary"
          >
            Go to Sign In
          </button>
          <button type="button" onClick={resendConfirmation} disabled={busy} className="btn-outline">
            {busy ? 'Sending…' : 'Resend Email'}
          </button>
        </div>
        {infoMsg && <p className="mt-3 text-xs font-medium text-green-800">{infoMsg}</p>}
        {error && <p className="mt-3 text-xs font-medium text-rust-600">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Mode Switcher Tabs */}
      <div className="flex border-b border-indigo-700/15" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode !== 'signup'}
          onClick={() => {
            setMode('signin');
            setError(null);
            setInfoMsg(null);
            setNeedsConfirmation(false);
          }}
          className={`flex-1 border-b-2 pb-3 text-sm font-semibold transition-colors ${
            mode !== 'signup'
              ? 'border-indigo-800 text-indigo-900'
              : 'border-transparent text-indigo-400 hover:text-indigo-700'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => {
            setMode('signup');
            setError(null);
            setInfoMsg(null);
            setNeedsConfirmation(false);
          }}
          className={`flex-1 border-b-2 pb-3 text-sm font-semibold transition-colors ${
            mode === 'signup'
              ? 'border-indigo-800 text-indigo-900'
              : 'border-transparent text-indigo-400 hover:text-indigo-700'
          }`}
        >
          Create Account
        </button>
      </div>

      {/* Google OAuth Button (shown only when Google provider is enabled in Supabase) */}
      {context === 'store' && googleEnabled && (
        <>
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={oauthBusy || busy}
            className="flex min-h-[46px] w-full items-center justify-center gap-2.5 border border-indigo-700/25 bg-white px-4 text-sm font-medium text-indigo-900 shadow-sm transition-colors hover:border-gold-400 hover:bg-cream-200/40 disabled:opacity-60"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
            </svg>
            {oauthBusy ? 'Connecting to Google…' : 'Continue with Google'}
          </button>

          <div className="relative flex items-center py-1">
            <span className="flex-1 border-t border-gold-400/30" />
            <span className="px-3 text-[0.68rem] font-medium uppercase tracking-wider text-indigo-400">
              or with email
            </span>
            <span className="flex-1 border-t border-gold-400/30" />
          </div>
        </>
      )}

      {/* Email / Password / Magic Link Form */}
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="mb-1 block text-xs font-medium text-indigo-700">
              Full name
            </label>
            <input
              id="auth-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
              placeholder="Your full name"
              className="min-h-[46px] w-full border border-indigo-700/25 bg-white px-3 text-sm text-indigo-900 placeholder:text-indigo-400/70 focus:border-gold-400 focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-indigo-700">
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            placeholder="you@example.com"
            className="min-h-[46px] w-full border border-indigo-700/25 bg-white px-3 text-sm text-indigo-900 placeholder:text-indigo-400/70 focus:border-gold-400 focus:outline-none"
          />
        </div>

        {(mode === 'signin' || mode === 'signup') && (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="auth-password" className="block text-xs font-medium text-indigo-700">
                Password
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                    setInfoMsg(null);
                  }}
                  className="text-xs font-medium text-indigo-600 underline-offset-2 hover:text-gold-600 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="At least 6 characters"
                className="min-h-[46px] w-full border border-indigo-700/25 bg-white px-3 pr-11 text-sm text-indigo-900 placeholder:text-indigo-400/70 focus:border-gold-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-indigo-500 hover:text-indigo-800"
              >
                {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="border border-rust-200 bg-rust-50 px-3.5 py-2.5 text-xs font-medium text-rust-600" role="alert">
            <p>{error}</p>
            {needsConfirmation && (
              <button
                type="button"
                onClick={resendConfirmation}
                disabled={busy}
                className="mt-2 font-semibold text-indigo-800 underline underline-offset-2 hover:text-gold-600"
              >
                Resend confirmation email
              </button>
            )}
          </div>
        )}

        {infoMsg && (
          <p className="border border-green-700/30 bg-green-50 px-3.5 py-2.5 text-xs font-medium text-green-800" role="status">
            {infoMsg}
          </p>
        )}

        <button type="submit" disabled={busy || oauthBusy} className="btn-gold w-full font-semibold">
          {busy
            ? 'Please wait…'
            : mode === 'signup'
              ? 'Create Account'
              : mode === 'otp'
                ? 'Send Magic Sign-In Link'
                : mode === 'forgot'
                  ? 'Send Password Reset Link'
                  : 'Sign In'}
        </button>

        {/* Secondary Auth Options */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-xs">
          {mode !== 'otp' ? (
            <button
              type="button"
              onClick={() => {
                setMode('otp');
                setError(null);
                setInfoMsg(null);
              }}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-gold-600"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Sign in with email link (no password)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMsg(null);
              }}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-gold-600"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Back to password sign in
            </button>
          )}
          {mode === 'forgot' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfoMsg(null);
              }}
              className="font-medium text-indigo-600 hover:text-gold-600"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </form>

      <p className="flex items-center justify-center gap-1.5 pt-2 text-[0.68rem] text-indigo-400">
        <ShieldCheck className="h-3.5 w-3.5 text-green-700" aria-hidden="true" />
        Your account details are encrypted and kept private.
      </p>
    </div>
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
