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
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useSiteSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';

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
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_reference: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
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

export const STATUS_STEPS = [
  'new',
  'payment_verification',
  'confirmed',
  'printing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
];

export const STATUS_LABELS: Record<string, string> = {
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

export function statusTint(status: string): 'green' | 'gold' | 'rust' | 'indigo' {
  if (status === 'delivered') return 'green';
  if (status === 'cancelled' || status === 'refunded') return 'rust';
  if (status === 'shipped' || status === 'out_for_delivery') return 'gold';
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
  const stepIndex = STATUS_STEPS.indexOf(status);
  const closed = ['cancelled', 'refunded'].includes(status);
  if (closed || stepIndex < 0) return null;
  return (
    <ol className="grid grid-cols-4 gap-y-4 sm:grid-cols-8" aria-label="Order progress">
      {STATUS_STEPS.map((step, i) => {
        const done = i <= stepIndex;
        return (
          <li key={step} className="flex flex-col items-center text-center">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-medium ${
                done
                  ? 'border-gold-400 bg-gold-400 text-indigo-900'
                  : 'border-indigo-700/25 bg-ivory-100 text-indigo-400'
              }`}
              aria-current={i === stepIndex ? 'step' : undefined}
            >
              {done ? '✓' : i + 1}
            </span>
            <span className={`mt-1.5 text-[0.62rem] leading-tight ${done ? 'font-medium text-indigo-800' : 'text-indigo-400'}`}>
              {STATUS_LABELS[step]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Updates({ events }: { events: OrderEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="border border-gold-400/30 bg-ivory-100 p-5">
      <h3 className="font-heading text-xl text-indigo-800">Updates</h3>
      <ul className="mt-3 space-y-2.5">
        {events.map((ev, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
            <span>
              <span className="text-indigo-800">
                {STATUS_LABELS[ev.status] ?? ev.status}
                {ev.note ? ` — ${ev.note}` : ''}
              </span>
              <span className="ml-2 text-xs text-indigo-400">
                {new Date(ev.occurred_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Tracking({ order }: { order: FullOrder }) {
  if (!order.tracking_number) return null;
  return (
    <div className="border border-gold-400/30 bg-ivory-100 p-5 text-sm">
      <p className="flex items-center gap-2 text-indigo-800">
        <Truck className="h-4 w-4 text-gold-600" aria-hidden="true" />
        <span className="font-medium">Courier:</span> {order.courier_name || 'To be assigned'}
      </p>
      <p className="mt-1 pl-6 text-indigo-800">
        <span className="font-medium">Tracking number:</span>{' '}
        <span className="font-mono tracking-wider">{order.tracking_number}</span>
      </p>
    </div>
  );
}

function Items({ order }: { order: FullOrder }) {
  return (
    <div className="border border-gold-400/30 bg-ivory-100 p-5 sm:p-6">
      <h3 className="font-heading text-xl text-indigo-800">Items</h3>
      <ul className="mt-4 divide-y divide-gold-400/15">
        {order.items.map((item, i) => (
          <li key={i} className="flex gap-4 py-3">
            <img
              src={productImageUrl(item.image_url)}
              alt=""
              width={64}
              height={80}
              loading="lazy"
              className="h-20 w-16 rounded-sm object-cover"
            />
            <div className="min-w-0 flex-1">
              <Link to={`/products/${item.slug}`} className="font-heading text-lg text-indigo-800 hover:text-gold-600">
                {item.name}
              </Link>
              <p className="text-xs text-indigo-500">
                Size {item.size} · Qty {item.quantity}
                {item.sku ? ` · ${item.sku}` : ''}
              </p>
            </div>
            <p className="text-sm font-medium text-indigo-800">{inr(item.price * item.quantity)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-4 space-y-1.5 border-t border-gold-400/20 pt-4 text-sm">
        <div className="flex justify-between text-indigo-600"><dt>Subtotal</dt><dd>{inr(order.subtotal)}</dd></div>
        {order.discount > 0 && (
          <div className="flex justify-between text-gold-600">
            <dt>Discount {order.coupon_code ? `(${order.coupon_code})` : ''}</dt>
            <dd>-{inr(order.discount)}</dd>
          </div>
        )}
        <div className="flex justify-between text-indigo-600">
          <dt>Shipping</dt>
          <dd>{order.shipping === 0 ? 'Free' : inr(order.shipping)}</dd>
        </div>
        <div className="flex justify-between border-t border-gold-400/20 pt-2.5 font-medium text-indigo-800">
          <dt>Total</dt><dd>{inr(order.total)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Address({ order }: { order: FullOrder }) {
  return (
    <div className="border border-gold-400/30 bg-ivory-100 p-5 text-sm">
      <h3 className="font-heading text-xl text-indigo-800">Delivering to</h3>
      <p className="mt-2 text-indigo-700">
        {order.full_name} · {order.phone}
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
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total: number;
  created_at: string;
  courier_name: string;
  tracking_number: string;
  order_items: { name: string; image_url: string; quantity: number }[];
}

export function OrderHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!user) return;
    let cancelled = false;
    setFailed(false);
    supabase
      .from('orders')
      .select(
        'id, order_number, status, payment_status, payment_method, total, created_at, courier_name, tracking_number, order_items(name, image_url, quantity)'
      )
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setFailed(true);
        else setOrders((data ?? []) as HistoryRow[]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(load, [load]);

  const canCancel = (o: HistoryRow) =>
    ['new', 'payment_verification'].includes(o.status) && o.payment_status !== 'paid';

  const cancelOrder = async (o: HistoryRow) => {
    if (!window.confirm(`Cancel order ${o.order_number}? This cannot be undone.`)) return;
    setBusyId(o.id);
    setCancelError(null);
    const { error } = await supabase
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', o.id);
    setBusyId(null);
    if (error) {
      setCancelError(
        error.message.includes('policy') || error.message.includes('status')
          ? 'This order can no longer be cancelled online. Contact us and we will help.'
          : 'Could not cancel this order. Please try again.'
      );
      return;
    }
    load();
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
      <div className="container-site max-w-3xl py-10 sm:py-14">
        {failed && (
          <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">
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

        {cancelError && (
          <p className="mb-4 border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">
            {cancelError}
          </p>
        )}

        {orders !== null && orders.length > 0 && (
          <ul className="space-y-4">
            {orders.map((o) => (
              <li key={o.id} className="border border-gold-400/30 bg-ivory-100">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gold-400/15 px-5 py-4">
                  <div>
                    <p className="font-heading text-lg text-indigo-900">{o.order_number}</p>
                    <p className="mt-0.5 text-xs text-indigo-500">
                      {new Date(o.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })} ·{' '}
                      {PAYMENT_LABELS[o.payment_method] ?? o.payment_method}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusPill status={o.status} />
                    <p className="font-heading text-xl text-indigo-900">{inr(o.total)}</p>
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
                      className="h-11 w-11 rounded-sm object-cover"
                      title={item.name}
                    />
                  ))}
                  {(o.order_items ?? []).length > 4 && (
                    <span className="text-xs text-indigo-500">
                      +{(o.order_items ?? []).length - 4} more
                    </span>
                  )}
                </div>

                {o.tracking_number && (
                  <p className="px-5 pb-1 text-xs text-indigo-600">
                    <Truck className="mr-1 inline h-3.5 w-3.5 text-gold-600" aria-hidden="true" />
                    {o.courier_name ? `${o.courier_name} · ` : ''}
                    <span className="font-mono">{o.tracking_number}</span>
                  </p>
                )}

                <div className="flex flex-wrap gap-2 border-t border-gold-400/15 px-5 py-3">
                  <button onClick={() => navigate(`/orders/${o.id}`)} className="btn-outline min-h-[40px] px-4 text-xs">
                    View details
                  </button>
                  <Link to={`/invoice/${o.id}`} className="btn-outline min-h-[40px] px-4 text-xs">
                    Invoice
                  </Link>
                  {o.payment_status === 'pending' && o.payment_method !== 'cod' && o.status !== 'cancelled' && (
                    <button
                      onClick={async () => {
                        setBusyId(o.id);
                        const { data } = await supabase
                          .from('orders')
                          .select('guest_token')
                          .eq('id', o.id)
                          .maybeSingle();
                        setBusyId(null);
                        if (data?.guest_token) navigate(`/pay/${data.guest_token as string}`);
                      }}
                      disabled={busyId === o.id}
                      className="btn-primary min-h-[40px] px-4 text-xs disabled:opacity-50"
                    >
                      <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                      {busyId === o.id ? 'Opening…' : 'Pay now'}
                    </button>
                  )}
                  {canCancel(o) && (
                    <button
                      onClick={() => cancelOrder(o)}
                      disabled={busyId === o.id}
                      className="min-h-[40px] border border-rust-200 px-4 text-xs font-medium text-rust-600 transition-colors hover:bg-rust-50 disabled:opacity-50"
                    >
                      {busyId === o.id ? 'Cancelling…' : 'Cancel order'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Order detail — status, timeline, tracking, invoice button           */
/* ------------------------------------------------------------------ */

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [order, setOrder] = useState<FullOrder | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user || !orderId) {
      setLoading(false);
      setFailed(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    (async () => {
      // RLS: only the owner of the order can select these rows.
      const [head, items, events] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle(),
        supabase.from('order_items').select('*').eq('order_id', orderId).order('name'),
        supabase.from('shipment_events').select('*').eq('order_id', orderId).order('occurred_at'),
      ]);
      if (cancelled) return;
      if (head.error || !head.data || items.error || events.error) {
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
        events: (events.data ?? []).map((row) => {
          const r = row as Record<string, unknown>;
          return {
            status: String(r.status ?? ''),
            note: String(r.note ?? ''),
            occurred_at: String(r.occurred_at ?? ''),
          };
        }),
      });
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading, orderId]);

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

      <div className="container-site max-w-3xl space-y-4 py-10 sm:py-14">
        <Timeline status={order.status} />
        <Updates events={order.events} />
        <Tracking order={order} />
        <Items order={order} />
        <Address order={order} />

        <div className="flex flex-wrap gap-3 pt-2">
          <Link to={`/invoice/${orderId ?? ''}`} className="btn-primary inline-flex min-h-[44px] items-center gap-2">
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
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const siteSettings = useSiteSettings();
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
                src="/Shreeji_Divine_Craft_Logo.png"
                alt="SHREEJI — Divine Craft, Timeless Grace"
                loading="eager"
                decoding="sync"
                onLoad={() => setLogoReady(true)}
                onError={() => setLogoReady(true)}
                className="h-16 w-auto object-contain print:h-16"
              />
              <p className="mt-3 text-xs text-indigo-600">
                {siteSettings?.contact?.business_name_address || 'Vrindavan, Uttar Pradesh, India'}
                <br />
                Support: {siteSettings?.contact?.email || 'shubhankparihar4@gmail.com'}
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
