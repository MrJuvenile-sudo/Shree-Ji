/*
# Phase 17 — Order history, invoice support, and the notification pipeline

1. Summary (plain English)
- Creates a durable notification outbox: whenever ANY order event is recorded
  (order placed, payment verified, confirmed, printing, packed, shipped, out for
  delivery, delivered, cancelled, return, exchange, refund — "each and every update"),
  a notification job row is queued. A scheduled edge function drains the queue and
  sends the SMS/WhatsApp messages.
- Adds a 'notifications' settings key the owner can later control from the dashboard
  (customer SMS on/off, owner WhatsApp on/off, owner number, sender name).
- No customer data is lost or altered; this only ADDS a table, a settings row, and triggers.

2. New Tables
- `notification_outbox`
  - `id` (uuid, pk): row id.
  - `kind` (text): 'order_event' today; extensible.
  - `customer_phone` (text): E.164 digits of the customer's mobile (91 prefix added for
    10-digit Indian mobiles).
  - `payload` (jsonb): everything needed to compose the message
    (order_number, status, note, customer name, totals, courier, tracking).
  - `created_at` (timestamptz): when the event happened.
  - `dispatched_at` (timestamptz, NULL until sent): set by the dispatcher.
  - `dispatch_attempts` (int): retry counter.
  - `last_error` (text): last dispatch error, for diagnosing.

3. Modified Tables
- `site_settings`: extends the key check constraint to allow 'notifications' and inserts
  ONE new row with key='notifications' (customer_sms_enabled=true,
  customer_whatsapp_enabled=false, owner_whatsapp_enabled=true, owner_whatsapp_number='',
  sender_name='SHREEJI'). No columns changed, no existing rows touched.

4. Security
- RLS enabled on notification_outbox; NO policies → fully private (only the service role
  used by the dispatcher edge function can read it). SELECT/INSERT/UPDATE granted to
  service_role only. No anon/authenticated access at all.
- site_settings keeps its existing public read; the new row is visible like other settings.

5. Trigger mechanics
- `trg_notify_order_event`: AFTER INSERT ON shipment_events → queues one notification for
  the order's customer. Fires for ALL writers (guests, customers, admins).
- Dedupe: unique index on (customer_phone, md5(kind|order_number|status|note)) +
  ON CONFLICT DO NOTHING → replays or duplicate events can never double-send.
- Messages are COMPOSED at dispatch time (edge function), not at queue time, so wording
  can improve later without backfilling rows.
- Notes: place_order already inserts a 'new' shipment event, so every order gets an
  "order received" notification through the shipment_events trigger alone; no separate
  orders trigger is needed.

6. Important notes
- Dispatch happens in the notify-dispatch edge function (deployed separately), which marks
  rows dispatched and records errors. Rows persist until sent, so nothing is lost between runs.
- The owner WhatsApp number is read from the notifications settings row at dispatch time;
  until the owner sets it in the dashboard, only customer messages are composed.
*/

-- allow the new settings key (extending the allowlist, never removing existing keys)
ALTER TABLE public.site_settings DROP CONSTRAINT site_settings_key_check;
ALTER TABLE public.site_settings ADD CONSTRAINT site_settings_key_check
  CHECK (key = ANY (ARRAY['announcements'::text, 'social_links'::text, 'contact'::text,
                          'footer_tagline'::text, 'section_visibility'::text, 'notifications'::text]));

INSERT INTO public.site_settings (key, value, updated_at)
VALUES (
  'notifications',
  '{"customer_sms_enabled": true, "customer_whatsapp_enabled": false, "owner_whatsapp_enabled": true, "owner_whatsapp_number": "", "sender_name": "SHREEJI"}'::jsonb,
  now()
)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'order_event',
  customer_phone text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  dispatched_at timestamptz,
  dispatch_attempts integer NOT NULL DEFAULT 0,
  last_error text
);

CREATE UNIQUE INDEX IF NOT EXISTS notification_outbox_dedupe_idx
  ON public.notification_outbox (
    customer_phone,
    md5(
      customer_phone || '|' || kind || '|' ||
      coalesce(payload->>'order_number','') || '|' ||
      coalesce(payload->>'status','') || '|' ||
      coalesce(payload->>'note','')
    )
  );

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.notification_outbox TO service_role;

CREATE OR REPLACE FUNCTION public.queue_order_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_phone text;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = NEW.order_id;
  IF v_order.id IS NULL THEN
    RETURN NEW;
  END IF;

  v_phone := regexp_replace(v_order.phone, '[^0-9]', '', 'g');
  IF length(v_phone) = 10 AND v_phone ~ '^[6-9]' THEN
    v_phone := '91' || v_phone;
  END IF;
  IF length(v_phone) < 10 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notification_outbox (kind, customer_phone, payload)
  VALUES (
    'order_event',
    v_phone,
    jsonb_build_object(
      'order_number', v_order.order_number,
      'status', NEW.status,
      'note', NEW.note,
      'customer_name', v_order.full_name,
      'total', v_order.total,
      'courier_name', v_order.courier_name,
      'tracking_number', v_order.tracking_number
    )
  )
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_order_event ON public.shipment_events;
CREATE TRIGGER trg_notify_order_event
AFTER INSERT ON public.shipment_events
FOR EACH ROW EXECUTE FUNCTION public.queue_order_notification();
