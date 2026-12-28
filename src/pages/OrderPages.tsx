import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, PackageSearch, Smartphone, MessageCircle, Printer, ShieldCheck, Banknote } from 'lucide-react';
import { usePaymentSettings } from '@/lib/settings';
import { productImageUrl } from '@/lib/products';
import { lookupOrder, type Order } from '@/lib/orderLookup';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';

function UpiReferencePanel({ token, order }: { token: string; order: Order }) {
  return (
    <div className="mt-6 border border-gold-400/40 bg-cream-200/60 p-5">
      <h3 className="flex items-center gap-2 font-heading text-xl text-indigo-800">
        <Smartphone className="h-5 w-5 text-gold-600" aria-hidden="true" /> One step left — pay by UPI
      </h3>
      <p className="mt-2 text-sm text-indigo-600">
        Pay {inr(order.total)} securely through your own UPI app on our dedicated payment page, then your
        order is confirmed by our team.
      </p>
      <Link to={`/pay/${token}`} className="btn-primary mt-3 inline-flex min-h-[44px] items-center gap-2">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Go to secure payment
      </Link>
    </div>
  );
}

function WhatsAppPanel({ order, token }: { order: Order; token: string }) {
  const paymentSettings = usePaymentSettings();
  const number = paymentSettings?.whatsapp_number ?? '';
  if (!number) {
    return (
      <div className="mt-6 border border-gold-400/40 bg-cream-200/60 p-5 text-sm text-indigo-700">
        Your WhatsApp order <span className="font-medium">{order.order_number}</span> is saved. Our team will reach out to you on <span className="font-medium">{order.phone}</span> shortly to confirm.
      </div>
    );
  }
  const waUrl = buildWhatsAppChatUrl(number, buildOrderWhatsAppMessage(order, token));

  return (
    <div className="mt-6 border border-green-700/30 bg-green-50 p-5">
      <h3 className="flex items-center gap-2 font-heading text-xl text-indigo-800">
        <MessageCircle className="h-5 w-5 text-green-700" aria-hidden="true" /> Send your order on WhatsApp
      </h3>
      <p className="mt-2 text-sm text-indigo-700">
        Your order is saved. Tap below to open WhatsApp with your complete item &amp; delivery summary prefilled — our team will confirm payment and dispatch with you there.
      </p>
      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 bg-green-700 text-white hover:bg-green-800"
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Send Order
      </a>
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

function OrderView({ order }: { order: Order }) {
  const stepIndex = STATUS_STEPS.indexOf(order.status);
  const cancelled = ['cancelled', 'refunded'].includes(order.status);

  return (
    <div>
      {/* Timeline */}
      {!cancelled && (
        <ol className="mt-8 grid grid-cols-4 gap-y-4 sm:grid-cols-8" aria-label="Order progress">
          {STATUS_STEPS.map((step, i) => {
            const done = i <= stepIndex;
            return (
              <li key={step} className="flex flex-col items-center text-center">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-medium ${
                    done ? 'border-gold-400 bg-gold-400 text-indigo-900' : 'border-indigo-700/25 bg-ivory-100 text-indigo-400'
                  }`}
                  aria-current={i === stepIndex ? 'step' : undefined}
                >
                  {done ? '✓' : i + 1}
                </span>
                <span className={`mt-1.5 text-[0.62rem] leading-tight ${done ? 'text-indigo-800 font-medium' : 'text-indigo-400'}`}>
                  {STATUS_LABELS[step]}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {cancelled && (
        <p className="mt-6 border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-500">
          This order is {STATUS_LABELS[order.status]?.toLowerCase()}. Contact support for help.
        </p>
      )}

      {/* Events */}
      {order.events.length > 0 && (
        <div className="mt-8 border border-gold-400/30 bg-ivory-100 p-5">
          <h3 className="font-heading text-xl text-indigo-800">Updates</h3>
          <ul className="mt-3 space-y-2.5">
            {order.events.map((ev, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
                <span>
                  <span className="text-indigo-800">{ev.note}</span>
                  <span className="ml-2 text-xs text-indigo-400">
                    {new Date(ev.occurred_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {order.tracking_number && (
        <div className="mt-4 border border-gold-400/30 bg-ivory-100 p-5 text-sm">
          <p className="text-indigo-800">
            <span className="font-medium">Courier:</span> {order.courier_name || 'To be assigned'}
          </p>
          <p className="mt-1 text-indigo-800">
            <span className="font-medium">Tracking number:</span> {order.tracking_number}
          </p>
        </div>
      )}

      {/* Items */}
      <div className="mt-8 border border-gold-400/30 bg-ivory-100 p-5 sm:p-6">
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
                <p className="text-xs text-indigo-500">Size {item.size} · Qty {item.quantity}</p>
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

      {/* Address */}
      <div className="mt-4 border border-gold-400/30 bg-ivory-100 p-5 text-sm">
        <h3 className="font-heading text-xl text-indigo-800">Delivering to</h3>
        <p className="mt-2 text-indigo-700">
          {order.full_name} · {order.phone}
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
  const token = params.get('order') ?? '';  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const o = token ? await lookupOrder(token) : null;
      if (!cancelled) {
        setOrder(o);
        setFailed(!o);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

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

  const showUpi = order.payment_method === 'upi' && order.payment_status === 'pending' && order.status !== 'cancelled';
  const showWhatsApp = order.payment_method === 'whatsapp' && order.payment_status === 'pending' && order.status !== 'cancelled';
  const isCod = order.payment_method === 'cod' && order.status !== 'cancelled';

  const headerTitle =
    order.payment_status === 'paid'
      ? 'Order Confirmed'
      : isCod
        ? 'Order Confirmed'
        : showWhatsApp
          ? 'Order Saved'
          : 'Order Received';

  const subtitle =
    order.payment_status === 'paid'
      ? `Thank you, ${order.full_name} — your payment was verified. We will begin preparing your order with care. Radhe Radhe.`
      : isCod
        ? `Thank you, ${order.full_name}! Your Cash on Delivery order is confirmed and will be packed shortly. Radhe Radhe.`
        : showWhatsApp
          ? `Thank you, ${order.full_name}! Your order is saved — tap WhatsApp below to send your order details to our team. Radhe Radhe.`
          : 'Your order is saved. Complete the UPI payment step below and our team will confirm your order shortly. Radhe Radhe.';

  return (
    <OrderShell
      title={headerTitle}
      icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
      tint="gold"
    >
      <div className="text-center">
        <p className="text-sm text-indigo-500">Order number</p>
        <p className="font-heading text-2xl text-indigo-800">{order.order_number}</p>
        <p className="mx-auto mt-3 max-w-md text-sm text-indigo-500">{subtitle}</p>
      </div>
      {showUpi && <UpiReferencePanel token={token} order={order} />}
      {showWhatsApp && <WhatsAppPanel order={order} token={token} />}
      {isCod && order.payment_status === 'pending' && (
        <div className="mt-6 flex items-start gap-3 border border-gold-400/40 bg-cream-200/60 p-5">
          <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" aria-hidden="true" />
          <div>
            <p className="font-heading text-lg text-indigo-800">Cash on Delivery Confirmed</p>
            <p className="mt-1 text-sm text-indigo-600">
              Nothing to pay right now. Please keep <span className="font-medium text-indigo-800">{inr(order.total)}</span> ready (cash or UPI) when your package arrives at {order.city}.
            </p>
          </div>
        </div>
      )}
      <OrderView order={order} />
      <div className="mt-8 flex justify-center gap-3">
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
  const [params, setParams] = useSearchParams();
  const token = params.get('order') ?? '';
  const [input, setInput] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const search = useCallback(async (t: string) => {
    setLoading(true);
    setFailed(false);
    setOrder(null);
    const o = await lookupOrder(t);
    setOrder(o);
    setFailed(!o);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (token) search(token);
  }, [token, search]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!/^[0-9a-f-]{36}$/i.test(trimmed)) {
      setFailed(true);
      setOrder(null);
      return;
    }
    setParams({ order: trimmed });
    search(trimmed);
  };

  return (
    <OrderShell title="Track Order" icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />} tint="indigo">
      {!token && (
        <>
          <p className="text-center text-sm text-indigo-500">
            Paste your order link or order ID from your confirmation page or email.
          </p>
          <form onSubmit={submit} className="mx-auto mt-6 flex max-w-md gap-2">
            <label htmlFor="track-id" className="sr-only">Order ID</label>
            <input
              id="track-id"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Order ID (from your confirmation)"
              className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 placeholder:text-indigo-400/60 focus:border-gold-400 focus:outline-none"
            />
            <button type="submit" className="btn-primary shrink-0">Track</button>
          </form>
        </>
      )}

      {loading && (
        <div className="animate-pulse space-y-3">
          <div className="h-20 bg-ivory-300" />
          <div className="h-40 bg-ivory-300" />
        </div>
      )}

      {!loading && failed && (
        <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-center text-sm text-rust-500" role="alert">
          We could not find an order for that ID. Please double-check it — the ID is the long code on
          your confirmation page.
        </p>
      )}

      {!loading && order && (
        <>
          <div className="text-center">
            <p className="font-heading text-2xl text-indigo-800">{order.order_number}</p>
            <p className="mt-1 text-sm text-indigo-500">
              {STATUS_LABELS[order.status] ?? order.status} · Payment {order.payment_status}
            </p>
          </div>
          <OrderView order={order} />
        </>
      )}

      {!token && !loading && (
        <p className="mt-8 text-center text-xs text-slate-500">
          Signed-in customers can view all past and active orders directly under My Account → Orders.
        </p>
      )}
    </OrderShell>
  );
}
