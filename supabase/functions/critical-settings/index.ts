const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface CriticalSettingsPayload {
  password?: string;
  upi_vpa?: string;
  upi_payee_name?: string;
  upi_qr_path?: string;
  upi_qr_vpa?: string;
  upi_verified_merchant?: boolean;
  whatsapp_number?: string;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

async function sendSecurityAlertEmail(
  recipientEmail: string,
  subject: string,
  html: string
): Promise<boolean> {
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const fromEmail = Deno.env.get('ALERT_FROM_EMAIL') || 'SHREEJI Security <alerts@shreeji.store>';
  if (!resendKey || !recipientEmail) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [recipientEmail],
        subject,
        html,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) return jsonResponse({ error: 'Sign in required' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // 1. Identify signed-in user from JWT
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${jwt}`,
        apikey: anonKey,
      },
    });
    if (!userRes.ok) return jsonResponse({ error: 'Invalid session' }, 401);
    const user = (await userRes.json()) as { id?: string; email?: string };
    if (!user?.id || !user?.email) {
      return jsonResponse({ error: 'Super Admin email account required' }, 403);
    }

    // 2. Verify Super Admin ('owner' or 'super_admin') role on server
    const profileRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role`,
      {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }
    );
    const profiles = (await profileRes.json()) as { role?: string }[];
    const role = profiles?.[0]?.role ?? '';
    if (!['owner', 'super_admin'].includes(role)) {
      return jsonResponse(
        { error: 'Only Super Admin can change UPI details or the WhatsApp number.' },
        403
      );
    }

    const body = (await req.json()) as CriticalSettingsPayload;
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return jsonResponse({ error: 'Please re-enter your password to confirm.' }, 400);
    }

    // 3. Re-verify password server-side via Supabase Auth password grant
    const verifyRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: user.email, password }),
    });
    if (!verifyRes.ok) {
      return jsonResponse({ error: 'Password verification failed. Check your password and try again.' }, 403);
    }

    // 4. Snapshot previous settings for alert comparison
    const prevRes = await fetch(`${supabaseUrl}/rest/v1/business_settings?id=eq.true&select=*`, {
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      },
    });
    const prevRows = (await prevRes.json()) as Record<string, unknown>[];
    const prev = prevRows?.[0] ?? {};

    // 5. Call service_role RPC super_admin_update_critical_settings
    const patch: Record<string, unknown> = {};
    if (typeof body.upi_vpa === 'string') patch.upi_vpa = body.upi_vpa;
    if (typeof body.upi_payee_name === 'string') patch.upi_payee_name = body.upi_payee_name;
    if (typeof body.upi_qr_path === 'string') patch.upi_qr_path = body.upi_qr_path;
    if (typeof body.upi_qr_vpa === 'string') patch.upi_qr_vpa = body.upi_qr_vpa;
    if (typeof body.upi_verified_merchant === 'boolean') patch.upi_verified_merchant = body.upi_verified_merchant;
    if (typeof body.whatsapp_number === 'string') patch.whatsapp_number = body.whatsapp_number;

    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/super_admin_update_critical_settings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_actor: user.id, p_patch: patch }),
    });

    const rpcBody = await rpcRes.json();
    if (!rpcRes.ok) {
      return jsonResponse(
        { error: rpcBody?.message || 'Could not update critical payment settings' },
        400
      );
    }

    // 6. Email security alert to Super Admin & support email + queue outbox notification
    const alertTarget = String(prev.support_email || user.email);
    const emailHtml = `
      <h2>SHREEJI Critical Payment Settings Changed</h2>
      <p><strong>Actor:</strong> ${user.email}</p>
      <p><strong>Time:</strong> ${new Date().toISOString()}</p>
      <ul>
        <li><strong>UPI ID:</strong> ${String(prev.upi_vpa || 'none')} &rarr; ${String(rpcBody.upi_vpa || 'none')}</li>
        <li><strong>Payee Name:</strong> ${String(prev.upi_payee_name || 'none')} &rarr; ${String(rpcBody.upi_payee_name || 'none')}</li>
        <li><strong>Verified Merchant:</strong> ${String(prev.upi_verified_merchant)} &rarr; ${String(rpcBody.upi_verified_merchant)}</li>
        <li><strong>WhatsApp Number:</strong> ${String(prev.whatsapp_number || 'none')} &rarr; ${String(rpcBody.whatsapp_number || 'none')}</li>
      </ul>
      <p>If you did not make this change, sign in immediately and rotate your password.</p>
    `;

    const emailSent = await sendSecurityAlertEmail(
      user.email,
      '[SHREEJI Security Alert] UPI / WhatsApp settings updated',
      emailHtml
    );
    if (alertTarget && alertTarget.toLowerCase() !== user.email.toLowerCase()) {
      await sendSecurityAlertEmail(
        alertTarget,
        '[SHREEJI Security Alert] UPI / WhatsApp settings updated',
        emailHtml
      );
    }

    // Queue owner WhatsApp notification outbox entry too
    await fetch(`${supabaseUrl}/rest/v1/notification_outbox`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates',
      },
      body: JSON.stringify({
        kind: 'website_event',
        customer_phone: 'owner',
        payload: {
          order_number: `sec-${Date.now()}`,
          status: 'security_alert',
          note: `Critical settings updated by ${user.email}: UPI ${String(prev.upi_vpa || 'none')} -> ${String(rpcBody.upi_vpa || 'none')}, WhatsApp ${String(prev.whatsapp_number || 'none')} -> ${String(rpcBody.whatsapp_number || 'none')}`,
        },
      }),
    }).catch(() => undefined);

    return jsonResponse({ settings: rpcBody, email_alert_sent: emailSent });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500
    );
  }
});
