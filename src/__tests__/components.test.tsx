import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockUseBusinessSettings = vi.fn();
const mockLookupOrderResult = vi.fn();
const mockTrackOrder = vi.fn();
const mockFetchProducts = vi.fn();
const mockFetchCategories = vi.fn();
const mockFetchHomepageContent = vi.fn();
const mockFetchPublishedVerses = vi.fn();
const mockFetchPublishedDivineNames = vi.fn();
const mockFetchActiveMedia = vi.fn();
const mockFetchActiveCampaigns = vi.fn();

vi.mock('@/lib/settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/settings')>();
  return {
    ...actual,
    useBusinessSettings: () => mockUseBusinessSettings(),
  };
});

vi.mock('@/lib/orderLookup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/orderLookup')>();
  return {
    ...actual,
    lookupOrderResult: (...args: unknown[]) => mockLookupOrderResult(...args),
    trackOrderByNumberAndPhone: (...args: unknown[]) => mockTrackOrder(...args),
  };
});

vi.mock('@/lib/products', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/products')>();
  return {
    ...actual,
    fetchProducts: (...args: unknown[]) => mockFetchProducts(...args),
    fetchCategories: (...args: unknown[]) => mockFetchCategories(...args),
    productImageUrl: (p: string) => p || '',
  };
});

vi.mock('@/lib/homepageContent', () => ({
  fetchHomepageContent: (...args: unknown[]) => mockFetchHomepageContent(...args),
}));

vi.mock('@/lib/content', () => ({
  fetchPublishedVerses: (...args: unknown[]) => mockFetchPublishedVerses(...args),
  fetchPublishedDivineNames: (...args: unknown[]) => mockFetchPublishedDivineNames(...args),
  fetchActiveMedia: (...args: unknown[]) => mockFetchActiveMedia(...args),
  createMediaUrl: (p: string) => p,
}));

vi.mock('@/lib/campaigns', () => ({
  fetchActiveCampaigns: (...args: unknown[]) => mockFetchActiveCampaigns(...args),
  campaignBannerUrl: (p: string) => p,
  campaignWindowLabel: () => '',
  isCampaignLive: () => false,
  resolveCampaignProducts: () => [],
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: { ok: true }, error: null }),
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: null, loading: false, signOut: vi.fn() }),
}));

vi.mock('@/lib/store-context', () => ({
  useStore: () => ({
    cart: [],
    wishlist: [],
    toggleWishlist: vi.fn(),
    isWishlisted: () => false,
    addToCart: vi.fn(),
    shippingRules: { shippingFee: 79, freeThreshold: 999 },
  }),
}));

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,MOCKQR'),
  },
}));

import HomePage from '@/pages/HomePage';
import { SocialIcons } from '@/components/Logo';
import { TrackOrderPage } from '@/pages/OrderPages';
import { PaymentPage } from '@/pages/PaymentPage';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EMPTY_BUSINESS_SETTINGS } from '@/lib/settings';

const defaultSettings = {
  ...EMPTY_BUSINESS_SETTINGS,
  upi_enabled: true,
  upi_vpa: 'shreeji@hdfcbank',
  upi_payee_name: 'SHREEJI',
  upi_verified_merchant: false,
  whatsapp_enabled: true,
  whatsapp_number: '919876543210',
  social_links: {
    instagram: 'https://instagram.com/shreeji',
    facebook: '#',
    youtube: '',
    whatsapp: '',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUseBusinessSettings.mockReturnValue({ settings: defaultSettings, loading: false, refresh: vi.fn() });
  mockFetchProducts.mockResolvedValue([]);
  mockFetchCategories.mockResolvedValue([]);
  mockFetchPublishedDivineNames.mockResolvedValue([]);
  mockFetchActiveMedia.mockResolvedValue({});
  mockFetchActiveCampaigns.mockResolvedValue([]);
});

describe('Stage 1 #8 & #9 — Homepage zero-flash & storefront cleanup', () => {
  it('shows skeleton before devotional content loads (no default hero text flash) and hides empty Vrindavan section', async () => {
    let resolveHomepage!: (v: unknown) => void;
    let resolveVerses!: (v: unknown) => void;
    mockFetchHomepageContent.mockReturnValue(new Promise((r) => { resolveHomepage = r; }));
    mockFetchPublishedVerses.mockReturnValue(new Promise((r) => { resolveVerses = r; }));

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    // Before homepage/verses load, default Sanskrit line must NOT flash
    expect(screen.queryByText(/राधे राधे/)).not.toBeInTheDocument();
    expect(screen.queryByText(/राधारमणो विजयते/)).not.toBeInTheDocument();

    resolveHomepage({
      hero: {
        eyebrow: '॥ श्री राधारमणो विजयते ॥',
        headline: 'Divine Craft',
        subtitle: 'Devotional clothing.',
        primary_cta: 'Shop Now',
        secondary_cta: 'Vrindavan',
      },
      collectionsSection: {},
      collectionCards: [],
      editSection: {},
      styleSection: {},
      styleCards: [],
      customizeSection: {},
      vrindavanSection: { eyebrow: 'Vrindavan', title: 'Vrindavan Collection' },
      vrindavanPage: {},
      whySection: {},
      whyCards: [],
      newsletter: {},
    });
    resolveVerses({ hero_verse: null, story_verse: null, vrindavan_verse: null });

    await waitFor(() => {
      expect(screen.getByText('॥ श्री राधारमणो विजयते ॥')).toBeInTheDocument();
    });
    expect(screen.queryByText(/The collection is being prepared/i)).not.toBeInTheDocument();
  });

  it('omits empty and "#" social links cleanly', () => {
    render(
      <MemoryRouter>
        <SocialIcons />
      </MemoryRouter>
    );
    expect(screen.getByLabelText('SHREEJI on Instagram')).toHaveAttribute('href', 'https://instagram.com/shreeji');
    expect(screen.queryByLabelText('SHREEJI on Facebook')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('SHREEJI on YouTube')).not.toBeInTheDocument();
    expect(screen.getByLabelText('SHREEJI on WhatsApp')).toBeInTheDocument();
  });
});

describe('Stage 1 #3 — Track Order form (order number + phone)', () => {
  it('submits trimmed order number + phone and shows courier/timeline or clear not-found', async () => {
    const foundOutcome = {
      status: 'found' as const,
      order: {
        id: 'ord-1',
        guest_token: '11111111-2222-4333-8444-555555555555',
        order_number: 'SHJ-2026-0007',
        status: 'shipped',
        payment_status: 'paid',
        payment_method: 'upi',
        payment_reference: '123456789012',
        full_name: 'Asha Devi',
        phone: '9876543210',
        line1: '10 Temple Road',
        line2: null,
        city: 'Mathura',
        state: 'UP',
        pincode: '281001',
        subtotal: 999,
        discount: 0,
        shipping: 0,
        total: 999,
        coupon_code: null,
        courier_name: 'BlueDart',
        tracking_number: 'BD1234567',
        created_at: '2026-12-29T05:00:00Z',
        items: [
          { name: 'Radhe Tee', slug: 'radhe-tee', size: 'M', sku: 'RT-M', image_url: '', price: 999, mrp: 999, quantity: 1 },
        ],
        events: [{ status: 'shipped', note: 'Dispatched via BlueDart', occurred_at: '2026-12-29T08:00:00Z' }],
      },
    };
    mockTrackOrder.mockResolvedValueOnce(foundOutcome);
    mockLookupOrderResult.mockResolvedValue(foundOutcome);

    render(
      <MemoryRouter initialEntries={['/track']}>
        <TrackOrderPage />
      </MemoryRouter>
    );

    const orderInput = screen.getByLabelText(/Order number/i);
    const phoneInput = screen.getByLabelText(/Mobile Number/i);
    fireEvent.change(orderInput, { target: { value: '  #shj-2026-0007 ' } });
    fireEvent.change(phoneInput, { target: { value: '98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: /^Track$/i }));

    await waitFor(() => {
      expect(screen.getByText(/BD1234567/)).toBeInTheDocument();
    });
    expect(mockTrackOrder).toHaveBeenCalledWith('#shj-2026-0007', '9876543210');
    expect(screen.getByText('BlueDart')).toBeInTheDocument();
    expect(screen.getByText('Dispatched via BlueDart')).toBeInTheDocument();
  });
});

describe('Stage 1 #2, #4, #5 — Dedicated UPI PaymentPage states', () => {
  const token = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const basePaymentOrder = {
    id: 'ord-upi-1',
    guest_token: token,
    order_number: 'SHJ-2026-0099',
    status: 'pending',
    payment_status: 'unpaid',
    payment_method: 'upi',
    payment_reference: null,
    payment_rejection_reason: null,
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    full_name: 'Keshav',
    phone: '9876543210',
    line1: '5 Vrindavan Lane',
    line2: null,
    city: 'Vrindavan',
    state: 'UP',
    pincode: '281121',
    subtotal: 799,
    discount: 0,
    shipping: 0,
    total: 799,
    coupon_code: null,
    courier_name: '',
    tracking_number: '',
    created_at: '2026-12-29T05:00:00Z',
    items: [],
    events: [],
  };

  it('creates QR only when tapped, hides app buttons when merchant unverified, and never renders a fake simulate button', async () => {
    mockLookupOrderResult.mockResolvedValue({ status: 'found', order: basePaymentOrder });

    render(
      <MemoryRouter initialEntries={[`/pay/${token}`]}>
        <Routes>
          <Route path="/pay/:token" element={<PaymentPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Order #SHJ-2026-0099/i)).toBeInTheDocument();
    });

    // No QR yet before tap; no Simulate button; no GPay/PhonePe buttons because upi_verified_merchant=false
    expect(screen.queryByAltText(/UPI QR code/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Simulate payment/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pay with Google Pay/i)).not.toBeInTheDocument();

    const genBtn = screen.getByRole('button', { name: /Generate.*QR/i });
    fireEvent.click(genBtn);
    await waitFor(() => {
      expect(screen.getByAltText(/UPI QR code/i)).toBeInTheDocument();
    });
  });

  it('displays clear rejection reason and allows retry when payment_status is rejected', async () => {
    mockLookupOrderResult.mockResolvedValue({
      status: 'found',
      order: {
        ...basePaymentOrder,
        payment_status: 'rejected',
        payment_rejection_reason: 'UTR not received in bank statement',
      },
    });

    render(
      <MemoryRouter initialEntries={[`/pay/${token}`]}>
        <Routes>
          <Route path="/pay/:token" element={<PaymentPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/UTR not received in bank statement/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/12-Digit UPI Reference/i)).toBeInTheDocument();
  });

  it('displays clear Expired state without allowing payment when expired', async () => {
    mockLookupOrderResult.mockResolvedValue({
      status: 'found',
      order: {
        ...basePaymentOrder,
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      },
    });

    render(
      <MemoryRouter initialEntries={[`/pay/${token}`]}>
        <Routes>
          <Route path="/pay/:token" element={<PaymentPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Payment Window Expired/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Generate.*QR/i })).not.toBeInTheDocument();
  });
});

describe('Stage 1 #4 — Branded ConfirmDialog replaces browser prompt/confirm', () => {
  it('requires a reason before confirming when requireReason=true', async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Cancel order?"
        confirmLabel="Confirm Cancel"
        requireReason
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Wrong size ordered' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancel' }));
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledWith('Wrong size ordered');
    });
  });
});

describe('Homepage hero decoupling & SWR fast render', () => {
  it('renders hero text immediately when homepage content resolves even while catalog fetch is still pending', async () => {
    localStorage.clear();
    mockFetchProducts.mockReturnValue(new Promise(() => undefined));
    mockFetchCategories.mockResolvedValue([]);
    mockFetchHomepageContent.mockResolvedValue({
      hero: {
        eyebrow: '॥ श्री राधारमणो विजयते ॥',
        title: null,
        subtitle: null,
      },
      collectionsSection: { eyebrow: null, title: null, description: null },
      collectionCards: [],
      editSection: { eyebrow: null, title: null, description: null },
      customizeSection: {
        eyebrow: null,
        title: null,
        description: null,
        preview_line_1: null,
        preview_line_2: null,
      },
      styleSection: { eyebrow: null, title: null, description: null },
      styleCards: [],
      vrindavanSection: { eyebrow: null, title: null, description: null, cta: null },
      whySection: { eyebrow: null, title: null, description: null },
      whyCards: [],
      newsletter: { eyebrow: null, title: null, description: null, consent_note: null },
    });

    const { unmount } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('॥ श्री राधारमणो विजयते ॥')).toBeInTheDocument();
    });
    unmount();
    localStorage.clear();
  });
});
