const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface OutboxRow {
  id: string;
  kind: string;
  customer_phone: string;
  payload: Record<string, unknown>;
  dispatch_attempts: number;
}

interface NotifySettings {
  customer_sms_enabled?: boolean;
  customer_whatsapp_enabled?: boolean;
  owner_whatsapp_enabled?: boolean;
  owner_whatsapp_number?: string;
  sender_name?: string;
}

const STATUS_MESSAGES: Record<string, (p: Record<string, unknown>) => string> = {
  pending: (p) =>
    `Namaste ${p.customer_name ?? ''}! Your SHREEJI order #${p.order_number} is received (${p.total ? '₹' + p.total : 'payment to follow'}). We will confirm shortly. Radhe Radhe!`,
  new: (p) =>
    `Namaste ${p.customer_name ?? ''}! Your SHREEJI order #${p.order_number} is received (${p.total ? '₹' + p.total : 'payment to follow'}). We will confirm shortly. Radhe Radhe!`,
  payment_verification: (p) =>
    `SHREEJI: Payment reference${p.payment_reference ? ' (' + p.payment_reference + ')' : ''} for order #${p.order_number} is being verified. We will confirm once it clears.`,
  pending_verification: (p) =>
    `SHREEJI: Payment reference${p.payment_reference ? ' (' + p.payment_reference + ')' : ''} for order #${p.order_number} is being verified. We will confirm once it clears.`,
  confirmed: (p) =>
    `SHREEJI: Good news! Order #${p.order_number} is CONFIRMED and is being prepared with care. Radhe Radhe!`,
  printing: (p) => `SHREEJI: Your order #${p.order_number} is now being crafted in our workshop.`,
  packed: (p) => `SHREEJI: Order #${p.order_number} is packed with love and ready for dispatch.`,
  shipped: (p) =>
    `SHREEJI: Order #${p.order_number} has shipped!${p.courier_name ? ` Courier: ${p.courier_name}.` : ''}${p.tracking_number ? ` Tracking: ${p.tracking_number}.` : ''}`,
  out_for_delivery: (p) =>
    `SHREEJI: Order #${p.order_number} is out for delivery today. Please keep ${p.total ? '₹' + p.total + ' ' : ''}ready if it is a COD order.`,
  delivered: (p) =>
    `SHREEJI: Order #${p.order_number} delivered! We hope it brings divine grace to your wardrobe. Jai Shri Radhe!`,
  cancelled: (p) =>
    `SHREEJI: Order #${p.order_number} has been cancelled.${p.note ? ` Reason: ${p.note}` : ''} Contact us if this is unexpected.`,
  rejected: (p) =>
    `SHREEJI: Payment reference for order #${p.order_number} could not be verified.${p.note ? ` Note: ${p.note}` : ''} Please retry from My Orders or Track Order.`,
  return_requested: (p) =>
    `SHREEJI: Return request for order #${p.order_number} received. Our team will guide you through the next steps.`,
  returned: (p) =>
    `SHREEJI: Order #${p.order_number} marked as Returned.${p.note ? ` Note: ${p.note}` : ''}`,
  exchanged: (p) => `SHREEJI: Your exchange for order #${p.order_number} is processed.`,
  refund_due: (p) =>
    `SHREEJI: Refund for order #${p.order_number} is queued by our team. You will be notified once completed.`,
  refunded: (p) =>
    `SHREEJI: Refund for order #${p.order_number} has been completed. It should reflect in 5-7 working days.`,
};

function composeOwnerOrderMessage(p: Record<string, unknown>, sender: string): string {
  const status = String(p.status ?? 'update').replace(/_/g, ' ').toUpperCase();
  const lines = [
    `🛍️ *${sender} | ORDER ALERT (${status})*`,
    `Order: #${String(p.order_number ?? '')}`,
    p.customer_name ? `Customer: ${String(p.customer_name)}` : '',
    p.customer_phone ? `Phone: +91 ${String(p.customer_phone).replace(/^91/, '')}` : '',
    p.total ? `Amount: ₹${Number(p.total).toLocaleString('en-IN')}` : '',
    p.payment_method ? `Method: ${String(p.payment_method).toUpperCase()}` : '',
    p.payment_reference ? `UTR: ${String(p.payment_reference)}` : '',
    p.city ? `Location: ${String(p.city)}${p.pincode ? ` - ${String(p.pincode)}` : ''}` : '',
    p.items_summary ? `Items: ${String(p.items_summary)}` : '',
    p.courier_name || p.tracking_number
      ? `Shipment: ${String(p.courier_name ?? '')} ${String(p.tracking_number ?? '')}`.trim()
      : '',
    p.note ? `Note: ${String(p.note)}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

function composeMessage(kind: string, payload: Record<string, unknown>, sender: string): string | null {
  if (kind === 'stock_alert') {
    const product = String(payload.product_name ?? 'Product');
    const size = String(payload.size ?? '');
    const sku = String(payload.sku ?? '');
    const newStock = Number(payload.new_stock ?? 0);
    const oldStock = payload.old_stock;
    if (newStock <= 0) {
      return `🚨 *OUT OF STOCK ALERT (${sender})*\nProduct: ${product}${size ? ` (Size ${size})` : ''}\nSKU: ${sku}\nStock has finished (0 remaining). Please restock from Admin Panel.`;
    }
    return `⚠️ *LOW STOCK ALERT (${sender})*\nProduct: ${product}${size ? ` (Size ${size})` : ''}\nSKU: ${sku}\nRemaining Stock: ${newStock}${oldStock !== null && oldStock !== undefined ? ` (was ${oldStock})` : ''}.`;
  }

  if (kind === 'website_event') {
    const status = String(payload.status ?? '');
    if (status === 'design_request' || status === 'custom_order') {
      const name = String(payload.customer_name ?? '').trim();
      const contact = String(payload.phone || payload.email || 'Customer');
      const note = String(payload.note ?? '');
      const msg = String(payload.message ?? '');
      return `✨ *New Custom Design ${status === 'custom_order' ? `Order ${String(payload.order_number ?? '')}` : 'Request'} (${sender})*\n${name ? `Customer: ${name}\n` : ''}Contact: ${contact}\nSpecs: ${note}${msg ? `\nMessage: ${msg}` : ''}`;
    }
    if (status === 'newsletter_signup') {
      const email = String(payload.email ?? payload.note ?? '');
      const waOptIn = payload.whatsapp_opt_in === true;
      return `🔔 *New Website Subscriber (${sender})*\nEmail: ${email}${waOptIn ? '\nWhatsApp Updates: Opted In' : ''}`;
    }
    if (status === 'review_submitted') {
      return `⭐ *New Product Review (${sender})*\nProduct: ${String(payload.product_name ?? 'Product')}\nRating: ${String(payload.rating ?? '5')}/5\nReview: ${String(payload.note ?? '')}`;
    }
    if (status === 'customer_signup') {
      return `👤 *New Customer Account (${sender})*\nName: ${String(payload.customer_name ?? 'Member')}\nInfo: ${String(payload.note ?? '')}`;
    }
    return `🔔 *Website Update (${sender})*: ${String(payload.note ?? status)}`;
  }

  const status = String(payload.status ?? '');
  const builder = STATUS_MESSAGES[status];
  if (builder) return builder(payload);
  if (payload.order_number) {
    return `SHREEJI: Order #${String(payload.order_number)} status updated to ${status.replace(/_/g, ' ')}.`;
  }
  return null;
}

function normalizePhone(raw: unknown): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  return digits;
}

async function sendSms(phone: string, message: string): Promise<void> {
  const apiKey = Deno.env.get('SMS_PROVIDER_API_KEY');
  const senderId = Deno.env.get('SMS_PROVIDER_SENDER_ID') ?? 'SHREEJI';
  if (!apiKey) throw new Error('SMS_PROVIDER_API_KEY not set');
  const apiUrl = Deno.env.get('SMS_PROVIDER_URL') ?? 'https://api.msg91.com/api/v5/flow/';
  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authkey: apiKey },
    body: JSON.stringify({
      template_id: Deno.env.get('SMS_PROVIDER_TEMPLATE_ID') ?? '',
      short_url: '0',
      recipients: [{ mobiles: phone, MESSAGE: message, SENDER: senderId }],
    }),
  });
  if (!res.ok) throw new Error(`SMS provider responded ${res.status}`);
}

async function sendWhatsApp(phone: string, message: string): Promise<void> {
  const token = Deno.env.get('WHATSAPP_API_TOKEN');
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID');
  if (token && phoneId) {
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'text',
        text: { body: message },
      }),
    });
    if (!res.ok) throw new Error(`WhatsApp Cloud API responded ${res.status}`);
    return;
  }

  const webhookUrl = Deno.env.get('WHATSAPP_WEBHOOK_URL');
  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: phone, phone, message }),
    });
    if (!res.ok) throw new Error(`WhatsApp Webhook responded ${res.status}`);
    return;
  }

  throw new Error('WhatsApp API secrets not configured (WHATSAPP_API_TOKEN + WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_WEBHOOK_URL)');
}

async function fetchRow(url: string, key: string, table: string, search: Record<string, string>) {
  const qs = new URLSearchParams(search).toString();
  const res = await fetch(`${url}/rest/v1/${table}?${qs}`, {
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      'Content-Type': 'application/json',
    },
  });
  if (!res.ok) throw new Error(`Read from ${table} failed (${res.status})`);
  return res.json();
}

async function patchRow(url: string, key: string, table: string, id: string, body: Record<string, unknown>) {
  const res = await fetch(`${url}/rest/v1/${table}?id=eq.${id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Update to ${table} failed (${res.status})`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  try {
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const [settingsRows, businessRows] = await Promise.all([
      fetchRow(supabaseUrl, serviceKey, 'site_settings', {
        key: 'eq.notifications',
        select: 'value',
      }),
      fetchRow(supabaseUrl, serviceKey, 'business_settings', {
        select: 'whatsapp_number',
        limit: '1',
      }).catch(() => []),
    ]);
    const settings: NotifySettings = settingsRows?.[0]?.value ?? {};
    const websiteWhatsapp = normalizePhone(businessRows?.[0]?.whatsapp_number);
    const ownerNumber = normalizePhone(settings.owner_whatsapp_number) || websiteWhatsapp;
    const whatsappCloudReady = Boolean(
      (Deno.env.get('WHATSAPP_API_TOKEN') && Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')) ||
        Deno.env.get('WHATSAPP_WEBHOOK_URL')
    );

    const rows: OutboxRow[] = await fetchRow(supabaseUrl, serviceKey, 'notification_outbox', {
      dispatched_at: 'is.null',
      dispatch_attempts: 'lt.8',
      select: 'id,kind,customer_phone,payload,dispatch_attempts',
      order: 'created_at.asc',
      limit: '25',
    });
    if (!Array.isArray(rows) || rows.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sent: 0,
          pending_count: 0,
          owner_whatsapp_configured: ownerNumber.length >= 10,
          cloud_api_configured: whatsappCloudReady,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const sender =
      typeof settings.sender_name === 'string' && settings.sender_name.trim()
        ? settings.sender_name.trim()
        : 'SHREEJI';
    let sent = 0;
    const errors: string[] = [];

    for (const row of rows) {
      try {
        const message = composeMessage(row.kind ?? 'order_event', row.payload ?? {}, sender);
        if (!message) {
          await patchRow(supabaseUrl, serviceKey, 'notification_outbox', row.id, {
            dispatched_at: new Date().toISOString(),
            last_error: `unmapped status ${String(row.payload?.status ?? '')}`,
          });
          continue;
        }

        const isOwnerOnlyAlert = row.kind === 'stock_alert' || row.kind === 'website_event';
        const jobs: Promise<void>[] = [];

        if (!isOwnerOnlyAlert && settings.customer_sms_enabled !== false && row.customer_phone !== 'owner') {
          jobs.push(sendSms(row.customer_phone, message));
        }
        if (!isOwnerOnlyAlert && settings.customer_whatsapp_enabled === true && row.customer_phone !== 'owner') {
          jobs.push(sendWhatsApp(row.customer_phone, message));
        }
        if (settings.owner_whatsapp_enabled !== false && ownerNumber.length >= 10) {
          const ownerMsg = isOwnerOnlyAlert
            ? message
            : composeOwnerOrderMessage(row.payload ?? {}, sender);
          jobs.push(sendWhatsApp(ownerNumber, ownerMsg));
        }

        if (jobs.length === 0) {
          await patchRow(supabaseUrl, serviceKey, 'notification_outbox', row.id, {
            dispatched_at: new Date().toISOString(),
            last_error:
              ownerNumber.length < 10
                ? 'owner whatsapp number not configured'
                : 'all channels disabled in settings',
          });
          continue;
        }

        const settled = await Promise.allSettled(jobs);
        const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (rejected.length === settled.length) {
          throw new Error(
            rejected[0]?.reason instanceof Error ? rejected[0].reason.message : 'All notification channels failed'
          );
        }

        await patchRow(supabaseUrl, serviceKey, 'notification_outbox', row.id, {
          dispatched_at: new Date().toISOString(),
          dispatch_attempts: (row.dispatch_attempts ?? 0) + 1,
          last_error:
            rejected.length > 0
              ? rejected.map((r) => (r.reason instanceof Error ? r.reason.message : 'failed')).join('; ')
              : null,
        });
        sent += 1;
      } catch (sendErr) {
        errors.push(`${row.id}: ${sendErr instanceof Error ? sendErr.message : 'send failed'}`);
        await patchRow(supabaseUrl, serviceKey, 'notification_outbox', row.id, {
          dispatch_attempts: (row.dispatch_attempts ?? 0) + 1,
          last_error: sendErr instanceof Error ? sendErr.message : 'send failed',
        }).catch(() => undefined);
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        sent,
        pending_count: rows.length,
        owner_whatsapp_configured: ownerNumber.length >= 10,
        cloud_api_configured: whatsappCloudReady,
        errors,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
