export interface Order {
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: 'upi' | 'whatsapp' | 'cod';
  payment_reference?: string | null;
  subtotal: number;
  discount: number;
  coupon_code: string | null;
  shipping: number;
  total: number;
  full_name: string;
  phone: string;
  email?: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  tracking_number: string | null;
  courier_name: string | null;
  created_at?: string;
  updated_at?: string;
  items: {
    name: string;
    slug: string;
    size: string;
    sku?: string;
    image_url: string;
    price: number;
    mrp?: number;
    quantity: number;
  }[];
  events: {
    status?: string;
    note: string;
    occurred_at: string;
  }[];
}

export async function lookupOrder(token: string): Promise<Order | null> {
  if (!token || !/^[0-9a-f-]{36}$/i.test(token)) return null;
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/order-lookup`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache',
      },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) return null;
    return (await res.json()) as Order;
  } catch {
    return null;
  }
}
