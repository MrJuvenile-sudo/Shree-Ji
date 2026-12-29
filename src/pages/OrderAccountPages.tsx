/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  PackageSearch,
  Printer,
  ArrowLeft,
  ClipboardList,
  Truck,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  MapPin,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { useBusinessSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
  type CanonicalOrderStatus,
  type CanonicalPaymentStatus,
} from '@/lib/orderLookup';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface OrderItem {
  name: string;
  slug: string;
  size: string;
  sku: string;
  image_url: string;
  price: number;
  mrp: number;
  quantity: number;
}

interface OrderEvent {
  status: string;
  note: string;
  occurred_at: string;
}

interface FullOrder {
  id?: string;
  guest_token?: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_reference: string | null;
  payment_rejection_reason?: string | null;
  expires_at?: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  cod_fee?: number;
  total: number;
  coupon_code: string | null;
  courier_name: string;
  tracking_number: string;
  full_name: string;
  phone: string;
  email: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  created_at: string;
  items: OrderItem[];
  events: OrderEvent[];
}

export const STATUS_STEPS: CanonicalOrderStatus[] = [
  'pending',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  new: 'Pending',
  payment_verification: 'Pending Verification',
  confirmed: 'Confirmed',
  printing: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  return_requested: 'Returned',
  exchanged: 'Returned',
  refunded: 'Returned',
};

const PAYMENT_STATUS_DISPLAY: Record<CanonicalPaymentStatus, string> = {
  unpaid: 'Unpaid',
  pending_verification: 'Pending Verification',
  paid: 'Paid',
  rejected: 'Rejected',
  refund_due: 'Refund Due',
  refunded: 'Refunded',
};

export function statusTint(status: string): 'green' | 'gold' | 'rust' | 'indigo' {
  const s = normalizeOrderStatus(status);
  if (s === 'delivered') return 'green';
  if (s === 'cancelled' || s === 'returned') return 'rust';
  if (s === 'shipped') return 'gold';
  return 'indigo';
}

const tintClasses: Record<string, string> = {
  green: 'border-green-700/30 bg-green-50 text-green-700',
  gold: 'border-gold-400/40 bg-gold-400/10 text-gold-600',
  rust: 'border-rust-200 bg-rust-50 text-rust-500',
  indigo: 'border-indigo-700/20 bg-cream-200 text-indigo-600',
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex min-h-[28px] items-center border px-3 text-xs font-medium ${tintClasses[statusTint(status)]}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

const PAYMENT_LABELS: Record<string, string> = {
  upi: 'UPI',
  whatsapp: 'WhatsApp order',
  cod: 'Cash on Delivery',
};

const PAGE_SHELL = 'animate-fade-in bg-slate-50/70 min-h-screen';
const BANNER = 'border-b border-slate-200 bg-white';
const BANNER_INNER = 'container-site py-5 sm:py-7';

function PageBanner({ title, sub }: { title: string; sub: string }) {
  return (
    <div className={BANNER}>
      <div className={BANNER_INNER}>
        <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">{title}</h1>
        <p className="mt-1 max-w-xl text-xs text-slate-500 sm:text-sm">{sub}</p>
      </div>
    </div>
  );
}

function Timeline({ status }: { status: string }) {
  const norm = normalizeOrderStatus(status);
  const stepIndex = STATUS_STEPS.indexOf(norm);
  const closed = norm === 'cancelled' || norm === 'returned';
  if (closed || stepIndex < 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <ol className="grid grid-cols-5 gap-y-4" aria-label="Order progress">
        {STATUS_STEPS.map((step, i) => {
          const done = i <= stepIndex;
          const current = i === stepIndex;
          return (
            <li key={step} className="flex flex-col items-center text-center">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                  current
                    ? 'border-[#64152F] bg-[#64152F] text-white ring-4 ring-[#64152F]/15'
                    : done
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-400'
                }`}
                aria-current={current ? 'step' : undefined}
              >
                {done ? '✓' : i + 1}
              </span>
              <span className={`mt-1.5 text-[0.62rem] leading-tight ${done ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>
                {STATUS_LABELS[step]}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Updates({ events }: { events: OrderEvent[] }) {
  if (events.length === 0) return null;
  const sorted = [...events].sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-heading text-lg font-bold text-slate-900">Order Timeline &amp; Updates</h3>
      <ul className="mt-3 space-y-3">
        {sorted.map((ev, i) => (
          <li key={`${ev.occurred_at}-${i}`} className="flex items-start gap-3 text-sm">
            <span
              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-[#64152F]' : 'bg-gold-400'}`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {STATUS_LABELS[ev.status] ?? ev.status.replace(/_/g, ' ')}
                </span>
                {i === 0 && (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-emerald-700">
                    Latest
                  </span>
                )}
                <span className="text-xs text-slate-400">
                  {new Date(ev.occurred_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
              {ev.note && <p className="mt-0.5 text-xs text-slate-600">{ev.note}</p>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CopyAwbButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore if clipboard blocked
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[0.7rem] font-semibold text-slate-700 hover:bg-slate-100"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function Tracking({ order }: { order: FullOrder }) {
  if (!order.tracking_number && !order.courier_name) return null;
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-700 ring-1 ring-blue-200">
            <Truck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Shipment &amp; Courier</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {order.courier_name || 'Courier Partner Assigned'}
            </p>
            {order.tracking_number && (
              <p className="mt-0.5 font-mono text-xs text-slate-700">AWB: {order.tracking_number}</p>
            )}
          </div>
        </div>
        {order.tracking_number && <CopyAwbButton value={order.tracking_number} />}
      </div>
    </div>
  );
}

function Items({ order }: { order: FullOrder }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h3 className="font-heading text-lg font-bold text-slate-900">Items ({order.items.length})</h3>
      <ul className="mt-4 divide-y divide-slate-100">
        {order.items.map((item, i) => (
          <li key={i} className="flex gap-4 py-3">
            <img
              src={productImageUrl(item.image_url)}
              alt=""
              width={64}
              height={80}
              loading="lazy"
              className="h-20 w-16 rounded-md border border-slate-200 object-cover"
            />
            <div className="min-w-0 flex-1">
              <Link to={`/products/${item.slug}`} className="font-heading text-base font-semibold text-slate-900 hover:text-[#64152F]">
                {item.name}
              </Link>
              <p className="mt-0.5 text-xs text-slate-500">
                Size {item.size} · Qty {item.quantity}
                {item.sku ? ` · ${item.sku}` : ''}
              </p>
              {normalizeOrderStatus(order.status) === 'delivered' && item.slug && (
                <Link
                  to={`/products/${item.slug}#reviews`}
                  className="mt-1.5 inline-flex items-center gap-1 rounded border border-[#C6A15B]/50 bg-[#FFF9F1] px-2 py-0.5 text-[0.7rem] font-semibold text-[#64152F] hover:bg-[#C6A15B]/20"
                >
                  Write / Edit Review
                </Link>
              )}
            </div>
            <p className="text-sm font-bold tabular-nums text-slate-900">{inr(item.price * item.quantity)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
        <div className="flex justify-between text-slate-600"><dt>Subtotal</dt><dd>{inr(order.subtotal)}</dd></div>
        {order.discount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <dt>Discount {order.coupon_code ? `(${order.coupon_code})` : ''}</dt>
            <dd>-{inr(order.discount)}</dd>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <dt>Shipping</dt>
          <dd>{order.shipping === 0 ? 'Free' : inr(order.shipping)}</dd>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
          <dt>Total</dt><dd>{inr(order.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Address({ order }: { order: FullOrder }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
        <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" /> Delivering to
      </h3>
      <p className="mt-2 leading-relaxed text-slate-700">
        <span className="font-semibold text-slate-900">{order.full_name}</span> · {order.phone}
        {order.email ? ` · ${order.email}` : ''}
        <br />
        {order.line1}{order.line2 ? `, ${order.line2}` : ''}
        <br />
        {order.city}, {order.state} — {order.pincode}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* My Orders — signed-in order history                                 */
/* ------------------------------------------------------------------ */

interface HistoryRow {
  id: string;
  guest_token: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_reference: string | null;
  expires_at: string | null;
  total: number;
  created_at: string;
  courier_name: string;
  tracking_number: string;
  order_items: { name: string; image_url: string; quantity: number }[];
}

export function OrderHistoryPage() {
  useSeo({
    title: 'My Orders — SHREEJI',
    description: 'View your SHREEJI orders, live dispatch progress, and GST invoices.',
    canonicalPath: '/account/orders',
    noindex: true,
  });
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<HistoryRow | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user) return;
      const silent = opts?.silent ?? false;
      if (silent) setSyncing(true);
      else setFailed(false);
      await supabase.rpc('expire_unpaid_upi_orders', { p_order_id: null }).then(() => undefined, () => undefined);
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, guest_token, order_number, status, payment_status, payment_method, payment_reference, expires_at, total, created_at, courier_name, tracking_number, order_items(name, image_url, quantity)'
        )
        .order('created_at', { ascending: false });
      if (error) {
        if (!silent) setFailed(true);
      } else {
        setOrders((data ?? []) as HistoryRow[]);
        setLastSynced(new Date());
      }
      setSyncing(false);
    },
    [user]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`customer-orders-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${user.id}` },
        () => {
          void load({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'shipment_events' },
        () => {
          void load({ silent: true });
        }
      )
      .subscribe();

    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void load({ silent: true });
      }
    };
    const interval = window.setInterval(syncIfVisible, 12000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [user, load]);

  const canCancel = (o: HistoryRow) => {
    const s = normalizeOrderStatus(o.status);
    return s === 'pending' || s === 'confirmed';
  };

  const canPayNow = (o: HistoryRow) => {
    if (o.payment_method !== 'upi' || !o.guest_token) return false;
    const s = normalizeOrderStatus(o.status);
    if (['packed', 'shipped', 'delivered', 'cancelled', 'returned'].includes(s)) return false;
    const p = normalizePaymentStatus(o.payment_status, o.payment_reference);
    if (!['unpaid', 'rejected'].includes(p)) return false;
    if (o.expires_at && new Date(o.expires_at).getTime() <= Date.now()) return false;
    return true;
  };

  const confirmCancelOrder = async (reason: string) => {
    if (!cancelTarget) return;
    setBusyId(cancelTarget.id);
    setCancelError(null);
    setCancelNotice(null);
    const { error } = await supabase.rpc('customer_cancel_order', {
      p_order_id: cancelTarget.id,
      p_guest_token: null,
      p_reason: reason,
    });
    setBusyId(null);
    if (error) {
      setCancelError(error.message || 'This order can no longer be cancelled online.');
      return;
    }
    const wasPaid = normalizePaymentStatus(cancelTarget.payment_status, cancelTarget.payment_reference) === 'paid';
    setCancelTarget(null);
    setCancelNotice(wasPaid ? 'Order cancelled and Refund Due recorded.' : 'Order cancelled and stock released.');
    void load({ silent: true });
  };

  if (authLoading) {
    return (
      <div className={PAGE_SHELL} aria-busy="true">
        <div className="container-site py-20">
          <div className="mx-auto h-48 max-w-md animate-pulse bg-cream-300" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={PAGE_SHELL}>
        <PageBanner title="My Orders" sub="Sign in to see your order history, statuses and tracking." />
        <div className="container-site max-w-md py-12 text-center">
          <ClipboardList className="mx-auto h-8 w-8 text-gold-600" aria-hidden="true" />
          <p className="mt-4 text-sm text-indigo-600">
            Your orders live under your account. Guest orders placed before signing in are on
            their confirmation link — you can also track any order by its ID.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/account" className="btn-primary">Sign in</Link>
            <Link to="/track-order" className="btn-outline">Track by order ID</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={PAGE_SHELL}>
      <PageBanner title="My Orders" sub="Every order you have placed, with live status and tracking." />
      <div className="container-site max-w-3xl py-8 sm:py-12">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600 shadow-sm">
          <span className="inline-flex items-center gap-2">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
            </span>
            <span className="font-medium text-slate-700">Auto-synced with SHREEJI store</span>
            {lastSynced && (
              <span className="text-slate-400">
                · {lastSynced.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => void load({ silent: true })}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[0.7rem] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Refresh'}
          </button>
        </div>

        {failed && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600" role="alert">
            Could not load your orders. Please refresh the page.
          </p>
        )}

        {orders !== null && orders.length === 0 && (
          <div className="border border-gold-400/30 bg-ivory-100 p-8 text-center">
            <PackageSearch className="mx-auto h-7 w-7 text-gold-600" aria-hidden="true" />
            <p className="mt-3 text-sm text-indigo-500">
              No orders yet — guest orders placed before sign-in stay on their confirmation link.
            </p>
            <Link to="/shop" className="btn-primary mt-5">Start shopping</Link>
          </div>
        )}

        {cancelNotice && (
          <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800" role="status">
            {cancelNotice}
          </p>
        )}

        {cancelError && (
          <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600" role="alert">
            {cancelError}
          </p>
        )}

        {orders !== null && orders.length > 0 && (
          <ul className="space-y-4">
            {orders.map((o) => {
              const normPay = normalizePaymentStatus(o.payment_status, o.payment_reference);
              return (
              <li key={o.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div>
                    <p className="font-mono text-base font-bold text-slate-900">{o.order_number}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })} ·{' '}
                      {PAYMENT_LABELS[o.payment_method] ?? o.payment_method}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={o.status} />
                    <span
                      className={`inline-flex min-h-[28px] items-center rounded-full px-2.5 text-[0.68rem] font-semibold uppercase tracking-wide ${
                        normPay === 'paid'
                          ? 'bg-emerald-50 text-emerald-700'
                          : normPay === 'rejected'
                            ? 'bg-rose-50 text-rose-700'
                            : normPay === 'refund_due' || normPay === 'refunded'
                              ? 'bg-purple-50 text-purple-700'
                              : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {PAYMENT_STATUS_DISPLAY[normPay]}
                    </span>
                    <p className="ml-1 font-heading text-xl font-bold tabular-nums text-slate-900">{inr(o.total)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 px-5 py-3">
                  {(o.order_items ?? []).slice(0, 4).map((item, i) => (
                    <img
                      key={i}
                      src={productImageUrl(item.image_url)}
                      alt={item.name}
                      width={44}
                      height={44}
                      loading="lazy"
                      className="h-11 w-11 rounded border border-slate-200 object-cover"
                      title={item.name}
                    />
                  ))}
                  {(o.order_items ?? []).length > 4 && (
                    <span className="text-xs text-slate-500">
                      +{(o.order_items ?? []).length - 4} more
                    </span>
                  )}
                </div>

                {/* Inline Status Timeline */}
                {(() => {
                  const st = normalizeOrderStatus(o.status);
                  const flow: CanonicalOrderStatus[] = ['pending', 'confirmed', 'packed', 'shipped', 'delivered'];
                  const labels: Record<string, string> = {
                    pending: 'Placed',
                    confirmed: 'Confirmed',
                    packed: 'Packed',
                    shipped: 'Shipped',
                    delivered: 'Delivered',
                  };
                  if (st === 'cancelled' || st === 'returned') {
                    return (
                      <div className="border-t border-slate-100 bg-rose-50/50 px-5 py-2 text-xs font-medium text-rose-700">
                        Order {st === 'cancelled' ? 'cancelled' : 'returned'}
                      </div>
                    );
                  }
                  const activeIdx = flow.indexOf(st);
                  return (
                    <div className="border-t border-slate-100 bg-ivory-50/50 px-5 py-2.5" aria-label="Order progress timeline">
                      <ol className="flex items-center justify-between gap-1 text-[0.65rem]">
                        {flow.map((step, idx) => {
                          const done = idx <= activeIdx;
                          return (
                            <li key={step} className="flex flex-1 items-center gap-1 last:flex-initial">
                              <span
                                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[0.55rem] font-bold ${
                                  done ? 'bg-[#64152F] text-white' : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                {done ? '✓' : idx + 1}
                              </span>
                              <span className={`hidden sm:inline ${done ? 'font-semibold text-[#64152F]' : 'text-slate-400'}`}>
                                {labels[step]}
                              </span>
                              {idx < flow.length - 1 && (
                                <span className={`h-0.5 flex-1 ${idx < activeIdx ? 'bg-[#64152F]' : 'bg-slate-200'}`} aria-hidden="true" />
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  );
                })()}

                {(o.tracking_number || o.courier_name) && (
                  <p className="px-5 pb-2 text-xs font-medium text-blue-700">
                    <Truck className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                    {o.courier_name ? `${o.courier_name}` : 'Courier Assigned'}
                    {o.tracking_number ? ` · ` : ''}
                    {o.tracking_number && <span className="font-mono">{o.tracking_number}</span>}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                  <button onClick={() => navigate(`/orders/${o.id}`)} className="btn-outline min-h-[40px] px-4 text-xs">
                    View details
                  </button>
                  <Link to={`/invoice/${o.id}`} className="btn-outline min-h-[40px] px-4 text-xs">
                    Invoice
                  </Link>
                  {canPayNow(o) && (
                    <Link
                      to={`/pay/${o.guest_token}`}
                      className="btn-primary min-h-[40px] px-4 text-xs"
                    >
                      <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                      {normPay === 'rejected' ? 'Retry Payment' : 'Pay Now'}
                    </Link>
                  )}
                  {canCancel(o) && (
                    <button
                      onClick={() => {
                        setCancelError(null);
                        setCancelTarget(o);
                      }}
                      disabled={busyId === o.id}
                      className="min-h-[40px] rounded border border-rose-200 px-4 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50"
                    >
                      {busyId === o.id ? 'Cancelling…' : 'Cancel order'}
                    </button>
                  )}
                </div>
              </li>
              );
            })}
          </ul>
        )}

        <ConfirmDialog
          open={Boolean(cancelTarget)}
          title={`Cancel order ${cancelTarget?.order_number ?? ''}?`}
          description={
            cancelTarget && normalizePaymentStatus(cancelTarget.payment_status, cancelTarget.payment_reference) === 'paid'
              ? 'This paid order will be cancelled, stock released, and marked Refund Due.'
              : 'This order will be cancelled and reserved stock will be released.'
          }
          confirmLabel="Cancel Order"
          tone="danger"
          requireReason
          reasonLabel="Cancellation reason"
          reasonPlaceholder="Tell us why you are cancelling…"
          busy={Boolean(cancelTarget && busyId === cancelTarget.id)}
          errorMessage={cancelError}
          onConfirm={confirmCancelOrder}
          onClose={() => !busyId && setCancelTarget(null)}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Order detail — status, timeline, tracking, invoice button           */
/* ------------------------------------------------------------------ */

export function OrderDetailPage() {
  useSeo({
    title: 'Order Details — SHREEJI',
    description: 'Track order items, shipment timeline, and invoice for your SHREEJI order.',
    noindex: true,
  });
  const { orderId } = useParams<{ orderId: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState<FullOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailCancelOpen, setDetailCancelOpen] = useState(false);
  const [detailCancelBusy, setDetailCancelBusy] = useState(false);
  const [detailCancelError, setDetailCancelError] = useState<string | null>(null);
  const [detailCancelNotice, setDetailCancelNotice] = useState<string | null>(null);

  const handleDetailCancel = async (reason: string) => {
    if (!order?.id) return;
    setDetailCancelBusy(true);
    setDetailCancelError(null);
    const { error } = await supabase.rpc('customer_cancel_order', {
      p_order_id: order.id,
      p_guest_token: null,
      p_reason: reason,
    });
    setDetailCancelBusy(false);
    if (error) {
      setDetailCancelError(error.message || 'Could not cancel this order.');
      return;
    }
    const wasPaid = normalizePaymentStatus(order.payment_status, order.payment_reference) === 'paid';
    setDetailCancelOpen(false);
    setDetailCancelNotice(wasPaid ? 'Order cancelled and Refund Due created.' : 'Order cancelled and stock released.');
    void loadOrder({ silent: true });
  };

  const loadOrder = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user || !orderId) return;
      const silent = opts?.silent ?? false;
      if (silent) setSyncing(true);
      else {
        setLoading(true);
        setFailed(false);
      }

      // RLS: only the owner of the order (or staff) can select these rows.
      const [head, items, events] = await Promise.all([
        supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
        supabase.from('order_items').select('*').eq('order_id', orderId).order('name'),
        supabase.from('shipment_events').select('*').eq('order_id', orderId).order('occurred_at'),
      ]);

      if (head.error || !head.data || items.error || events.error) {
        if (!silent) setFailed(true);
        setLoading(false);
        setSyncing(false);
        return;
      }

      const o = head.data as Record<string, unknown>;
      setOrder({
        id: String(o.id ?? ''),
        guest_token: (o.guest_token as string | undefined) ?? undefined,
        order_number: String(o.order_number ?? ''),
        status: String(o.status ?? ''),
        payment_status: String(o.payment_status ?? ''),
        payment_method: String(o.payment_method ?? ''),
        payment_reference: (o.payment_reference as string | null) ?? null,
        payment_rejection_reason: (o.payment_rejection_reason as string | null) ?? null,
        expires_at: (o.expires_at as string | null) ?? null,
        subtotal: Number(o.subtotal ?? 0),
        discount: Number(o.discount ?? 0),
        shipping: Number(o.shipping ?? 0),
        cod_fee: Number(o.cod_fee ?? 0),
        total: Number(o.total ?? 0),
        coupon_code: (o.coupon_code as string | null) ?? null,
        courier_name: String(o.courier_name ?? ''),
        tracking_number: String(o.tracking_number ?? ''),
        full_name: String(o.full_name ?? ''),
        phone: String(o.phone ?? ''),
        email: String(o.email ?? ''),
        line1: String(o.line1 ?? ''),
        line2: (o.line2 as string | null) ?? null,
        city: String(o.city ?? ''),
        state: String(o.state ?? ''),
        pincode: String(o.pincode ?? ''),
        created_at: String(o.created_at ?? ''),
        items: (items.data ?? []).map((row) => {
          const r = row as Record<string, unknown>;
          return {
            name: String(r.name ?? ''),
            slug: String(r.slug ?? ''),
            size: String(r.size ?? ''),
            sku: String(r.sku ?? ''),
            image_url: String(r.image_url ?? ''),
            price: Number(r.price ?? 0),
            mrp: Number(r.mrp ?? 0),
            quantity: Number(r.quantity ?? 1),
          };
        }),
        events: (events.data ?? []).map((row) => {
          const r = row as Record<string, unknown>;
          return {
            status: String(r.status ?? ''),
            note: String(r.note ?? ''),
            occurred_at: String(r.occurred_at ?? ''),
          };
        }),
      });
      setLastSynced(new Date());
      setLoading(false);
      setSyncing(false);
    },
    [user, orderId]
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user || !orderId) {
      setLoading(false);
      setFailed(true);
      return;
    }
    void loadOrder();
  }, [authLoading, user, orderId, loadOrder]);

  useEffect(() => {
    if (!user || !orderId) return;
    const channel = supabase
      .channel(`order-detail-${orderId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
        () => {
          void loadOrder({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'shipment_events', filter: `order_id=eq.${orderId}` },
        () => {
          void loadOrder({ silent: true });
        }
      )
      .subscribe();

    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadOrder({ silent: true });
      }
    };
    const interval = window.setInterval(syncIfVisible, 12000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      void supabase.removeChannel(channel);
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [user, orderId, loadOrder]);

  if (loading || authLoading) {
    return (
      <div className={PAGE_SHELL} aria-busy="true">
        <div className="container-site py-20">
          <div className="mx-auto h-48 max-w-md animate-pulse bg-cream-300" />
        </div>
      </div>
    );
  }

  if (failed || !order) {
    return (
      <div className={PAGE_SHELL}>
        <PageBanner title="Order not found" sub="We could not find this order under your account." />
        <div className="container-site max-w-md py-12 text-center">
          <XCircle className="mx-auto h-8 w-8 text-rust-500" aria-hidden="true" />
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/account/orders" className="btn-primary">All orders</Link>
            <Link to="/track-order" className="btn-outline">Track by ID</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={PAGE_SHELL}>
      <div className="border-b border-slate-200 bg-white">
        <div className="container-site max-w-3xl py-6 sm:py-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
                  {order.order_number}
                </h1>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                  {STATUS_LABELS[order.status] ?? order.status} · Payment {order.payment_status.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <StatusPill status={order.status} />
          </div>
        </div>
      </div>

      <div className="container-site max-w-3xl space-y-4 py-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600 shadow-sm">
          <span className="inline-flex items-center gap-2">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
            </span>
            <span className="font-medium text-slate-700">Live updates active</span>
            {lastSynced && (
              <span className="text-slate-400">
                · Synced {lastSynced.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={() => void loadOrder({ silent: true })}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[0.7rem] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Refresh'}
          </button>
        </div>
        {detailCancelNotice && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800" role="status">
            {detailCancelNotice}
          </p>
        )}
        <Timeline status={order.status} />
        <Updates events={order.events} />
        <Tracking order={order} />
        <Items order={order} />
        <Address order={order} />

        <div className="flex flex-wrap gap-3 pt-2">
          {order.payment_method === 'upi' &&
            order.guest_token &&
            ['unpaid', 'rejected'].includes(normalizePaymentStatus(order.payment_status, order.payment_reference)) &&
            !['packed', 'shipped', 'delivered', 'cancelled', 'returned'].includes(normalizeOrderStatus(order.status)) &&
            !(order.expires_at && new Date(order.expires_at).getTime() <= Date.now()) && (
              <Link to={`/pay/${order.guest_token}`} className="btn-primary inline-flex min-h-[44px] items-center gap-2">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {normalizePaymentStatus(order.payment_status, order.payment_reference) === 'rejected'
                  ? 'Retry UPI Payment'
                  : 'Pay Now via UPI'}
              </Link>
            )}
          {['pending', 'confirmed'].includes(normalizeOrderStatus(order.status)) && (
            <button
              type="button"
              onClick={() => {
                setDetailCancelError(null);
                setDetailCancelOpen(true);
              }}
              className="min-h-[44px] rounded border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              Cancel Order
            </button>
          )}
          <Link to={`/invoice/${orderId ?? ''}`} className="btn-outline inline-flex min-h-[44px] items-center gap-2">
            <Printer className="h-4 w-4" aria-hidden="true" /> View invoice
          </Link>
          <button
            type="button"
            onClick={() => {
              const idx = (window.history.state as { idx?: number } | null)?.idx;
              if (typeof idx === 'number' && idx > 0) navigate(-1);
              else navigate('/account/orders');
            }}
            className="btn-outline inline-flex min-h-[44px] items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
        </div>

        <ConfirmDialog
          open={detailCancelOpen}
          title={`Cancel order ${order.order_number}?`}
          description={
            normalizePaymentStatus(order.payment_status, order.payment_reference) === 'paid'
              ? 'This paid order will be cancelled, reserved stock returned, and marked Refund Due.'
              : 'This order will be cancelled and reserved stock released.'
          }
          confirmLabel="Cancel Order"
          tone="danger"
          requireReason
          reasonLabel="Cancellation reason"
          reasonPlaceholder="Reason for cancelling…"
          busy={detailCancelBusy}
          errorMessage={detailCancelError}
          onConfirm={handleDetailCancel}
          onClose={() => !detailCancelBusy && setDetailCancelOpen(false)}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Printable invoice — /invoice/:orderId                               */
/* ------------------------------------------------------------------ */

function InvoiceItemRow({ item }: { item: OrderItem }) {
  const taxable = Math.round(item.price / 1.05);
  const gst = item.price * item.quantity - taxable * item.quantity;
  return (
    <tr className="border-b border-gold-400/20">
      <td className="py-2.5 pr-3">
        <p className="font-medium text-indigo-900">{item.name}</p>
        <p className="text-xs text-indigo-500">
          Size {item.size}
          {item.sku ? ` · SKU ${item.sku}` : ''}
        </p>
      </td>
      <td className="py-2.5 text-center">{item.quantity}</td>
      <td className="py-2.5 text-right">{inr(item.price)}</td>
      <td className="py-2.5 text-right">{inr(item.price * item.quantity)}</td>
      <td className="hidden py-2.5 text-right text-indigo-500 sm:table-cell">{inr(gst)}</td>
    </tr>
  );
}

export function InvoicePage() {
  useSeo({
    title: 'Tax Invoice — SHREEJI',
    description: 'Printable GST invoice for your SHREEJI order.',
    noindex: true,
  });
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { settings } = useBusinessSettings();
  const [order, setOrder] = useState<FullOrder | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [logoReady, setLogoReady] = useState(false);
  const [printedOnce, setPrintedOnce] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (!orderId) {
      setLoading(false);
      setFailed(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    (async () => {
      // A guest invoice link carries the order's guest token; a signed-in link carries
      // the order id. Signed-in loads go through RLS (own orders only); guest loads use
      // the same server lookup the confirmation page uses (token-scoped, single order).
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
      if (user && isUuid) {
        const [head, items] = await Promise.all([
          supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
          supabase.from('order_items').select('*').eq('order_id', orderId).order('name'),
        ]);
        if (cancelled) return;
        if (head.error || !head.data || items.error) {
          setFailed(true);
          setLoading(false);
          return;
        }
        const o = head.data as Record<string, unknown>;
        setOrder({
          order_number: String(o.order_number ?? ''),
          status: String(o.status ?? ''),
          payment_status: String(o.payment_status ?? ''),
          payment_method: String(o.payment_method ?? ''),
          payment_reference: (o.payment_reference as string | null) ?? null,
          subtotal: Number(o.subtotal ?? 0),
          discount: Number(o.discount ?? 0),
          shipping: Number(o.shipping ?? 0),
          total: Number(o.total ?? 0),
          coupon_code: (o.coupon_code as string | null) ?? null,
          courier_name: String(o.courier_name ?? ''),
          tracking_number: String(o.tracking_number ?? ''),
          full_name: String(o.full_name ?? ''),
          phone: String(o.phone ?? ''),
          email: String(o.email ?? ''),
          line1: String(o.line1 ?? ''),
          line2: (o.line2 as string | null) ?? null,
          city: String(o.city ?? ''),
          state: String(o.state ?? ''),
          pincode: String(o.pincode ?? ''),
          created_at: String(o.created_at ?? ''),
          items: (items.data ?? []).map((row) => {
            const r = row as Record<string, unknown>;
            return {
              name: String(r.name ?? ''),
              slug: String(r.slug ?? ''),
              size: String(r.size ?? ''),
              sku: String(r.sku ?? ''),
              image_url: String(r.image_url ?? ''),
              price: Number(r.price ?? 0),
              mrp: Number(r.mrp ?? 0),
              quantity: Number(r.quantity ?? 1),
            };
          }),
          events: [],
        });
        setLoading(false);
        return;
      }

      // guest path: token lookup through the server function (works signed-out too)
      try {
        const res = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/order-lookup`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: orderId }),
          }
        );
        if (!res.ok) throw new Error('lookup failed');
        const data = (await res.json()) as Record<string, unknown>;
        if (cancelled) return;
        setOrder({
          order_number: String(data.order_number ?? ''),
          status: String(data.status ?? ''),
          payment_status: String(data.payment_status ?? ''),
          payment_method: String(data.payment_method ?? ''),
          payment_reference: (data.payment_reference as string | null) ?? null,
          subtotal: Number(data.subtotal ?? 0),
          discount: Number(data.discount ?? 0),
          shipping: Number(data.shipping ?? 0),
          total: Number(data.total ?? 0),
          coupon_code: (data.coupon_code as string | null) ?? null,
          courier_name: String(data.courier_name ?? ''),
          tracking_number: String(data.tracking_number ?? ''),
          full_name: String(data.full_name ?? ''),
          phone: String(data.phone ?? ''),
          email: String(data.email ?? ''),
          line1: String(data.line1 ?? ''),
          line2: (data.line2 as string | null) ?? null,
          city: String(data.city ?? ''),
          state: String(data.state ?? ''),
          pincode: String(data.pincode ?? ''),
          created_at: String(data.created_at ?? ''),
          items: (Array.isArray(data.items) ? data.items : []).map((raw) => {
            const r = raw as Record<string, unknown>;
            return {
              name: String(r.name ?? ''),
              slug: String(r.slug ?? ''),
              size: String(r.size ?? ''),
              sku: String(r.sku ?? ''),
              image_url: String(r.image_url ?? ''),
              price: Number(r.price ?? 0),
              mrp: Number(r.mrp ?? 0),
              quantity: Number(r.quantity ?? 1),
            };
          }),
          events: [],
        });
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading, orderId]);

  useEffect(() => {
    if (failed || loading || !order || printedOnce) return;
    if (logoReady) {
      const t = window.setTimeout(() => {
        setPrintedOnce(true);
        window.print();
      }, 200);
      return () => window.clearTimeout(t);
    }
    const fallbackTimer = window.setTimeout(() => {
      setPrintedOnce(true);
      window.print();
    }, 2200);
    return () => window.clearTimeout(fallbackTimer);
  }, [failed, loading, order, logoReady, printedOnce]);

  if (loading || authLoading) {
    return (
      <div className={PAGE_SHELL} aria-busy="true">
        <div className="container-site py-20">
          <div className="mx-auto h-48 max-w-md animate-pulse bg-cream-300" />
        </div>
      </div>
    );
  }

  if (failed || !order) {
    return (
      <div className={PAGE_SHELL}>
        <PageBanner title="Invoice not available" sub="We could not open an invoice for this order." />
        <div className="container-site max-w-md py-12 text-center">
          <XCircle className="mx-auto h-8 w-8 text-rust-500" aria-hidden="true" />
          <Link to="/account/orders" className="btn-primary mt-6">All orders</Link>
        </div>
      </div>
    );
  }

  const paid = order.payment_status === 'paid';
  const idParamIsUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId ?? '');
  const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const totalTax = order.items.reduce((sum, item) => {
    const taxable = Math.round(item.price / 1.05);
    return sum + (item.price * item.quantity - taxable * item.quantity);
  }, 0);

  return (
    <div className="bg-slate-50/70 min-h-screen print:bg-white">
      {/* Screen-only actions */}
      <div className="print:hidden border-b border-slate-200 bg-white">
        <div className="container-site flex max-w-3xl flex-wrap items-center justify-between gap-3 py-3.5">
          <button
            type="button"
            onClick={() => {
              const idx = (window.history.state as { idx?: number } | null)?.idx;
              if (typeof idx === 'number' && idx > 0) navigate(-1);
              else navigate(user && idParamIsUuid ? `/orders/${orderId}` : '/shop');
            }}
            className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-slate-700 hover:text-indigo-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
          <button onClick={() => window.print()} className="btn-primary inline-flex min-h-[40px] items-center gap-2 rounded-lg">
            <Printer className="h-4 w-4" aria-hidden="true" /> Print / Save as PDF
          </button>
        </div>
      </div>

      {/* Paper */}
      <div className="container-site max-w-3xl py-8 print:max-w-none print:py-0">
        <div className="rounded-xl border border-gold-400/40 bg-white p-6 text-indigo-900 shadow-sm sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-gold-400 pb-6">
            <div>
              <img
                src="/Shreeji_Divine_Craft_Logo.webp"
                alt="SHREEJI — Divine Craft, Timeless Grace"
                width={840}
                height={520}
                loading="eager"
                decoding="sync"
                onLoad={() => setLogoReady(true)}
                onError={() => setLogoReady(true)}
                className="h-16 w-auto object-contain print:h-16"
              />
              <p className="mt-3 text-xs text-indigo-600">
                {settings.business_name}
                {settings.business_address ? (<><br />{settings.business_address}</>) : null}
                {settings.gstin ? (<><br />GSTIN: {settings.gstin}</>) : null}
                {settings.support_email ? (<><br />Email: {settings.support_email}</>) : null}
                {settings.support_phone ? (<><br />Phone: {settings.support_phone}</>) : null}
              </p>
            </div>
            <div className="text-right">
              <p className="font-heading text-2xl">TAX INVOICE</p>
              <p className="mt-2 text-sm text-indigo-600">Invoice for order</p>
              <p className="font-mono text-sm font-medium text-indigo-900">{order.order_number}</p>
              <p className="mt-1 text-xs text-indigo-600">
                {new Date(order.created_at).toLocaleDateString('en-IN', { dateStyle: 'long' })}
              </p>
            </div>
          </div>

          {/* Parties */}
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest2 text-gold-600">Billed to</p>
              <p className="mt-2 text-sm font-medium text-indigo-900">{order.full_name}</p>
              <p className="mt-1 text-sm text-indigo-700">
                {order.phone}
                {order.email ? (<><br />{order.email}</>) : null}
                <br />
                {order.line1}{order.line2 ? `, ${order.line2}` : ''}
                <br />
                {order.city}, {order.state} — {order.pincode}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold uppercase tracking-widest2 text-gold-600">Payment</p>
              <p className="mt-2 text-sm text-indigo-800">
                Method: {PAYMENT_LABELS[order.payment_method] ?? order.payment_method}
                <br />
                Status:{' '}
                <span className={paid ? 'font-medium text-green-700' : 'font-medium text-rust-500'}>
                  {paid ? 'PAID' : order.payment_status.replace(/_/g, ' ').toUpperCase()}
                </span>
                {order.payment_reference ? (<><br />UPI ref: <span className="font-mono">{order.payment_reference}</span></>) : null}
                {order.courier_name ? (<><br />Courier: {order.courier_name}</>) : null}
                {order.tracking_number ? (<><br />Tracking: <span className="font-mono">{order.tracking_number}</span></>) : null}
              </p>
            </div>
          </div>

          {/* Items */}
          <table className="mt-8 w-full text-sm">
            <thead>
              <tr className="border-b-2 border-gold-400 text-left text-xs uppercase tracking-widest2 text-indigo-500">
                <th className="pb-2 pr-3">Item</th>
                <th className="pb-2 text-center">Qty</th>
                <th className="pb-2 text-right">Rate</th>
                <th className="pb-2 text-right">Amount</th>
                <th className="hidden pb-2 text-right sm:table-cell">GST incl.</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, i) => (
                <InvoiceItemRow key={i} item={item} />
              ))}
            </tbody>
          </table>

          {/* Totals */}
          <div className="mt-6 flex justify-end">
            <dl className="w-full max-w-xs space-y-1.5 text-sm">
              <div className="flex justify-between text-indigo-700">
                <dt>Subtotal ({totalItems} item{totalItems === 1 ? '' : 's'})</dt>
                <dd>{inr(order.subtotal)}</dd>
              </div>
              {order.discount > 0 && (
                <div className="flex justify-between text-green-700">
                  <dt>Discount {order.coupon_code ? `(${order.coupon_code})` : ''}</dt>
                  <dd>-{inr(order.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between text-indigo-700">
                <dt>Shipping</dt>
                <dd>{order.shipping === 0 ? 'Free' : inr(order.shipping)}</dd>
              </div>
              <div className="flex justify-between border-t-2 border-gold-400 pt-2 font-heading text-lg text-indigo-900">
                <dt>Total</dt>
                <dd>{inr(order.total)}</dd>
              </div>
              <div className="flex justify-between pt-1 text-[0.68rem] text-indigo-500">
                <dt>GST included in above (5%)</dt>
                <dd>{inr(totalTax)}</dd>
              </div>
            </dl>
          </div>

          {/* Footer */}
          <div className="mt-8 border-t border-gold-400/40 pt-4 text-center text-[0.7rem] text-indigo-500">
            <p>
              This is a computer-generated invoice for order {order.order_number}. Prices are
              inclusive of GST. For any question about this invoice, reply to your order
              confirmation or contact support.
            </p>
            <p className="mt-2 font-devanagari text-gold-600">॥ राधे राधे ॥</p>
          </div>
        </div>
      </div>
    </div>
  );
}
