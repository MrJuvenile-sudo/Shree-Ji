export interface Order {
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: 'upi' | 'whatsapp' | 'cod';
  subtotal: number;
  discount: number;
  coupon_code: string | null;
  shipping: number;
  total: number;
  full_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  tracking_number: string | null;
  courier_name: string | null;
  items: {
    name: string;
    slug: string;
    size: string;
    image_url: string;
    price: number;
    quantity: number;
  }[];
  events: {
    note: string;
    occurred_at: string;
  }[];
}

export async function lookupOrder(token: string): Promise<Order | null> {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/order-lookup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) return null;
  return (await res.json()) as Order;
}
