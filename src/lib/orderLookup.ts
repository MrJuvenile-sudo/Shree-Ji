export type CanonicalOrderStatus =
  | 'pending'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type CanonicalPaymentStatus =
  | 'unpaid'
  | 'pending_verification'
  | 'paid'
  | 'rejected'
  | 'refund_due'
  | 'refunded';

export function normalizeOrderStatus(raw: string): CanonicalOrderStatus {
  const s = (raw || '').toLowerCase();
  if (s === 'confirmed' || s === 'printing') return 'confirmed';
  if (s === 'packed') return 'packed';
  if (s === 'shipped' || s === 'out_for_delivery') return 'shipped';
  if (s === 'delivered') return 'delivered';
  if (s === 'cancelled') return 'cancelled';
  if (s === 'returned' || s === 'return_requested' || s === 'refunded' || s === 'exchanged') return 'returned';
  return 'pending';
}

export function normalizePaymentStatus(raw: string, reference?: string | null): CanonicalPaymentStatus {
  const p = (raw || '').toLowerCase();
  if (p === 'paid' || p === 'captured') return 'paid';
  if (p === 'pending_verification' || p === 'authorized' || (p === 'pending' && Boolean(reference?.trim()))) {
    return 'pending_verification';
  }
  if (p === 'rejected' || p === 'failed') return 'rejected';
  if (p === 'refund_due') return 'refund_due';
  if (p === 'refunded') return 'refunded';
  return 'unpaid';
}

export interface OrderItem {
  name: string;
  slug: string;
  size: string;
  colour?: string;
  sku: string;
  image_url: string;
  price: number;
  mrp: number;
  quantity: number;
}

export interface OrderEvent {
  status: string;
  note: string;
  occurred_at: string;
}

export interface Order {
  id?: string;
  guest_token?: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_reference: string | null;
  payment_rejection_reason?: string | null;
  shown_upi_vpa?: string | null;
  shown_upi_payee?: string | null;
  expires_at?: string | null;
  full_name: string;
  phone: string;
  email?: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  subtotal: number;
  discount: number;
  shipping: number;
  cod_fee?: number;
  total: number;
  coupon_code: string | null;
  courier_name: string;
  tracking_number: string;
  created_at: string;
  updated_at?: string;
  items: OrderItem[];
  events: OrderEvent[];
}

export type OrderLookupOutcome =
  | { status: 'found'; order: Order }
  | { status: 'not_found' }
  | { status: 'rate_limited'; message: string }
  | { status: 'error'; message: string };

export async function lookupOrderResult(token: string): Promise<OrderLookupOutcome> {
  if (!token || !/^[0-9a-f-]{36}$/i.test(token.trim())) {
    return { status: 'not_found' };
  }
  try {
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/order-lookup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim() }),
      }
    );
    if (res.status === 404 || res.status === 400) return { status: 'not_found' };
    if (res.status === 429) {
      return { status: 'rate_limited', message: 'Too many tracking requests. Please wait a few minutes.' };
    }
    if (!res.ok) return { status: 'error', message: 'Could not look up this order right now.' };
    const order = (await res.json()) as Order;
    return { status: 'found', order };
  } catch {
    return { status: 'error', message: 'Network error while loading this order.' };
  }
}

export async function lookupOrder(token: string): Promise<Order | null> {
  const outcome = await lookupOrderResult(token);
  return outcome.status === 'found' ? outcome.order : null;
}

export async function trackOrderByNumberAndPhone(
  orderNumber: string,
  phone: string
): Promise<OrderLookupOutcome> {
  const cleanedNum = orderNumber.trim().replace(/^#/, '');
  const digits = phone.replace(/[^0-9]/g, '');
  const normalizedPhone = digits.length > 10 ? digits.slice(-10) : digits;

  if (!cleanedNum || !/^[0-9]{10}$/.test(normalizedPhone)) {
    return { status: 'not_found' };
  }

  try {
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/order-lookup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_number: cleanedNum, phone: normalizedPhone }),
      }
    );
    if (res.status === 404 || res.status === 400) return { status: 'not_found' };
    if (res.status === 429) {
      return { status: 'rate_limited', message: 'Too many lookup attempts. Please wait a few minutes and try again.' };
    }
    if (!res.ok) return { status: 'error', message: 'Could not look up this order right now.' };
    const order = (await res.json()) as Order;
    return { status: 'found', order };
  } catch {
    return { status: 'error', message: 'Could not connect to tracking service.' };
  }
}
