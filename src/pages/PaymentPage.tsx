import { useCallback, useEffect, useState } from 'react';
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
  ChevronRight,
  ChevronDown,
  Lock,
  BadgeCheck,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useSeo } from '@/lib/seo';
import { lookupOrder, type Order } from '@/lib/orderLookup';
import { usePaymentSettings } from '@/lib/settings';
import { buildUpiAppLink, buildUpiIntentLink, type UpiAppId } from '@/lib/upi';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { UpiQrCard } from '@/components/UpiQr';
import {
  AmazonPayLogo,
  GPayLogo,
  PaytmLogo,
  PhonePeLogo,
  UpiAppsLogo,
} from '@/components/PaymentAppLogos';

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
      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[0.7rem] font-semibold text-slate-700 transition-colors hover:border-blue-600 hover:text-blue-700"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          <span className="text-emerald-700">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

type GatewayOption = 'none' | 'qr' | 'gpay' | 'phonepe' | 'paytm' | 'amazonpay' | 'other';

interface UpiAppOption {
  id: Exclude<GatewayOption, 'none' | 'qr'>;
  appId: UpiAppId;
  name: string;
  subtitle: string;
  tag?: string;
  Logo: () => JSX.Element;
}

const UPI_APP_OPTIONS: UpiAppOption[] = [
  {
    id: 'gpay',
    appId: 'gpay',
    name: 'Google Pay',
    subtitle: 'Instant redirect to GPay app',
    tag: 'Popular',
    Logo: () => <GPayLogo className="h-10 w-14 shrink-0" />,
  },
  {
    id: 'phonepe',
    appId: 'phonepe',
    name: 'PhonePe',
    subtitle: 'Instant redirect to PhonePe app',
    Logo: () => <PhonePeLogo className="h-10 w-14 shrink-0" />,
  },
  {
    id: 'paytm',
    appId: 'paytm',
    name: 'Paytm UPI',
    subtitle: 'Pay securely via Paytm app',
    Logo: () => <PaytmLogo className="h-10 w-14 shrink-0" />,
  },
  {
    id: 'amazonpay',
    appId: 'amazonpay',
    name: 'Amazon Pay',
    subtitle: 'Pay with Amazon Pay UPI',
    Logo: () => <AmazonPayLogo className="h-10 w-14 shrink-0" />,
  },
  {
    id: 'other',
    appId: 'generic',
    name: 'Other UPI Apps',
    subtitle: 'BHIM, CRED, WhatsApp Pay or any UPI app on your phone',
    Logo: () => <UpiAppsLogo className="h-10 w-14 shrink-0" />,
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

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function UpiPaySection({
  token,
  order,
  onPaid,
  isOwner,
}: {
  token: string;
  order: Order;
  onPaid: () => void;
  isOwner: boolean;
}) {
  const paymentSettings = usePaymentSettings();
  const [initialPayDraft] = useState(() => loadPaymentDraft(token));
  const [selectedOption, setSelectedOption] = useState<GatewayOption>(
    () => initialPayDraft.selectedOption ?? 'none'
  );
  const [redirectedApp, setRedirectedApp] = useState<UpiAppOption | null>(
    () => UPI_APP_OPTIONS.find((o) => o.id === initialPayDraft.selectedOption) ?? null
  );
  const [reference, setReference] = useState(() => initialPayDraft.reference ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 15 * 60));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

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
      setError('Enter the 12-digit UTR / reference number from your UPI app.');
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
          : 'That reference was not accepted. Check the 12 digits, or contact support if you are sure it is correct.'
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
  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);

  const handleSelectQr = () => {
    setSelectedOption((prev) => (prev === 'qr' ? 'none' : 'qr'));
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
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-slate-700">
        UPI payment is being configured for this store. Please check back shortly or contact support — Radhe Radhe.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.10)]">
      {/* Razorpay-Style Official Merchant Header */}
      <div className="bg-gradient-to-r from-[#0B1F4B] via-[#122B62] to-[#1A3B82] px-5 py-5 text-white sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm">
              <img
                src="/Shreeji_Divine_Craft_Logo.png"
                alt="SHREEJI"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="font-heading text-base font-bold tracking-tight text-white sm:text-lg">
                  {payee}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[0.62rem] font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
                  <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Verified Merchant
                </span>
              </div>
              <p className="mt-0.5 text-xs text-blue-100/80">
                Order #{order.order_number} · {itemCount} item{itemCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-blue-200/80">
              Total Payable
            </p>
            <p className="font-heading text-2xl font-extrabold tabular-nums text-white sm:text-[1.7rem]">
              {inr(order.total)}
            </p>
          </div>
        </div>

        {/* Collapsible Order Summary + Session Timer Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-xs">
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            aria-expanded={summaryOpen}
            className="inline-flex items-center gap-1 font-medium text-blue-100 transition-colors hover:text-white"
          >
            <span>{summaryOpen ? 'Hide order details' : 'View order details'}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${summaryOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 font-medium tabular-nums text-blue-100">
            <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
            Session valid for {formatCountdown(secondsLeft)}
          </span>
        </div>

        {summaryOpen && (
          <div className="mt-3 rounded-xl bg-white/10 p-3.5 text-xs text-blue-50 backdrop-blur-sm">
            <ul className="space-y-1.5">
              {order.items.map((item, idx) => (
                <li key={idx} className="flex items-center justify-between gap-3">
                  <span className="truncate">
                    {item.name} ({item.size}) × {item.quantity}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {inr(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 border-t border-white/15 pt-2 text-[0.7rem] text-blue-100/90">
              Delivering to: {order.full_name}, {order.city}, {order.state} — {order.pincode}
            </p>
          </div>
        )}
      </div>

      {/* Security Sub-Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-[0.72rem] text-slate-600 sm:px-7">
        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          NPCI UPI Verified · Direct Bank-to-Bank Transfer
        </span>
        <span className="font-medium text-slate-500">Zero Convenience Fee</span>
      </div>

      {/* Main Gateway Payment Methods */}
      <div className="p-5 sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Preferred Payment Options
          </h2>
          <span className="text-[0.7rem] font-semibold text-blue-700">UPI Instant Pay</span>
        </div>

        {/* Option 1: Dynamic QR Code */}
        <div className="mt-3 space-y-2.5" role="list" aria-label="UPI payment options">
          <div
            className={`overflow-hidden rounded-xl border transition-all ${
              selectedOption === 'qr'
                ? 'border-blue-600 bg-blue-50/30 ring-1 ring-blue-600/30'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <button
              type="button"
              onClick={handleSelectQr}
              aria-expanded={selectedOption === 'qr'}
              className="flex w-full items-center gap-3.5 p-4 text-left"
            >
              <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">UPI QR Code</span>
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-blue-700">
                    Scan &amp; Pay
                  </span>
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  Generate QR for {inr(order.total)} — scan with GPay, PhonePe, Paytm or BHIM
                </span>
              </span>
              <ChevronRight
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  selectedOption === 'qr' ? 'rotate-90 text-blue-600' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {selectedOption === 'qr' && (
              <div className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                <div className="grid gap-5 sm:grid-cols-2 sm:items-center">
                  <UpiQrCard vpa={vpa} payee={payee} amount={order.total} note={order.order_number} />
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
                      Or Pay via UPI ID
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[0.65rem] text-slate-400">UPI ID (VPA)</p>
                        <p className="truncate font-mono text-xs font-semibold text-slate-900">{vpa}</p>
                      </div>
                      <CopyButton value={vpa} label="UPI ID" />
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[0.65rem] text-slate-400">Exact Amount</p>
                        <p className="text-sm font-bold tabular-nums text-slate-900">{inr(order.total)}</p>
                      </div>
                      <CopyButton value={String(order.total)} label="amount" />
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <GPayLogo className="h-6 w-10 px-1" />
                      <PhonePeLogo className="h-6 w-8 px-0.5" />
                      <PaytmLogo className="h-6 w-10 px-1" />
                      <UpiAppsLogo className="h-6 w-10 px-1" />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Options 2..6: Instant UPI Apps */}
          <p className="pt-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Pay Directly Using UPI App
          </p>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {UPI_APP_OPTIONS.map((option) => {
              const isSelected = selectedOption === option.id;
              const AppLogo = option.Logo;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleLaunchApp(option)}
                  className={`group flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600/30'
                      : 'border-slate-200 bg-white hover:border-blue-500/60 hover:bg-slate-50/60 hover:shadow-sm'
                  } ${option.id === 'other' ? 'sm:col-span-2' : ''}`}
                >
                  <AppLogo />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-slate-900">{option.name}</span>
                      {option.tag && (
                        <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-emerald-700">
                          {option.tag}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.7rem] text-slate-500">
                      {option.subtitle}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-bold tabular-nums text-slate-800 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                    {inr(order.total)}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Redirect Status Banner */}
        {redirectedApp && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm" role="status">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 animate-ping rounded-full bg-blue-600" aria-hidden="true" />
              <p className="font-semibold text-slate-900">
                Opening {redirectedApp.name} for {inr(order.total)}…
              </p>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              Complete the payment in your app, then enter your 12-digit UTR below. On desktop or if the app didn&apos;t open,{' '}
              <button
                type="button"
                onClick={() => {
                  setSelectedOption('qr');
                  setRedirectedApp(null);
                }}
                className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
              >
                use the QR code instead
              </button>
              {genericPayLink && (
                <>
                  {' '}
                  or{' '}
                  <a
                    href={genericPayLink}
                    className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
                  >
                    open UPI chooser
                  </a>
                </>
              )}
              .
            </p>
          </div>
        )}

        {/* Step 2: UTR Verification Box */}
        <form onSubmit={submit} className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="pay-ref" className="text-sm font-bold text-slate-900">
              Confirm Payment (12-Digit UTR / Reference No.)
            </label>
            <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">
              Step 2 of 2
            </span>
          </div>
          <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
            <input
              id="pay-ref"
              inputMode="numeric"
              maxLength={12}
              value={reference}
              onChange={(e) => setReference(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
              placeholder="Enter 12-digit UTR (e.g. 402112345678)"
              className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-sm tracking-wider text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1A3B82] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#122B62] disabled:opacity-60"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Verifying…' : 'Verify & Confirm'}
            </button>
          </div>
          {error && (
            <p className="mt-2 text-xs font-medium text-rose-600" role="alert">
              {error}
            </p>
          )}
          <p className="mt-2.5 text-xs text-slate-500">
            Find your 12-digit UTR / UPI Transaction ID in GPay, PhonePe, Paytm, or BHIM payment history right after paying.
          </p>

          {isOwner && (
            <div className="mt-4 border-t border-slate-200 pt-3">
              <p className="text-xs text-slate-500">
                Owner test tool — marks this order paid without a real UPI transfer.
              </p>
              <button
                type="button"
                onClick={simulatePaid}
                disabled={simulating}
                className="btn-outline mt-2 min-h-[38px] rounded-lg text-xs disabled:opacity-60"
              >
                {simulating ? 'Marking paid…' : 'Simulate payment (mark as paid)'}
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Razorpay-Style Gateway Trust Footer */}
      <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[0.7rem] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            Secured by SHREEJI Pay · NPCI UPI
          </span>
          <div className="flex items-center gap-2 font-semibold text-slate-400">
            <span>256-Bit SSL</span>
            <span>·</span>
            <span>PCI-DSS Ready</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function WhatsAppPaySection({ order, token }: { order: Order; token: string }) {
  const paymentSettings = usePaymentSettings();
  const number = paymentSettings?.whatsapp_number ?? '';
  const waUrl = number ? buildWhatsAppChatUrl(number, buildOrderWhatsAppMessage(order, token)) : '';
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-slate-900">
        <MessageCircle className="h-5 w-5 text-emerald-600" aria-hidden="true" /> Complete payment on WhatsApp
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Your order {order.order_number} for <span className="font-semibold text-slate-900">{inr(order.total)}</span> is saved. Tap below to open WhatsApp with your complete order summary prefilled.
      </p>
      {waUrl && (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-700"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Send Order
        </a>
      )}
    </div>
  );
}

function CodSection({ order }: { order: Order }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-slate-900">
        <Banknote className="h-5 w-5 text-amber-600" aria-hidden="true" /> Cash on Delivery
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Nothing to pay now. Please keep <span className="font-semibold text-slate-900">{inr(order.total)}</span> ready when your order arrives.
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

  useSeo({ title: 'Secure Payment — SHREEJI Pay', description: 'Complete the payment for your SHREEJI order.' });

  const load = useCallback(async () => {
    const o = token ? await lookupOrder(token) : null;
    if (o) {
      setOrder(o);
      setFailed(false);
    } else {
      setOrder(null);
      setFailed(true);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    if (!token) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void load();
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
  }, [token, load]);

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

  const shell = (children: React.ReactNode) => (
    <div className="min-h-[calc(100vh-56px)] bg-[#F1F5F9] py-6 animate-fade-in sm:py-10">
      <div className="container-site max-w-2xl">{children}</div>
    </div>
  );

  if (loading) {
    return shell(
      <div className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="h-24 rounded-xl bg-slate-200" />
        <div className="mt-4 h-12 rounded-lg bg-slate-100" />
        <div className="mt-3 h-40 rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (failed || !order) {
    return shell(
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <XCircle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900">Order not found</h1>
        <p className="mt-2 text-sm text-slate-500">
          We could not find this payment session. Check your link, or track a past order.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/shop" className="btn-primary rounded-lg">Continue Shopping</Link>
          <Link to="/track-order" className="btn-outline rounded-lg">Track an Order</Link>
        </div>
      </div>
    );
  }

  const isUpi = order.payment_method === 'upi';
  const hasSubmittedUpiRef = isUpi && (Boolean(order.payment_reference) || order.status === 'payment_verification');
  const awaitingPayment = order.payment_status === 'pending' && !hasSubmittedUpiRef && order.status !== 'cancelled';

  if (!awaitingPayment) {
    const isCancelled = order.status === 'cancelled';
    const isVerifiedPaid = order.payment_status === 'paid';
    return shell(
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-[#0B2545] px-5 py-4 text-white sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-widest2 text-emerald-300">
                SHREEJI Pay · Secured Receipt
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold">{order.order_number}</p>
            </div>
            <p className="font-heading text-xl font-bold tabular-nums">{inr(order.total)}</p>
          </div>
        </div>

        <div className="p-6 text-center sm:p-8">
          <span
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
              isCancelled
                ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                : 'bg-emerald-50 text-emerald-600 ring-4 ring-emerald-100'
            }`}
          >
            {isCancelled ? (
              <XCircle className="h-7 w-7" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            )}
          </span>

          <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
            {isCancelled
              ? 'Order Cancelled'
              : isVerifiedPaid
                ? 'Payment Success! Order Confirmed'
                : 'Payment Success — Reference Submitted'}
          </h1>

          {order.payment_reference && (
            <p className="mt-2 inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-800">
              UPI UTR: {order.payment_reference}
            </p>
          )}

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
            {isCancelled
              ? 'This order has been cancelled. Contact SHREEJI support if you need assistance.'
              : isVerifiedPaid
                ? `Your UPI payment of ${inr(order.total)} is verified and your order is confirmed! We are preparing your order with care. Radhe Radhe.`
                : `Your UPI payment reference for ${inr(order.total)} has been submitted. Our team verifies the UTR within minutes — this page updates automatically once confirmed!`}
          </p>

          {!isCancelled && (
            <div className="mx-auto mt-6 max-w-md rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600">
              <p className="font-bold uppercase tracking-wider text-slate-800">What happens next</p>
              <ol className="mt-2.5 space-y-2">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[0.6rem] font-bold text-white">✓</span>
                  <span><strong>Step 1:</strong> Payment {isVerifiedPaid ? 'verified by SHREEJI' : 'UTR received & sent to SHREEJI Admin'}.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[0.6rem] font-bold ${isVerifiedPaid ? 'bg-emerald-600 text-white' : 'bg-amber-200 text-amber-900'}`}>
                    {isVerifiedPaid ? '✓' : '2'}
                  </span>
                  <span><strong>Step 2:</strong> Order Confirmed → Printed → Packed carefully at our workshop.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-300 text-[0.6rem] font-bold text-slate-800">3</span>
                  <span><strong>Step 3:</strong> Shipped with live Courier &amp; AWB tracking synced to your Order Page &amp; Invoice.</span>
                </li>
              </ol>
            </div>
          )}

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to={`/order-confirmation?order=${token}`} className="btn-primary inline-flex items-center gap-2 rounded-lg">
              View Order &amp; Live Tracking
            </Link>
            <Link to={`/invoice/${token}`} className="btn-outline inline-flex items-center gap-2 rounded-lg">
              View Invoice
            </Link>
            <Link to="/shop" className="btn-outline rounded-lg">
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return shell(
    <>
      {isUpi ? (
        <UpiPaySection
          token={token}
          order={order}
          isOwner={role === 'owner'}
          onPaid={() => {
            setOrder({ ...order, status: 'payment_verification' });
            void load();
          }}
        />
      ) : order.payment_method === 'whatsapp' ? (
        <WhatsAppPaySection order={order} token={token} />
      ) : (
        <CodSection order={order} />
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          SHREEJI never asks for your UPI PIN on this site. Authorize only in your UPI app.
        </p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh status
        </button>
      </div>
    </>
  );
}
