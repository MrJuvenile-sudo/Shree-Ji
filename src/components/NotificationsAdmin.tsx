import { useEffect, useState } from 'react';
import { Bell, Loader2, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/adminShared';

interface NotificationSettings {
  customer_sms_enabled: boolean;
  customer_whatsapp_enabled: boolean;
  owner_whatsapp_enabled: boolean;
  owner_whatsapp_number: string;
  sender_name: string;
  dispatch_url: string;
}

const DEFAULTS: NotificationSettings = {
  customer_sms_enabled: true,
  customer_whatsapp_enabled: false,
  owner_whatsapp_enabled: true,
  owner_whatsapp_number: '',
  sender_name: 'SHREEJI',
  dispatch_url: '',
};

function parseRow(value: unknown): NotificationSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULTS };
  const record = value as Record<string, unknown>;
  return {
    customer_sms_enabled: record.customer_sms_enabled === true,
    customer_whatsapp_enabled: record.customer_whatsapp_enabled === true,
    owner_whatsapp_enabled: record.owner_whatsapp_enabled !== false,
    owner_whatsapp_number: typeof record.owner_whatsapp_number === 'string' ? record.owner_whatsapp_number : '',
    sender_name: typeof record.sender_name === 'string' ? record.sender_name : 'SHREEJI',
    dispatch_url: typeof record.dispatch_url === 'string' ? record.dispatch_url : '',
  };
}

export function NotificationsAdmin() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'notifications')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setLoadError(true);
        else setSettings(parseRow(data?.value));
      });
  }, []);

  const set = <K extends keyof NotificationSettings>(key: K, value: NotificationSettings[K]) => {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    const { error } = await supabase.rpc('admin_update_notification_settings', {
      p_settings: {
        customer_sms_enabled: settings.customer_sms_enabled,
        customer_whatsapp_enabled: settings.customer_whatsapp_enabled,
        owner_whatsapp_enabled: settings.owner_whatsapp_enabled,
        owner_whatsapp_number: settings.owner_whatsapp_number,
        sender_name: settings.sender_name,
        dispatch_url: settings.dispatch_url,
      },
    });
    setBusy(false);
    if (error) {
      setActionError(friendlyError(error));
      return;
    }
    setMessage('Notification settings saved.');
  };

  if (loadError) {
    return <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">Could not load notification settings. Press Refresh to try again.</p>;
  }
  if (!settings) {
    return <div className="flex items-center gap-2 text-sm text-indigo-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading…</div>;
  }

  const toggles: { key: keyof NotificationSettings; label: string; hint: string }[] = [
    { key: 'customer_sms_enabled', label: 'SMS to customers', hint: 'Text message for order confirmation and every shipping update.' },
    { key: 'customer_whatsapp_enabled', label: 'WhatsApp to customers', hint: 'WhatsApp message for the same updates (needs provider setup).' },
    { key: 'owner_whatsapp_enabled', label: 'WhatsApp copy to you (owner)', hint: 'A [Owner copy] of every order event, sent to the number below.' },
  ];

  return (
    <section className="max-w-3xl space-y-5">
      <p className="text-sm text-indigo-600">
        Every order event — placed, payment verified, packed, shipped, delivered and more — queues a
        notification automatically. Messages are sent by the dispatch job that runs every 5 minutes.
      </p>
      {actionError && <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">{actionError}</p>}
      {message && <p className="border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700" role="status">{message}</p>}
      <form onSubmit={save} className="border border-gold-400/30 bg-ivory-100 p-5">
        <h2 className="font-heading text-2xl text-indigo-900">What gets sent</h2>
        <div className="mt-4 space-y-3">
          {toggles.map(({ key, label, hint }) => (
            <label key={key} className="flex items-start gap-3 border border-gold-400/20 bg-cream-200 px-4 py-3">
              <input type="checkbox" checked={settings[key] as boolean} onChange={(e) => set(key, e.target.checked as never)} className="mt-0.5 accent-indigo-700" />
              <span>
                <span className="block text-sm font-medium text-indigo-900">{label}</span>
                <span className="mt-0.5 block text-xs text-indigo-500">{hint}</span>
              </span>
            </label>
          ))}
        </div>

        <h2 className="mt-6 font-heading text-2xl text-indigo-900">Where it is sent from</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-indigo-600">
            Your WhatsApp number (with country code)
            <input
              value={settings.owner_whatsapp_number}
              onChange={(e) => set('owner_whatsapp_number', e.target.value)}
              maxLength={20}
              placeholder="919876543210"
              className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
            />
            <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">Used for your [Owner copy] when the owner toggle is on.</span>
          </label>
          <label className="text-xs font-medium text-indigo-600">
            Sender name
            <input
              value={settings.sender_name}
              onChange={(e) => set('sender_name', e.target.value)}
              maxLength={60}
              className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
            />
            <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">Shown in message text; SMS senders are often forced to letters-only by carriers.</span>
          </label>
        </div>

        <label className="mt-3 block text-xs font-medium text-indigo-600">
          Dispatch address (one-time setup)
          <input
            value={settings.dispatch_url}
            onChange={(e) => set('dispatch_url', e.target.value)}
            maxLength={200}
            placeholder="https://YOUR-PROJECT-REF.supabase.co/functions/v1/notify-dispatch"
            className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
          />
          <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">
            The 5-minute sender reads this address. Open your Supabase dashboard → Edge Functions → notify-dispatch and copy the URL shown there, then paste it exactly.
            {settings.dispatch_url ? ' Currently saved.' : ' Not saved yet — messages queue but do not send until this is filled.'}
          </span>
        </label>

        <button type="submit" disabled={busy} className="btn-primary mt-6 inline-flex items-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {busy ? 'Saving…' : 'Save notification settings'}
        </button>
      </form>

      <div className="border border-gold-400/30 bg-cream-200 p-5">
        <h2 className="flex items-center gap-2 font-heading text-xl text-indigo-900"><Bell className="h-5 w-5 text-gold-600" aria-hidden="true" /> Before messages actually send</h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-indigo-600">
          <li>Paste the dispatch address below from your Supabase dashboard (Edge Functions → notify-dispatch) and save.</li>
          <li>SMS / WhatsApp provider account connected (ask Bolt support to set the provider secrets, or use the Supabase dashboard).</li>
          <li>Your WhatsApp number saved above so your owner copy arrives.</li>
        </ol>
        <p className="mt-3 text-xs italic text-indigo-500">Until these are in place, updates queue safely in the outbox and retry — nothing is lost.</p>
      </div>
    </section>
  );
}
