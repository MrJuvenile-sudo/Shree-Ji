import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  buildAdminCancelledMessage,
  buildAdminConfirmedMessage,
  buildAdminDispatchedMessage,
  buildAdminPaymentNotVerifiedMessage,
  buildCustomDesignRequestMessage,
  buildGeneralWhatsAppMessage,
  buildOrderWhatsAppMessage,
  buildProductWhatsAppMessage,
  buildUpiReferenceSharedMessage,
  buildWhatsAppChatUrl,
} from '@/lib/whatsapp';
import {
  isUploadedQrValid,
  isValidUpiVpa,
  isValidWhatsAppNumber,
  normalizeIndianPhoneDigits,
} from '@/lib/settings';
import { cartTotals, computeShipping } from '@/lib/cart';
import {
  lookupOrderResult,
  normalizeOrderStatus,
  normalizePaymentStatus,
  trackOrderByNumberAndPhone,
} from '@/lib/orderLookup';
import { buildUpiAppLink, buildUpiUri } from '@/lib/upi';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Stage 1 #6 — WhatsApp message templates & URL safety', () => {
  const baseOrder = {
    order_number: 'SHJ-2026-0042',
    created_at: '2026-12-29T07:00:00Z',
    subtotal: 1299,
    discount: 100,
    shipping: 79,
    cod_fee: 0,
    total: 1278,
    full_name: 'Meera Sharma',
    phone: '+91 98765 43210',
    line1: '12 Parikrama Marg',
    line2: 'Near Banke Bihari',
    city: 'Vrindavan',
    state: 'UP',
    pincode: '281121',
    items: [
      { name: 'Radha Rani Tee', size: 'M', colour: 'Ivory', quantity: 1, price: 799 },
      { name: 'Tulsi Mala Bag', size: '', colour: '', quantity: 1, price: 500 },
    ],
  };

  it('builds the exact New Order WhatsApp format and omits empty Discount/Size/Colour lines', () => {
    const msg = buildOrderWhatsAppMessage(
      { ...baseOrder, discount: 0, shipping: 0 },
      'a1b2c3d4-e5f6-47a8-99b0-c1d2e3f4a5b6'
    );
    expect(msg).toContain('*॥ श्री राधारमणो विजयते ॥*');
    expect(msg).toContain('*SHREEJI | New Order*');
    expect(msg).toContain('*Order:* #SHJ-2026-0042');
    expect(msg).toContain('1. Radha Rani Tee | Size M | Ivory | Qty 1 | ₹799');
    expect(msg).toContain('2. Tulsi Mala Bag | Qty 1 | ₹500');
    expect(msg).not.toContain('Discount:');
    expect(msg).toContain('Shipping: Free');
    expect(msg).toContain('*Total: ₹1,278*');
    expect(msg).toContain('*Name:* Meera Sharma');
    expect(msg).toContain('*Phone:* +91 98765 43210');
    expect(msg).toContain('281121');
    expect(msg).toContain('Please confirm my order.');
  });

  it('shortens carts with more than 5 items using random guest_token link without leaking personal data in URL', () => {
    const longItems = Array.from({ length: 6 }, (_, i) => ({
      name: `Devotional Tee ${i + 1}`,
      size: 'L',
      colour: 'Maroon',
      quantity: 1,
      price: 599,
    }));
    const token = '11111111-2222-4333-8444-555555555555';
    const msg = buildOrderWhatsAppMessage({ ...baseOrder, items: longItems }, token);
    expect(msg).toContain(`order=${encodeURIComponent(token)}`);
    expect(msg).not.toContain('6. Devotional Tee 6');
    expect(msg).not.toContain(`order=${encodeURIComponent(baseOrder.order_number)}`);
  });

  it('builds wa.me URL with encodeURIComponent and returns empty when WhatsApp number is empty/invalid', () => {
    expect(buildWhatsAppChatUrl('', 'Namaste')).toBe('');
    expect(buildWhatsAppChatUrl('1234', 'Namaste')).toBe('');
    const url = buildWhatsAppChatUrl('98765 43210', 'Order #1 & 100% ready');
    expect(url).toBe('https://wa.me/919876543210?text=Order%20%231%20%26%20100%25%20ready');
  });

  it('builds all 6 admin/customer templates + product inquiry + general message', () => {
    expect(buildUpiReferenceSharedMessage('SHJ-101', '428391029384', 999, 'tok-uuid')).toContain(
      '428391029384'
    );
    expect(
      buildCustomDesignRequestMessage({
        productName: 'Kurta',
        colour: 'Ivory',
        size: 'M',
        placement: 'Front',
        notes: 'Flute motif',
      })
    ).toContain('Flute motif');
    expect(buildAdminConfirmedMessage('SHJ-101', 'Meera', 'tok-uuid')).toContain('confirmed');
    expect(
      buildAdminDispatchedMessage('SHJ-101', 'Meera', 'Delhivery', 'DLV999', 'tok-uuid')
    ).toContain('DLV999');
    expect(buildAdminCancelledMessage('SHJ-101', 'Meera', 'Requested by customer', true)).toContain(
      'refund'
    );
    expect(
      buildAdminPaymentNotVerifiedMessage('SHJ-101', 'Meera', 'UTR mismatch', 'tok-uuid')
    ).toContain('UTR mismatch');
    expect(
      buildProductWhatsAppMessage({ name: 'Radhe Hoodie', price: 1499, slug: 'radhe-hoodie' }, 'L', 1)
    ).toContain('Radhe Hoodie');
    expect(buildGeneralWhatsAppMessage({ whatsapp_message_header: '*Custom Header*' })).toContain(
      '*Custom Header*'
    );
  });
});

describe('Stage 1 #5 & #10 — Business settings, UPI validation & QR mismatch guard', () => {
  it('validates UPI VPA and WhatsApp numbers strictly', () => {
    expect(isValidUpiVpa('shreeji@hdfcbank')).toBe(true);
    expect(isValidUpiVpa('bad vpa@upi')).toBe(false);
    expect(isValidUpiVpa('not-a-vpa')).toBe(false);

    expect(normalizeIndianPhoneDigits('+91 98765-43210')).toBe('919876543210');
    expect(isValidWhatsAppNumber('9876543210')).toBe(true);
    expect(isValidWhatsAppNumber('919876543210')).toBe(true);
    expect(isValidWhatsAppNumber('12345')).toBe(false);
  });

  it('auto-disables uploaded QR image whenever its bound VPA does not match current VPA', () => {
    expect(
      isUploadedQrValid({
        upi_qr_path: 'payment-qr/qr.png',
        upi_qr_vpa: 'old@sbi',
        upi_vpa: 'new@hdfc',
      })
    ).toBe(false);
    expect(
      isUploadedQrValid({
        upi_qr_path: 'payment-qr/qr.png',
        upi_qr_vpa: 'Shreeji@HDFC',
        upi_vpa: 'shreeji@hdfc',
      })
    ).toBe(true);
    expect(
      isUploadedQrValid({
        upi_qr_path: '',
        upi_qr_vpa: 'shreeji@hdfc',
        upi_vpa: 'shreeji@hdfc',
      })
    ).toBe(false);
  });

  it('builds valid UPI payment URI & app deep links', () => {
    const uri = buildUpiUri('shreeji@hdfc', 'SHREEJI', 899, 'SHJ01', 'Order SHJ-01');
    expect(uri.startsWith('upi://pay?')).toBe(true);
    expect(uri).toContain('pa=shreeji%40hdfc');
    expect(uri).toContain('am=899');
    expect(uri).toContain('cu=INR');

    expect(buildUpiAppLink('gpay', 'shreeji@hdfc', 'SHREEJI', 899, 'SHJ01', 'SHJ-01')).toMatch(
      /^tez:\/\/upi\/pay\?/
    );
    expect(buildUpiAppLink('phonepe', 'shreeji@hdfc', 'SHREEJI', 899, 'SHJ01', 'SHJ-01')).toMatch(
      /^phonepe:\/\/pay\?/
    );
  });
});

describe('Stage 1 #3, #4, #5 — Shipping calculation, canonical states & order tracking guards', () => {
  it('computes shipping and totals dynamically from admin rules', () => {
    const rules = { shippingFee: 99, freeShippingThreshold: 1499 };
    expect(computeShipping(1000, true, rules)).toBe(99);
    expect(computeShipping(1499, true, rules)).toBe(0);
    expect(computeShipping(0, false, rules)).toBe(0);

    const res = cartTotals(
      [{ productId: '1', variantId: 'v1', slug: 's', name: 'Tee', sku: 'S1', imageUrl: '', size: 'M', price: 600, mrp: 600, maxStock: 10, quantity: 2 }],
      rules
    );
    expect(res.subtotal).toBe(1200);
    expect(res.shipping).toBe(99);
    expect(res.total).toBe(1299);
  });

  it('normalizes legacy and canonical order & payment statuses', () => {
    expect(normalizeOrderStatus('new')).toBe('pending');
    expect(normalizeOrderStatus('printing')).toBe('confirmed');
    expect(normalizeOrderStatus('out_for_delivery')).toBe('shipped');
    expect(normalizeOrderStatus('refunded')).toBe('returned');

    expect(normalizePaymentStatus('authorized')).toBe('pending_verification');
    expect(normalizePaymentStatus('pending', '428391029384')).toBe('pending_verification');
    expect(normalizePaymentStatus('pending', null)).toBe('unpaid');
    expect(normalizePaymentStatus('captured')).toBe('paid');
    expect(normalizePaymentStatus('failed')).toBe('rejected');
    expect(normalizePaymentStatus('refund_due')).toBe('refund_due');
  });

  it('validates track order input and handles 429 rate limits cleanly', async () => {
    expect(await lookupOrderResult('bad-id')).toEqual({ status: 'not_found' });
    expect(await trackOrderByNumberAndPhone('   ', '9876543210')).toEqual({ status: 'not_found' });
    expect(await trackOrderByNumberAndPhone('SHJ-1', '12345')).toEqual({ status: 'not_found' });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ error: 'rate limit' }), { status: 429 }));

    const outcome = await trackOrderByNumberAndPhone('  #shj-1001 ', '+91 98765-43210');
    expect(outcome.status).toBe('rate_limited');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body));
    expect(body).toEqual({ order_number: 'shj-1001', phone: '9876543210' });
  });
});
