import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AccountPage } from '@/pages/SimplePages';
import { ContactPage } from '@/pages/ContentPages';
import { buildUpiUri } from '@/lib/upi';
import { buildOrderWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { evaluateShippingAndPincode } from '@/lib/cart';
import { normalizeOrderStatus, normalizePaymentStatus } from '@/lib/orderLookup';
import { scoreProductMatch } from '@/lib/search';
import { EMPTY_BUSINESS_SETTINGS, type BusinessSettings } from '@/lib/settings';
import type { Product } from '@/lib/products';

const dynamicSettings: { current: BusinessSettings } = {
  current: {
    ...EMPTY_BUSINESS_SETTINGS,
    upi_enabled: true,
    upi_vpa: 'initial@okaxis',
    upi_payee_name: 'SHREEJI STORE',
    upi_verified_merchant: true,
    whatsapp_enabled: true,
    whatsapp_number: '919800001111',
    whatsapp_message_header: '*॥ श्री राधारमणो विजयते ॥*',
    cod_enabled: true,
    cod_fee: 40,
    shipping_fee: 79,
    free_shipping_threshold: 999,
    support_email: 'support@shreeji-test.in',
    support_phone: '+91 9800001111',
    business_name: 'SHREEJI',
    business_address: 'Vrindavan Dham, UP',
    grievance_officer_name: 'Radha Priya',
    grievance_officer_contact: 'grievance@shreeji-test.in',
  },
};

vi.mock('@/lib/settings', async () => {
  const actual = await vi.importActual<typeof import('@/lib/settings')>('@/lib/settings');
  return {
    ...actual,
    useBusinessSettings: () => ({
      settings: dynamicSettings.current,
      loading: false,
      refresh: vi.fn(),
    }),
    useSiteSettings: () => actual.toSiteSettingsView(dynamicSettings.current),
  };
});

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    signInWithGoogle: vi.fn(),
    signInWithOtp: vi.fn(),
    resetPassword: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('@/lib/store-context', () => ({
  useStore: () => ({
    items: [],
    count: 0,
    subtotal: 0,
    wishlist: [],
    addToCart: vi.fn(),
    removeFromCart: vi.fn(),
    setQuantity: vi.fn(),
    clearCart: vi.fn(),
    toggleWishlist: vi.fn(),
    isWishlisted: () => false,
    cartOpen: false,
    setCartOpen: vi.fn(),
    toast: null,
  }),
}));

describe('Final QA: End-to-End Storefront & Settings Matrix', () => {
  it('supports Sign In, Create Account, Google OAuth & Password Reset UI without blocking storefront', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ external: { google: true } }), { status: 200 })
    );
    render(
      <MemoryRouter>
        <AccountPage />
      </MemoryRouter>
    );
    expect(await screen.findByRole('button', { name: /Continue with Google/i })).toBeTruthy();
    expect(screen.getByText(/Create Account/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Forgot password/i }));
    expect(screen.getByRole('button', { name: /Send Password Reset Link/i })).toBeTruthy();
    fetchSpy.mockRestore();
  });

  it('normalizes canonical order and payment states accurately for UPI retry, expiry & COD/RTO', () => {
    expect(normalizeOrderStatus('payment_verification')).toBe('pending');
    expect(normalizeOrderStatus('out_for_delivery')).toBe('shipped');
    expect(normalizePaymentStatus('failed')).toBe('rejected');
    expect(normalizePaymentStatus('pending', '412345678901')).toBe('pending_verification');
    expect(normalizePaymentStatus('pending', null)).toBe('unpaid');
    expect(normalizePaymentStatus('refund_due')).toBe('refund_due');
  });

  it('matches 1-letter product search queries accurately', () => {
    const p: Product = {
      id: 'p1',
      name: 'Radha Rani White Tee',
      slug: 'radha-rani-white-tee',
      description: 'Devotional tee',
      theme_line: 'Everyday grace',
      colour: 'White',
      colours: ['White'],
      price: 799,
      mrp: 999,
      sale_price: null,
      sale_starts_at: null,
      sale_ends_at: null,
      image_url: '',
      hover_image_url: '',
      is_demo: false,
      vrindavan_collection: false,
      audience: 'unisex',
      is_published: true,
      status: 'active',
      category_id: 'c1',
      design_story: '',
      shloka_text: '',
      shloka_transliteration: '',
      shloka_translation: '',
      shloka_source: '',
      fabric: '',
      gsm: null,
      fit: '',
      print_method: '',
      wash_care: '',
      country_of_origin: 'India',
      product_variants: [],
      categories: { id: 'c1', slug: 'tshirts', label: 'T-Shirts' },
    };
    expect(scoreProductMatch(p, 'r')).toBeGreaterThan(0);
    expect(scoreProductMatch(p, 'zzzzzz')).toBe(0);
  });

  it('propagates live business_settings changes (UPI ID, WhatsApp number, shipping fee) across QR, WA links & Contact/Policy info without rebuild', () => {
    dynamicSettings.current = {
      ...dynamicSettings.current,
      upi_vpa: 'newmerchant@icici',
      whatsapp_number: '919911223344',
      shipping_fee: 99,
      free_shipping_threshold: 1499,
      support_email: 'updated-care@shreeji.example',
    };

    const upiUri = buildUpiUri(
      dynamicSettings.current.upi_vpa,
      dynamicSettings.current.upi_payee_name,
      898,
      'SHREEJIQA1',
      'Order SHREEJI-QA-1'
    );
    expect(upiUri).toContain('pa=newmerchant%40icici');

    const waText = buildOrderWhatsAppMessage(
      {
        order_number: 'SHREEJI-QA-1',
        created_at: '2026-12-29T10:00:00Z',
        items: [{ name: 'Radha Tee', size: 'M', colour: 'Ivory', quantity: 1, price: 799 }],
        subtotal: 799,
        discount: 0,
        shipping: 99,
        cod_fee: 0,
        total: 898,
        full_name: 'Aarav',
        phone: '9876543210',
        line1: 'Temple Street',
        line2: '',
        city: 'Vrindavan',
        state: 'Uttar Pradesh',
        pincode: '281121',
      },
      'tok-qa-123',
      dynamicSettings.current
    );
    expect(waText).toContain('*॥ श्री राधारमणो विजयते ॥*');
    expect(waText).toContain('*SHREEJI | New Order*');
    expect(waText).not.toContain('Discount:');
    const waUrl = buildWhatsAppChatUrl(dynamicSettings.current.whatsapp_number, waText);
    expect(waUrl.startsWith('https://wa.me/919911223344?text=')).toBe(true);

    const shipCalc = evaluateShippingAndPincode(
      799,
      true,
      '281121',
      {
        shippingFee: dynamicSettings.current.shipping_fee,
        freeShippingThreshold: dynamicSettings.current.free_shipping_threshold,
      },
      dynamicSettings.current.pincode_rules
    );
    expect(shipCalc.shippingTotal).toBe(99);

    render(
      <MemoryRouter>
        <ContactPage />
      </MemoryRouter>
    );
    expect(screen.getByText('updated-care@shreeji.example')).toBeTruthy();
  });
});
