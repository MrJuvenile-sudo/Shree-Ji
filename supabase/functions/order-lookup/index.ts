const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const body = (await req.json()) as {
      token?: unknown;
      order_number?: unknown;
      phone?: unknown;
    };

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    if (typeof body?.token === 'string' && body.token.trim()) {
      const token = body.token.trim();
      if (!/^[0-9a-f-]{36}$/i.test(token)) {
        return jsonResponse({ error: 'Invalid order token' }, 400);
      }

      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/get_order_for_token`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_token: token }),
      });

      if (!res.ok) return jsonResponse({ error: 'Order lookup failed' }, 500);
      const order = await res.json();
      if (!order) return jsonResponse({ error: 'Order not found' }, 404);
      return jsonResponse(order, 200);
    }

    if (typeof body?.order_number === 'string' && typeof body?.phone === 'string') {
      const orderNumber = body.order_number.trim();
      const phone = body.phone.trim();
      if (!orderNumber || !phone) {
        return jsonResponse({ error: 'Enter both order number and phone number' }, 400);
      }

      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/track_order_by_number_phone`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_order_number: orderNumber, p_phone: phone }),
      });

      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        const msg = typeof errPayload?.message === 'string' ? errPayload.message : 'Order lookup failed';
        const status = msg.toLowerCase().includes('too many') ? 429 : 500;
        return jsonResponse({ error: msg }, status);
      }
      const order = await res.json();
      if (!order) return jsonResponse({ error: 'Order not found' }, 404);
      return jsonResponse(order, 200);
    }

    return jsonResponse({ error: 'Invalid lookup request' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      500
    );
  }
});
