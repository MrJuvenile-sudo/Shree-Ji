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
import { useBusinessSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import {
  lookupOrderResult,
  normalizeOrderStatus,
  normalizePaymentStatus,
  trackOrderByNumberAndPhone,
  type CanonicalOrderStatus,
  type CanonicalPaymentStatus,
  type Order,
} from '@/lib/orderLookup';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { useSeo } from '@/lib/seo';
import { ConfirmDialog } from '@/components/ConfirmDialog';

const CANONICAL_STEPS: CanonicalOrderStatus[] = [
  'pending',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];

export const ORDER_STATUS_LABELS: Record<CanonicalOrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

export const PAYMENT_STATUS_LABELS: Record<CanonicalPaymentStatus, string> = {
  unpaid: 'Unpaid',
  pending_verification: 'Pending Verification',
  paid: 'Paid',
  rejected: 'Rejected',
  refund_due: 'Refund Due',
  refunded: 'Refunded',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  whatsapp: 'WhatsApp',
  cod: 'Cash on Delivery',
};

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function canCustomerPayNow(order: Order): boolean {
  if (order.payment_method !== 'upi') return false;
  const s = normalizeOrderStatus(order.status);
  if (['packed', 'shipped', 'delivered', 'cancelled', 'returned'].includes(s)) return false;
  const p = normalizePaymentStatus(order.payment_status, order.payment_reference);
  if (!['unpaid', 'rejected'].includes(p)) return false;
  if (order.expires_at && new Date(order.expires_at).getTime() <= Date.now()) return false;
  return Boolean(order.guest_token);
}

function canCustomerCancelOrder(order: Order): boolean {
  const s = normalizeOrderStatus(order.status);
  return s === 'pending' || s === 'confirmed';
}

function UpiReferencePanel({ token, order }: { token: string; order: Order }) {
  const payStatus = normalizePaymentStatus(order.payment_status, order.payment_reference);
  return (
    <div className="mt-4 rounded-xl border border-[#C6A15B]/45 bg-white p-5 shadow-sm">
      <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
        <Smartphone className="h-5 w-5 text-[#64152F]" aria-hidden="true" />
        {payStatus === 'rejected' ? 'UPI Payment Rejected — Retry Payment' : 'Complete UPI Payment'}
      </h3>
      {payStatus === 'rejected' && order.payment_rejection_reason && (
        <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <strong>Reason:</strong> {order.payment_rejection_reason}
        </p>
      )}
      <p className="mt-2 text-sm text-slate-600">
        Pay {inr(order.total)} on the secure SHREEJI payment page and submit your 12-digit UTR reference.
      </p>
      <Link to={`/pay/${token}`} className="btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Pay Now ({inr(order.total)})
      </Link>
    </div>
  );
}

function WhatsAppPanel({ order, token }: { order: Order; token: string }) {
  const { settings } = useBusinessSettings();
  const [copied, setCopied] = useState(false);
  const number = settings.whatsapp_number;
  const prefilledMessage = buildOrderWhatsAppMessage(order, token, settings);
  const waUrl = number ? buildWhatsAppChatUrl(number, prefilledMessage) : '';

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
        <MessageCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" /> Send Order on WhatsApp
      </h3>
      <p className="mt-1.5 text-sm text-slate-700">
        Your order <span className="font-mono font-bold text-slate-900">{order.order_number}</span> is saved. Tap below to open WhatsApp, then press <strong>Send</strong> so our team confirms stock and payment.
      </p>

      {waUrl ? (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a
            href={waUrl}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Press Send
          </a>
          <button
            type="button"
            onClick={() => void copySummary()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Message Copied' : 'Copy Message'}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-slate-700">
          Our team will contact you on <span className="font-semibold text-slate-900">{order.phone}</span> shortly to confirm your order.
        </p>
      )}
    </div>
  );
}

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

function OrderView({
  order,
  onCancelled,
}: {
  order: Order;
  onCancelled?: () => void;
}) {
  const normStatus = normalizeOrderStatus(order.status);
  const normPay = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const stepIndex = CANONICAL_STEPS.indexOf(normStatus);
  const isTerminal = normStatus === 'cancelled' || normStatus === 'returned';
  const sortedEvents = [...order.events].sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
  );

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);

  const handleCancel = async (reason: string) => {
    setCancelBusy(true);
    setCancelError(null);
    const { error } = await supabase.rpc('customer_cancel_order', {
      p_order_id: order.id ?? null,
      p_guest_token: order.guest_token ?? null,
      p_reason: reason,
    });
    setCancelBusy(false);
    if (error) {
      setCancelError(error.message || 'Could not cancel this order.');
      return;
    }
    setCancelOpen(false);
    setCancelSuccess(
      normPay === 'paid'
        ? 'Order cancelled. Stock returned and Refund Due created.'
        : 'Order cancelled and reserved stock released.'
    );
    onCancelled?.();
  };

  const showPayNow = canCustomerPayNow(order);
  const showCancel = canCustomerCancelOrder(order);

  return (
    <div className="space-y-4">
      {cancelSuccess && (
        <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800" role="status">
          {cancelSuccess}
        </p>
      )}

      {/* Summary badges */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-full border border-[#64152F]/25 bg-[#64152F]/5 px-3 py-1 text-xs font-semibold text-[#64152F]">
          {ORDER_STATUS_LABELS[normStatus]}
        </span>
        <span
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            normPay === 'paid'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : normPay === 'rejected'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : normPay === 'refund_due' || normPay === 'refunded'
                  ? 'border-purple-200 bg-purple-50 text-purple-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          {PAYMENT_STATUS_LABELS[normPay]}
        </span>
        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          {PAYMENT_METHOD_LABELS[order.payment_method] ?? order.payment_method.toUpperCase()}
          {order.payment_reference ? ` · Ref ${order.payment_reference}` : ''}
        </span>
      </div>

      {/* Action buttons for unpaid / cancellable orders (#2, #4) */}
      {(showPayNow || showCancel) && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {showPayNow && order.guest_token && (
            <Link to={`/pay/${order.guest_token}`} className="btn-primary min-h-[42px] rounded-lg text-xs">
              <ShieldCheck className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
              {normPay === 'rejected' ? 'Retry UPI Payment' : 'Pay Now via UPI'}
            </Link>
          )}
          {showCancel && (
            <button
              type="button"
              onClick={() => {
                setCancelError(null);
                setCancelOpen(true);
              }}
              className="min-h-[42px] rounded-lg border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              Cancel Order
            </button>
          )}
        </div>
      )}

      {/* Timeline */}
      {!isTerminal && stepIndex >= 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <ol className="grid grid-cols-5 gap-y-4" aria-label="Order progress">
            {CANONICAL_STEPS.map((step, i) => {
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
                  <span className={`mt-1.5 text-[0.65rem] leading-tight ${done ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>
                    {ORDER_STATUS_LABELS[step]}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {isTerminal && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          This order is {ORDER_STATUS_LABELS[normStatus].toLowerCase()}.
          {normPay === 'refund_due' && ' A refund has been marked due and will be processed back to your payment source.'}
          {normPay === 'refunded' && ' Your refund has been completed.'}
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
              const label = ORDER_STATUS_LABELS[normalizeOrderStatus(ev.status)] ?? ev.status;
              return (
                <li key={`${ev.occurred_at}-${i}`} className="flex items-start gap-3 text-sm">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i === 0 ? 'bg-[#64152F]' : 'bg-[#C6A15B]'}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{label}</span>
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
              {item.image_url ? (
                <img
                  src={productImageUrl(item.image_url)}
                  alt=""
                  width={64}
                  height={80}
                  loading="lazy"
                  className="h-20 w-16 rounded-md border border-slate-200 object-cover"
                />
              ) : (
                <div className="h-20 w-16 rounded-md border border-slate-200 bg-slate-100" aria-hidden="true" />
              )}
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
          {(order.cod_fee ?? 0) > 0 && (
            <div className="flex justify-between text-slate-600">
              <dt>COD Fee</dt>
              <dd>{inr(Number(order.cod_fee))}</dd>
            </div>
          )}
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

      <ConfirmDialog
        open={cancelOpen}
        title={`Cancel order ${order.order_number}?`}
        description={
          normPay === 'paid'
            ? 'This paid order will be cancelled, reserved stock restored, and marked Refund Due for our team to refund you.'
            : 'This order will be cancelled and reserved stock will be released immediately.'
        }
        confirmLabel="Cancel Order"
        tone="danger"
        requireReason
        reasonLabel="Cancellation reason"
        reasonPlaceholder="e.g. Ordered wrong size, changed mind…"
        busy={cancelBusy}
        errorMessage={cancelError}
        onConfirm={handleCancel}
        onClose={() => !cancelBusy && setCancelOpen(false)}
      />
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
        : 'bg-[#FFF9F1] text-[#64152F] ring-1 ring-[#C6A15B]/45';
  return (
    <div className="min-h-screen bg-[#FFF9F1] pb-24 pt-6 animate-fade-in sm:py-10">
      <div className="container-site max-w-3xl">
        <div className="mb-6 flex flex-col items-center rounded-xl border border-[#C6A15B]/30 bg-white px-5 py-7 text-center shadow-sm sm:py-8">
          <span className={`flex h-12 w-12 items-center justify-center rounded-full ${tintClass}`}>
            {icon}
          </span>
          <h1 className="mt-4 font-heading text-2xl font-bold text-[#310A18] sm:text-3xl">{title}</h1>
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
}

export function OrderConfirmationPage() {
  useSeo({
    title: 'Order Confirmation — SHREEJI',
    description: 'View your SHREEJI order confirmation, payment instructions, and invoice link.',
    canonicalPath: '/order-confirmation',
    noindex: true,
  });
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
      const outcome = await lookupOrderResult(token);
      if (outcome.status === 'found') {
        setOrder(outcome.order);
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
    const interval = window.setInterval(syncIfVisible, 10000);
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
      <OrderShell title="Loading your order…" icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />} tint="indigo">
        <div className="animate-pulse space-y-3">
          <div className="h-24 rounded-xl bg-white" />
          <div className="h-40 rounded-xl bg-white" />
        </div>
      </OrderShell>
    );
  }

  if (failed || !order) {
    return (
      <OrderShell title="Order not found" icon={<XCircle className="h-6 w-6" aria-hidden="true" />} tint="rust">
        <p className="text-center text-sm text-slate-600">
          We could not find this order link. Track any order with your order number and phone number.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/track-order" className="btn-primary">Track Order</Link>
          <Link to="/shop" className="btn-outline">Browse Shop</Link>
        </div>
      </OrderShell>
    );
  }

  const normStatus = normalizeOrderStatus(order.status);
  const normPay = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const isCancelled = normStatus === 'cancelled' || normStatus === 'returned';
  const showWhatsApp = order.payment_method === 'whatsapp' && normStatus === 'pending' && !isCancelled;
  const isCod = order.payment_method === 'cod' && !isCancelled;
  const showUpiPay = canCustomerPayNow(order);
  const isUpiVerifying = order.payment_method === 'upi' && normPay === 'pending_verification' && !isCancelled;

  const headerTitle = isCancelled
    ? normStatus === 'returned'
      ? 'Order Returned'
      : 'Order Cancelled'
    : showWhatsApp
      ? 'Order Saved — Send on WhatsApp'
      : showUpiPay
        ? 'Complete Your UPI Payment'
        : isUpiVerifying
          ? 'UPI Reference Received — Pending Verification'
          : isCod && normStatus === 'pending'
            ? 'Cash on Delivery Order Received'
            : 'Order Confirmed';

  const subtitle = isCancelled
    ? 'This order is closed.'
    : showWhatsApp
      ? `Thank you, ${order.full_name}! Open WhatsApp below and press Send so our team confirms availability and reserves your stock.`
      : isUpiVerifying
        ? `Thank you, ${order.full_name}! UTR ${order.payment_reference ?? ''} is queued for bank credit verification.`
        : isCod && normStatus === 'pending'
          ? `Thank you, ${order.full_name}! Your COD order (${inr(order.total)} payable on delivery) is queued for dispatch confirmation.`
          : `Thank you, ${order.full_name}! Your order is ${ORDER_STATUS_LABELS[normStatus].toLowerCase()}.`;

  const withToken: Order = { ...order, guest_token: order.guest_token || token };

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
      {showUpiPay && <UpiReferencePanel token={token} order={order} />}
      {showWhatsApp && <WhatsAppPanel order={order} token={token} />}
      {isCod && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-heading text-lg font-bold text-slate-900">
                {normStatus === 'pending' ? 'Awaiting Dispatch Confirmation' : 'COD Confirmed for Dispatch'}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                Please keep <span className="font-bold text-slate-900">{inr(order.total)}</span> ready at delivery in {order.city}.
              </p>
            </div>
          </div>
        </div>
      )}
      <OrderView order={withToken} onCancelled={() => void loadOrder({ silent: true })} />
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to={`/invoice/${token}`} className="btn-outline inline-flex items-center gap-2">
          <Printer className="h-4 w-4" aria-hidden="true" /> Invoice
        </Link>
        <Link to={`/track-order?order=${encodeURIComponent(token)}`} className="btn-outline">
          Track this Order
        </Link>
        <Link to="/shop" className="btn-primary">Continue Shopping</Link>
      </div>
    </OrderShell>
  );
}

export function TrackOrderPage() {
  useSeo({
    title: 'Track Order — SHREEJI',
    description: 'Track your SHREEJI order status, payment verification, and courier AWB.',
    canonicalPath: '/track-order',
    noindex: true,
  });
  const [params, setParams] = useSearchParams();
  const token = params.get('order') ?? '';
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadByToken = useCallback(async (t: string, opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (silent) setSyncing(true);
    else {
      setLoading(true);
      setErrorMsg(null);
      setOrder(null);
    }
    const outcome = await lookupOrderResult(t);
    if (outcome.status === 'found') {
      setOrder(outcome.order);
      setErrorMsg(null);
      setLastSynced(new Date());
    } else if (!silent) {
      setOrder(null);
      setErrorMsg(
        outcome.status === 'rate_limited' || outcome.status === 'error'
          ? outcome.message
          : 'No order found for that tracking link.'
      );
    }
    setLoading(false);
    setSyncing(false);
  }, []);

  useEffect(() => {
    if (token) void loadByToken(token);
    else {
      setOrder(null);
      setErrorMsg(null);
    }
  }, [token, loadByToken]);

  useEffect(() => {
    if (!token) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadByToken(token, { silent: true });
      }
    };
    const interval = window.setInterval(syncIfVisible, 10000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [token, loadByToken]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedNum = orderNumber.trim();
    const digits = phone.replace(/[^0-9]/g, '');
    const normalizedPhone = digits.length > 10 ? digits.slice(-10) : digits;

    if (!cleanedNum || !/^[0-9]{10}$/.test(normalizedPhone)) {
      setErrorMsg('Enter both your order number (e.g. SHJ-261229-ABC123) and 10-digit phone number.');
      setOrder(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    const outcome = await trackOrderByNumberAndPhone(cleanedNum, normalizedPhone);
    setLoading(false);

    if (outcome.status === 'found') {
      setOrder(outcome.order);
      setLastSynced(new Date());
      if (outcome.order.guest_token) {
        setParams({ order: outcome.order.guest_token });
      }
      return;
    }

    setOrder(null);
    setErrorMsg(
      outcome.status === 'rate_limited' || outcome.status === 'error'
        ? outcome.message
        : 'No order found matching that order number and phone number. Check both and try again.'
    );
  };

  return (
    <OrderShell title="Track Order" icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />} tint="indigo">
      {!token && (
        <div className="rounded-xl border border-[#C6A15B]/30 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-center text-sm text-slate-600">
            Enter your order number and the 10-digit mobile number used at checkout.
          </p>
          <form onSubmit={(e) => void submit(e)} className="mx-auto mt-5 grid max-w-lg gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <div>
              <label htmlFor="track-order-number" className="mb-1 block text-xs font-semibold text-slate-700">
                Order Number
              </label>
              <input
                id="track-order-number"
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="SHJ-261229-ABC123"
                className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-[#64152F] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="track-phone" className="mb-1 block text-xs font-semibold text-slate-700">
                Mobile Number
              </label>
              <input
                id="track-phone"
                inputMode="numeric"
                maxLength={13}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/[^0-9+ ]/g, ''))}
                placeholder="10-digit phone"
                className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#64152F] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={loading} className="btn-primary min-h-[46px] w-full rounded-lg px-6 sm:w-auto">
                {loading ? 'Checking…' : 'Track'}
              </button>
            </div>
          </form>
        </div>
      )}

      {loading && (
        <div className="mt-4 animate-pulse space-y-3">
          <div className="h-24 rounded-xl bg-white" />
          <div className="h-44 rounded-xl bg-white" />
        </div>
      )}

      {!loading && errorMsg && (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-center text-sm font-medium text-rose-700" role="alert">
          {errorMsg}
        </p>
      )}

      {!loading && order && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Order number</p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900 sm:text-2xl">{order.order_number}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Link to={`/invoice/${order.guest_token || token}`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Invoice
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOrderNumber('');
                  setPhone('');
                  setOrder(null);
                  setErrorMsg(null);
                  setParams({});
                }}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Track another order
              </button>
            </div>
          </div>
          <OrderLiveSyncBar
            lastSynced={lastSynced}
            syncing={syncing}
            onRefresh={() => token && void loadByToken(token, { silent: true })}
          />
          <OrderView
            order={order}
            onCancelled={() => token && void loadByToken(token, { silent: true })}
          />
        </>
      )}
    </OrderShell>
  );
}
