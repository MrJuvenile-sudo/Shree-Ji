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
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useSeo } from '@/lib/seo';
import {
  lookupOrderResult,
  normalizeOrderStatus,
  normalizePaymentStatus,
  type Order,
} from '@/lib/orderLookup';
import {
  isUploadedQrValid,
  isValidUpiVpa,
  useBusinessSettings,
} from '@/lib/settings';
import { buildUpiAppLink, buildUpiUri, type UpiAppId } from '@/lib/upi';
import {
  buildOrderWhatsAppMessage,
  buildUpiReferenceSharedMessage,
  buildWhatsAppChatUrl,
  triggerOwnerNotificationDispatch,
} from '@/lib/whatsapp';
import { createMediaUrl } from '@/lib/content';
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
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable — text stays visible on screen
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[0.7rem] font-semibold text-slate-700 transition-colors hover:border-[#64152F] hover:text-[#64152F]"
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
    subtitle: 'Open GPay UPI intent',
    tag: 'Popular',
    Logo: () => <GPayLogo className="h-10 w-14 shrink-0" />,
  },
  {
    id: 'phonepe',
    appId: 'phonepe',
    name: 'PhonePe',
    subtitle: 'Open PhonePe UPI intent',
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
    subtitle: 'BHIM, CRED, or any UPI app on your phone',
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

function remainingSeconds(order: Order): number {
  if (!order.expires_at) return 30 * 60;
  return Math.max(0, Math.floor((new Date(order.expires_at).getTime() - Date.now()) / 1000));
}

function UpiPaySection({
  token,
  order,
  onSubmitted,
  onExpired,
}: {
  token: string;
  order: Order;
  onSubmitted: () => void;
  onExpired: () => void;
}) {
  const { settings } = useBusinessSettings();
  const [initialPayDraft] = useState(() => loadPaymentDraft(token));
  const [selectedOption, setSelectedOption] = useState<GatewayOption>(
    () => initialPayDraft.selectedOption ?? 'none'
  );
  const [redirectedApp, setRedirectedApp] = useState<UpiAppOption | null>(
    () => UPI_APP_OPTIONS.find((o) => o.id === initialPayDraft.selectedOption) ?? null
  );
  const [reference, setReference] = useState(() => initialPayDraft.reference ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => remainingSeconds(order));

  useEffect(() => {
    setSecondsLeft(remainingSeconds(order));
  }, [order.expires_at]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = remainingSeconds(order);
      setSecondsLeft(next);
      if (order.expires_at && next <= 0) {
        onExpired();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order, onExpired]);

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
    if (submitting) return;
    setError(null);
    const cleanedRef = reference.trim();
    if (!/^[0-9]{12}$/.test(cleanedRef)) {
      setError('Enter the exact 12-digit UTR / reference number from your UPI app.');
      return;
    }
    setSubmitting(true);
    const { error: rpcError } = await supabase.rpc('submit_upi_reference', {
      p_guest_token: token,
      p_reference: cleanedRef,
    });
    setSubmitting(false);
    if (rpcError) {
      const msg = rpcError.message || '';
      if (msg.toLowerCase().includes('too many')) {
        setError('Too many attempts. Please wait a few minutes and try again.');
      } else if (msg.toLowerCase().includes('already been used')) {
        setError('This 12-digit UTR reference has already been used for another order.');
      } else if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('closed')) {
        setError('This payment session has expired or closed.');
        onExpired();
      } else {
        setError(msg || 'Could not submit that reference. Please check the 12 digits.');
      }
    } else {
      try {
        sessionStorage.removeItem(paymentDraftKey(token));
      } catch {
        // ignore
      }
      triggerOwnerNotificationDispatch();
      onSubmitted();
    }
  };

  const vpa = settings.upi_vpa.trim();
  const payee = settings.upi_payee_name.trim() || settings.business_name || 'SHREEJI';
  const verifiedMerchant = settings.upi_verified_merchant && isValidUpiVpa(vpa);
  const uploadedQrActive = isUploadedQrValid(settings);
  const genericPayLink = verifiedMerchant
    ? buildUpiUri(vpa, payee, order.total, order.order_number, `Order ${order.order_number}`)
    : null;
  const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const payStatus = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const isRejected = payStatus === 'rejected';

  const handleSelectQr = () => {
    setSelectedOption((prev) => (prev === 'qr' ? 'none' : 'qr'));
    setRedirectedApp(null);
  };

  const handleLaunchApp = (option: UpiAppOption) => {
    if (!verifiedMerchant || !vpa) return;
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

  if (!settings.upi_enabled || !isValidUpiVpa(vpa)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-slate-700">
        UPI payments are currently unavailable. Please contact support or return to My Orders.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#C6A15B]/35 bg-white shadow-[0_20px_60px_rgba(49,10,24,0.10)]">
      {/* Branded SHREEJI Payment Header */}
      <div className="bg-gradient-to-r from-[#64152F] via-[#531126] to-[#3B0A1B] px-5 py-5 text-white sm:px-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl bg-[#FFF9F1] p-1.5 shadow-sm">
              <img
                src="/Shreeji_Divine_Craft_Logo-sm.webp"
                alt="SHREEJI"
                width={420}
                height={260}
                decoding="async"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="font-heading text-base font-bold tracking-tight text-white sm:text-lg">
                  {payee}
                </h1>
                {verifiedMerchant && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[0.62rem] font-semibold text-emerald-200 ring-1 ring-emerald-300/30">
                    <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Verified Merchant
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-ivory-200/80">
                Order #{order.order_number} · {itemCount} item{itemCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-[#C6A15B]">
              Amount Payable
            </p>
            <p className="font-heading text-2xl font-extrabold tabular-nums text-white sm:text-[1.7rem]">
              {inr(order.total)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-xs">
          <button
            type="button"
            onClick={() => setSummaryOpen((v) => !v)}
            aria-expanded={summaryOpen}
            className="inline-flex items-center gap-1 font-medium text-[#FFF9F1]/90 transition-colors hover:text-white"
          >
            <span>{summaryOpen ? 'Hide order details' : 'View order details'}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${summaryOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
          {order.expires_at && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 font-medium tabular-nums text-[#FFF9F1]">
              <Clock className="h-3 w-3 text-[#C6A15B]" aria-hidden="true" />
              Pay within {formatCountdown(secondsLeft)}
            </span>
          )}
        </div>

        {summaryOpen && (
          <div className="mt-3 rounded-xl bg-white/10 p-3.5 text-xs text-[#FFF9F1]">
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
            <p className="mt-2.5 border-t border-white/15 pt-2 text-[0.7rem] text-[#FFF9F1]/80">
              Delivering to: {order.full_name}, {order.city}, {order.state} — {order.pincode}
            </p>
          </div>
        )}
      </div>

      {/* Security / Verification Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#FFF9F1] px-5 py-2.5 text-[0.72rem] text-slate-700 sm:px-7">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#64152F]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          Direct UPI Transfer · Verified Manually by SHREEJI Team
        </span>
        <span className="font-medium text-slate-500">Zero Convenience Fee</span>
      </div>

      <div className="p-5 sm:p-7">
        {isRejected && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm" role="alert">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
            <div>
              <p className="font-bold text-rose-900">Previous UPI Reference Rejected — Retry Allowed</p>
              <p className="mt-1 text-xs text-rose-800">
                {order.payment_rejection_reason || 'Bank credit was not matched for your previous reference.'}
              </p>
              <p className="mt-1 text-xs font-medium text-rose-700">
                Pay again or check your bank app and submit the exact 12-digit UTR below.
              </p>
            </div>
          </div>
        )}

        {/* Always-accessible Copy UPI ID & Payee strip */}
        <div className="mb-5 grid gap-3 rounded-xl border border-[#C6A15B]/35 bg-[#FFF9F1] p-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="min-w-0">
              <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">UPI ID</p>
              <p className="truncate font-mono text-xs font-bold text-slate-900">{vpa}</p>
            </div>
            <CopyButton value={vpa} label="UPI ID" />
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="min-w-0">
              <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-slate-400">Exact Amount</p>
              <p className="text-sm font-bold tabular-nums text-slate-900">{inr(order.total)}</p>
            </div>
            <CopyButton value={String(order.total)} label="amount" />
          </div>
        </div>

        {/* Option 1: Tap-to-generate QR Code */}
        <div
          className={`overflow-hidden rounded-xl border transition-all ${
            selectedOption === 'qr'
              ? 'border-[#64152F] bg-[#FFF9F1]/60 ring-1 ring-[#64152F]/25'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <button
            type="button"
            onClick={handleSelectQr}
            aria-expanded={selectedOption === 'qr'}
            className="flex w-full items-center gap-3.5 p-4 text-left"
          >
            <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-lg border border-[#C6A15B]/45 bg-[#FFF9F1] text-[#64152F]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">
                  {selectedOption === 'qr' ? 'Hide UPI QR Code' : 'Generate UPI QR Code'}
                </span>
                <span className="rounded-full bg-[#64152F]/10 px-2 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-[#64152F]">
                  Scan &amp; Pay
                </span>
              </span>
              <span className="mt-0.5 block text-xs text-slate-500">
                Tap to create QR for {inr(order.total)} payable to {payee}
              </span>
            </span>
            <ChevronRight
              className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                selectedOption === 'qr' ? 'rotate-90 text-[#64152F]' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {selectedOption === 'qr' && (
            <div className="border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5">
              <div className="grid gap-5 sm:grid-cols-2 sm:items-center">
                {uploadedQrActive ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                    <img
                      src={createMediaUrl(settings.upi_qr_path)}
                      alt={`UPI QR for ${vpa}`}
                      className="mx-auto max-h-56 w-auto rounded object-contain"
                    />
                    <p className="mt-2 text-xs text-slate-500">Scan &amp; pay exact {inr(order.total)}</p>
                  </div>
                ) : (
                  <UpiQrCard vpa={vpa} payee={payee} amount={order.total} note={order.order_number} />
                )}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                  <p className="font-bold uppercase tracking-wider text-slate-800">How QR Payment Works</p>
                  <ol className="space-y-1.5">
                    <li><strong>1.</strong> Scan with any UPI app (GPay, PhonePe, Paytm, BHIM).</li>
                    <li><strong>2.</strong> Confirm payee is <strong>{payee}</strong> ({vpa}) and amount is <strong>{inr(order.total)}</strong>.</li>
                    <li><strong>3.</strong> Enter the 12-digit UTR below so our team can verify your bank credit.</li>
                  </ol>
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

        {/* Verified Merchant UPI App Shortcuts ONLY (#5) */}
        {verifiedMerchant ? (
          <div className="mt-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              Open Verified UPI App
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
                        ? 'border-[#64152F] bg-[#FFF9F1] ring-1 ring-[#64152F]/30'
                        : 'border-slate-200 bg-white hover:border-[#64152F]/60 hover:bg-slate-50/60 hover:shadow-sm'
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
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs font-bold tabular-nums text-slate-800 transition-colors group-hover:bg-[#64152F] group-hover:text-white">
                      {inr(order.total)}
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            Pay by tapping <strong>Generate UPI QR Code</strong> above or copying the UPI ID <strong>{vpa}</strong> directly into your UPI app. (App-intent buttons appear only for verified merchant UPI IDs.)
          </p>
        )}

        {redirectedApp && genericPayLink && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm" role="status">
            <p className="font-semibold text-slate-900">Opening {redirectedApp.name} for {inr(order.total)}…</p>
            <p className="mt-1 text-xs text-slate-600">
              After paying, enter your 12-digit UTR below. On desktop,{' '}
              <button
                type="button"
                onClick={() => {
                  setSelectedOption('qr');
                  setRedirectedApp(null);
                }}
                className="font-semibold text-[#64152F] underline"
              >
                scan the QR code instead
              </button>
              .
            </p>
          </div>
        )}

        {/* Step 2: 12-digit UTR Submission */}
        <form onSubmit={(e) => void submit(e)} className="mt-6 rounded-xl border border-[#C6A15B]/35 bg-[#FFF9F1] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="pay-ref" className="text-sm font-bold text-[#310A18]">
              Submit 12-Digit UPI Reference (UTR)
            </label>
            <span className="text-[0.65rem] font-semibold uppercase tracking-wider text-[#64152F]">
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
              className="min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3.5 font-mono text-sm tracking-wider text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#64152F] focus:outline-none focus:ring-2 focus:ring-[#64152F]/15"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#64152F] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#4C0F23] disabled:opacity-60"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Submitting…' : 'Submit Reference'}
            </button>
          </div>
          {error && (
            <p className="mt-2 text-xs font-medium text-rose-600" role="alert">
              {error}
            </p>
          )}
          <p className="mt-2.5 text-xs text-slate-600">
            After submission, your order status becomes <strong>Pending Verification</strong> until our team confirms credit in the SHREEJI bank account.
          </p>
        </form>
      </div>
    </div>
  );
}

function WhatsAppPaySection({ order, token }: { order: Order; token: string }) {
  const { settings } = useBusinessSettings();
  const waUrl = settings.whatsapp_number
    ? buildWhatsAppChatUrl(settings.whatsapp_number, buildOrderWhatsAppMessage(order, token, settings))
    : '';
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-slate-900">
        <MessageCircle className="h-5 w-5 text-emerald-600" aria-hidden="true" /> Confirm Order on WhatsApp
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        Order <span className="font-mono font-semibold text-slate-900">{order.order_number}</span> ({inr(order.total)}) is saved. Open WhatsApp below and press <strong>Send</strong> so our team can confirm availability and reserve stock.
      </p>
      {waUrl && (
        <a
          href={waUrl}
          className="mt-4 inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-700"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Open WhatsApp &amp; Press Send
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
        Please keep <span className="font-semibold text-slate-900">{inr(order.total)}</span> ready at delivery. Payment is collected when your order arrives.
      </p>
    </div>
  );
}

export function PaymentPage() {
  const { token = '' } = useParams();
  const { settings } = useBusinessSettings();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useSeo({
    title: 'UPI Payment — SHREEJI',
    description: 'Complete payment for your SHREEJI order.',
    noindex: true,
  });

  const load = useCallback(async () => {
    const outcome = await lookupOrderResult(token);
    if (outcome.status === 'found') {
      setOrder(outcome.order);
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

  const shell = (children: React.ReactNode) => (
    <div className="min-h-[calc(100vh-56px)] bg-[#FFF9F1] py-6 animate-fade-in sm:py-10">
      <div className="container-site max-w-2xl">{children}</div>
    </div>
  );

  if (loading) {
    return shell(
      <div className="animate-pulse overflow-hidden rounded-2xl border border-[#C6A15B]/30 bg-white p-6 shadow-sm">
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
          We could not verify this payment link. Track your order with your order number and phone.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link to="/track-order" className="btn-primary rounded-lg">Track Order</Link>
          <Link to="/shop" className="btn-outline rounded-lg">Browse Shop</Link>
        </div>
      </div>
    );
  }

  const normStatus = normalizeOrderStatus(order.status);
  const normPay = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const isExpiredTime =
    Boolean(order.expires_at) && new Date(order.expires_at as string).getTime() <= Date.now();
  const isExpired =
    normPay !== 'paid' &&
    normPay !== 'refund_due' &&
    normPay !== 'refunded' &&
    normPay !== 'pending_verification' &&
    (isExpiredTime ||
      (normStatus === 'cancelled' && order.events.some((e) => e.note.toLowerCase().includes('expired'))));
  const isCancelled = normStatus === 'cancelled' || normStatus === 'returned';
  const isPaid = normPay === 'paid' || normPay === 'refund_due' || normPay === 'refunded';
  const isPendingVerification = normPay === 'pending_verification';
  const isUpi = order.payment_method === 'upi';
  const canPayUpi = isUpi && !isCancelled && !isExpired && !isPaid && !isPendingVerification && (normPay === 'unpaid' || normPay === 'rejected');

  if (!canPayUpi && (isUpi || isPaid || isCancelled || isExpired || isPendingVerification)) {
    const headline = isExpired
      ? 'Payment Window Expired'
      : isCancelled
        ? 'Order Cancelled'
        : isPaid
          ? 'Payment Verified — Order Confirmed'
          : 'UPI Reference Submitted — Pending Verification';

    const bodyText = isExpired
      ? 'The payment time limit for this order elapsed and reserved stock was released. Please place a fresh order if you still need these pieces.'
      : isCancelled
        ? 'This order is cancelled. Contact SHREEJI support if you need help.'
        : isPaid
          ? `Thank you! Your payment of ${inr(order.total)} is verified and your order is confirmed.`
          : `We received UTR ${order.payment_reference ?? ''} for ${inr(order.total)}. Your order stays in Pending Verification until our team confirms credit in the bank account.`;

    const shareWaUrl =
      isPendingVerification && order.payment_reference && settings.whatsapp_number
        ? buildWhatsAppChatUrl(
            settings.whatsapp_number,
            buildUpiReferenceSharedMessage(
              order.order_number,
              order.payment_reference,
              order.total,
              token,
              settings
            )
          )
        : '';

    return shell(
      <div className="overflow-hidden rounded-2xl border border-[#C6A15B]/35 bg-white shadow-sm">
        <div className="bg-[#64152F] px-5 py-4 text-white sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[0.65rem] font-semibold uppercase tracking-widest2 text-[#C6A15B]">
                SHREEJI Payment Status
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold">{order.order_number}</p>
            </div>
            <p className="font-heading text-xl font-bold tabular-nums">{inr(order.total)}</p>
          </div>
        </div>

        <div className="p-6 text-center sm:p-8">
          <span
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
              isCancelled || isExpired
                ? 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                : isPaid
                  ? 'bg-emerald-50 text-emerald-600 ring-4 ring-emerald-100'
                  : 'bg-amber-50 text-amber-700 ring-4 ring-amber-100'
            }`}
          >
            {isCancelled || isExpired ? (
              <XCircle className="h-7 w-7" aria-hidden="true" />
            ) : isPaid ? (
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            ) : (
              <Clock className="h-7 w-7" aria-hidden="true" />
            )}
          </span>

          <h1 className="mt-4 font-heading text-2xl font-bold text-slate-900 sm:text-3xl">{headline}</h1>
          {order.payment_reference && (
            <p className="mt-2 inline-block rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-mono text-xs font-semibold text-emerald-800">
              UPI UTR: {order.payment_reference}
            </p>
          )}
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">{bodyText}</p>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {shareWaUrl && (
              <a
                href={shareWaUrl}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Notify Team on WhatsApp
              </a>
            )}
            <Link to={`/order-confirmation?order=${token}`} className="btn-primary inline-flex items-center gap-2 rounded-lg">
              View Order &amp; Tracking
            </Link>
            <Link to={`/invoice/${token}`} className="btn-outline inline-flex items-center gap-2 rounded-lg">
              Invoice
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
          onSubmitted={() => void load()}
          onExpired={() => void load()}
        />
      ) : order.payment_method === 'whatsapp' ? (
        <WhatsAppPaySection order={order} token={token} />
      ) : (
        <CodSection order={order} />
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          SHREEJI never asks for your UPI PIN. Authorize only inside your UPI app.
        </p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh status
        </button>
      </div>
    </>
  );
}
