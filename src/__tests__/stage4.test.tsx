import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardCharts } from '@/components/AdminDashboardCharts';
import { AddProductWizard, EditProductWizardModal } from '@/components/AddProductWizard';
import { BulkProductUploadModal } from '@/components/BulkProductUploadModal';
import { MobileNumbersAdmin } from '@/components/MobileNumbersAdmin';
import { buildSampleBulkCsv, parseCsvToBulkRows, validateBulkRow } from '@/lib/bulkProducts';
import { AdminOrdersPanel, type AdminOrderRow } from '@/components/AdminOrdersAndSettings';
import { AdminPosPanel } from '@/components/AdminPosPanel';

vi.mock('@/lib/settings', async () => {
  const actual = await vi.importActual<typeof import('@/lib/settings')>('@/lib/settings');
  return {
    ...actual,
    useBusinessSettings: () => ({
      settings: {
        ...actual.EMPTY_BUSINESS_SETTINGS,
        upi_enabled: true,
        upi_vpa: 'shreeji@okaxis',
        upi_payee_name: 'SHREEJI',
      },
      loading: false,
      refresh: vi.fn(),
    }),
  };
});

const todayIso = new Date().toISOString();

const sampleOrders: AdminOrderRow[] = [
  {
    id: 'ord-1',
    guest_token: 'tok-1',
    order_number: 'SHREEJI-1001',
    full_name: 'Radha Das',
    email: 'radha@example.com',
    phone: '9876543210',
    line1: 'Temple Road',
    line2: '',
    city: 'Vrindavan',
    state: 'UP',
    pincode: '281121',
    subtotal: 799,
    discount: 0,
    shipping: 0,
    total: 799,
    coupon_code: null,
    status: 'pending',
    payment_status: 'pending_verification',
    payment_method: 'upi',
    payment_reference: '412345678901',
    courier_name: '',
    tracking_number: '',
    created_at: todayIso,
    updated_at: todayIso,
    order_items: [{ id: 'oi-1', name: 'White Tee', size: 'M', sku: 'WT-M', image_url: '', price: 799, quantity: 1 }],
    shipment_events: [],
  },
  {
    id: 'ord-2',
    guest_token: 'tok-2',
    order_number: 'SHREEJI-POS-2001',
    full_name: 'Counter Guest',
    email: '',
    phone: 'Counter',
    line1: 'Counter POS Sale',
    line2: '',
    city: 'Vrindavan',
    state: 'UP',
    pincode: '281121',
    subtotal: 500,
    discount: 0,
    shipping: 0,
    total: 500,
    coupon_code: null,
    status: 'delivered',
    payment_status: 'paid',
    payment_method: 'pos',
    payment_reference: 'CASH-123',
    courier_name: '',
    tracking_number: '',
    created_at: todayIso,
    updated_at: todayIso,
    order_items: [],
    shipment_events: [],
  },
];

describe('Stage 4: Admin Simplicity & POS', () => {
  it('renders dashboard KPIs, Needs Attention queue, Sales Line, Order Donut, and Method Pie', () => {
    const onNav = vi.fn();
    render(
      <MemoryRouter>
        <AdminDashboardCharts
          orders={sampleOrders}
          products={[]}
          stockAlerts={[
            { productId: 'p1', productName: 'White Tee', variantId: 'v1', size: 'M', sku: 'WT-M', stock: 0 },
          ]}
          pendingRequestsCount={1}
          pendingReviewsCount={2}
          effectiveOwnerWhatsapp=""
          stockWhatsAppMessage=""
          canManageCatalogue={true}
          onNavigate={onNav}
        />
      </MemoryRouter>
    );
    expect(screen.getByText(/Today's Verified Sales/i)).toBeTruthy();
    expect(screen.getByText('₹500')).toBeTruthy();
    expect(screen.getByText(/Needs Attention/i)).toBeTruthy();
    expect(screen.getByText(/Verify UPI payment for SHREEJI-1001/i)).toBeTruthy();
    expect(screen.getByText(/14-Day Sales Line/i)).toBeTruthy();
    expect(screen.getByText(/Order Status Donut/i)).toBeTruthy();
    expect(screen.getByText(/Payment Method Pie/i)).toBeTruthy();
  });

  it('opens Add Product 4-step wizard, saves draft to localStorage, and steps cleanly', () => {
    localStorage.clear();
    render(
      <AddProductWizard
        categories={[{ id: 'cat-1', label: 'T-Shirts' }]}
        onCreated={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Add Product Wizard/i }));
    expect(screen.getByText(/Step 1 of 4/i)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Radha Rani Classic White Tee/i), {
      target: { value: 'Braj Silk Tee' },
    });
    const rawSaved = localStorage.getItem('shreeji_add_product_wizard_draft_v1') ?? '';
    expect(rawSaved).toContain('Braj Silk Tee');
  });

  it('renders Orders status + method filter tabs and opens Order Side Panel with single Next Valid Action', () => {
    render(
      <MemoryRouter>
        <AdminOrdersPanel
          orders={sampleOrders}
          onRefresh={vi.fn()}
          canDelete={true}
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: /UPI \(1\)/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /POS Counter \(1\)/i })).toBeTruthy();
    fireEvent.click(screen.getByText('SHREEJI-1001'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeTruthy();
    expect(screen.getByText(/Next Valid Action/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Verify & Confirm UPI Payment/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1. Items' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '2. Payment' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '3. Shipping' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '4. History' })).toBeTruthy();
  });

  it('allows selecting variants in POS counter ticket and computes subtotal', () => {
    render(
      <MemoryRouter>
        <AdminPosPanel
          products={[
            {
              id: 'p1',
              name: 'Radha Tee',
              slug: 'radha-tee',
              price: 799,
              sale_price: null,
              status: 'active',
              product_variants: [{ id: 'v1', size: 'L', sku: 'RT-L', stock: 5 }],
            },
          ]}
          orders={sampleOrders}
          onCompleted={vi.fn()}
        />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'L (5)' }));
    expect(screen.getByRole('button', { name: /Complete Sale & Deduct Stock \(₹799\)/i })).toBeTruthy();
  });

  it('opens existing product inside 4-step EditProductWizardModal with all options accessible', () => {
    render(
      <EditProductWizardModal
        product={{
          id: 'prod-1',
          category_id: 'cat-1',
          image_url: 'products/white-tee.webp',
          name: 'Radha Rani White Tee',
          slug: 'radha-rani-white-tee',
          price: 799,
          mrp: 999,
          sale_price: 699,
          sale_starts_at: null,
          sale_ends_at: null,
          is_published: true,
          vrindavan_collection: true,
          colours: ['White', 'Ivory'],
          status: 'active',
          audience: 'unisex',
          theme_line: 'Pure devotion',
          description: 'Soft combed cotton tee',
          design_story: 'Temple craft',
          shloka_text: '',
          shloka_transliteration: '',
          shloka_translation: '',
          shloka_source: '',
          fabric: 'Combed Cotton',
          gsm: 220,
          fit: 'Regular',
          print_method: 'DTG',
          wash_care: 'Cold wash',
          country_of_origin: 'India',
          quality_details: 'Pre-shrunk cotton',
          reviews_enabled: true,
          related_product_ids: [],
          product_variants: [{ id: 'var-1', size: 'L', sku: 'RRWT-L', stock: 12 }],
          product_collections: [{ collection_id: 'col-1', show_in_menu: true, menu_order: 1, is_featured: false }],
        }}
        categories={[{ id: 'cat-1', label: 'T-Shirts' }]}
        collections={[{ id: 'col-1', slug: 'vrindavan', label: 'Vrindavan', description: null, sort_order: 1, is_active: true }]}
        allProducts={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onDeleteRequest={vi.fn()}
        onArchiveToggle={vi.fn(async () => {})}
      />
    );
    expect(screen.getByText(/Edit Product: Radha Rani White Tee/i)).toBeTruthy();
    expect(screen.getByDisplayValue('Radha Rani White Tee')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Price, Stock & Collections/i }));
    expect(screen.getByText(/Size L/i)).toBeTruthy();
    expect(screen.getByDisplayValue('699')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Story & Specifications/i }));
    expect(screen.getByRole('button', { name: /\+ 220 GSM Combed Tee/i })).toBeTruthy();
    expect(screen.getByDisplayValue('Pre-shrunk cotton')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Preview & Save/i }));
    expect(screen.getByRole('button', { name: /Save All Changes/i })).toBeTruthy();
  });

  it('parses quoted bulk CSV templates and validates rows inside BulkProductUploadModal', () => {
    const categories = [
      { id: 'cat-t', slug: 'tshirts', label: 'T-Shirts', theme_line: '', cta_label: '', sort_order: 1 },
      { id: 'cat-h', slug: 'hoodies', label: 'Hoodies', theme_line: '', cta_label: '', sort_order: 2 },
    ];
    const sample = buildSampleBulkCsv(categories);
    const parsedSample = parseCsvToBulkRows(sample, categories);
    expect(parsedSample.length).toBe(2);
    expect(validateBulkRow(parsedSample[0])).toEqual([]);

    const customCsv = [
      'name,category,price,mrp,audience,description,colours,stock_s,stock_m,stock_l,stock_xl,vrindavan,publish',
      '"Braj Fleece Hoodie, Cream",hoodies,1299,1599,women,"Warm fleece, temple style","Cream, Gold",5,10,15,5,yes,no',
    ].join('\n');
    const parsed = parseCsvToBulkRows(customCsv, categories);
    expect(parsed[0].name).toBe('Braj Fleece Hoodie, Cream');
    expect(parsed[0].categoryId).toBe('cat-h');
    expect(parsed[0].audience).toBe('women');
    expect(parsed[0].vrindavan).toBe(true);
    expect(parsed[0].publish).toBe(false);
    expect(validateBulkRow(parsed[0])).toEqual([]);

    render(
      <BulkProductUploadModal
        open={true}
        categories={categories}
        onClose={vi.fn()}
        onImported={vi.fn()}
      />
    );
    expect(screen.getByText('Bulk Upload Products')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download CSV Template/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Add Row$/i }));
    expect(screen.getAllByPlaceholderText(/Radha Rani Ivory Tee/i).length).toBe(3);
  });

  it('renders MobileNumbersAdmin directory with KPIs, filters, search, and Add Mobile modal', () => {
    render(
      <MobileNumbersAdmin
        rows={[
          {
            id: 'mob-1',
            phone: '9876543210',
            phone_normalized: '9876543210',
            full_name: 'Radha Das',
            email: 'radha@example.com',
            city: 'Vrindavan',
            state: 'UP',
            pincode: '281121',
            address_line: 'Banke Bihari Marg',
            user_id: 'u-1',
            source: 'order',
            sources: ['signup', 'order'],
            orders_count: 2,
            total_spent: 1598,
            last_order_number: 'SHREEJI-1001',
            notes: 'Prefers L size',
            whatsapp_opt_in: true,
            last_seen_at: todayIso,
            created_at: todayIso,
            updated_at: todayIso,
          },
          {
            id: 'mob-2',
            phone: '9123456789',
            phone_normalized: '9123456789',
            full_name: 'Krishna Bhakt',
            email: 'kb@example.com',
            city: 'Mathura',
            state: 'UP',
            pincode: '281001',
            address_line: '',
            user_id: null,
            source: 'design_request',
            sources: ['design_request'],
            orders_count: 0,
            total_spent: 0,
            last_order_number: '',
            notes: '',
            whatsapp_opt_in: true,
            last_seen_at: todayIso,
            created_at: todayIso,
            updated_at: todayIso,
          },
        ]}
        canDelete={true}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText(/Total Mobile Numbers/i)).toBeTruthy();
    expect(screen.getAllByText('9876543210').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Radha Das/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText(/Search mobile, name, email/i), {
      target: { value: 'Mathura' },
    });
    expect(screen.queryAllByText('9876543210').length).toBe(0);
    expect(screen.getAllByText('9123456789').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Add Mobile No\./i }));
    expect(screen.getByRole('dialog', { name: /Add Mobile Number/i })).toBeTruthy();
  });
});
