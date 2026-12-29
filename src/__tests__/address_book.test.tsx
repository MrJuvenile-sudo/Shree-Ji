import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AddressBookPage from '@/pages/AddressBookPage';
import { AccountPage } from '@/pages/SimplePages';
import { normalizeIndianPhone, validateAddressFields, type SavedAddress } from '@/lib/addresses';
import { supabase } from '@/lib/supabase';

const mockAddresses: SavedAddress[] = [
  {
    id: 'addr-1',
    user_id: 'user-1',
    label: 'Home',
    full_name: 'Shubhank Parihar',
    phone: '9876543210',
    line1: '12 Parikrama Marg',
    line2: 'Near Prem Mandir',
    city: 'Vrindavan',
    state: 'Uttar Pradesh',
    pincode: '281121',
    is_default: true,
    created_at: '2026-12-29T10:00:00Z',
  },
];

const mockFetchUserAddresses = vi.fn(async (_userId: string) => mockAddresses);
const mockSaveUserAddress = vi.fn(
  async (_userId: string, input: Partial<SavedAddress>, existingId?: string) => ({
    ...mockAddresses[0],
    ...input,
    id: existingId ?? 'addr-new',
  })
);
const mockSetDefaultUserAddress = vi.fn(async (_userId: string, _addressId: string) => mockAddresses[0]);
const mockDeleteUserAddress = vi.fn(async (_userId: string, _addressId: string) => undefined);

vi.mock('@/lib/addresses', async () => {
  const actual = await vi.importActual<typeof import('@/lib/addresses')>('@/lib/addresses');
  return {
    ...actual,
    fetchUserAddresses: (userId: string) => mockFetchUserAddresses(userId),
    saveUserAddress: (
      userId: string,
      input: Parameters<typeof actual.saveUserAddress>[1],
      existingId?: string
    ) => mockSaveUserAddress(userId, input, existingId),
    setDefaultUserAddress: (userId: string, addressId: string) =>
      mockSetDefaultUserAddress(userId, addressId),
    deleteUserAddress: (userId: string, addressId: string) =>
      mockDeleteUserAddress(userId, addressId),
  };
});

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'devotee@shreeji.example',
      user_metadata: { full_name: 'Shubhank Parihar', phone: '9876543210' },
    },
    loading: false,
    isPasswordRecovery: false,
    clearPasswordRecovery: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock('@/lib/store-context', () => ({
  useStore: () => ({
    cart: [],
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
  const settings = {
    upi_enabled: true,
    upi_vpa: 'shreeji@sbi',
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
    pincode_rules: {
      mode: 'all_except_blocked' as const,
      allowed_pincodes: [],
      blocked_pincodes: [],
      cod_blocked_pincodes: [],
      surcharges: [],
    },
    payment_expiry_minutes: 30,
    payment_instructions: '',
    support_email: 'care@shreeji.example',
    support_phone: '+91 9876543210',
    business_name: 'SHREEJI',
    business_address: 'Vrindavan',
    grievance_officer_name: 'Manager',
    grievance_officer_contact: 'care@shreeji.example',
    gstin: '',
    reviews_enabled: true,
    about_story_title: '',
    about_story_body: '',
    about_craft_title: '',
    about_craft_body: '',
    default_product_description: '',
    social_links: {},
    announcements: [],
    footer_tagline: '',
    section_visibility: {},
    notifications: {},
  };
  return {
    ...actual,
    useBusinessSettings: () => ({ settings, loading: false, refresh: vi.fn() }),
    usePaymentSettings: () => settings,
  };
});

describe('My Account -> Address Management (Amazon/Flipkart flow)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchUserAddresses.mockResolvedValue(mockAddresses);
    vi.spyOn(supabase, 'channel').mockReturnValue({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    } as never);
    vi.spyOn(supabase, 'removeChannel').mockResolvedValue('ok' as never);
    vi.spyOn(supabase, 'from').mockImplementation((() => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
        maybeSingle: vi.fn().mockResolvedValue({ data: { phone: '9876543210' }, error: null }),
        update: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      };
      return chain;
    }) as never);
  });

  it('normalizes Indian phones and validates required address fields', () => {
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('9876543210');
    const errs = validateAddressFields({
      full_name: 'A',
      phone: '12345',
      line1: 'x',
      line2: '',
      city: '',
      state: '',
      pincode: '01234',
    });
    expect(errs.full_name).toBeTruthy();
    expect(errs.phone).toBeTruthy();
    expect(errs.line1).toBeTruthy();
    expect(errs.city).toBeTruthy();
    expect(errs.state).toBeTruthy();
    expect(errs.pincode).toBeTruthy();
  });

  it('shows Your Addresses card on AccountPage linking to /account/addresses with default address', async () => {
    render(
      <MemoryRouter initialEntries={['/account']}>
        <AccountPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/12 Parikrama Marg, Vrindavan - 281121/)).toBeInTheDocument();
    });
    const addrLink = screen.getByRole('link', { name: /Your Addresses/i });
    expect(addrLink).toHaveAttribute('href', '/account/addresses');
  });

  it('allows editing and updating a saved address inside AddressBookPage', async () => {
    render(
      <MemoryRouter initialEntries={['/account/addresses']}>
        <AddressBookPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('12 Parikrama Marg')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Edit$/i }));

    const line1Input = screen.getByLabelText(/Flat, House no\./i);
    const cityInput = screen.getByLabelText(/Town \/ City/i);
    const pincodeInput = screen.getByLabelText(/^Pincode$/i);

    fireEvent.change(line1Input, { target: { value: '45 Civil Lines, Flat 3B' } });
    fireEvent.change(cityInput, { target: { value: 'Jabalpur' } });
    fireEvent.change(pincodeInput, { target: { value: '482001' } });

    fireEvent.click(screen.getByRole('button', { name: /Update Address/i }));

    await waitFor(() => {
      expect(mockSaveUserAddress).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          line1: '45 Civil Lines, Flat 3B',
          city: 'Jabalpur',
          pincode: '482001',
        }),
        'addr-1'
      );
    });
    expect(screen.getByText(/Delivery address updated successfully/i)).toBeInTheDocument();
  });

  it('opens ConfirmDialog before removing a saved address', async () => {
    render(
      <MemoryRouter initialEntries={['/account/addresses']}>
        <AddressBookPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('12 Parikrama Marg')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Remove$/i }));
    expect(screen.getByText(/Remove Saved Address\?/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Remove Address/i }));
    await waitFor(() => {
      expect(mockDeleteUserAddress).toHaveBeenCalledWith('user-1', 'addr-1');
    });
  });

  it('removes the mobile input section from AccountPage and shows Admin Workspace ONLY to admins', async () => {
    const rpcSpy = vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: [{ role: 'customer', assigned_modules: [] }],
      error: null,
    } as never);

    const { rerender } = render(
      <MemoryRouter initialEntries={['/account']}>
        <AccountPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Your Addresses/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Registered Mobile Number/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Mobile No/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open Admin & POS Workspace/i })).not.toBeInTheDocument();

    rpcSpy.mockResolvedValue({
      data: [{ role: 'super_admin', assigned_modules: [] }],
      error: null,
    } as never);

    rerender(
      <MemoryRouter initialEntries={['/account']}>
        <AccountPage key="admin-check" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Open Admin & POS Workspace/i })).toHaveAttribute('href', '/admin');
    });
    rpcSpy.mockRestore();
  });
});
