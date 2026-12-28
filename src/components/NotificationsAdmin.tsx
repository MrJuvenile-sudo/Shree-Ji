import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Loader2,
  MessageCircle,
  PackageX,
  Save,
  Send,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { usePaymentSettings } from '@/lib/settings';
import { buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { friendlyError } from '@/lib/adminShared';

interface NotificationSettings {
  customer_sms_enabled: boolean;
  customer_whatsapp_enabled: boolean;
  owner_whatsapp_enabled: boolean;
  owner_whatsapp_number: string;
  sender_name: string;
  dispatch_url: string;
}

interface OutboxQueueRow {
  id: string;
  kind: string;
  status: string;
  summary: string;
  dispatched_at: string | null;
  dispatch_attempts: number;
  last_error: string | null;
  created_at: string;
}

interface AdminAlertRow {
  id: string;
  kind: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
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
  const paymentSettings = usePaymentSettings();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [outbox, setOutbox] = useState<OutboxQueueRow[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<AdminAlertRow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchReport, setDispatchReport] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [settingsRes, outboxRes, alertsRes] = await Promise.all([
      supabase.from('site_settings').select('value').eq('key', 'notifications').maybeSingle(),
      supabase.rpc('admin_list_outbox_queue', { p_limit: 20 }),
      supabase.from('admin_alerts').select('id, kind, severity, title, body, is_read, created_at').order('created_at', { ascending: false }).limit(20),
    ]);
    if (settingsRes.error) {
      setLoadError(true);
      return;
    }
    setSettings(parseRow(settingsRes.data?.value));
    if (!outboxRes.error && Array.isArray(outboxRes.data)) {
      setOutbox(outboxRes.data as OutboxQueueRow[]);
    }
    if (!alertsRes.error && Array.isArray(alertsRes.data)) {
      setRecentAlerts(alertsRes.data as AdminAlertRow[]);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const set = <K extends keyof NotificationSettings>(key: K, value: NotificationSettings[K]) => {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  };

  const websiteWhatsapp = (paymentSettings?.whatsapp_number ?? '').trim();
  const effectiveOwnerWhatsapp = settings?.owner_whatsapp_number.trim() || websiteWhatsapp;
  const projectDispatchUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/notify-dispatch`;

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
    setMessage('Notification settings saved & synced.');
    void loadAll();
  };

  const runDispatchNow = async () => {
    setDispatching(true);
    setDispatchReport(null);
    setActionError(null);
    try {
      const { data, error } = await supabase.functions.invoke('notify-dispatch', { method: 'POST' });
      if (error) throw error;
      const result = (data ?? {}) as {
        sent?: number;
        pending_count?: number;
        owner_whatsapp_configured?: boolean;
        cloud_api_configured?: boolean;
        errors?: string[];
      };
      if (!result.cloud_api_configured) {
        setDispatchReport(
          `Owner WhatsApp number is ${result.owner_whatsapp_configured ? 'linked' : 'missing'}. Automatic background WhatsApp Cloud push needs WHATSAPP_API_TOKEN & WHATSAPP_PHONE_NUMBER_ID secrets in Supabase — meanwhile you can use 1-tap "Send on WhatsApp" links below.`
        );
      } else if ((result.sent ?? 0) > 0) {
        setDispatchReport(`Dispatched ${result.sent} queued notification(s) to WhatsApp / SMS.`);
      } else {
        setDispatchReport('Queue checked — all eligible notifications are up to date.');
      }
      void loadAll();
    } catch {
      setActionError('Could not reach notify-dispatch function.');
    } finally {
      setDispatching(false);
    }
  };

  const markAllRead = async () => {
    await supabase.rpc('admin_mark_alert_read', { p_alert_id: null });
    void loadAll();
  };

  if (loadError) {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600" role="alert">
        Could not load notification settings. Press Refresh to try again.
      </p>
    );
  }
  if (!settings) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading notifications…
      </div>
    );
  }

  const toggles: { key: keyof NotificationSettings; label: string; hint: string }[] = [
    { key: 'owner_whatsapp_enabled', label: 'WhatsApp alerts to Owner (orders, stock alerts & website updates)', hint: 'Sends new orders, out-of-stock / low-stock warnings, custom design requests, and website signups to your owner WhatsApp number.' },
    { key: 'customer_sms_enabled', label: 'SMS updates to customers', hint: 'Text message for order confirmation and every shipping update.' },
    { key: 'customer_whatsapp_enabled', label: 'WhatsApp updates to customers', hint: 'WhatsApp message for the same customer order updates.' },
  ];

  const unreadAlerts = recentAlerts.filter((a) => !a.is_read);
  const digestText =
    `*SHREEJI Store Live Summary*\n` +
    (recentAlerts.slice(0, 8).map((a, i) => `${i + 1}. [${a.kind.replace(/_/g, ' ').toUpperCase()}] ${a.title} — ${a.body}`).join('\n') || 'All quiet right now.');

  return (
    <section className="max-w-4xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[0.68rem] font-bold uppercase tracking-wider text-emerald-700">Live Owner Alert Hub</p>
            <h2 className="mt-1 font-heading text-xl font-bold text-slate-900">Automatic Stock, Order &amp; Website Alerts</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600">
              Every time a product reaches <strong>Out of Stock (0)</strong> or <strong>Low Stock (≤ 10)</strong>, a <strong>new order</strong> arrives, a customer submits a <strong>custom design request</strong>, or someone <strong>subscribes</strong> on the website, an instant alert is created for Admin and queued for Owner WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {effectiveOwnerWhatsapp && (
              <a
                href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, digestText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Send Latest Digest on WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => void runDispatchNow()}
              disabled={dispatching}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              {dispatching ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              {dispatching ? 'Checking queue…' : 'Dispatch Queue Now'}
            </button>
          </div>
        </div>
        {dispatchReport && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900" role="status">
            {dispatchReport}
          </p>
        )}
      </div>

      {actionError && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600" role="alert">{actionError}</p>}
      {message && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{message}</p>}

      <form onSubmit={save} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-heading text-xl font-bold text-slate-900">What gets sent</h2>
        <div className="mt-4 space-y-3">
          {toggles.map(({ key, label, hint }) => (
            <label key={key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 hover:border-[#64152F]/30">
              <input
                type="checkbox"
                checked={settings[key] as boolean}
                onChange={(e) => set(key, e.target.checked as never)}
                className="mt-0.5 accent-[#64152F]"
              />
              <span>
                <span className="block text-sm font-semibold text-slate-900">{label}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
              </span>
            </label>
          ))}
        </div>

        <h2 className="mt-6 font-heading text-xl font-bold text-slate-900">Owner WhatsApp &amp; Dispatch</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">
            Owner WhatsApp number (with country code)
            <input
              value={settings.owner_whatsapp_number}
              onChange={(e) => set('owner_whatsapp_number', e.target.value)}
              maxLength={20}
              placeholder={websiteWhatsapp || '919876543210'}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
            <span className="mt-1 block text-[0.7rem] font-normal text-slate-500">
              {settings.owner_whatsapp_number.trim()
                ? `Alerts go to ${settings.owner_whatsapp_number.trim()}.`
                : websiteWhatsapp
                  ? `Automatically linked to your website WhatsApp number (${websiteWhatsapp}).`
                  : 'Set your WhatsApp number here or in Payments → WhatsApp.'}
            </span>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Sender name
            <input
              value={settings.sender_name}
              onChange={(e) => set('sender_name', e.target.value)}
              maxLength={60}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
            <span className="mt-1 block text-[0.7rem] font-normal text-slate-500">Brand label shown inside alert &amp; order messages.</span>
          </label>
        </div>

        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="dispatch-url-input" className="text-xs font-semibold text-slate-700">
              Background Dispatch URL
            </label>
            {!settings.dispatch_url && (
              <button
                type="button"
                onClick={() => set('dispatch_url', projectDispatchUrl)}
                className="text-xs font-semibold text-[#64152F] hover:underline"
              >
                Auto-fill Project URL
              </button>
            )}
          </div>
          <input
            id="dispatch-url-input"
            value={settings.dispatch_url}
            onChange={(e) => set('dispatch_url', e.target.value)}
            maxLength={200}
            placeholder={projectDispatchUrl}
            className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
          />
          <p className="mt-1 text-[0.7rem] text-slate-500">
            Used by the 5-minute Supabase scheduler to push queued WhatsApp &amp; SMS alerts automatically.
          </p>
        </div>

        <button type="submit" disabled={busy} className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {busy ? 'Saving…' : 'Save Notification Settings'}
        </button>
      </form>

      {/* Live Alert Log + Quick WhatsApp Forward */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-900">
              <Bell className="h-4 w-4 text-[#64152F]" aria-hidden="true" />
              Recent Admin Alerts ({unreadAlerts.length} unread)
            </h3>
            {unreadAlerts.length > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="inline-flex items-center gap-1 text-xs font-semibold text-[#64152F] hover:underline">
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark all read
              </button>
            )}
          </div>
          {recentAlerts.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No alerts yet.</p>
          ) : (
            <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
              {recentAlerts.map((a) => (
                <li
                  key={a.id}
                  className={`rounded-lg border p-3 text-xs ${
                    a.severity === 'critical'
                      ? 'border-rose-200 bg-rose-50/70'
                      : a.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50/70'
                        : 'border-slate-200 bg-slate-50'
                  } ${a.is_read ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {a.kind === 'out_of_stock' ? (
                        <PackageX className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
                      ) : a.severity === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                      ) : (
                        <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64152F]" aria-hidden="true" />
                      )}
                      <div>
                        <p className="font-semibold text-slate-900">{a.title}</p>
                        {a.body && <p className="mt-0.5 text-slate-600">{a.body}</p>}
                        <p className="mt-1 text-[0.65rem] text-slate-400">
                          {new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </p>
                      </div>
                    </div>
                    {effectiveOwnerWhatsapp && (
                      <a
                        href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, `*SHREEJI Alert*\n${a.title}\n${a.body}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Send this alert to Owner WhatsApp"
                        className="shrink-0 rounded-md border border-emerald-200 bg-white px-2 py-1 text-[0.68rem] font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        WhatsApp
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-heading text-lg font-bold text-slate-900">WhatsApp &amp; SMS Dispatch Queue</h3>
          <p className="mt-0.5 text-xs text-slate-500">Latest queued background dispatches (orders, stock drops, website signups).</p>
          {outbox.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">Queue is empty.</p>
          ) : (
            <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
              {outbox.map((row) => (
                <li key={row.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {row.kind.replace(/_/g, ' ')} · {row.status.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[0.62rem] font-semibold ${
                        row.dispatched_at && !row.last_error
                          ? 'bg-emerald-100 text-emerald-800'
                          : row.last_error
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {row.dispatched_at ? (row.last_error ? 'Checked' : 'Sent') : 'Queued'}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-slate-600">{row.summary}</p>
                  {row.last_error && <p className="mt-1 text-[0.68rem] text-amber-800">{row.last_error}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-xs text-slate-600">
        <p className="font-semibold text-slate-900">How automatic WhatsApp Cloud push works</p>
        <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
          <li>Your website&apos;s WhatsApp number ({effectiveOwnerWhatsapp || 'not set yet'}) is used automatically as the Owner recipient.</li>
          <li>To send background Meta Cloud WhatsApp messages silently (even when no browser tab is open), set <code>WHATSAPP_API_TOKEN</code> and <code>WHATSAPP_PHONE_NUMBER_ID</code> in Supabase Edge Function Secrets and save the Dispatch URL above.</li>
          <li>Even without Cloud API secrets, every alert appears live in the Admin Bell &amp; Overview Strip with a 1-tap <strong>WhatsApp</strong> dispatch button prefilled for your phone.</li>
        </ol>
      </div>
    </section>
  );
}
