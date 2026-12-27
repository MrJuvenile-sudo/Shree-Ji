import type { Order } from '@/lib/orderLookup';
import { effectivePrice, type Product } from '@/lib/products';

const inr = (n: number) => `Rs. ${n.toLocaleString('en-IN')}`;

export function normalizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildWhatsAppChatUrl(rawNumber: string, message: string): string {
  const wa = normalizeWhatsAppNumber(rawNumber);
  if (!wa) return '';
  return `https://wa.me/${wa}?text=${encodeURIComponent(message)}`;
}

export function buildGeneralWhatsAppMessage(): string {
  return [
    '*RADHE RADHE | SHREEJI - Divine Craft, Timeless Grace*',
    '--------------------------------',
    'Hello SHREEJI Team,',
    '',
    'I am exploring your devotional collection and would love personalized assistance with:',
    '- Product selection & sizing',
    '- Current festive offers',
    '- Placing an order',
    '',
    'Please share the details when convenient. Radhe Radhe!',
  ].join('\n');
}

export function buildOrderWhatsAppMessage(order: Order, token: string): string {
  const itemLines = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. *${item.name}*\n   Size: ${item.size}  |  Qty: ${item.quantity}  |  Amount: *${inr(item.price * item.quantity)}*`
    )
    .join('\n');

  const paymentLabel =
    order.payment_method === 'whatsapp'
      ? 'WhatsApp Priority Confirmation'
      : order.payment_method === 'cod'
        ? 'Cash on Delivery (COD)'
        : 'UPI Payment';

  const lines = [
    '*RADHE RADHE | NEW ORDER CONFIRMED ON SHREEJI*',
    '--------------------------------',
    `*Order Number:* ${order.order_number}`,
    `*Payment Mode:* ${paymentLabel}`,
    `*Total Payable:* *${inr(order.total)}*`,
    '',
    '*SELECTED PIECES*',
    itemLines,
    '',
    '*BILL SUMMARY*',
    `- Subtotal: ${inr(order.subtotal)}`,
    ...(order.discount > 0
      ? [`- Coupon Savings${order.coupon_code ? ` (${order.coupon_code})` : ''}: -${inr(order.discount)}`]
      : []),
    `- Shipping: ${order.shipping === 0 ? 'FREE (Priority)' : inr(order.shipping)}`,
    `- *Grand Total: ${inr(order.total)}*`,
    '',
    '*DELIVERY ADDRESS*',
    `*Name:* ${order.full_name}`,
    `*Mobile:* +91 ${order.phone}`,
    `*Address:* ${order.line1}${order.line2 ? `, ${order.line2}` : ''}`,
    `${order.city}, ${order.state} - ${order.pincode}`,
    '',
    '*LIVE ORDER & TRACKING LINK*',
    `${window.location.origin}/track-order?order=${token}`,
    '--------------------------------',
    'Thank you for choosing *SHREEJI* — Bhakti in every thread.',
    'Please confirm my order and share the dispatch timeline. Radhe Radhe!',
  ];

  return lines.join('\n');
}

export function buildProductWhatsAppMessage(
  product: Product,
  size: string,
  quantity: number
): string {
  const unitPrice = effectivePrice(product);
  const total = unitPrice * quantity;

  return [
    '*RADHE RADHE | PRIORITY ORDER REQUEST - SHREEJI*',
    '--------------------------------',
    'I would like to order this devotional piece:',
    '',
    `*Product:* ${product.name}`,
    `*Colour:* ${product.colour}`,
    `*Size:* ${size}`,
    `*Quantity:* ${quantity}`,
    `*Price:* ${inr(unitPrice)} x ${quantity} = *${inr(total)}*`,
    '',
    `*Product Link:* ${window.location.origin}/products/${product.slug}`,
    '--------------------------------',
    'Please help me confirm this order and share delivery details. Radhe Radhe!',
  ].join('\n');
}
