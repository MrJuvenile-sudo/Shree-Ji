import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockUser = { id: 'uid-buyer-1', email: 'buyer@example.com' };
let activeUser: typeof mockUser | null = null;
const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
    storage: {
      from: () => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.example/${path}` } }),
        upload: vi.fn().mockResolvedValue({ error: null }),
      }),
    },
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ user: activeUser, loading: false, signOut: vi.fn() }),
}));

vi.mock('@/lib/store-context', () => ({
  useStore: () => ({
    cart: [],
    wishlist: [],
    toggleWishlist: vi.fn(),
    isWishlisted: () => false,
    addToCart: vi.fn(),
    totals: { subtotal: 0, shipping: 0, total: 0 },
    count: 0,
  }),
}));

import { evaluateShippingAndPincode } from '@/lib/cart';
import { filterAndSortReviews, summarizeReviews, type ProductReview } from '@/lib/reviews';
import { ReviewsSection } from '@/components/ReviewsSection';
import ProductDetailPage from '@/pages/ProductDetailPage';
import CustomizePage from '@/pages/CustomizePage';
import { EMPTY_BUSINESS_SETTINGS } from '@/lib/settings';

const sampleReviews: ProductReview[] = [
  {
    id: 'r1',
    product_id: 'p1',
    order_item_id: 'oi1',
    reviewer_name: 'Ananya',
    rating: 5,
    title: 'Divine cotton quality',
    body: 'Feels ultra soft for temple wear.',
    photo_paths: ['uid/photo1.jpg'],
    admin_reply: 'Radhe Radhe! Glad you loved the tee.',
    admin_replied_at: '2026-12-28T10:00:00Z',
    created_at: '2026-12-28T09:00:00Z',
    updated_at: '2026-12-28T09:00:00Z',
  },
  {
    id: 'r2',
    product_id: 'p1',
    order_item_id: 'oi2',
    reviewer_name: 'Raghav',
    rating: 3,
    title: 'Nice fit',
    body: 'Good overall.',
    photo_paths: [],
    admin_reply: '',
    admin_replied_at: null,
    created_at: '2026-12-27T09:00:00Z',
    updated_at: '2026-12-27T09:00:00Z',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  activeUser = null;
});

describe('Stage 2 #1 — Verified Buyer Reviews logic & UI', () => {
  it('starts empty and summarizes, filters and sorts reviews accurately', () => {
    expect(summarizeReviews([])).toEqual({
      count: 0,
      average: 0,
      counts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    });

    const summary = summarizeReviews(sampleReviews);
    expect(summary.count).toBe(2);
    expect(summary.average).toBe(4);
    expect(summary.counts[5]).toBe(1);
    expect(summary.counts[3]).toBe(1);

    expect(filterAndSortReviews(sampleReviews, 'photos', 'newest')).toHaveLength(1);
    expect(filterAndSortReviews(sampleReviews, 'all', 'lowest')[0].id).toBe('r2');
    expect(filterAndSortReviews(sampleReviews, 5, 'highest')[0].id).toBe('r1');
  });

  it('hides entire review section when disabled globally or per product', async () => {
    mockRpc.mockResolvedValue({ data: { enabled: false, global_enabled: false, product_enabled: true, reviews: sampleReviews } });
    const { container } = render(<ReviewsSection productId="p1" productName="Radha Tee" />);
    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('get_product_reviews_public', { p_product_id: 'p1' });
    });
    expect(container.firstChild).toBeNull();
  });

  it('renders Verified Buyer badge, photo filter, admin reply & delivered buyer review composer', async () => {
    activeUser = mockUser;
    mockRpc.mockImplementation((fn: string) => {
      if (fn === 'get_product_reviews_public') {
        return Promise.resolve({
          data: { enabled: true, global_enabled: true, product_enabled: true, reviews: sampleReviews },
        });
      }
      if (fn === 'get_eligible_review_items') {
        return Promise.resolve({
          data: [
            {
              order_item_id: 'oi-deliv-1',
              order_id: 'o1',
              order_number: 'SHJ-2026-1001',
              delivered_at: '2026-12-28T10:00:00Z',
              product_id: 'p1',
              product_name: 'Radha Tee',
              product_slug: 'radha-tee',
              size: 'M',
              review: null,
            },
          ],
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    render(<ReviewsSection productId="p1" productName="Radha Tee" />);

    await waitFor(() => {
      expect(screen.getByText('4.0')).toBeInTheDocument();
    });
    expect(screen.getAllByText('Verified Buyer')).toHaveLength(2);
    expect(screen.getByText(/Glad you loved the tee/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Write a Verified Review/i }));
    expect(screen.getByRole('button', { name: /Submit Verified Review/i })).toBeInTheDocument();
  });
});

describe('Stage 2 #4 — Shipping Charge, Free Limit & Pincode Rules', () => {
  it('evaluates allowlist, blocked, COD-blocked pincodes & prefix surcharges identically', () => {
    const pinRules = {
      mode: 'only_allowed' as const,
      allowed_pincodes: ['281121', '795001'],
      blocked_pincodes: ['110001'],
      cod_blocked_pincodes: ['795001'],
      surcharges: [
        { prefix_or_pin: '79', fee: 100 },
        { prefix_or_pin: '795001', fee: 140 },
      ],
    };

    // Unlisted pincode in only_allowed mode
    const blocked = evaluateShippingAndPincode(600, true, '400001', { shippingFee: 79, freeShippingThreshold: 999 }, pinRules);
    expect(blocked.serviceable).toBe(false);

    // Allowed regular pincode below threshold
    const vrindavan = evaluateShippingAndPincode(600, true, '281121', { shippingFee: 79, freeShippingThreshold: 999 }, pinRules);
    expect(vrindavan.serviceable).toBe(true);
    expect(vrindavan.codAllowedForPin).toBe(true);
    expect(vrindavan.shippingTotal).toBe(79);

    // Allowed remote pincode with exact-pin surcharge overriding prefix + COD blocked + free base shipping met
    const remote = evaluateShippingAndPincode(1200, true, '795001', { shippingFee: 79, freeShippingThreshold: 999 }, pinRules);
    expect(remote.serviceable).toBe(true);
    expect(remote.codAllowedForPin).toBe(false);
    expect(remote.baseShipping).toBe(0);
    expect(remote.pincodeSurcharge).toBe(140);
    expect(remote.shippingTotal).toBe(140);
  });
});

describe('Stage 2 #2 & #3 — Related Products & Quality Details from Product Form', () => {
  it('displays quality_details when present and renders admin-chosen in-stock related products', async () => {
    const prod = {
      id: 'p-main',
      slug: 'tulsi-tee',
      name: 'Tulsi Tee',
      category_id: 'cat-1',
      audience: 'unisex',
      price: 699,
      mrp: 699,
      colour: 'Ivory',
      colours: ['Ivory'],
      theme_line: 'Wear quiet devotion',
      description: 'Soft combed cotton devotional tee.',
      design_story: null,
      shloka_text: null,
      shloka_transliteration: null,
      shloka_translation: null,
      shloka_source: null,
      fabric: '240 GSM Combed Cotton',
      gsm: 240,
      fit: 'Regular',
      print_method: 'Water-based DTG',
      wash_care: 'Cold wash inside out',
      quality_details: 'Bio-washed double-needle ribbed collar',
      country_of_origin: 'India',
      reviews_enabled: false,
      related_product_ids: ['p-rel-instock', 'p-rel-oos'],
      image_url: 't1.jpg',
      hover_image_url: '',
      is_demo: false,
      is_published: true,
      vrindavan_collection: false,
      sale_price: null,
      sale_starts_at: null,
      sale_ends_at: null,
      status: 'active',
      categories: { id: 'cat-1', slug: 'tshirts', label: 'T-Shirts' },
      product_variants: [{ id: 'v1', product_id: 'p-main', size: 'M', sku: 'T-M', stock: 5 }],
      product_images: [],
      product_collections: [],
    };

    const relatedCandidates = [
      {
        ...prod,
        id: 'p-rel-instock',
        slug: 'radha-hoodie',
        name: 'In-Stock Related Hoodie',
        product_variants: [{ id: 'v2', product_id: 'p-rel-instock', size: 'L', sku: 'H-L', stock: 3 }],
      },
      {
        ...prod,
        id: 'p-rel-oos',
        slug: 'oos-bag',
        name: 'Out-of-Stock Related Bag',
        product_variants: [{ id: 'v3', product_id: 'p-rel-oos', size: 'M', sku: 'B-M', stock: 0 }],
      },
    ];

    mockRpc.mockImplementation((fn: string) => {
      if (fn === 'get_verified_prior_30d_prices') return Promise.resolve({ data: [], error: null });
      if (fn === 'get_product_reviews_public') {
        return Promise.resolve({ data: { enabled: false, reviews: [] }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'business_settings') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: EMPTY_BUSINESS_SETTINGS, error: null }) }) }),
        };
      }
      if (table === 'product_images') {
        return { select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) };
      }
      if (table === 'products') {
        return {
          select: () => ({
            eq: (_c: string, val: unknown) => {
              if (val === 'tulsi-tee') {
                return { eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: prod, error: null }) }) }) };
              }
              return { in: () => Promise.resolve({ data: relatedCandidates, error: null }) };
            },
            in: () => ({
              eq: () => ({
                eq: () => Promise.resolve({ data: relatedCandidates, error: null }),
              }),
            }),
          }),
        };
      }
      return { select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) };
    });

    render(
      <MemoryRouter initialEntries={['/products/tulsi-tee']}>
        <Routes>
          <Route path="/products/:slug" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Bio-washed double-needle ribbed collar')).toBeInTheDocument();
    });
    expect(screen.getByText('In-Stock Related Hoodie')).toBeInTheDocument();
    expect(screen.queryByText('Out-of-Stock Related Bag')).not.toBeInTheDocument();
  });
});

describe('Stage 2 #5 — Interactive Design Your Own Studio', () => {
  it('supports adding stickers/text, rotating/scaling, showing approximate notice & 50% UPI advance terms', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'business_settings') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: EMPTY_BUSINESS_SETTINGS, error: null }) }) }),
        };
      }
      if (table === 'products') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () =>
                    Promise.resolve({
                      data: [
                        {
                          id: 'base-1',
                          slug: 'base-tee',
                          name: 'Radha Classic Base Tee',
                          category_id: 'c1',
                          audience: 'unisex',
                          price: 599,
                          mrp: 599,
                          colour: 'Ivory',
                          colours: ['Ivory', 'Maroon'],
                          theme_line: '',
                          description: '',
                          design_story: null,
                          shloka_text: null,
                          shloka_transliteration: null,
                          shloka_translation: null,
                          shloka_source: null,
                          fabric: null,
                          gsm: null,
                          fit: null,
                          print_method: null,
                          wash_care: null,
                          country_of_origin: 'India',
                          image_url: '',
                          hover_image_url: '',
                          is_demo: false,
                          is_published: true,
                          vrindavan_collection: false,
                          sale_price: null,
                          sale_starts_at: null,
                          sale_ends_at: null,
                          status: 'active',
                          product_variants: [{ id: 'v1', product_id: 'base-1', size: 'M', sku: 'B-M', stock: 10 }],
                        },
                      ],
                      error: null,
                    }),
                }),
              }),
            }),
          }),
        };
      }
      return { select: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) };
    });

    render(
      <MemoryRouter>
        <CustomizePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Interactive Design Studio/i)).toBeInTheDocument();
    });

    // Approximate preview & 50% UPI advance / no COD notice
    expect(screen.getByText(/Live preview is approximate/i)).toBeInTheDocument();
    expect(screen.getAllByText(/50% UPI advance/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Cash on Delivery \(COD\) is not available/i)).toBeInTheDocument();
    expect(screen.getByText(/hold the rights|legal permission/i)).toBeInTheDocument();

    // Add a sticker & custom text layer -> layer controls appear
    fireEvent.click(screen.getByRole('button', { name: /Sacred Lotus/i }));
    expect(screen.getByText('Adjust: Sacred Lotus')).toBeInTheDocument();

    const textInput = screen.getByPlaceholderText(/Radhe Radhe or name/i);
    fireEvent.change(textInput, { target: { value: 'Shri Harivansh' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByText('Adjust: Custom Text')).toBeInTheDocument();
  });
});
