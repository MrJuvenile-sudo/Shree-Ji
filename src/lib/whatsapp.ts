import { normalizeIndianPhoneDigits, type BusinessSettings } from '@/lib/settings';
import type { Order } from '@/lib/orderLookup';
import { supabase } from '@/lib/supabase';

const DEFAULT_HEADER = '*॥ श्री राधारमणो विजयते ॥*';

export interface WhatsAppOrderItem {
  name: string;
  size?: string;
  colour?: string;
  quantity: number;
  price: number;
}

export function buildWhatsAppChatUrl(rawNumber: string | null | undefined, message: string): string {
  const digits = normalizeIndianPhoneDigits(rawNumber ?? '');
  if (!digits || !/^[0-9]{10,15}$/.test(digits)) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function appOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}

export function buildTokenTrackingUrl(guestToken: string): string {
  const origin = appOrigin();
  return `${origin}/order-confirmation?order=${encodeURIComponent(guestToken)}`;
}

/**
 * Exact SPEC Stage 1 #6 format built from server-saved order.
 * Omits empty lines (Discount, COD Fee, Size, Colour).
 * Keeps long carts short via token link without exposing personal data in URL.
 */
export function buildOrderWhatsAppMessage(
  order: Pick<
    Order,
    | 'order_number'
    | 'created_at'
    | 'subtotal'
    | 'discount'
    | 'shipping'
    | 'cod_fee'
    | 'total'
    | 'full_name'
    | 'phone'
    | 'line1'
    | 'line2'
    | 'city'
    | 'state'
    | 'pincode'
  > & { items: WhatsAppOrderItem[] },
  guestToken: string,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const dateLabel = order.created_at
    ? new Date(order.created_at).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleDateString('en-IN');

  const lines: string[] = [
    header,
    '*SHREEJI | New Order*',
    '',
    `*Order:* #${order.order_number}`,
    `*Date:* ${dateLabel}`,
    '',
    '*Items*',
  ];

  const isLongCart = order.items.length > 5;
  if (isLongCart) {
    const totalUnits = order.items.reduce((sum, i) => sum + i.quantity, 0);
    lines.push(
      `${order.items.length} products (${totalUnits} items). View full list: ${buildTokenTrackingUrl(guestToken)}`
    );
  } else {
    order.items.forEach((item, index) => {
      const parts: string[] = [item.name];
      if (item.size && item.size.trim()) parts.push(`Size ${item.size.trim()}`);
      if (item.colour && item.colour.trim()) parts.push(item.colour.trim());
      parts.push(`Qty ${item.quantity}`);
      parts.push(`₹${(item.price * item.quantity).toLocaleString('en-IN')}`);
      lines.push(`${index + 1}. ${parts.join(' | ')}`);
    });
  }

  lines.push('');
  lines.push(`Subtotal: ₹${order.subtotal.toLocaleString('en-IN')}`);
  if (order.discount > 0) {
    lines.push(`Discount: -₹${order.discount.toLocaleString('en-IN')}`);
  }
  lines.push(`Shipping: ${order.shipping === 0 ? 'Free' : `₹${order.shipping.toLocaleString('en-IN')}`}`);
  if ((order.cod_fee ?? 0) > 0) {
    lines.push(`COD Fee: ₹${Number(order.cod_fee).toLocaleString('en-IN')}`);
  }
  lines.push(`*Total: ₹${order.total.toLocaleString('en-IN')}*`);

  const addressParts = [order.line1, order.line2, order.city, order.state]
    .map((p) => (p ?? '').trim())
    .filter(Boolean);
  const fullAddress = addressParts.join(', ');

  lines.push('');
  lines.push(`*Name:* ${order.full_name}`);
  lines.push(`*Phone:* ${order.phone}`);
  lines.push(`*Address:* ${fullAddress}, ${order.pincode}`);
  lines.push('');
  lines.push('Please confirm my order.');

  return lines.join('\n');
}

/** 1. UPI reference shared (Customer -> Business or Admin confirmation context) */
export function buildUpiReferenceSharedMessage(
  orderNumber: string,
  utr: string,
  amount: number,
  guestToken: string,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  return [
    header,
    '*SHREEJI | UPI Payment Reference Shared*',
    '',
    `*Order:* #${orderNumber}`,
    `*Amount:* ₹${amount.toLocaleString('en-IN')}`,
    `*UPI UTR:* ${utr}`,
    `Order Link: ${buildTokenTrackingUrl(guestToken)}`,
    '',
    'Please verify payment and confirm the order.',
  ].join('\n');
}

/** 2. Custom design request */
export function buildCustomDesignRequestMessage(
  opts: {
    productName?: string;
    size?: string;
    colour?: string;
    placement?: string;
    notes?: string;
    phone?: string;
    email?: string;
  },
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const lines = [header, '*SHREEJI | Custom Design Request*', ''];
  if (opts.productName) lines.push(`*Piece:* ${opts.productName}`);
  if (opts.colour) lines.push(`*Colour:* ${opts.colour}`);
  if (opts.size) lines.push(`*Size:* ${opts.size}`);
  if (opts.placement) lines.push(`*Placement:* ${opts.placement.replace(/_/g, ' ')}`);
  if (opts.notes) lines.push(`*Notes:* ${opts.notes}`);
  if (opts.phone) lines.push(`*Phone:* ${opts.phone}`);
  if (opts.email) lines.push(`*Email:* ${opts.email}`);
  lines.push('');
  lines.push('Please share quote & 50% advance UPI payment link.');
  return lines.join('\n');
}

/** 3. Admin order confirmed */
export function buildAdminConfirmedMessage(
  orderNumber: string,
  customerName: string,
  guestToken?: string | null,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const lines = [
    header,
    '*SHREEJI | Order Confirmed*',
    '',
    `Namaste ${customerName},`,
    `Your order *#${orderNumber}* is confirmed and is now being prepared with care.`,
  ];
  if (guestToken) lines.push(`Track anytime: ${buildTokenTrackingUrl(guestToken)}`);
  return lines.join('\n');
}

/** 4. Admin dispatched */
export function buildAdminDispatchedMessage(
  orderNumber: string,
  customerName: string,
  courierName: string,
  trackingNumber: string,
  guestToken?: string | null,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const lines = [
    header,
    '*SHREEJI | Order Dispatched*',
    '',
    `Namaste ${customerName},`,
    `Your order *#${orderNumber}* has been dispatched.`,
  ];
  if (courierName.trim()) lines.push(`*Courier:* ${courierName.trim()}`);
  if (trackingNumber.trim()) lines.push(`*Tracking #:* ${trackingNumber.trim()}`);
  if (guestToken) lines.push(`Live status: ${buildTokenTrackingUrl(guestToken)}`);
  return lines.join('\n');
}

/** 5. Admin cancelled */
export function buildAdminCancelledMessage(
  orderNumber: string,
  customerName: string,
  reason: string,
  refundDue: boolean,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const lines = [
    header,
    '*SHREEJI | Order Cancelled*',
    '',
    `Namaste ${customerName},`,
    `Your order *#${orderNumber}* has been cancelled.`,
  ];
  if (reason.trim()) lines.push(`*Reason:* ${reason.trim()}`);
  if (refundDue) lines.push('Your payment is marked for refund and will be processed back shortly.');
  return lines.join('\n');
}

/** 6. Admin payment not verified (retry allowed) */
export function buildAdminPaymentNotVerifiedMessage(
  orderNumber: string,
  customerName: string,
  reason: string,
  guestToken?: string | null,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const lines = [
    header,
    '*SHREEJI | Payment Verification Update*',
    '',
    `Namaste ${customerName},`,
    `We could not verify your UPI payment for order *#${orderNumber}*.`,
  ];
  if (reason.trim()) lines.push(`*Reason:* ${reason.trim()}`);
  if (guestToken) {
    lines.push(`You can retry or submit the correct 12-digit UTR here: ${appOrigin()}/pay/${encodeURIComponent(guestToken)}`);
  }
  return lines.join('\n');
}

export function buildProductWhatsAppMessage(
  product: { name: string; colour?: string; price: number; sale_price?: number | null; slug: string },
  size: string,
  quantity: number,
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  const unit = product.sale_price != null && product.sale_price < product.price ? product.sale_price : product.price;
  const lineTotal = unit * quantity;
  const origin = appOrigin();
  const lines = [
    header,
    '*SHREEJI | Quick Product Inquiry*',
    '',
    `*Piece:* ${product.name}`,
  ];
  if (size.trim()) lines.push(`*Size:* ${size.trim()}`);
  if (product.colour?.trim()) lines.push(`*Colour:* ${product.colour.trim()}`);
  lines.push(`*Qty:* ${quantity}`);
  lines.push(`*Estimated Item Total:* ₹${lineTotal.toLocaleString('en-IN')}`);
  if (origin) lines.push(`Product Link: ${origin}/products/${encodeURIComponent(product.slug)}`);
  lines.push('', 'Please let me know availability and delivery details.');
  return lines.join('\n');
}

export function buildGeneralWhatsAppMessage(
  settings?: Pick<BusinessSettings, 'whatsapp_message_header'> | null
): string {
  const header = settings?.whatsapp_message_header?.trim() || DEFAULT_HEADER;
  return `${header}\n*SHREEJI Support*\n\nNamaste! I would like help with SHREEJI apparel.`;
}

/**
 * Triggers the Supabase `notify-dispatch` Edge Function immediately (non-blocking)
 * so queued Owner WhatsApp alerts & customer notifications dispatch right away
 * without waiting for the 5-minute background scheduler.
 */
export function triggerOwnerNotificationDispatch(): void {
  try {
    void supabase.functions.invoke('notify-dispatch', { method: 'POST' }).catch(() => undefined);
  } catch {
    // non-blocking
  }
}
