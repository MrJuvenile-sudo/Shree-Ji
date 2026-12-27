import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  MessageCircle,
  Copy,
  Check,
  ShieldCheck,
  Banknote,
  RefreshCw,
  QrCode,
  ExternalLink,
  ChevronRight,
  Lock,
  BadgeCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { lookupOrder, type Order } from '@/lib/orderLookup';
import { usePaymentSettings } from '@/lib/settings';
import { buildUpiAppLink, buildUpiIntentLink, type UpiAppId } from '@/lib/upi';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { UpiQrCard } from '@/components/UpiQr';
import { AmazonPayLogo, GPayLogo, PhonePeLogo, UpiAppsLogo } from '@/components/PaymentAppLogos';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable — the text is visible on screen anyway
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-indigo-700/25 text-indigo-600 transition-colors hover:border-gold-400 hover:text-indigo-800"
    >
      {copied ? <Check className="h-4 w-4 text-green-700" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

type GatewayOption = 'none' | 'qr' | 'gpay' | 'phonepe' | 'amazonpay' | 'other';

interface UpiAppOption {
  id: Exclude<GatewayOption, 'none' | 'qr'>;
  appId: UpiAppId;
  name: string;
  subtitle: string;
  Logo: () => JSX.Element;
}

const UPI_APP_OPTIONS: UpiAppOption[] = [
  {
    id: 'gpay',
    appId: 'gpay',
    name: 'Google Pay (GPay)',
    subtitle: 'Instant redirect to Google Pay on your phone',
    Logo: () => <GPayLogo />,
  },
  {
    id: 'phonepe',
    appId: 'phonepe',
    name: 'PhonePe',
    subtitle: 'Instant redirect to PhonePe on your phone',
    Logo: () => <PhonePeLogo />,
  },
  {
    id: 'amazonpay',
    appId: 'amazonpay',
    name: 'Amazon Pay',
    subtitle: 'Instant redirect to Amazon Pay UPI on your phone',
    Logo: () => <AmazonPayLogo />,
  },
  {
    id: 'other',
    appId: 'generic',
    name: 'Other UPI Apps',
    subtitle: 'Paytm, BHIM, CRED, or any UPI app installed on your phone',
    Logo: () => <UpiAppsLogo />,
  },
];

function paymentDraftKey(token: string) {
  return `shreeji.payDraft.${token}`;
}

function loadPaymentDraft(token: string): { selectedOption?: GatewayOption; reference?: string } {
  try {
    const raw = sessionStorage.getItem(paymentDraftKey(token));
    return raw ? (JSON.parse(raw) as { selectedOption?: GatewayOption; reference?: string }) : {};
  } catch {
    return {};
  }
}

function UpiPaySection({ token, order, onPaid, isOwner }: { token: string; order: Order; onPaid: () => void; isOwner: boolean }) {
  const paymentSettings = usePaymentSettings();
  const [initialPayDraft] = useState(() => loadPaymentDraft(token));
  const [selectedOption, setSelectedOption] = useState<GatewayOption>(
    () => initialPayDraft.selectedOption ?? 'none'
  );
  const [redirectedApp, setRedirectedApp] = useState<UpiAppOption | null>(() =>
    UPI_APP_OPTIONS.find((o) => o.id === initialPayDraft.selectedOption) ?? null
  );
  const [reference, setReference] = useState(() => initialPayDraft.reference ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        paymentDraftKey(token),
        JSON.stringify({ selectedOption, reference })
      );
    } catch {
      // ignore storage errors
    }
  }, [token, selectedOption, reference]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[0-9]{12}$/.test(reference.trim())) {
      setError('Enter the 12-digit reference from your UPI app.');
      return;
    }
    setSubmitting(true);
    const { error: rpcError } = await supabase.rpc('submit_upi_reference', {
      p_guest_token: token,
      p_reference: reference.trim(),
    });
    setSubmitting(false);
    if (rpcError) {
      setError(
        rpcError.message.includes('Too many requests')
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : 'That reference was not accepted. Check the digits, or contact us if you are sure it is correct.'
      );
    } else {
      onPaid();
    }
  };

  const simulatePaid = async () => {
    setError(null);
    setSimulating(true);
    const { error: rpcError } = await supabase.rpc('simulate_upi_payment', {
      p_guest_token: token,
    });
    setSimulating(false);
    if (rpcError) {
      setError(
        rpcError.message.includes('Not authorized')
          ? 'Only the store owner can run a simulated payment.'
          : 'Could not run the simulated payment for this order.'
      );
    } else {
      onPaid();
    }
  };

  const vpa = paymentSettings?.upi_vpa ?? '';
  const payee = paymentSettings?.upi_payee_name || 'SHREEJI';
  const genericPayLink = vpa
    ? buildUpiIntentLink(vpa, payee, order.total, order.order_number, order.order_number)
    : null;

  const handleSelectQr = () => {
    setSelectedOption('qr');
    setRedirectedApp(null);
  };

  const handleLaunchApp = (option: UpiAppOption) => {
    if (!vpa) return;
    setSelectedOption(option.id);
    setRedirectedApp(option);
    const appLink = buildUpiAppLink(
      option.appId,
      vpa,
      payee,
      order.total,
      order.order_number,
      order.order_number
    );
    window.location.href = appLink;
  };

  if (!vpa) {
    return (
      <p className="border border-gold-400/40 bg-cream-200/60 px-4 py-3 text-sm text-indigo-600">
        UPI payment is being set up. Please check back shortly or contact us to complete this order — Radhe Radhe.
      </p>
    );
  }

  return (
    <div className="overflow-hidden border border-indigo-700/20 bg-ivory-100 shadow-sm">
      {/* Trusted Gateway Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-900 px-5 py-4 text-ivory-100">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-400/20 text-gold-300">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold-300">
              <BadgeCheck className="h-4 w-4 text-green-400" aria-hidden="true" /> Verified Merchant · {payee}
            </p>
            <p className="mt-0.5 text-xs text-ivory-200/80">
              SHREEJI Secure UPI Checkout · 256-Bit Encrypted
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[0.68rem] font-medium uppercase tracking-wider text-ivory-200/70">Payable Amount</p>
          <p className="font-heading text-2xl font-bold tabular-nums text-gold-300">{inr(order.total)}</p>
        </div>
      </div>

      {/* Trust Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gold-400/25 bg-cream-200/60 px-5 py-2.5 text-xs text-indigo-700">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <ShieldCheck className="h-4 w-4 text-green-700" aria-hidden="true" /> 100% Safe &amp; Direct Bank-to-Bank UPI
        </span>
        <span className="text-indigo-500">Zero Convenience Fee</span>
      </div>

      <div className="p-5 sm:p-6">
        <p className="text-sm font-medium text-indigo-800">
          Select a UPI payment method to pay <span className="font-bold tabular-nums">{inr(order.total)}</span>
        </p>

        {/* Payment Gateway Options */}
        <div className="mt-4 space-y-2.5" role="list" aria-label="UPI payment options">
        {/* Option 1: QR Code */}
        <div
          className={`border transition-colors ${
            selectedOption === 'qr'
              ? 'border-gold-400 bg-cream-200/60'
              : 'border-indigo-700/25 bg-ivory-100 hover:border-gold-400/70'
          }`}
        >
          <button
            type="button"
            onClick={handleSelectQr}
            aria-expanded={selectedOption === 'qr'}
            className="flex w-full items-center gap-3.5 p-4 text-left"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center border border-gold-400/40 bg-ivory-200 text-indigo-800">
              <QrCode className="h-5 w-5 text-gold-600" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="text-sm font-medium text-indigo-800">QR Code</span>
                <span className="rounded-sm bg-gold-400/20 px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-wider text-indigo-800">
                  Instant Scan
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-indigo-500">
                Tap to generate a QR code for {inr(order.total)} — scan with any UPI app
              </span>
            </span>
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-indigo-400 transition-transform ${
                selectedOption === 'qr' ? 'rotate-90 text-gold-600' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {selectedOption === 'qr' && (
            <div className="border-t border-gold-400/30 bg-ivory-100 p-4 sm:p-5">
              <div className="grid gap-5 sm:grid-cols-2 sm:items-center">
                <UpiQrCard vpa={vpa} payee={payee} amount={order.total} note={order.order_number} />
                <div className="space-y-3 border border-gold-400/30 bg-cream-200/40 p-4">
                  <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">
                    Or pay manually to UPI ID
                  </p>
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate font-heading text-base text-indigo-800">{vpa}</p>
                    <CopyButton value={vpa} label="UPI ID" />
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm text-indigo-600">{payee}</p>
                    <CopyButton value={payee} label="payee name" />
                  </div>
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 text-sm font-medium text-indigo-800">{inr(order.total)}</p>
                    <CopyButton value={String(order.total)} label="amount" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Options 2..5: GPay, PhonePe, Amazon Pay, Other UPI Apps */}
        {UPI_APP_OPTIONS.map((option) => {
          const isSelected = selectedOption === option.id;
          const AppLogo = option.Logo;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => handleLaunchApp(option)}
              className={`flex w-full items-center gap-3.5 border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-gold-400 bg-cream-200/70'
                  : 'border-indigo-700/25 bg-ivory-100 hover:border-gold-400/70'
              }`}
            >
              <AppLogo />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-indigo-800">{option.name}</span>
                <span className="mt-0.5 block text-xs text-indigo-500">{option.subtitle}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-indigo-700">
                Pay {inr(order.total)} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Redirect status & fallback when an app is clicked */}
      {redirectedApp && (
        <div className="mt-4 border border-gold-400/40 bg-cream-200/60 p-4 text-sm" role="status">
          <p className="font-medium text-indigo-800">
            Redirecting to {redirectedApp.name} for {inr(order.total)}…
          </p>
          <p className="mt-1 text-xs text-indigo-600">
            If the app did not open automatically (for example on a desktop browser), you can{' '}
            <button
              type="button"
              onClick={handleSelectQr}
              className="font-medium text-indigo-800 underline underline-offset-2 hover:text-gold-600"
            >
              scan the QR code instead
            </button>
            {genericPayLink && (
              <>
                {' '}
                or{' '}
                <a
                  href={genericPayLink}
                  className="font-medium text-indigo-800 underline underline-offset-2 hover:text-gold-600"
                >
                  open your phone&apos;s UPI app chooser
                </a>
              </>
            )}
            .
          </p>
        </div>
      )}

        <form onSubmit={submit} className="mt-6 border border-gold-400/40 bg-cream-200/60 p-5">
          <label htmlFor="pay-ref" className="block text-sm font-semibold text-indigo-800">
            Already paid? Enter your 12-digit UPI reference (UTR)
          </label>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              id="pay-ref"
              inputMode="numeric"
              maxLength={12}
              value={reference}
              onChange={(e) => setReference(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
              placeholder="e.g. 402112345678"
              className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm tracking-wide text-indigo-800 placeholder:text-indigo-400/60 focus:border-gold-400 focus:outline-none"
            />
            <button type="submit" disabled={submitting} className="btn-primary shrink-0 disabled:opacity-60">
              {submitting ? 'Checking…' : 'Verify & Confirm Order'}
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-rust-500" role="alert">{error}</p>}
          <p className="mt-2 text-xs text-indigo-500">
            The 12-digit UTR / reference number appears in your UPI app right after payment. Each reference works for
            exactly one order.
          </p>
          {isOwner && (
            <div className="mt-4 border-t border-gold-400/25 pt-3">
              <p className="text-xs text-indigo-500">
                Owner test tool — marks this order paid without a real UPI payment. Every use is recorded in the audit log as simulated.
              </p>
              <button
                type="button"
                onClick={simulatePaid}
                disabled={simulating}
                className="btn-outline mt-2 min-h-[40px] text-xs disabled:opacity-60"
              >
                {simulating ? 'Marking paid…' : 'Simulate payment (mark as paid)'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

function WhatsAppPaySection({ order, token }: { order: Order; token: string }) {
  const paymentSettings = usePaymentSettings();
  const number = paymentSettings?.whatsapp_number ?? '';
  const waUrl = number ? buildWhatsAppChatUrl(number, buildOrderWhatsAppMessage(order, token)) : '';
  return (
    <div>
      <h2 className="flex items-center gap-2 font-heading text-2xl text-indigo-800">
        <MessageCircle className="h-5 w-5 text-green-700" aria-hidden="true" /> Complete payment on WhatsApp
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-indigo-600">
        Your order {order.order_number} for {inr(order.total)} is saved. Tap below to open WhatsApp with
        your complete order details prefilled — our team will arrange payment and dispatch with you personally.
      </p>
      {waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary mt-4 inline-flex min-h-[44px] items-center gap-2 bg-green-700 text-white hover:bg-green-800"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Send Order
        </a>
      )}
    </div>
  );
}

function CodSection({ order }: { order: Order }) {
  return (
    <div>
      <h2 className="flex items-center gap-2 font-heading text-2xl text-indigo-800">
        <Banknote className="h-5 w-5 text-gold-600" aria-hidden="true" /> Cash on Delivery
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-indigo-600">
        Nothing to pay now. Please keep {inr(order.total)} ready when your order arrives at your door.
      </p>
    </div>
  );
}

export function PaymentPage() {
  const { token = '' } = useParams();
  const { user } = useAuth();
  const [role, setRole] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useSeo({ title: 'Payment — SHREEJI', description: 'Complete the payment for your SHREEJI order.' });

  const load = async () => {
    const o = token ? await lookupOrder(token) : null;
    setOrder(o);
    setFailed(!o);
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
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

  useEffect(() => {
    if (!user) {
      setRole(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setRole((data?.role as string | undefined) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const shell = (title: string, icon: React.ReactNode, children: React.ReactNode) => (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site flex flex-col items-center py-12 text-center sm:py-16">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gold-400/15 text-gold-300">
            {icon}
          </span>
          <h1 className="mt-5 font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">{title}</h1>
        </div>
      </div>
      <div className="container-site max-w-3xl py-10 sm:py-14">{children}</div>
    </div>
  );

  if (loading) {
    return shell(
      'Preparing secure payment…',
      <ShieldCheck className="h-6 w-6" aria-hidden="true" />,
      <div className="animate-pulse space-y-3">
        <div className="h-24 bg-ivory-300" />
        <div className="h-40 bg-ivory-300" />
      </div>
    );
  }

  if (failed || !order) {
    return shell(
      'Order not found',
      <XCircle className="h-6 w-6" aria-hidden="true" />,
      <>
        <p className="text-center text-sm text-indigo-500">
          We could not find this order. Check your payment link, or track a past order.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/shop" className="btn-primary">Continue Shopping</Link>
          <Link to="/track-order" className="btn-outline">Track an Order</Link>
        </div>
      </>
    );
  }

  const awaitingPayment = order.payment_status === 'pending' && order.status !== 'cancelled';
  const isUpi = order.payment_method === 'upi';
  const summary = (
    <div className="border border-gold-400/30 bg-ivory-100 p-5 text-sm">
      <div className="flex items-center justify-between">
        <p className="font-medium text-indigo-800">Order {order.order_number}</p>
        <p className="font-heading text-lg text-indigo-800">{inr(order.total)}</p>
      </div>
      <p className="mt-1 text-indigo-500">
        {order.items.reduce((sum, i) => sum + i.quantity, 0)} item
        {order.items.reduce((sum, i) => sum + i.quantity, 0) === 1 ? '' : 's'} · delivering to {order.city}, {order.state}
      </p>
    </div>
  );

  if (!awaitingPayment) {
    return shell(
      order.payment_status === 'paid' ? 'Payment received' : 'Payment not required',
      <CheckCircle2 className="h-6 w-6" aria-hidden="true" />,
      <>
        {summary}
        <p className="mt-6 text-center text-sm text-indigo-600">
          {order.payment_status === 'paid'
            ? 'Your payment has been verified and your order is confirmed. Radhe Radhe.'
            : 'This order does not need a payment from you right now. Track it below for updates.'}
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to={`/track-order?order=${token}`} className="btn-outline">Track this Order</Link>
          <Link to="/shop" className="btn-primary">Continue Shopping</Link>
        </div>
      </>
    );
  }

  return shell(
    'Complete your payment',
    <ShieldCheck className="h-6 w-6" aria-hidden="true" />,
    <>
      {summary}
      <div className="mt-8">
        {isUpi ? (
          <UpiPaySection
            token={token}
            order={order}
            isOwner={role === 'owner'}
            onPaid={() => {
              setOrder({ ...order, payment_status: 'payment_verification' });
              load();
            }}
          />
        ) : order.payment_method === 'whatsapp' ? (
          <WhatsAppPaySection order={order} token={token} />
        ) : (
          <CodSection order={order} />
        )}
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-gold-400/20 pt-5">
        <p className="flex items-center gap-2 text-xs text-indigo-400">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          SHREEJI never asks for your UPI PIN on this site. Payment happens inside your own UPI app.
        </p>
        <button type="button" onClick={() => { setLoading(true); load(); }} className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh status
        </button>
      </div>
    </>
  );
}
