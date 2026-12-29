import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardCharts } from '@/components/AdminDashboardCharts';
import { AddProductWizard } from '@/components/AddProductWizard';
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
});
