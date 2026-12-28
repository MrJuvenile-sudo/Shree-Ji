import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  PackageSearch,
  Smartphone,
  MessageCircle,
  Printer,
  ShieldCheck,
  Banknote,
  RefreshCw,
  Truck,
  Copy,
  Check,
  MapPin,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { usePaymentSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import { lookupOrder, type Order } from '@/lib/orderLookup';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';

function UpiReferencePanel({ token, order }: { token: string; order: Order }) {
  return (
    <div className="mt-4 rounded-xl border border-indigo-200 bg-white p-5 shadow-sm">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
        <Smartphone className="h-5 w-5 text-[#64152F]" aria-hidden="true" /> One step left — complete UPI payment
      </h3>
      <p className="mt-2 text-sm text-slate-600">
        Pay {inr(order.total)} securely through Google Pay, PhonePe, Paytm, or QR code, then submit your 12-digit UTR to verify and confirm your order.
      </p>
      <Link to={`/pay/${token}`} className="btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Pay {inr(order.total)} via UPI
      </Link>
    </div>
  );
}

function WhatsAppPanel({ order, token }: { order: Order; token: string }) {
  const paymentSettings = usePaymentSettings();
  const [copied, setCopied] = useState(false);
  const number = paymentSettings?.whatsapp_number ?? '';
  const prefilledMessage = buildOrderWhatsAppMessage(order, token);

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(prefilledMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore if clipboard blocked
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
        <MessageCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" /> Confirm Your Order on WhatsApp
      </h3>
      <p className="mt-1.5 text-sm text-slate-700">
        Your order <span className="font-mono font-bold text-slate-900">{order.order_number}</span> is saved and stock is reserved for you.
      </p>

      {number ? (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a
            href={buildWhatsAppChatUrl(number, prefilledMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Send Order
          </a>
          <button
            type="button"
            onClick={() => void copySummary()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Message Copied' : 'Copy Order Message'}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-700">
          Our team will reach out to you on <span className="font-semibold text-slate-900">{order.phone}</span> shortly to confirm.
        </p>
      )}

      <div className="mt-4 rounded-lg border border-emerald-200/80 bg-white p-3.5 text-xs text-slate-600">
        <p className="font-bold uppercase tracking-wider text-slate-800">What happens after you send</p>
        <ol className="mt-2 space-y-1.5">
          <li><strong>1.</strong> Tap <strong>Open WhatsApp &amp; Send Order</strong> — your items, total, and tracking link are prefilled automatically.</li>
          <li><strong>2.</strong> Our team confirms payment/dispatch with you directly in WhatsApp chat and clicks <strong>Approve &amp; Confirm</strong>.</li>
          <li><strong>3.</strong> This screen updates automatically to <strong>Order Confirmed</strong> and tracks every shipping step live.</li>
        </ol>
      </div>
    </div>
  );
}

const STATUS_STEPS = [
  'new',
  'payment_verification',
  'confirmed',
  'printing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
];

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

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  whatsapp: 'WhatsApp',
  cod: 'Cash on Delivery',
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Payment Pending',
  paid: 'Paid & Verified',
  failed: 'Payment Failed',
  refunded: 'Refunded',
};

function OrderLiveSyncBar({
  lastSynced,
  syncing,
  onRefresh,
}: {
  lastSynced: Date | null;
  syncing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600 shadow-sm">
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
        onClick={onRefresh}
        disabled={syncing}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[0.7rem] font-semibold text-slate-700 transition-colors hover:border-[#64152F]/40 hover:text-slate-900 disabled:opacity-60"
      >
        <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
        {syncing ? 'Syncing…' : 'Refresh'}
      </button>
    </div>
  );
}

function CopyTrackingButton({ value }: { value: string }) {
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
      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[0.7rem] font-semibold text-slate-700 hover:bg-slate-100"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function OrderView({ order }: { order: Order }) {
  const stepIndex = STATUS_STEPS.indexOf(order.status);
  const cancelled = ['cancelled', 'refunded'].includes(order.status);
  const sortedEvents = [...order.events].sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
  );

  return (
    <div className="space-y-4">
      {/* Summary badges */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800">
          {STATUS_LABELS[order.status] ?? order.status}
        </span>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            order.payment_status === 'paid'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : order.payment_status === 'failed'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status}
        </span>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          {PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method.toUpperCase()}
          {order.payment_reference ? ` · Ref ${order.payment_reference}` : ''}
        </span>
      </div>

      {/* Timeline */}
      {!cancelled && stepIndex >= 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <ol className="grid grid-cols-4 gap-y-4 sm:grid-cols-8" aria-label="Order progress">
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
      )}

      {cancelled && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          This order is {STATUS_LABELS[order.status]?.toLowerCase()}. Contact support on WhatsApp or email for help.
        </p>
      )}

      {/* Tracking */}
      {(order.tracking_number || order.courier_name) && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-blue-700 ring-1 ring-blue-200">
                <Truck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Shipment &amp; Courier</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {order.courier_name || 'Courier Partner Assigned'}
                </p>
                {order.tracking_number && (
                  <p className="mt-0.5 font-mono text-xs text-slate-700">AWB: {order.tracking_number}</p>
                )}
              </div>
            </div>
            {order.tracking_number && <CopyTrackingButton value={order.tracking_number} />}
          </div>
        </div>
      )}

      {/* Events */}
      {sortedEvents.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-heading text-lg font-bold text-slate-900">Order Timeline &amp; Updates</h3>
          <ul className="mt-3 space-y-3">
            {sortedEvents.map((ev, i) => {
              const stageLabel = ev.status ? (STATUS_LABELS[ev.status] ?? ev.status.replace(/_/g, ' ')) : 'Update';
              return (
                <li key={`${ev.occurred_at}-${i}`} className="flex items-start gap-3 text-sm">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-[#64152F]' : 'bg-gold-400'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{stageLabel}</span>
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
              );
            })}
          </ul>
        </div>
      )}

      {/* Items */}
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
                <p className="mt-0.5 text-xs text-slate-500">Size {item.size} · Qty {item.quantity}</p>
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

      {/* Address */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
        <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
          <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" /> Delivering to
        </h3>
        <p className="mt-2 leading-relaxed text-slate-700">
          <span className="font-semibold text-slate-900">{order.full_name}</span> · {order.phone}
          <br />
          {order.line1}{order.line2 ? `, ${order.line2}` : ''}
          <br />
          {order.city}, {order.state} — {order.pincode}
        </p>
      </div>
    </div>
  );
}

function OrderShell({
  title,
  children,
  icon,
  tint,
}: {
  title: string;
  children: React.ReactNode;
  icon: React.ReactNode;
  tint: 'gold' | 'rust' | 'indigo';
}) {
  const tintClass =
    tint === 'gold'
      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
      : tint === 'rust'
        ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
        : 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200';
  return (
    <div className="min-h-screen bg-slate-50/70 pb-24 pt-6 animate-fade-in sm:py-10">
      <div className="container-site max-w-3xl">
        <div className="mb-6 flex flex-col items-center rounded-xl border border-slate-200 bg-white px-5 py-7 text-center shadow-sm sm:py-8">
          <span className={`flex h-12 w-12 items-center justify-center rounded-full ${tintClass}`}>
            {icon}
          </span>
          <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900 sm:text-3xl">{title}</h1>
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}

export function OrderConfirmationPage() {
  const [params] = useSearchParams();
  const token = params.get('order') ?? '';
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);

  const loadOrder = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!token) {
        setFailed(true);
        setLoading(false);
        return;
      }
      if (opts?.silent) setSyncing(true);
      else setLoading(true);
      const o = await lookupOrder(token);
      if (o) {
        setOrder(o);
        setFailed(false);
        setLastSynced(new Date());
      } else if (!opts?.silent) {
        setOrder(null);
        setFailed(true);
      }
      setLoading(false);
      setSyncing(false);
    },
    [token]
  );

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!token) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadOrder({ silent: true });
      }
    };
    const interval = window.setInterval(syncIfVisible, 8000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [token, loadOrder]);

  if (loading) {
    return (
      <OrderShell title="Confirming your order…" icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />} tint="indigo">
        <div className="animate-pulse space-y-3">
          <div className="h-24 bg-ivory-300" />
          <div className="h-40 bg-ivory-300" />
        </div>
      </OrderShell>
    );
  }

  if (failed || !order) {
    return (
      <OrderShell title="Order not found" icon={<XCircle className="h-6 w-6" aria-hidden="true" />} tint="rust">
        <p className="text-center text-sm text-indigo-500">
          We could not find this order. Check your link, or view a past order from your account.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/shop" className="btn-primary">Continue Shopping</Link>
          <Link to="/track-order" className="btn-outline">Track an Order</Link>
        </div>
      </OrderShell>
    );
  }

  const isCancelled = order.status === 'cancelled' || order.status === 'refunded';
  const isConfirmedProgress =
    order.payment_status === 'paid' ||
    ['confirmed', 'printing', 'packed', 'shipped', 'out_for_delivery', 'delivered'].includes(order.status);
  const isUpiPendingPay =
    order.payment_method === 'upi' && order.payment_status === 'pending' && order.status === 'new' && !order.payment_reference && !isCancelled;
  const isUpiVerifying =
    order.payment_method === 'upi' && order.payment_status === 'pending' && (order.status === 'payment_verification' || Boolean(order.payment_reference)) && !isCancelled;
  const showWhatsApp =
    order.payment_method === 'whatsapp' && !isConfirmedProgress && order.payment_status === 'pending' && !isCancelled;
  const isCod = order.payment_method === 'cod' && !isCancelled;

  const headerTitle = isCancelled
    ? 'Order Cancelled'
    : isConfirmedProgress || isCod
      ? 'Order Confirmed'
      : showWhatsApp
        ? 'Order Saved — Confirm on WhatsApp'
        : isUpiVerifying
          ? 'Payment Submitted — Verifying UTR'
          : 'Complete Your UPI Payment';

  const subtitle = isCancelled
    ? 'This order was cancelled. Reach out to support if you need help.'
    : isConfirmedProgress && order.payment_status === 'paid'
      ? `Thank you, ${order.full_name} — Payment Success! Your order is confirmed and moving through preparation & dispatch. Radhe Radhe.`
      : isCod
        ? `Thank you, ${order.full_name}! Your Cash on Delivery order is CONFIRMED. No advance payment needed — pay ${inr(order.total)} at delivery. Radhe Radhe.`
        : isConfirmedProgress
          ? `Thank you, ${order.full_name}! Your order is confirmed and queued for packing. Live shipping updates appear below. Radhe Radhe.`
          : showWhatsApp
            ? `Thank you, ${order.full_name}! Tap WhatsApp below to send your order details so our team can confirm and dispatch it. Radhe Radhe.`
            : isUpiVerifying
              ? `Thank you, ${order.full_name}! Your UPI UTR (${order.payment_reference ?? 'submitted'}) is being verified — this screen updates to Order Confirmed automatically.`
              : 'Your order is reserved. Tap below to pay via UPI and confirm your order. Radhe Radhe.';

  return (
    <OrderShell
      title={headerTitle}
      icon={isCancelled ? <XCircle className="h-6 w-6" aria-hidden="true" /> : <CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
      tint={isCancelled ? 'rust' : 'gold'}
    >
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Order number</p>
        <p className="mt-1 font-mono text-xl font-bold text-slate-900 sm:text-2xl">{order.order_number}</p>
        <p className="mx-auto mt-2.5 max-w-md text-sm text-slate-600">{subtitle}</p>
      </div>
      <OrderLiveSyncBar lastSynced={lastSynced} syncing={syncing} onRefresh={() => void loadOrder({ silent: true })} />
      {isUpiPendingPay && <UpiReferencePanel token={token} order={order} />}
      {isUpiVerifying && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
          <p className="font-heading text-lg font-bold text-slate-900">UPI Payment Reference Submitted</p>
          {order.payment_reference && (
            <p className="mt-1 font-mono text-xs font-semibold text-emerald-800">UTR: {order.payment_reference}</p>
          )}
          <p className="mt-1.5 text-sm text-slate-700">
            Our team is verifying your transfer. Once approved in Admin, your order automatically flips to <strong>Confirmed</strong> and moves to packing &amp; dispatch.
          </p>
        </div>
      )}
      {showWhatsApp && <WhatsAppPanel order={order} token={token} />}
      {isCod && order.payment_status === 'pending' && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="font-heading text-lg font-bold text-slate-900">Cash on Delivery Confirmed</p>
              <p className="mt-1 text-sm text-slate-700">
                Your order is <strong>Confirmed</strong> with nothing to pay now. Keep <span className="font-bold text-slate-900">{inr(order.total)}</span> ready (cash or UPI) when your parcel arrives in {order.city}.
              </p>
            </div>
          </div>
          <div className="mt-4 rounded-lg border border-emerald-200/80 bg-white p-3.5 text-xs text-slate-600">
            <p className="font-bold uppercase tracking-wider text-slate-800">What happens next</p>
            <ol className="mt-2 space-y-1.5">
              <li><strong>1. Order Confirmed (Done):</strong> Inventory reserved &amp; sent to our packing workshop.</li>
              <li><strong>2. Printed &amp; Dispatched:</strong> Courier partner &amp; AWB tracking appear here automatically once shipped.</li>
              <li><strong>3. Pay at Doorstep:</strong> Pay {inr(order.total)} via Cash or UPI when delivered.</li>
            </ol>
          </div>
        </div>
      )}
      <OrderView order={order} />
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to={`/invoice/${token}`} className="btn-outline inline-flex items-center gap-2">
          <Printer className="h-4 w-4" aria-hidden="true" /> Invoice
        </Link>
        <Link to={`/track-order?order=${token}`} className="btn-outline">Track this Order</Link>
        <Link to="/shop" className="btn-primary">Continue Shopping</Link>
      </div>
    </OrderShell>
  );
}

export function TrackOrderPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const token = params.get('order') ?? '';
  const [input, setInput] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);

  const search = useCallback(async (t: string, opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (silent) setSyncing(true);
    else {
      setLoading(true);
      setFailed(false);
      setOrder(null);
    }
    const o = await lookupOrder(t);
    if (o) {
      setOrder(o);
      setFailed(false);
      setLastSynced(new Date());
    } else if (!silent) {
      setOrder(null);
      setFailed(true);
    }
    setLoading(false);
    setSyncing(false);
  }, []);

  useEffect(() => {
    if (token) void search(token);
    else {
      setOrder(null);
      setFailed(false);
    }
  }, [token, search]);

  useEffect(() => {
    if (!token) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void search(token, { silent: true });
      }
    };
    const interval = window.setInterval(syncIfVisible, 8000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [token, search]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (/^[0-9a-f-]{36}$/i.test(trimmed)) {
      setParams({ order: trimmed });
      return;
    }
    if (user && /^SHJ-/i.test(trimmed)) {
      setLoading(true);
      setFailed(false);
      const { data } = await supabase
        .from('orders')
        .select('guest_token')
        .ilike('order_number', trimmed)
        .maybeSingle();
      setLoading(false);
      if (data?.guest_token) {
        setParams({ order: data.guest_token as string });
        return;
      }
    }
    setFailed(true);
    setOrder(null);
  };

  return (
    <OrderShell title="Track Order" icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />} tint="indigo">
      {!token && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-center text-sm text-slate-600">
            {user
              ? 'Paste your Order ID or enter your order number (e.g. SHJ-...) from your confirmation or account.'
              : 'Paste your Order ID or open your tracking link from your order confirmation or WhatsApp.'}
          </p>
          <form onSubmit={submit} className="mx-auto mt-5 flex max-w-md gap-2">
            <label htmlFor="track-id" className="sr-only">Order ID or Order Number</label>
            <input
              id="track-id"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={user ? 'Order ID or SHJ-XXXXXX-XXXXXX' : 'Order ID (from your confirmation)'}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#64152F] focus:bg-white focus:outline-none"
            />
            <button type="submit" className="btn-primary shrink-0 rounded-lg">Track</button>
          </form>
        </div>
      )}

      {loading && (
        <div className="mt-4 animate-pulse space-y-3">
          <div className="h-24 rounded-xl bg-slate-200" />
          <div className="h-44 rounded-xl bg-slate-200" />
        </div>
      )}

      {!loading && failed && (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm font-medium text-rose-700" role="alert">
          We could not find an order for that ID. Please double-check your tracking link or sign in to view My Orders.
        </p>
      )}

      {!loading && order && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Order number</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 sm:text-2xl">{order.order_number}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Link to={`/invoice/${token}`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Invoice
              </Link>
              <button
                type="button"
                onClick={() => {
                  setInput('');
                  setOrder(null);
                  setParams({});
                }}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Track another order
              </button>
            </div>
          </div>
          <OrderLiveSyncBar lastSynced={lastSynced} syncing={syncing} onRefresh={() => void search(token, { silent: true })} />
          <OrderView order={order} />
        </>
      )}

      {!token && !loading && (
        <p className="mt-6 text-center text-xs text-slate-500">
          {user ? (
            <>
              Want to see every order? <Link to="/account/orders" className="font-semibold text-[#64152F] hover:underline">Open My Orders</Link>.
            </>
          ) : (
            'Signed-in customers can view all past and active orders directly under My Account → Orders.'
          )}
        </p>
      )}
    </OrderShell>
  );
}
