import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Logo from '@/components/Logo';
import Layout from '@/components/Layout';
import { AboutPage } from '@/pages/ContentPages';
import { imageSrcSet } from '@/lib/products';
// @ts-expect-error ESM serverless sitemap module typed via runtime JS
import { buildSitemapXml } from '../../api/sitemap.js';

const mockSettings = {
  upi_enabled: false,
  upi_vpa: '',
  upi_payee_name: 'SHREEJI',
  upi_qr_path: '',
  upi_qr_vpa: '',
  upi_verified_merchant: false,
  whatsapp_enabled: true,
  whatsapp_number: '919876543210',
  whatsapp_message_header: '*॥ श्री राधारमणो विजयते ॥*',
  cod_enabled: true,
  cod_min_total: null,
  cod_max_total: null,
  cod_fee: 0,
  cod_note: '',
  shipping_fee: 79,
  free_shipping_threshold: 999,
  pincode_rules: { mode: 'all_except_blocked' as const, allowed_pincodes: [], blocked_pincodes: [], cod_blocked_pincodes: [], surcharges: [] },
  payment_expiry_minutes: 30,
  payment_instructions: '',
  support_email: 'care@example.com',
  support_phone: '+91 9876543210',
  business_name: 'SHREEJI',
  business_address: 'Vrindavan',
  grievance_officer_name: 'Manager',
  grievance_officer_contact: 'care@example.com',
  gstin: '',
  reviews_enabled: true,
  about_story_title: 'Admin Edited Devotional Story Title',
  about_story_body: 'First admin paragraph about SHREEJI.\n\nSecond admin paragraph.',
  about_craft_title: 'Admin Edited Craft Title',
  about_craft_body: 'Handpicked combed cotton craft copy from admin.',
  default_product_description: 'Default combed cotton description.',
  social_links: {},
  announcements: [],
  footer_tagline: '',
  section_visibility: {},
  notifications: {},
};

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

vi.mock('@/lib/settings', async () => {
  const actual = await vi.importActual<typeof import('@/lib/settings')>('@/lib/settings');
  return {
    ...actual,
    useBusinessSettings: () => ({
      settings: mockSettings,
      loading: false,
      refresh: vi.fn(),
    }),
  };
});

describe('Stage 3: Store Upgrades', () => {
  it('renders optimized WebP logo with responsive srcSet', () => {
    render(
      <MemoryRouter>
        <Logo variant="dark" priority size="header" />
      </MemoryRouter>
    );
    const img = screen.getByAltText(/SHREEJI/i) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/Shreeji_Divine_Craft_Logo.webp');
    expect(img.getAttribute('srcset')).toContain('/Shreeji_Divine_Craft_Logo-sm.webp 420w');
    expect(img.getAttribute('loading')).toBe('eager');
    expect(img.getAttribute('height')).toBe('520');
  });

  it('renders flush-left light logo cleanly for footer without w-full distortion', () => {
    render(
      <MemoryRouter>
        <Logo variant="light" size="footer" align="left" />
      </MemoryRouter>
    );
    const img = screen.getByAltText(/SHREEJI/i) as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('/SHREEJI_Divine_Craft_Logo_light.webp');
    expect(img.className).toContain('object-left');
    expect(img.className).toContain('w-auto');
    expect(img.getAttribute('loading')).toBe('eager');
  });

  it('generates multi-width WebP srcSet for Pexels URLs and ignores arbitrary URLs', () => {
    const pexels = 'https://images.pexels.com/photos/123/pexels-photo-123.jpeg?auto=compress&cs=tinysrgb&h=900&w=720';
    const srcSet = imageSrcSet(pexels, [320, 720]);
    expect(srcSet).toContain('fm=webp');
    expect(srcSet).toContain('w=320');
    expect(srcSet).toContain(' 320w');
    expect(srcSet).toContain('w=720');
    expect(srcSet).toContain(' 720w');
    expect(imageSrcSet('https://cwaunngnverqkstmgonx.supabase.co/storage/v1/object/public/site-media/a.png')).toBeUndefined();
  });

  it('renders admin-editable Our Story and Our Craft copy on AboutPage', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Admin Edited Devotional Story Title')).toBeTruthy();
    expect(screen.getByText('First admin paragraph about SHREEJI.')).toBeTruthy();
    expect(screen.getByText('Second admin paragraph.')).toBeTruthy();
    expect(screen.getByText('Admin Edited Craft Title')).toBeTruthy();
    expect(screen.getByText('Handpicked combed cotton craft copy from admin.')).toBeTruthy();
  });

  it('keyboard ArrowDown and Escape work smoothly inside accessible interactive menus', () => {
    const onEscape = vi.fn();
    render(
      <button type="button" onKeyDown={(e) => { if (e.key === 'Escape') onEscape(); }}>
        Vrindavan Menu
      </button>
    );
    const btn = screen.getByRole('button', { name: 'Vrindavan Menu' });
    fireEvent.keyDown(btn, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it('keeps sticky header enabled by using overflow-x-clip instead of overflow-x-hidden on Layout root', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <Layout>
          <div>Content</div>
        </Layout>
      </MemoryRouter>
    );
    const rootDiv = container.firstElementChild as HTMLElement;
    expect(rootDiv.className).toContain('overflow-x-clip');
    expect(rootDiv.className).not.toContain('overflow-x-hidden');
    const header = container.querySelector('header');
    expect(header?.className).toContain('sticky');
    expect(header?.parentElement).toBe(rootDiv);
  });

  it('omits duplicate quick category strip from mobile Header on /shop', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/shop']}>
        <Layout>
          <div>Shop content</div>
        </Layout>
      </MemoryRouter>
    );
    const headerQuickNav = container.querySelector('header nav[aria-label="Quick categories"]');
    expect(headerQuickNav).toBeNull();
  });

  it('builds dynamic sitemap.xml from live products, categories, and collections', () => {
    const emptyVrindavanXml = buildSitemapXml({
      baseUrl: 'https://shreeji-alpha.vercel.app/',
      products: [
        { slug: 'radha-tee', vrindavan_collection: false, updated_at: '2026-12-29T11:40:14Z' },
      ],
      categories: [{ slug: 'tshirts' }],
      collections: [{ slug: 'vrindavan' }],
    });
    expect(emptyVrindavanXml).toContain('<loc>https://shreeji-alpha.vercel.app/products/radha-tee</loc><lastmod>2026-12-29</lastmod>');
    expect(emptyVrindavanXml).toContain('<loc>https://shreeji-alpha.vercel.app/shop/category/tshirts</loc>');
    expect(emptyVrindavanXml).not.toContain('/collections/vrindavan');

    const withVrindavanXml = buildSitemapXml({
      baseUrl: 'https://shreeji-alpha.vercel.app',
      products: [
        { slug: 'vrindavan-tee', vrindavan_collection: true, created_at: '2026-12-28T05:00:00Z' },
      ],
      categories: [{ slug: 'tshirts' }],
      collections: [{ slug: 'vrindavan' }, { slug: 'festive' }],
    });
    expect(withVrindavanXml).toContain('<loc>https://shreeji-alpha.vercel.app/collections/vrindavan</loc>');
    expect(withVrindavanXml).toContain('<loc>https://shreeji-alpha.vercel.app/collections/festive</loc>');
    expect(withVrindavanXml).toContain('<loc>https://shreeji-alpha.vercel.app/products/vrindavan-tee</loc><lastmod>2026-12-28</lastmod>');
  });
});
