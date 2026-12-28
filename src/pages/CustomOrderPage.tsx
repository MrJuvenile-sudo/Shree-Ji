import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, MessageCircle, PackageSearch, Smartphone, XCircle } from 'lucide-react';
import { usePaymentSettings } from '@/lib/settings';
import {
  CUSTOM_STATUS_LABELS,
  createCustomArtworkUrl,
  decideCustomArtwork,
  fetchCustomOrderByToken,
  submitCustomPayment,
  type CustomOrder,
} from '@/lib/customOrders';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function upiIntentLink(vpa: string, payee: string, amount: number, note: string): string {
  const params = new URLSearchParams({ pa: vpa, pn: payee, am: String(amount), cu: 'INR', tn: note });
  return `upi://pay?${params.toString()}`;
}

export default function CustomOrderPage() {
  const [params] = useSearchParams();
  const token = params.get('order') ?? '';
  const [order, setOrder] = useState<CustomOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = token ? await fetchCustomOrderByToken(token) : null;
        if (!cancelled) { setOrder(next); setFailed(!next); }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  if (loading) {
    return <div className="container-site py-16"><div className="mx-auto h-40 max-w-2xl animate-pulse bg-cream-300" /></div>;
  }

  if (failed || !order) {
    return (
      <div className="container-site py-16">
        <div className="mx-auto max-w-xl border border-rust-200 bg-rust-50 p-8 text-center">
          <XCircle className="mx-auto h-8 w-8 text-rust-500" aria-hidden="true" />
          <h1 className="mt-4 font-heading text-2xl text-indigo-900">Custom order not found</h1>
          <p className="mt-2 text-sm text-indigo-600">Check your custom order link, or contact us for help.</p>
          <Link to="/" className="btn-primary mt-6">Return home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800">
        <div className="container-site py-12">
          <p className="eyebrow text-gold-300">Custom order</p>
          <h1 className="mt-2 font-heading text-3xl text-ivory-100 sm:text-4xl">{order.custom_number}</h1>
          <p className="mt-2 text-sm text-ivory-200/90">{CUSTOM_STATUS_LABELS[order.status]}</p>
        </div>
      </div>

      <div className="container-site py-10">
        <div className="mx-auto max-w-2xl space-y-6">
          {order.status === 'cancelled' && (
            <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600">
              This custom order is cancelled. Contact us if this looks wrong.
            </p>
          )}

          {order.status === 'quoted' && <PayPanel order={order} token={token} kind="advance" />}
          {order.status === 'awaiting_balance' && <PayPanel order={order} token={token} kind="balance" />}

          {order.status === 'artwork_approval' && <ArtworkDecision order={order} token={token} onSaved={setOrder} />}

          {(order.status === 'advance_verification' || order.status === 'balance_verification') && (
            <p className="border border-green-700/30 bg-green-50 px-4 py-3 text-sm text-green-700" role="status">
              Reference received. Our team will verify your payment shortly.
            </p>
          )}

          <MoneySummary order={order} />

          <section className="border border-gold-400/30 bg-ivory-100 p-5">
            <h2 className="font-heading text-xl text-indigo-800">Your piece</h2>
            <p className="mt-2 text-sm text-indigo-600">
              Size {order.size || '—'} · {order.placement.replace(/_/g, ' ')}
            </p>
            {order.artwork_description && (
              <p className="mt-2 border-l-2 border-gold-400 pl-4 text-sm leading-relaxed text-indigo-600">{order.artwork_description}</p>
            )}
          </section>

          <section className="border border-gold-400/30 bg-ivory-100 p-5">
            <h2 className="font-heading text-xl text-indigo-800">Updates</h2>
            {order.events.length === 0 ? (
              <p className="mt-2 text-sm text-indigo-500">No updates yet.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {order.events.map((ev, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
                    <span>
                      <span className="text-indigo-800">{ev.note}</span>
                      <span className="ml-2 text-xs text-indigo-400">
                        {new Date(ev.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="text-center text-xs text-indigo-500">
            Save this page link — it is your custom order's home. Questions? <Link to="/contact" className="underline hover:text-pink-600">Contact us</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

function MoneySummary({ order }: { order: CustomOrder }) {
  if (order.quoted_total === null || order.advance_amount === null) return null;
  const balance = order.quoted_total - order.advance_amount;
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-5">
      <h2 className="font-heading text-xl text-indigo-800">Payment summary</h2>
      <dl className="mt-3 space-y-1.5 text-sm">
        <div className="flex justify-between text-indigo-600"><dt>Quoted total</dt><dd>{inr(order.quoted_total)}</dd></div>
        <div className="flex justify-between text-indigo-600">
          <dt>50% advance</dt>
          <dd>{inr(order.advance_amount)} · {order.advance_paid ? 'paid' : 'due'}</dd>
        </div>
        <div className="flex justify-between text-indigo-600">
          <dt>Balance (before dispatch)</dt>
          <dd>{inr(balance)} · {order.balance_paid ? 'paid' : 'due'}</dd>
        </div>
      </dl>
    </section>
  );
}

function PayPanel({ order, token, kind }: { order: CustomOrder; token: string; kind: 'advance' | 'balance' }) {
  const settings = usePaymentSettings();
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOrder, setSavedOrder] = useState<CustomOrder | null>(null);

  const amount = kind === 'advance' ? order.advance_amount : order.quoted_total !== null && order.advance_amount !== null ? order.quoted_total - order.advance_amount : null;
  const vpa = settings?.upi_vpa ?? '';
  const payee = settings?.upi_payee_name || 'SHREEJI';
  const payLink = vpa && amount !== null ? upiIntentLink(vpa, payee, amount, `${order.custom_number} ${kind}`) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const next = await submitCustomPayment(token, kind, reference);
      setSavedOrder(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the reference.');
    } finally {
      setSubmitting(false);
    }
  };

  if (savedOrder) {
    return (
      <p className="border border-green-700/30 bg-green-50 px-4 py-3 text-sm text-green-700" role="status">
        Reference received. Our team will verify your {kind} payment shortly.
      </p>
    );
  }

  return (
    <div className="border border-gold-400/40 bg-cream-200/60 p-5">
      <h2 className="flex items-center gap-2 font-heading text-xl text-indigo-800">
        <Smartphone className="h-5 w-5 text-gold-600" aria-hidden="true" />
        {kind === 'advance' ? `Pay the 50% advance${amount !== null ? ` (${inr(amount)})` : ''}` : `Pay the balance${amount !== null ? ` (${inr(amount)})` : ''}`}
      </h2>
      <p className="mt-2 text-sm text-indigo-600">
        Pay {amount !== null ? <span className="font-medium">{inr(amount)}</span> : 'the amount'} to{' '}
        <span className="font-medium">{vpa || 'our UPI ID (being set up)'}</span> using any UPI app, then enter the 12-digit reference below.
      </p>
      {payLink && (
        <a href={payLink} className="btn-primary mt-3 inline-flex min-h-[44px] items-center gap-2">
          <Smartphone className="h-4 w-4" aria-hidden="true" /> Open a UPI app to pay
        </a>
      )}
      <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`custom-ref-${kind}`} className="sr-only">12-digit UPI reference</label>
        <input
          id={`custom-ref-${kind}`}
          inputMode="numeric"
          maxLength={12}
          value={reference}
          onChange={(e) => setReference(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
          placeholder="12-digit UPI reference"
          className="min-h-[48px] w-full border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 placeholder:text-indigo-400/60 focus:border-gold-400 focus:outline-none"
        />
        <button type="submit" disabled={submitting} className="btn-primary shrink-0">
          {submitting ? 'Sending…' : 'Submit reference'}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rust-500" role="alert">{error}</p>}
    </div>
  );
}

function ArtworkDecision({ order, token, onSaved }: { order: CustomOrder; token: string; onSaved: (order: CustomOrder) => void }) {
  const [artworkUrl, setArtworkUrl] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (order.artwork_path) {
      createCustomArtworkUrl(order.artwork_path).then((url) => {
        if (!cancelled) setArtworkUrl(url);
      });
    }
    return () => { cancelled = true; };
  }, [order.artwork_path]);

  const decide = async (accept: boolean) => {
    if (!accept && !window.confirm('Ask for artwork changes? The team will share a revised design.')) return;
    setBusy(true);
    setError(null);
    try {
      const next = await decideCustomArtwork(token, accept, note);
      if (next) onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-gold-400/40 bg-cream-200/60 p-5">
      <h2 className="flex items-center gap-2 font-heading text-xl text-indigo-800">
        <MessageCircle className="h-5 w-5 text-gold-600" aria-hidden="true" /> Review your artwork
      </h2>
      {artworkUrl ? (
        <img src={artworkUrl} alt="Custom artwork mockup" className="mt-3 max-h-80 w-auto border border-gold-400/30" />
      ) : (
        <p className="mt-2 text-sm text-indigo-500">The artwork image is being prepared — check back shortly.</p>
      )}
      <textarea
        rows={2}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="If you want changes, tell us what to adjust (optional)"
        className="mt-3 w-full border border-indigo-700/30 bg-ivory-100 px-3 py-2 text-sm text-indigo-800 placeholder:text-indigo-400/60 focus:border-gold-400 focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap gap-3">
        <button onClick={() => decide(true)} disabled={busy} className="btn-primary">
          <CheckCircle2 className="mr-2 inline h-4 w-4" aria-hidden="true" /> Approve — start production
        </button>
        <button onClick={() => decide(false)} disabled={busy} className="btn-outline">Request changes</button>
      </div>
      {error && <p className="mt-2 text-xs text-rust-500" role="alert">{error}</p>}
      {!order.artwork_path && <p className="mt-2 text-xs text-indigo-400"><PackageSearch className="mr-1 inline h-3 w-3" aria-hidden="true" /> You will get one revision round per request.</p>}
    </div>
  );
}
