import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellRing,
  Boxes,
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MapPin,
  MessageCircle,
  PackageCheck,
  PackageX,
  PartyPopper,
  Phone,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Settings,
  Sparkles,
  Star,
  Store,
  Tag,
  Tags,
  Truck,
  Users,
  BookOpen,
  Wallet,
  Wand2,
  X,
} from 'lucide-react';
import Logo from '@/components/Logo';
import { AdminDashboardCharts } from '@/components/AdminDashboardCharts';
import { AddProductWizard } from '@/components/AddProductWizard';
import { AdminPosPanel } from '@/components/AdminPosPanel';
import CustomOrdersAdmin from '@/components/CustomOrdersAdmin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  AdminOrdersPanel,
  AdminPaymentsPanel,
  BusinessSettingsPanel,
  type AdminOrderRow,
} from '@/components/AdminOrdersAndSettings';
import { useAuth } from '@/lib/auth';
import { normalizeOrderStatus, normalizePaymentStatus } from '@/lib/orderLookup';
import { usePaymentSettings } from '@/lib/settings';
import { buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { supabase } from '@/lib/supabase';
import {
  MEDIA_SLOT_LABELS,
  VERSE_SLOT_LABELS,
  createDesignImageUrl,
  createMediaUrl,
  fetchAllDivineNames,
  uploadMediaFile,
  type DivineName,
  type MediaSlot,
  type Verse,
  type VerseSlot,
} from '@/lib/content';
import {
  fetchHomepageContentAdmin,
  updateHomepageContent,
  type HomepageSlot,
} from '@/lib/homepageContent';
import {
  fetchSiteSettings,
  updateSiteSettings,
  VISIBILITY_LABELS,
  type AnnouncementItem,
  type SectionVisibility,
  type SiteSettings,
} from '@/lib/settings';
import { friendlyError as sharedFriendlyError, formatMoney as sharedFormatMoney } from '@/lib/adminShared';
import { fetchAdminProductImages, uploadProductImage, type Category, type ProductImage } from '@/lib/products';
import { EmptyAdmin } from '@/components/EmptyAdmin';
import { CampaignsAdmin } from '@/components/CampaignsAdmin';
import { NotificationsAdmin } from '@/components/NotificationsAdmin';
import { ReviewsAdminPanel } from '@/components/ReviewsAdmin';

type AdminRole = 'super_admin' | 'admin' | 'staff';
type LegacyOrNewRole = AdminRole | 'owner' | 'manager' | 'order_staff';
type Tab = 'overview' | 'catalogue' | 'categories' | 'collections' | 'homepage' | 'orders' | 'payments' | 'custom' | 'coupons' | 'campaigns' | 'notifications' | 'reviews' | 'requests' | 'verses' | 'media' | 'settings' | 'staff';

const ASSIGNABLE_MODULES: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Dashboard Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'payments', label: 'Payments' },
  { id: 'custom', label: 'Point of Sale (POS)' },
  { id: 'catalogue', label: 'Catalogue & Stock' },
  { id: 'categories', label: 'Categories' },
  { id: 'collections', label: 'Collections' },
  { id: 'coupons', label: 'Coupons' },
  { id: 'campaigns', label: 'Festivals & Offers' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'requests', label: 'Design Requests' },
  { id: 'homepage', label: 'Homepage Editor' },
  { id: 'verses', label: 'Devotional Content' },
  { id: 'media', label: 'Media Library' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'settings', label: 'Website Settings' },
];

function normalizeAdminRole(raw: string | null | undefined): AdminRole | null {
  if (raw === 'owner' || raw === 'super_admin') return 'super_admin';
  if (raw === 'manager' || raw === 'admin') return 'admin';
  if (raw === 'order_staff' || raw === 'staff') return 'staff';
  return null;
}

function toLegacyRole(role: AdminRole): 'owner' | 'manager' | 'order_staff' {
  if (role === 'super_admin') return 'owner';
  if (role === 'admin') return 'manager';
  return 'order_staff';
}

type VariantRow = { id: string; size: string; sku: string; stock: number };
type ProductRow = {
  id: string;
  name: string;
  slug: string;
  price: number;
  mrp: number;
  sale_price: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  is_published: boolean;
  vrindavan_collection: boolean;
  colours: string[] | null;
  status: 'active' | 'archived';
  audience: string;
  theme_line: string | null;
  description: string | null;
  design_story: string | null;
  shloka_text: string | null;
  shloka_transliteration: string | null;
  shloka_translation: string | null;
  shloka_source: string | null;
  fabric: string | null;
  gsm: number | null;
  fit: string | null;
  print_method: string | null;
  wash_care: string | null;
  country_of_origin: string;
  quality_details?: string | null;
  reviews_enabled?: boolean;
  related_product_ids?: string[] | null;
  product_variants: VariantRow[] | null;
  product_collections: { collection_id: string; show_in_menu: boolean; menu_order: number; is_featured: boolean }[] | null;
};
type CollectionRow = { id: string; slug: string; label: string; description: string | null; sort_order: number; is_active: boolean };
type CategoryRow = Category;
type StockHistoryRow = { id: string; old_stock: number; new_stock: number; delta: number; reason: string | null; created_at: string };
type OrderRow = AdminOrderRow;
type CouponRow = {
  id: string;
  code: string;
  kind: 'percent' | 'flat';
  value: number;
  min_order_value: number;
  is_active: boolean;
};
type DesignRequestRow = {
  id: string;
  product_id: string | null;
  size: string;
  colour?: string;
  placement: string;
  message: string;
  email: string;
  phone: string;
  image_path: string | null;
  preview_path?: string | null;
  original_file_paths?: string[] | null;
  design_layers?: Record<string, unknown>[] | null;
  upload_rights_confirmed?: boolean;
  status: 'new' | 'reviewing' | 'approved' | 'rejected' | 'completed';
  internal_note: string;
  created_at: string;
};
type MediaRow = { slot_key: MediaSlot; storage_path: string; alt_text: string; is_active: boolean };
type StaffRow = {
  user_id: string;
  email: string;
  role: LegacyOrNewRole | 'customer';
  assigned_modules?: string[];
  created_at: string;
};
type AdminAlertRow = {
  id: string;
  kind: 'out_of_stock' | 'low_stock' | 'new_order' | 'payment_verification' | 'order_update' | 'design_request' | 'website_event';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  body: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  is_read: boolean;
  created_at: string;
};
type StockAlertVariant = {
  productId: string;
  productName: string;
  isPublished: boolean;
  variantId: string;
  size: string;
  sku: string;
  stock: number;
};

const REQUEST_STATUSES = ['new', 'reviewing', 'approved', 'rejected', 'completed'] as const;
const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  staff: 'Staff',
};
type NavItem = { tab: Tab; label: string; Icon: typeof LayoutDashboard; show: boolean };
const TAB_TITLES: Record<Tab, string> = { overview: 'Overview', catalogue: 'Catalogue', categories: 'Categories', collections: 'Collections', homepage: 'Homepage', orders: 'Orders', payments: 'Payments', custom: 'Point of Sale', coupons: 'Coupons', campaigns: 'Festivals & Offers', notifications: 'Notifications', reviews: 'Reviews', requests: 'Design requests', verses: 'Devotional content', media: 'Media', settings: 'Site settings', staff: 'Staff' };

function friendlyError(error?: { message?: string } | null): string {
  return sharedFriendlyError(error);
}

function formatMoney(value: number): string {
  return sharedFormatMoney(value);
}

export default function AdminPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const [role, setRole] = useState<AdminRole | null>(null);
  const [assignedModules, setAssignedModules] = useState<string[]>([]);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);

  useEffect(() => {
    if (!user) {
      setProfileLoading(false);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    Promise.resolve(supabase.rpc('admin_get_my_access'))
      .then(async (rpcRes) => {
        if (cancelled) return;
        const rows = Array.isArray(rpcRes.data) ? rpcRes.data : [];
        const first = rows[0] as { role?: string; assigned_modules?: string[] } | undefined;
        if (!rpcRes.error && first?.role) {
          setRole(normalizeAdminRole(first.role));
          setAssignedModules(Array.isArray(first.assigned_modules) ? first.assigned_modules : ['orders']);
          setProfileError(false);
          setProfileLoading(false);
          return;
        }
        const { data, error } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();
        if (cancelled) return;
        setRole(normalizeAdminRole((data as { role?: string } | null)?.role));
        setAssignedModules(['orders', 'payments', 'pos', 'reviews', 'requests']);
        setProfileError(Boolean(error));
        setProfileLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setProfileError(true);
          setProfileLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (authLoading || profileLoading) return <AdminLoading />;
  if (!user) return <AdminAuth />;
  if (profileError || !role) return <AdminDenied email={user.email ?? ''} onSignOut={signOut} />;

  return <AdminWorkspace role={role} assignedModules={assignedModules} email={user.email ?? ''} onSignOut={signOut} />;
}

function AdminLoading() {
  return <div className="flex min-h-screen items-center justify-center bg-indigo-900 text-ivory-100"><RefreshCw className="h-6 w-6 animate-spin text-gold-300" aria-label="Loading admin area" /></div>;
}

function AdminAuth() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-indigo-900 py-12">
      <div className="mx-auto max-w-md px-4 text-center">
        <div className="flex justify-center">
          <Logo variant="light" size="footer" priority />
        </div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-widest2 text-gold-300">Private workspace</p>
        <p className="mt-2 text-sm text-ivory-200/75">Sign in with an approved SHREEJI staff account to continue.</p>
      </div>
      <div className="mx-auto mt-6 max-w-md bg-ivory-100 p-6 shadow-lg sm:p-8">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="admin-email" className="mb-1 block text-xs font-medium text-indigo-700">
              Email
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className="min-h-[46px] w-full border border-indigo-700/30 bg-white px-3 text-sm text-indigo-900 focus:border-gold-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="mb-1 block text-xs font-medium text-indigo-700">
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className="min-h-[46px] w-full border border-indigo-700/30 bg-white px-3 text-sm text-indigo-900 focus:border-gold-400 focus:outline-none"
            />
          </div>
          {error && (
            <p className="border border-rust-200 bg-rust-50 px-3.5 py-2.5 text-xs text-rust-600" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-gold w-full">
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

function AdminDenied({ email, onSignOut }: { email: string; onSignOut: () => Promise<void> }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-indigo-900 px-4 text-center">
      <div className="max-w-md border border-gold-400/40 bg-indigo-800 p-8 text-ivory-100 sm:p-12">
        <ShieldCheck className="mx-auto h-10 w-10 text-gold-300" aria-hidden="true" />
        <h1 className="mt-5 font-heading text-3xl">Access is restricted</h1>
        <p className="mt-3 text-sm leading-relaxed text-ivory-200/75">{email || 'This account'} is signed in, but it has not been assigned a SHREEJI admin role.</p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link to="/" className="btn-ghost-light">Return to store</Link>
          <button onClick={() => onSignOut()} className="btn-gold">Sign out</button>
        </div>
      </div>
    </div>
  );
}

function getTimeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

function AdminWorkspace({
  role,
  assignedModules,
  email,
  onSignOut,
}: {
  role: AdminRole;
  assignedModules: string[];
  email: string;
  onSignOut: () => Promise<void>;
}) {
  const paymentSettings = usePaymentSettings();
  const isSuperAdmin = role === 'super_admin';
  const isAdminOrSuper = role === 'super_admin' || role === 'admin';
  const hasModuleAccess = useCallback(
    (mod: Tab) => {
      if (mod === 'staff') return isAdminOrSuper;
      if (isAdminOrSuper) return true;
      const mapped = mod === 'custom' ? 'pos' : mod;
      return assignedModules.includes(mapped) || (mod === 'overview' && assignedModules.length > 0);
    },
    [isAdminOrSuper, assignedModules]
  );

  const [tab, setTab] = useState<Tab>(() => {
    if (isAdminOrSuper) return 'overview';
    if (assignedModules.includes('overview')) return 'overview';
    const firstAssigned = ASSIGNABLE_MODULES.find((m) =>
      assignedModules.includes(m.id === 'custom' ? 'pos' : m.id)
    );
    return firstAssigned?.id ?? 'orders';
  });
  const [now, setNow] = useState(() => new Date());
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [requests, setRequests] = useState<DesignRequestRow[]>([]);
  const [pendingReviewsCount, setPendingReviewsCount] = useState(0);
  const [verses, setVerses] = useState<Verse[]>([]);
  const [divineNames, setDivineNames] = useState<DivineName[]>([]);
  const [media, setMedia] = useState<MediaRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [alerts, setAlerts] = useState<AdminAlertRow[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [liveAlertToast, setLiveAlertToast] = useState<AdminAlertRow | null>(null);
  const [ownerNotifyWhatsapp, setOwnerNotifyWhatsapp] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adminSearch, setAdminSearch] = useState('');
  const [adminSearchFocused, setAdminSearchFocused] = useState(false);
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [catalogueStockFilter, setCatalogueStockFilter] = useState<'all' | 'out' | 'low'>('all');
  const adminSearchRef = useRef<HTMLDivElement | null>(null);
  const alertMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!adminSearchFocused) return;
    const onOutside = (e: MouseEvent) => {
      if (adminSearchRef.current && !adminSearchRef.current.contains(e.target as Node)) {
        setAdminSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [adminSearchFocused]);

  useEffect(() => {
    if (!alertsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (alertMenuRef.current && !alertMenuRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [alertsOpen]);

  const canManageCatalogue = hasModuleAccess('catalogue');
  const canManageOrders = hasModuleAccess('orders');
  const canManageContent = hasModuleAccess('homepage') || hasModuleAccess('verses') || hasModuleAccess('media') || hasModuleAccess('settings');
  const isOwner = isSuperAdmin;
  const canManageStaff = isAdminOrSuper;

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const [orderResult, requestResult, alertsResult, notifySettingsRes] = await Promise.all([
        supabase
          .from('orders')
          .select(
            'id, guest_token, order_number, full_name, email, phone, line1, line2, city, state, pincode, subtotal, discount, shipping, cod_fee, total, coupon_code, status, payment_status, payment_method, payment_reference, payment_rejection_reason, shown_upi_vpa, shown_upi_payee, expires_at, stock_reserved, stock_released, is_test, courier_name, tracking_number, created_at, updated_at, order_items(id, name, size, sku, image_url, price, quantity), shipment_events(id, status, note, occurred_at)'
          )
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('design_requests')
          .select('id, product_id, size, colour, placement, message, email, phone, image_path, preview_path, original_file_paths, design_layers, upload_rights_confirmed, status, internal_note, created_at')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('admin_alerts')
          .select('id, kind, severity, title, body, entity_type, entity_id, metadata, is_read, created_at')
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('site_settings')
          .select('value')
          .eq('key', 'notifications')
          .maybeSingle(),
      ]);
      if (orderResult.error || requestResult.error) throw new Error('load failed');
      setOrders((orderResult.data ?? []) as OrderRow[]);
      setRequests((requestResult.data ?? []) as DesignRequestRow[]);
      if (!alertsResult.error && Array.isArray(alertsResult.data)) {
        setAlerts(alertsResult.data as AdminAlertRow[]);
      }
      const nVal = notifySettingsRes.data?.value as { owner_whatsapp_number?: string } | undefined;
      if (typeof nVal?.owner_whatsapp_number === 'string') {
        setOwnerNotifyWhatsapp(nVal.owner_whatsapp_number.trim());
      }

      if (canManageContent) {
        const [verseResult, mediaResult] = await Promise.all([
          supabase.from('devotional_content').select('*').order('slot').order('sort_order'),
          supabase.from('media_assets').select('slot_key, storage_path, alt_text, is_active'),
        ]);
        if (verseResult.error || mediaResult.error) throw new Error('content failed');
        setVerses((verseResult.data ?? []) as Verse[]);
        setMedia((mediaResult.data ?? []) as MediaRow[]);
        fetchAllDivineNames()
          .then((names) => setDivineNames(names))
          .catch(() => setDivineNames([]));
      }

      if (hasModuleAccess('reviews')) {
        supabase
          .from('product_reviews')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending')
          .then(({ count }) => setPendingReviewsCount(count ?? 0));
      }

      if (canManageStaff) {
        const { data: staffData, error: staffError } = await supabase.rpc('admin_list_staff');
        if (staffError) throw new Error('staff failed');
        setStaff((staffData ?? []) as StaffRow[]);
      }

      if (canManageCatalogue || hasModuleAccess('custom')) {
        const [productResult, categoryResult, couponResult, collectionResult] = await Promise.all([
          supabase.from('products').select('id, name, slug, image_url, price, mrp, sale_price, sale_starts_at, sale_ends_at, is_published, vrindavan_collection, colours, status, audience, theme_line, description, design_story, shloka_text, shloka_transliteration, shloka_translation, shloka_source, fabric, gsm, fit, print_method, wash_care, country_of_origin, quality_details, reviews_enabled, related_product_ids, product_variants(id, size, sku, stock), product_collections(collection_id, show_in_menu, menu_order, is_featured)').order('created_at', { ascending: false }).limit(100),
          supabase.from('categories').select('*').order('sort_order'),
          supabase.from('coupons').select('id, code, kind, value, min_order_value, is_active').order('created_at', { ascending: false }),
          supabase.from('collections').select('id, slug, label, description, sort_order, is_active').order('sort_order'),
        ]);
        if (productResult.error || categoryResult.error || couponResult.error || collectionResult.error) throw new Error('catalogue failed');
        setProducts((productResult.data ?? []) as ProductRow[]);
        setCategories((categoryResult.data ?? []) as CategoryRow[]);
        setCoupons((couponResult.data ?? []) as CouponRow[]);
        setCollections((collectionResult.data ?? []) as CollectionRow[]);
      }
    } catch {
      if (!silent) setError(friendlyError());
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canManageCatalogue, canManageContent, canManageStaff, hasModuleAccess]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const channel = supabase
      .channel('admin-workspace-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        void loadData({ silent: true });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shipment_events' }, () => {
        void loadData({ silent: true });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, () => {
        void loadData({ silent: true });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'design_requests' }, () => {
        void loadData({ silent: true });
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'newsletter_subscribers' }, () => {
        void loadData({ silent: true });
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'admin_alerts' },
        (payload) => {
          const row = payload.new as AdminAlertRow | undefined;
          if (row && row.id) {
            setAlerts((prev) => [row, ...prev.filter((a) => a.id !== row.id)].slice(0, 40));
            setLiveAlertToast(row);
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(row.title, { body: row.body || 'SHREEJI Admin Alert' });
              } catch {
                // ignore if browser blocks notification constructor
              }
            }
          }
          void loadData({ silent: true });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'admin_alerts' },
        () => {
          void loadData({ silent: true });
        }
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadData({ silent: true });
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      void supabase.removeChannel(channel);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadData]);

  useEffect(() => {
    if (!liveAlertToast) return;
    const t = window.setTimeout(() => setLiveAlertToast(null), 9000);
    return () => window.clearTimeout(t);
  }, [liveAlertToast]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const stockAlerts = useMemo<StockAlertVariant[]>(() => {
    const rows: StockAlertVariant[] = [];
    for (const product of products) {
      if (product.status === 'archived') continue;
      for (const v of product.product_variants ?? []) {
        if (v.stock <= 10) {
          rows.push({
            productId: product.id,
            productName: product.name,
            isPublished: product.is_published,
            variantId: v.id,
            size: v.size,
            sku: v.sku,
            stock: v.stock,
          });
        }
      }
    }
    return rows.sort((a, b) => a.stock - b.stock || a.productName.localeCompare(b.productName));
  }, [products]);

  const outOfStockCount = stockAlerts.filter((v) => v.stock === 0).length;
  const lowStockCount = stockAlerts.filter((v) => v.stock > 0 && v.stock <= 10).length;
  const unreadAlertsCount = alerts.filter((a) => !a.is_read).length;
  const effectiveOwnerWhatsapp = ownerNotifyWhatsapp || (paymentSettings?.whatsapp_number ?? '').trim();

  const stockWhatsAppMessage = useMemo(() => {
    if (stockAlerts.length === 0) return '';
    const empty = stockAlerts.filter((v) => v.stock === 0);
    const low = stockAlerts.filter((v) => v.stock > 0);
    const lines = ['*SHREEJI Stock & Inventory Alert*'];
    if (empty.length > 0) {
      lines.push(`\n🚨 *OUT OF STOCK (${empty.length}):*`);
      empty.slice(0, 12).forEach((v) => lines.push(`• ${v.productName} (Size ${v.size}, ${v.sku}) — 0 left`));
    }
    if (low.length > 0) {
      lines.push(`\n⚠️ *LOW STOCK (${low.length}):*`);
      low.slice(0, 12).forEach((v) => lines.push(`• ${v.productName} (Size ${v.size}, ${v.sku}) — ${v.stock} left`));
    }
    lines.push('\nPlease restock from the SHREEJI Admin Catalogue panel.');
    return lines.join('\n');
  }, [stockAlerts]);

  const markAlertRead = async (alertId?: string) => {
    await supabase.rpc('admin_mark_alert_read', { p_alert_id: alertId ?? null });
    setAlerts((prev) =>
      alertId ? prev.map((a) => (a.id === alertId ? { ...a, is_read: true } : a)) : prev.map((a) => ({ ...a, is_read: true }))
    );
  };

  const totals = {
    revenue: orders
      .filter((order) => normalizePaymentStatus(order.payment_status) === 'paid')
      .reduce((sum, order) => sum + order.total, 0),
    orders: orders.length,
    pending: orders.filter((order) => {
      const s = normalizeOrderStatus(order.status);
      return s !== 'delivered' && s !== 'cancelled' && s !== 'returned';
    }).length,
    lowStock: lowStockCount,
    outOfStock: outOfStockCount,
  };

  const pendingVerificationCount = orders.filter(
    (order) => normalizePaymentStatus(order.payment_status) === 'pending_verification'
  ).length;
  const greeting = getTimeGreeting(now);
  const formattedNow = now.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

  const refresh = () => loadData({ silent: true });

  const navGroups: { heading: string; items: NavItem[] }[] = useMemo(() => [
    { heading: '', items: [{ tab: 'overview', label: 'Overview', Icon: LayoutDashboard, show: hasModuleAccess('overview') }] },
    { heading: 'Catalogue', items: [
      { tab: 'catalogue', label: 'Catalogue', Icon: Boxes, show: hasModuleAccess('catalogue') },
      { tab: 'categories', label: 'Categories', Icon: Tags, show: hasModuleAccess('categories') },
      { tab: 'collections', label: 'Collections', Icon: LayoutGrid, show: hasModuleAccess('collections') },
      { tab: 'coupons', label: 'Coupons', Icon: Tag, show: hasModuleAccess('coupons') },
      { tab: 'campaigns', label: 'Festivals & Offers', Icon: PartyPopper, show: hasModuleAccess('campaigns') },
      { tab: 'reviews', label: 'Reviews', Icon: Star, show: hasModuleAccess('reviews') },
    ] },
    { heading: 'Orders', items: [
      { tab: 'orders', label: 'Orders', Icon: ClipboardList, show: hasModuleAccess('orders') },
      { tab: 'payments', label: 'Payments', Icon: Wallet, show: hasModuleAccess('payments') },
      { tab: 'custom', label: 'Point of Sale', Icon: Wand2, show: hasModuleAccess('custom') },
    ] },
    { heading: 'Website', items: [
      { tab: 'homepage', label: 'Homepage', Icon: Home, show: hasModuleAccess('homepage') },
      { tab: 'verses', label: 'Devotional content', Icon: BookOpen, show: hasModuleAccess('verses') },
      { tab: 'media', label: 'Media', Icon: ImageIcon, show: hasModuleAccess('media') },
      { tab: 'requests', label: 'Design requests', Icon: Sparkles, show: hasModuleAccess('requests') },
    ] },
    { heading: 'System', items: [
      { tab: 'notifications', label: 'Notifications', Icon: BellRing, show: hasModuleAccess('notifications') },
      { tab: 'settings', label: 'Site settings', Icon: Settings, show: hasModuleAccess('settings') },
      { tab: 'staff', label: 'Staff', Icon: Users, show: canManageStaff },
    ] },
  ], [hasModuleAccess, canManageStaff]);

  const trimmedAdminQ = adminSearch.trim().toLowerCase();
  const universalResults = useMemo(() => {
    const visibleTabs = navGroups.flatMap((g) => g.items).filter((item) => item.show);
    const quickActions = [
      ...visibleTabs.map((item) => ({
        id: `tab-${item.tab}`,
        label: item.label,
        subtitle: `Open ${item.label} section`,
        tab: item.tab,
      })),
      ...(canManageOrders
        ? [
            { id: 'act-verify', label: 'Verify Pending Payments', subtitle: 'Orders waiting for UPI / WhatsApp approval', tab: 'orders' as Tab },
            { id: 'act-upi', label: 'UPI / WhatsApp / COD Settings', subtitle: 'Configure checkout payment methods', tab: 'payments' as Tab },
          ]
        : []),
      ...(canManageCatalogue
        ? [
            { id: 'act-newprod', label: 'Add New Product', subtitle: 'Create a product with sizes and stock', tab: 'catalogue' as Tab },
            { id: 'act-coupon', label: 'Create Promo Coupon', subtitle: 'Add discount codes like RADHE10', tab: 'coupons' as Tab },
          ]
        : []),
    ];

    if (!trimmedAdminQ) {
      return {
        links: quickActions.slice(0, 6),
        orders: [] as OrderRow[],
        products: [] as ProductRow[],
        coupons: [] as CouponRow[],
        categories: [] as CategoryRow[],
        collections: [] as CollectionRow[],
        requests: [] as DesignRequestRow[],
        staff: [] as StaffRow[],
      };
    }

    const matchText = (val: string | null | undefined) => (val ?? '').toLowerCase().includes(trimmedAdminQ);

    return {
      links: quickActions
        .filter((a) => matchText(a.label) || matchText(a.subtitle))
        .slice(0, 6),
      orders: orders
        .filter(
          (o) =>
            matchText(o.order_number) ||
            matchText(o.full_name) ||
            matchText(o.email) ||
            matchText(o.payment_reference) ||
            matchText(o.payment_method) ||
            matchText(o.status) ||
            String(o.total).includes(trimmedAdminQ)
        )
        .slice(0, 5),
      products: products
        .filter(
          (p) =>
            matchText(p.name) ||
            matchText(p.slug) ||
            matchText(p.theme_line) ||
            matchText(p.audience) ||
            (p.colours ?? []).some((c) => matchText(c)) ||
            (p.product_variants ?? []).some((v) => matchText(v.sku) || matchText(v.size))
        )
        .slice(0, 5),
      coupons: coupons.filter((c) => matchText(c.code)).slice(0, 3),
      categories: categories.filter((c) => matchText(c.label) || matchText(c.slug)).slice(0, 3),
      collections: collections.filter((c) => matchText(c.label) || matchText(c.slug)).slice(0, 3),
      requests: requests.filter((r) => matchText(r.email) || matchText(r.message) || matchText(r.size)).slice(0, 3),
      staff: staff.filter((s) => matchText(s.email) || matchText(s.role)).slice(0, 3),
    };
  }, [navGroups, trimmedAdminQ, canManageOrders, canManageCatalogue, orders, products, coupons, categories, collections, requests, staff]);

  const jumpToTab = (nextTab: Tab, opts?: { orderId?: string; productId?: string; stockFilter?: 'all' | 'out' | 'low' }) => {
    setTab(nextTab);
    setFocusedOrderId(opts?.orderId ?? null);
    setFocusedProductId(opts?.productId ?? null);
    if (opts?.stockFilter) setCatalogueStockFilter(opts.stockFilter);
    else if (nextTab !== 'catalogue') setCatalogueStockFilter('all');
    setAdminSearchFocused(false);
    setAlertsOpen(false);
    setAdminSearch('');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Maroon Top Bar with Universal Admin Search */}
      <header className="sticky top-0 z-40 border-b border-gold-400/30 bg-[#64152F] text-ivory-100 shadow-sm">
        <div ref={adminSearchRef} className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6 lg:px-10">
          <div className="flex items-center justify-between gap-3 lg:gap-6">
            <div className="flex shrink-0 items-center gap-3">
              <Logo variant="light" size="mobile-header" priority />
              <span className="hidden h-5 w-px bg-gold-300/35 sm:block" />
              <span className="hidden text-[0.68rem] font-semibold uppercase tracking-widest2 text-gold-300 sm:block">
                Admin
              </span>
            </div>

            {/* Desktop Universal Search Bar */}
            <div className="relative hidden max-w-xl flex-1 md:block">
              <div className="flex items-center overflow-hidden rounded-lg border border-white/20 bg-white text-slate-900 shadow-sm focus-within:ring-2 focus-within:ring-gold-300">
                <Search className="ml-3 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={adminSearch}
                  onFocus={() => setAdminSearchFocused(true)}
                  onChange={(e) => {
                    setAdminSearch(e.target.value);
                    setAdminSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setAdminSearchFocused(false);
                  }}
                  placeholder="Search anything — orders, UTR, products, coupons, settings…"
                  aria-label="Universal admin search"
                  className="h-9 w-full bg-transparent px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {adminSearch && (
                  <button
                    type="button"
                    onClick={() => setAdminSearch('')}
                    aria-label="Clear admin search"
                    className="px-2.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {adminSearchFocused && (
                <div className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl">
                  <AdminSearchPanel
                    query={trimmedAdminQ}
                    results={universalResults}
                    onSelectTab={jumpToTab}
                  />
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              {/* Live Admin Alert Center Bell */}
              <div ref={alertMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAlertsOpen((v) => !v)}
                  aria-expanded={alertsOpen}
                  aria-label="Open store alerts & stock notifications"
                  className="relative flex h-9 min-w-[36px] items-center justify-center gap-1.5 rounded-lg border border-gold-400/40 bg-white/10 px-2.5 text-xs font-semibold text-ivory-100 transition-colors hover:border-gold-300 hover:bg-white/20"
                >
                  <Bell className={`h-4 w-4 ${outOfStockCount > 0 || unreadAlertsCount > 0 ? 'text-gold-300' : 'text-ivory-100'}`} aria-hidden="true" />
                  {(unreadAlertsCount > 0 || outOfStockCount > 0 || lowStockCount > 0) && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[0.62rem] font-bold tabular-nums ${outOfStockCount > 0 ? 'bg-rose-500 text-white' : 'bg-gold-400 text-indigo-900'}`}>
                      {Math.max(unreadAlertsCount, outOfStockCount + lowStockCount)}
                    </span>
                  )}
                </button>

                {alertsOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,24rem)] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
                    <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900">Store &amp; Stock Alerts</p>
                        <p className="text-[0.68rem] text-slate-500">
                          {outOfStockCount} out of stock · {lowStockCount} low stock · {unreadAlertsCount} unread
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadAlertsCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void markAlertRead()}
                            className="inline-flex items-center gap-1 text-[0.68rem] font-semibold text-[#64152F] hover:underline"
                          >
                            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark read
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-[68vh] space-y-3 overflow-y-auto p-3">
                      {stockAlerts.length > 0 && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[0.68rem] font-bold uppercase tracking-wider text-rose-800">
                              Stock Attention ({stockAlerts.length})
                            </p>
                            {effectiveOwnerWhatsapp && stockWhatsAppMessage && (
                              <a
                                href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, stockWhatsAppMessage)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[0.65rem] font-bold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3 w-3" aria-hidden="true" /> WhatsApp Owner
                              </a>
                            )}
                          </div>
                          <ul className="mt-2 space-y-1.5">
                            {stockAlerts.slice(0, 6).map((v) => (
                              <li key={v.variantId} className="flex items-center justify-between gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => jumpToTab('catalogue', { productId: v.productId, stockFilter: v.stock === 0 ? 'out' : 'low' })}
                                  className="min-w-0 truncate text-left font-medium text-slate-900 hover:text-[#64152F]"
                                >
                                  {v.productName} ({v.size})
                                </button>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-[0.62rem] font-bold ${
                                    v.stock === 0 ? 'bg-rose-600 text-white' : 'bg-amber-200 text-amber-900'
                                  }`}
                                >
                                  {v.stock === 0 ? 'OUT (0)' : `${v.stock} left`}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div>
                        <p className="px-1 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">
                          Latest Activity &amp; Website Events
                        </p>
                        {alerts.length === 0 ? (
                          <p className="px-1 py-4 text-center text-xs text-slate-500">All caught up — no recent alerts.</p>
                        ) : (
                          <ul className="mt-1.5 space-y-1.5">
                            {alerts.slice(0, 10).map((a) => (
                              <li
                                key={a.id}
                                className={`rounded-lg border p-2.5 text-xs ${a.is_read ? 'border-slate-100 bg-white opacity-75' : 'border-amber-200 bg-amber-50/50'}`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void markAlertRead(a.id);
                                      if (a.entity_type === 'product' && a.entity_id) {
                                        jumpToTab('catalogue', { productId: a.entity_id });
                                      } else if (a.entity_type === 'order' && a.entity_id) {
                                        jumpToTab('orders', { orderId: a.entity_id });
                                      } else if (a.entity_type === 'design_request') {
                                        jumpToTab('requests');
                                      } else {
                                        jumpToTab('notifications');
                                      }
                                    }}
                                    className="min-w-0 flex-1 text-left"
                                  >
                                    <p className="font-semibold text-slate-900">{a.title}</p>
                                    {a.body && <p className="mt-0.5 text-[0.7rem] text-slate-600">{a.body}</p>}
                                    <p className="mt-1 text-[0.62rem] text-slate-400">
                                      {new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                                    </p>
                                  </button>
                                  {effectiveOwnerWhatsapp && (
                                    <a
                                      href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, `*SHREEJI Update*\n${a.title}\n${a.body}`)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="shrink-0 rounded border border-emerald-200 bg-white px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700 hover:bg-emerald-50"
                                    >
                                      WA
                                    </a>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
                      {typeof Notification !== 'undefined' && Notification.permission === 'default' ? (
                        <button
                          type="button"
                          onClick={() => void Notification.requestPermission()}
                          className="font-semibold text-slate-600 hover:text-[#64152F]"
                        >
                          Enable Browser Alerts
                        </button>
                      ) : (
                        <span className="text-[0.68rem] text-slate-400">Live Realtime active</span>
                      )}
                      <button
                        type="button"
                        onClick={() => jumpToTab('notifications')}
                        className="font-semibold text-[#64152F] hover:underline"
                      >
                        Open Notification Hub →
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <Link
                to="/"
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-gold-400/40 bg-white/10 px-3 text-xs font-medium text-ivory-100 transition-colors hover:border-gold-300 hover:bg-white/20"
              >
                <Store className="h-3.5 w-3.5 text-gold-300" aria-hidden="true" />
                <span className="hidden sm:inline">View Site</span>
              </Link>
              <span className="hidden text-right xl:block">
                <span className="block text-xs font-semibold text-ivory-100">{ROLE_LABELS[role]}</span>
                <span className="block text-[0.68rem] text-ivory-200/80">{email}</span>
              </span>
              <button
                onClick={() => onSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 text-ivory-100 transition-colors hover:border-gold-300 hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Mobile Universal Search Bar */}
          <div className="relative mt-2.5 md:hidden">
            <div className="flex items-center overflow-hidden rounded-lg bg-white text-slate-900 shadow-sm">
              <Search className="ml-3 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={adminSearch}
                onFocus={() => setAdminSearchFocused(true)}
                onChange={(e) => {
                  setAdminSearch(e.target.value);
                  setAdminSearchFocused(true);
                }}
                placeholder="Search orders, products, payments, pages…"
                aria-label="Universal admin search"
                className="h-9 w-full bg-transparent px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {adminSearch && (
                <button
                  type="button"
                  onClick={() => setAdminSearch('')}
                  aria-label="Clear search"
                  className="px-2.5 text-slate-400"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {adminSearchFocused && (
              <div className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[65vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl">
                <AdminSearchPanel
                  query={trimmedAdminQ}
                  results={universalResults}
                  onSelectTab={jumpToTab}
                />
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* Mobile compact horizontal tab strip */}
        <div className="border-b border-slate-200 bg-white px-3 py-2.5 lg:hidden">
          <nav className="no-scrollbar flex gap-1.5 overflow-x-auto" aria-label="Admin sections mobile">
            {navGroups.flatMap((g) => g.items).filter((item) => item.show).map((item) => {
              const active = tab === item.tab;
              const Icon = item.Icon;
              return (
                <button
                  key={item.tab}
                  onClick={() => jumpToTab(item.tab)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#64152F] bg-[#64152F] text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                  {item.tab === 'orders' && pendingVerificationCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-gold-400 px-1.5 py-0.2 text-[0.6rem] font-bold text-indigo-900">
                      {pendingVerificationCount}
                    </span>
                  )}
                  {item.tab === 'catalogue' && outOfStockCount + lowStockCount > 0 && (
                    <span className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[0.6rem] font-bold ${outOfStockCount > 0 ? 'bg-rose-600 text-white' : 'bg-amber-300 text-amber-950'}`}>
                      {outOfStockCount + lowStockCount}
                    </span>
                  )}
                  {item.tab === 'notifications' && unreadAlertsCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-gold-400 px-1.5 py-0.2 text-[0.6rem] font-bold text-indigo-900">
                      {unreadAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Desktop sticky sidebar */}
        <aside className="hidden border-r border-slate-200 bg-white lg:sticky lg:top-[61px] lg:block lg:max-h-[calc(100vh-61px)] lg:w-64 lg:shrink-0 lg:self-start lg:overflow-y-auto">
          <nav className="space-y-0.5 p-3" aria-label="Admin sections">
            {navGroups.map((group) => (
              <Fragment key={group.heading || 'main'}>
                {group.heading !== '' && <p className="px-3 pb-1 pt-4 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">{group.heading}</p>}
                {group.items.filter((item) => item.show).map((item) => (
                  <AdminNavButton
                    key={item.tab}
                    tab={item.tab}
                    active={tab}
                    setTab={(t) => jumpToTab(t)}
                    Icon={item.Icon}
                    badge={
                      item.tab === 'orders' && pendingVerificationCount > 0
                        ? pendingVerificationCount
                        : item.tab === 'catalogue' && outOfStockCount + lowStockCount > 0
                          ? outOfStockCount + lowStockCount
                          : item.tab === 'notifications' && unreadAlertsCount > 0
                            ? unreadAlertsCount
                            : undefined
                    }
                  >
                    {item.label}
                  </AdminNavButton>
                ))}
              </Fragment>
            ))}
          </nav>
          <div className="border-t border-slate-100 p-3">
            <div className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#64152F] font-heading text-xs font-bold text-gold-300" aria-hidden="true">{(email[0] ?? 'S').toUpperCase()}</span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900">{ROLE_LABELS[role]}</p>
                <p className="truncate text-[0.68rem] text-slate-500" title={email}>{email}</p>
              </div>
            </div>
          </div>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-wider text-slate-400">SHREEJI Admin · {formattedNow}</p>
              <h1 className="mt-1 font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
                {tab === 'overview' ? `${greeting}, ${ROLE_LABELS[role]}.` : TAB_TITLES[tab]}
              </h1>
            </div>
            <button onClick={refresh} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
            </button>
          </div>
          {liveAlertToast && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-sm" role="status">
              <div className="flex items-center gap-2.5">
                {liveAlertToast.kind === 'out_of_stock' ? (
                  <PackageX className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                ) : (
                  <BellRing className="h-4 w-4 shrink-0 text-[#64152F]" aria-hidden="true" />
                )}
                <div>
                  <p className="font-bold text-slate-900">{liveAlertToast.title}</p>
                  {liveAlertToast.body && <p className="text-slate-700">{liveAlertToast.body}</p>}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {effectiveOwnerWhatsapp && (
                  <a
                    href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, `*SHREEJI Live Alert*\n${liveAlertToast.title}\n${liveAlertToast.body}`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[0.7rem] font-bold text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Notify Owner on WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLiveAlertToast(null)}
                  aria-label="Dismiss live alert"
                  className="rounded-md p-1 text-slate-500 hover:bg-amber-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          {error && <p className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error}</p>}
          {loading ? (
            <AdminSkeleton />
          ) : !hasModuleAccess(tab) ? (
            <EmptyAdmin text="You do not have access to this module. Ask an Admin or Super Admin to assign it." />
          ) : tab === 'overview' ? (
            <Overview
              orders={orders}
              products={products}
              stockAlerts={stockAlerts}
              pendingRequestsCount={requests.filter((r) => r.status === 'new' || r.status === 'reviewing').length}
              pendingReviewsCount={pendingReviewsCount}
              effectiveOwnerWhatsapp={effectiveOwnerWhatsapp}
              stockWhatsAppMessage={stockWhatsAppMessage}
              onNavigate={(t, opts) => jumpToTab(t, opts)}
              canManageCatalogue={canManageCatalogue}
            />
          ) : tab === 'catalogue' ? (
            <Catalogue
              products={products}
              categories={categories}
              collections={collections}
              onRefresh={refresh}
              focusedProductId={focusedProductId}
              stockFilter={catalogueStockFilter}
              onStockFilterChange={setCatalogueStockFilter}
              effectiveOwnerWhatsapp={effectiveOwnerWhatsapp}
              stockWhatsAppMessage={stockWhatsAppMessage}
            />
          ) : tab === 'categories' ? <CategoriesAdmin categories={categories} onRefresh={refresh} /> : tab === 'collections' ? <CollectionsAdmin collections={collections} onRefresh={refresh} /> : tab === 'homepage' ? <HomepageAdmin canEdit={canManageContent} /> : tab === 'orders' ? <AdminOrdersPanel orders={orders} onRefresh={refresh} canDelete={isSuperAdmin} focusedOrderId={focusedOrderId} /> : tab === 'payments' ? <AdminPaymentsPanel canEdit={canManageOrders} isSuperAdmin={isSuperAdmin} onOpenOrders={() => jumpToTab('orders')} /> : tab === 'custom' ? <AdminPosPanel products={products} orders={orders} onCompleted={refresh} /> : tab === 'coupons' ? <Coupons coupons={coupons} onRefresh={refresh} /> : tab === 'campaigns' ? <CampaignsAdmin products={products} onRefresh={refresh} /> : tab === 'notifications' ? <NotificationsAdmin /> : tab === 'reviews' ? <ReviewsAdminPanel products={products} canToggle={canManageCatalogue} onRefreshCatalogue={refresh} /> : tab === 'verses' ? <VersesAdmin verses={verses} divineNames={divineNames} onRefresh={refresh} /> : tab === 'media' ? <MediaAdmin media={media} onRefresh={refresh} /> : tab === 'settings' ? <SiteSettingsAdmin canEdit={canManageContent} isSuperAdmin={isSuperAdmin} /> : tab === 'staff' ? <StaffAdmin staff={staff} currentRole={role} onRefresh={refresh} /> : <DesignRequests requests={requests} products={products} onRefresh={refresh} legacyRole={toLegacyRole(role)} />}
        </main>
      </div>
    </div>
  );
}

function AdminSearchPanel({
  query,
  results,
  onSelectTab,
}: {
  query: string;
  results: {
    links: { id: string; label: string; subtitle: string; tab: Tab }[];
    orders: OrderRow[];
    products: ProductRow[];
    coupons: CouponRow[];
    categories: CategoryRow[];
    collections: CollectionRow[];
    requests: DesignRequestRow[];
    staff: StaffRow[];
  };
  onSelectTab: (tab: Tab, opts?: { orderId?: string; productId?: string }) => void;
}) {
  const hasAny =
    results.links.length > 0 ||
    results.orders.length > 0 ||
    results.products.length > 0 ||
    results.coupons.length > 0 ||
    results.categories.length > 0 ||
    results.collections.length > 0 ||
    results.requests.length > 0 ||
    results.staff.length > 0;

  if (!hasAny) {
    return (
      <p className="py-4 text-center text-xs text-slate-500">
        No matching sections, orders, or items for “{query}”.
      </p>
    );
  }

  return (
    <div className="space-y-3 text-left">
      {results.links.length > 0 && (
        <div>
          <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">
            {query ? 'Matching Pages & Quick Actions' : 'Quick Links'}
          </p>
          <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {results.links.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.tab)}
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50"
              >
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-slate-900">{item.label}</span>
                  <span className="block truncate text-[0.68rem] text-slate-500">{item.subtitle}</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      )}

      {results.orders.length > 0 && (
        <div className="border-t border-slate-100 pt-2.5">
          <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Orders</p>
          <div className="mt-1 space-y-1">
            {results.orders.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onSelectTab('orders', { orderId: o.id })}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">
                    {o.order_number} · {o.full_name}
                  </p>
                  <p className="truncate text-[0.68rem] text-slate-500">
                    {o.status.replace(/_/g, ' ')} · {o.payment_method.toUpperCase()}
                    {o.payment_reference ? ` · UTR ${o.payment_reference}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold tabular-nums text-slate-900">{formatMoney(o.total)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {results.products.length > 0 && (
        <div className="border-t border-slate-100 pt-2.5">
          <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Products</p>
          <div className="mt-1 space-y-1">
            {results.products.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectTab('catalogue', { productId: p.id })}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{p.name}</p>
                  <p className="truncate text-[0.68rem] text-slate-500">
                    {p.audience} · {p.is_published ? 'Published' : 'Hidden'}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold tabular-nums text-slate-900">{formatMoney(p.sale_price ?? p.price)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {(results.coupons.length > 0 || results.categories.length > 0 || results.collections.length > 0 || results.requests.length > 0 || results.staff.length > 0) && (
        <div className="border-t border-slate-100 pt-2.5">
          <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Other Matches</p>
          <div className="mt-1 flex flex-wrap gap-1.5 px-2">
            {results.coupons.map((c) => (
              <button key={c.id} type="button" onClick={() => onSelectTab('coupons')} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#64152F]">
                Coupon: {c.code}
              </button>
            ))}
            {results.categories.map((c) => (
              <button key={c.id} type="button" onClick={() => onSelectTab('categories')} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#64152F]">
                Category: {c.label}
              </button>
            ))}
            {results.collections.map((c) => (
              <button key={c.id} type="button" onClick={() => onSelectTab('collections')} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#64152F]">
                Collection: {c.label}
              </button>
            ))}
            {results.requests.map((r) => (
              <button key={r.id} type="button" onClick={() => onSelectTab('requests')} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#64152F]">
                Design Request: {r.email || r.size}
              </button>
            ))}
            {results.staff.map((s) => (
              <button key={s.user_id} type="button" onClick={() => onSelectTab('staff')} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:border-[#64152F]">
                Staff: {s.email}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AdminNavButton({ tab, active, setTab, Icon, badge, children }: { tab: Tab; active: Tab; setTab: (tab: Tab) => void; Icon: typeof LayoutDashboard; badge?: number; children: React.ReactNode }) {
  const isActive = active === tab;
  return (
    <button
      onClick={() => setTab(tab)}
      aria-current={isActive ? 'page' : undefined}
      className={`flex min-h-[40px] w-full min-w-0 items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium leading-tight transition-colors ${isActive ? 'bg-[#64152F] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{children}</span>
      </span>
      {badge !== undefined && badge > 0 && (
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.65rem] font-bold tabular-nums ${isActive ? 'bg-gold-400 text-indigo-900' : 'bg-amber-100 text-amber-800'}`}>
          {badge}
        </span>
      )}
    </button>
  );
}

function buildTrend(orders: OrderRow[]): { date: string; label: string; revenue: number; count: number }[] {
  const days: { date: string; label: string; revenue: number; count: number }[] = [];
  const formatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
  for (let offset = 13; offset >= 0; offset -= 1) {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - offset);
    const key = day.toISOString().slice(0, 10);
    const matching = orders.filter(
      (order) => normalizePaymentStatus(order.payment_status) === 'paid' && order.created_at.slice(0, 10) === key
    );
    days.push({
      date: formatter.format(day),
      label: formatter.format(day).split(' ')[0],
      revenue: matching.reduce((sum, order) => sum + order.total, 0),
      count: matching.length,
    });
  }
  return days;
}

function AdminSkeleton() {
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-busy="true">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-28 animate-pulse rounded-xl bg-slate-200/70" />)}</div>;
}

function Overview({
  orders,
  products,
  stockAlerts,
  pendingRequestsCount,
  pendingReviewsCount,
  effectiveOwnerWhatsapp,
  stockWhatsAppMessage,
  onNavigate,
  canManageCatalogue,
}: {
  orders: OrderRow[];
  products: ProductRow[];
  stockAlerts: StockAlertVariant[];
  pendingRequestsCount: number;
  pendingReviewsCount: number;
  effectiveOwnerWhatsapp: string;
  stockWhatsAppMessage: string;
  onNavigate: (tab: Tab, opts?: { orderId?: string; productId?: string; stockFilter?: 'all' | 'out' | 'low' }) => void;
  canManageCatalogue: boolean;
}) {
  return (
    <div className="space-y-6">
      <AdminDashboardCharts
        orders={orders}
        products={products}
        stockAlerts={stockAlerts}
        pendingRequestsCount={pendingRequestsCount}
        pendingReviewsCount={pendingReviewsCount}
        effectiveOwnerWhatsapp={effectiveOwnerWhatsapp}
        stockWhatsAppMessage={stockWhatsAppMessage}
        canManageCatalogue={canManageCatalogue}
        onNavigate={(t, opts) => onNavigate(t, opts)}
      />

      {orders.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-lg font-bold text-slate-900">Latest Orders</h2>
              <p className="text-xs text-slate-500">Online, WhatsApp, COD &amp; POS orders in one stream</p>
            </div>
            <button type="button" onClick={() => onNavigate('orders')} className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              Open Orders <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {orders.slice(0, 5).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onNavigate('orders', { orderId: o.id })}
                className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left text-sm hover:bg-slate-50 px-2 rounded"
              >
                <div>
                  <span className="font-semibold text-slate-900">{o.order_number}</span>
                  <span className="ml-2 text-xs text-slate-500">· {o.full_name} · {o.payment_method.toUpperCase()}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-slate-700">
                    {o.status.replace(/_/g, ' ')}
                  </span>
                  <span className="font-bold tabular-nums text-slate-900">{formatMoney(o.total)}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Catalogue({
  products,
  categories,
  collections,
  onRefresh,
  focusedProductId,
  stockFilter,
  onStockFilterChange,
  effectiveOwnerWhatsapp,
  stockWhatsAppMessage,
}: {
  products: ProductRow[];
  categories: CategoryRow[];
  collections: CollectionRow[];
  onRefresh: () => void;
  focusedProductId?: string | null;
  stockFilter: 'all' | 'out' | 'low';
  onStockFilterChange: (next: 'all' | 'out' | 'low') => void;
  effectiveOwnerWhatsapp: string;
  stockWhatsAppMessage: string;
}) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(focusedProductId ?? null);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<ProductRow | null>(null);

  useEffect(() => {
    if (focusedProductId) setExpandedId(focusedProductId);
  }, [focusedProductId]);

  const executeDeleteProduct = async (product: ProductRow) => {
    setActionError(null);
    const { error } = await supabase.rpc('admin_delete_product', { p_product_id: product.id });
    if (error) {
      setActionError(error.message.includes('has orders')
        ? 'This product has orders, so it cannot be deleted. Archive it instead — its order history stays safe.'
        : friendlyError());
      return;
    }
    onRefresh();
  };

  const outProductsCount = products.filter((p) => p.status !== 'archived' && (p.product_variants ?? []).some((v) => v.stock === 0)).length;
  const lowProductsCount = products.filter((p) => p.status !== 'archived' && (p.product_variants ?? []).some((v) => v.stock > 0 && v.stock <= 10)).length;

  const visibleProducts = products.filter((product) => {
    if (stockFilter === 'out') return product.status !== 'archived' && (product.product_variants ?? []).some((v) => v.stock === 0);
    if (stockFilter === 'low') return product.status !== 'archived' && (product.product_variants ?? []).some((v) => v.stock > 0 && v.stock <= 10);
    return true;
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter catalogue by stock level">
          <button
            type="button"
            onClick={() => onStockFilterChange('all')}
            className={`min-h-[34px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
              stockFilter === 'all' ? 'border-[#64152F] bg-[#64152F] text-white' : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
            }`}
          >
            All ({products.length})
          </button>
          <button
            type="button"
            onClick={() => onStockFilterChange('out')}
            className={`min-h-[34px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
              stockFilter === 'out'
                ? 'border-rose-600 bg-rose-600 text-white'
                : outProductsCount > 0
                  ? 'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            Out of Stock ({outProductsCount})
          </button>
          <button
            type="button"
            onClick={() => onStockFilterChange('low')}
            className={`min-h-[34px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
              stockFilter === 'low'
                ? 'border-amber-600 bg-amber-600 text-white'
                : lowProductsCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            Low Stock ≤10 ({lowProductsCount})
          </button>
        </div>

        {effectiveOwnerWhatsapp && stockWhatsAppMessage && (outProductsCount > 0 || lowProductsCount > 0) && (
          <a
            href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, stockWhatsAppMessage)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            WhatsApp Stock Alert
          </a>
        )}
      </div>

      {actionError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600" role="alert">{actionError}</p>}
      <AddProductWizard categories={categories} onCreated={onRefresh} />
      <div className="space-y-3">
        {visibleProducts.map((product) =>
          expandedId === product.id ? (
            <ProductEditor key={product.id} product={product} allProducts={products} collections={collections} onSaved={onRefresh} onDelete={() => setConfirmDeleteProduct(product)} onCollapse={() => setExpandedId(null)} />
          ) : (
            <ProductSummary key={product.id} product={product} onEdit={() => setExpandedId(product.id)} />
          )
        )}
      </div>
      <ConfirmDialog
        open={Boolean(confirmDeleteProduct)}
        title="Delete product?"
        description={confirmDeleteProduct ? `Permanently delete "${confirmDeleteProduct.name}" with all its sizes and stock? This cannot be undone.` : ''}
        confirmLabel="Delete product"
        tone="danger"
        onClose={() => setConfirmDeleteProduct(null)}
        onConfirm={async () => {
          if (confirmDeleteProduct) await executeDeleteProduct(confirmDeleteProduct);
          setConfirmDeleteProduct(null);
        }}
      />
      {visibleProducts.length === 0 && (
        <EmptyAdmin
          text={
            stockFilter === 'out'
              ? 'No out-of-stock products right now.'
              : stockFilter === 'low'
                ? 'No low-stock products right now.'
                : 'No products yet — use “Add a new product” above to create your first one.'
          }
        />
      )}
    </section>
  );
}

function ProductSummary({ product, onEdit }: { product: ProductRow; onEdit: () => void }) {
  const archived = product.status === 'archived';
  const onSale = product.sale_price !== null;
  const variants = product.product_variants ?? [];
  const totalStock = variants.reduce((sum, variant) => sum + variant.stock, 0);
  const emptySizes = variants.filter((v) => v.stock === 0);
  const lowSizes = variants.filter((v) => v.stock > 0 && v.stock <= 10);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white px-4 py-3.5 shadow-sm transition-colors hover:border-slate-300 ${archived ? 'border-rose-200 opacity-75' : emptySizes.length > 0 ? 'border-rose-200' : 'border-slate-200'}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-heading text-base font-bold text-slate-900">{product.name}</p>
          {archived && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[0.62rem] font-semibold text-rose-700">Archived</span>}
          <span className={`rounded-full px-2 py-0.5 text-[0.62rem] font-semibold ${product.is_published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
            {product.is_published ? 'Published' : 'Draft'}
          </span>
          {emptySizes.length > 0 && !archived && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[0.62rem] font-bold text-rose-700">
              Out: {emptySizes.map((v) => v.size).join(', ')}
            </span>
          )}
          {lowSizes.length > 0 && !archived && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[0.62rem] font-bold text-amber-800">
              Low: {lowSizes.map((v) => `${v.size}(${v.stock})`).join(', ')}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          {formatMoney(product.sale_price ?? product.price)}{onSale ? ` (sale, was ${formatMoney(product.price)})` : ''} · {totalStock} in stock
        </p>
      </div>
      <button onClick={onEdit} className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:border-[#64152F] hover:bg-white">
        Edit
      </button>
    </div>
  );
}

const SIZE_OPTIONS = ['S', 'M', 'L', 'XL'] as const;

function NewProductForm({ categories, onCreated }: { categories: CategoryRow[]; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [themeLine, setThemeLine] = useState('');
  const [description, setDescription] = useState('');
  const [colours, setColours] = useState<string[]>([]);
  const [colourDraft, setColourDraft] = useState('');
  const [vrindavan, setVrindavan] = useState(false);
  const [audience, setAudience] = useState('unisex');
  const [designStory, setDesignStory] = useState('');
  const [shlokaText, setShlokaText] = useState('');
  const [shlokaTranslit, setShlokaTranslit] = useState('');
  const [shlokaTranslation, setShlokaTranslation] = useState('');
  const [shlokaSource, setShlokaSource] = useState('');
  const [fabric, setFabric] = useState('');
  const [gsm, setGsm] = useState('');
  const [fit, setFit] = useState('');
  const [printMethod, setPrintMethod] = useState('');
  const [washCare, setWashCare] = useState('');
  const [country, setCountry] = useState('India');
  const [qualityDetails, setQualityDetails] = useState('');
  const [stock, setStock] = useState<Record<string, string>>({ S: '', M: '', L: '', XL: '' });
  const [pendingImages, setPendingImages] = useState<{ storage_path: string; alt_text: string }[]>([]);
  const [imageBusy, setImageBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const productCategories = categories;

  const addImageFiles = async (list: FileList) => {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    if (pendingImages.length + incoming.length > 8) { setMessage('A product can have at most 8 images.'); return; }
    setImageBusy(true); setMessage(null);
    for (const file of incoming) {
      try {
        const result = await uploadProductImage(file, name || 'new-product');
        setPendingImages((current) => [...current, { storage_path: result.path, alt_text: result.alt }]);
      } catch (e) {
        setImageBusy(false);
        setMessage(e instanceof Error ? e.message : friendlyError());
        return;
      }
    }
    setImageBusy(false);
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setMessage(null);
    const sizes = SIZE_OPTIONS.filter((size) => stock[size] !== '').map((size) => ({ size, stock: Number(stock[size] || 0) }));
    const colourList = colours.map((c) => c.trim()).filter((c) => c.length > 0);
    const { data, error } = await supabase.rpc('admin_create_product', {
      p_name: name.trim(),
      p_category_id: categoryId,
      p_price: Number(price),
      p_mrp: Number(mrp || price),
      p_colour: colourList[0] ?? '',
      p_theme_line: themeLine.trim(),
      p_description: description.trim() || null,
      p_vrindavan: vrindavan,
      p_sizes: sizes,
      p_images: pendingImages.map((image) => ({ storage_path: image.storage_path, alt_text: image.alt_text })),
      p_colours: colourList,
      p_audience: audience,
      p_design_story: designStory.trim(),
      p_shloka_text: shlokaText.trim(),
      p_shloka_transliteration: shlokaTranslit.trim(),
      p_shloka_translation: shlokaTranslation.trim(),
      p_shloka_source: shlokaSource.trim(),
      p_fabric: fabric.trim(),
      p_gsm: gsm.trim() === '' ? null : Number(gsm),
      p_fit: fit.trim(),
      p_print_method: printMethod.trim(),
      p_wash_care: washCare.trim(),
      p_country_of_origin: country.trim(),
      p_quality_details: qualityDetails.trim(),
    });
    setBusy(false);
    if (error || !data) { setMessage(friendlyError(error)); return; }
    setMessage('Product created — find it below (marked Unpublished). Its photos are saved with it; tick Published and Save when you are ready to go live.');
    setName(''); setPrice(''); setMrp(''); setThemeLine(''); setDescription(''); setVrindavan(false); setStock({ S: '', M: '', L: '', XL: '' }); setPendingImages([]); setColours([]); setColourDraft(''); setAudience('unisex'); setDesignStory(''); setShlokaText(''); setShlokaTranslit(''); setShlokaTranslation(''); setShlokaSource(''); setFabric(''); setGsm(''); setFit(''); setPrintMethod(''); setWashCare(''); setCountry('India'); setQualityDetails('');
    onCreated();
  };

  if (!open) {
    return <div className="border border-gold-400/30 bg-ivory-100 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-heading text-2xl text-indigo-900">Add a new product</h2><p className="mt-1 text-xs text-indigo-500">Creates the product with its sizes and stock in one step. It stays hidden from the store until you publish it below.</p></div><button onClick={() => setOpen(true)} className="btn-primary">+ New product</button></div>{message && <p className="mt-3 text-xs text-green-700" role="status">{message}</p>}</div>;
  }

  return (
    <form onSubmit={create} className="border border-gold-400/30 bg-ivory-100 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-heading text-2xl text-indigo-900">Add a new product</h2><button type="button" onClick={() => { setOpen(false); setMessage(null); }} className="min-h-[40px] border border-indigo-700/20 px-3 text-xs text-indigo-600 hover:bg-cream-300">Close</button></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-indigo-600">Name *<input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Radha Rani Classic Tee" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
        <label className="text-xs font-medium text-indigo-600">Category *<select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"><option value="" disabled>Choose…</option>{productCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="text-xs font-medium text-indigo-600">Who is it for<select value={audience} onChange={(e) => setAudience(e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"><option value="unisex">Unisex (default)</option><option value="men">Men</option><option value="women">Women</option></select></label>
        <label className="text-xs font-medium text-indigo-600">Price (₹) *<input required type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
        <label className="text-xs font-medium text-indigo-600">MRP (₹) — defaults to price<input type="number" min="0" value={mrp} onChange={(e) => setMrp(e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
        <label className="text-xs font-medium text-indigo-600">Short theme line<input maxLength={120} value={themeLine} onChange={(e) => setThemeLine(e.target.value)} placeholder="Everyday devotion, softly spoken" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
        <div className="sm:col-span-2">
          <p className="text-xs font-medium text-indigo-600">Colours (optional, up to 8)</p>
          <div className="mt-1 flex gap-2">
            <input value={colourDraft} maxLength={40} onChange={(e) => setColourDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const value = colourDraft.trim(); if (value && !colours.some((c) => c.toLowerCase() === value.toLowerCase()) && colours.length < 8) setColours([...colours, value]); setColourDraft(''); } }} placeholder="Ivory — press Enter to add" className="min-h-[42px] flex-1 border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            <button type="button" onClick={() => { const value = colourDraft.trim(); if (value && !colours.some((c) => c.toLowerCase() === value.toLowerCase()) && colours.length < 8) setColours([...colours, value]); setColourDraft(''); }} disabled={colours.length >= 8} className="btn-outline">Add</button>
          </div>
          {colours.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{colours.map((colour) => <span key={colour} className="flex items-center gap-1.5 border border-gold-400/40 bg-cream-200 px-2.5 py-1 text-xs text-indigo-700">{colour}<button type="button" onClick={() => setColours(colours.filter((c) => c !== colour))} className="text-rust-600 hover:text-rust-400" aria-label={`Remove colour ${colour}`}>×</button></span>)}</div>}
          <p className="mt-1 text-xs text-indigo-500">Buyers see these as choices on the product page.</p>
        </div>
        <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Description (optional)<textarea rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
      </div>
      <details className="mt-4 border border-gold-400/20 bg-cream-200 px-4 py-3">
        <summary className="cursor-pointer text-xs font-medium uppercase tracking-widest2 text-indigo-500">Sacred details (optional)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Design story<textarea rows={2} maxLength={2000} value={designStory} onChange={(e) => setDesignStory(e.target.value)} placeholder="The inspiration behind this piece — shown as “Meaning Behind the Design”" className="mt-1 w-full border border-indigo-700/20 bg-ivory-100 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Shloka (Sanskrit verse)<textarea rows={2} maxLength={500} value={shlokaText} onChange={(e) => setShlokaText(e.target.value)} placeholder="Leave blank to hide the verse section" className="mt-1 w-full border border-indigo-700/20 bg-ivory-100 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Transliteration<input maxLength={300} value={shlokaTranslit} onChange={(e) => setShlokaTranslit(e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Verse source<input maxLength={200} value={shlokaSource} onChange={(e) => setShlokaSource(e.target.value)} placeholder="e.g. Bhagavad Gita 2.47" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Verse meaning (English)<textarea rows={2} maxLength={800} value={shlokaTranslation} onChange={(e) => setShlokaTranslation(e.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-ivory-100 px-3 py-2 text-sm text-indigo-900" /></label>
        </div>
      </details>
      <details className="mt-3 border border-gold-400/20 bg-cream-200 px-4 py-3">
        <summary className="cursor-pointer text-xs font-medium uppercase tracking-widest2 text-indigo-500">Specifications (optional)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium text-indigo-600">Fabric<input maxLength={120} value={fabric} onChange={(e) => setFabric(e.target.value)} placeholder="Premium combed cotton" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">GSM (fabric weight)<input type="number" min="0" max="1000" value={gsm} onChange={(e) => setGsm(e.target.value)} placeholder="240" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Fit<input maxLength={80} value={fit} onChange={(e) => setFit(e.target.value)} placeholder="Regular — defaults if blank" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Print method<input maxLength={120} value={printMethod} onChange={(e) => setPrintMethod(e.target.value)} placeholder="DTG" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Wash care<input maxLength={300} value={washCare} onChange={(e) => setWashCare(e.target.value)} placeholder="Machine wash cold, inside out" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Country of origin<input maxLength={80} value={country} onChange={(e) => setCountry(e.target.value)} placeholder="India" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2 lg:col-span-3">Quality &amp; Craftsmanship details<textarea rows={2} maxLength={1000} value={qualityDetails} onChange={(e) => setQualityDetails(e.target.value)} placeholder="Pre-shrunk combed cotton, double-stitched seams, fade-resistant devotional ink" className="mt-1 w-full border border-indigo-700/20 bg-ivory-100 px-3 py-2 text-sm text-indigo-900" /></label>
        </div>
      </details>
      <div className="mt-4">
        <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Sizes and stock *</p>
        <p className="mt-1 text-xs text-indigo-500">Enter a stock number for every size you want to sell. Leave a size blank to skip it.</p>
        <div className="mt-2 grid max-w-md grid-cols-4 gap-3">
          {SIZE_OPTIONS.map((size) => (
            <label key={size} className="text-xs font-medium text-indigo-600">{size}<input type="number" min="0" max="10000" value={stock[size]} onChange={(e) => setStock({ ...stock, [size]: e.target.value })} placeholder="—" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-2 text-sm text-indigo-900" /></label>
          ))}
        </div>
        <label className="mt-4 flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={vrindavan} onChange={(e) => setVrindavan(e.target.checked)} className="accent-indigo-700" /> Part of the Vrindavan collection</label>
      </div>
      <div className="mt-4">
        <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Photos (optional)</p>
        <p className="mt-1 text-xs text-indigo-500">Uploaded with the product; the first becomes the main shop image. You can add or reorder more any time in the product's Photos section.</p>
        {pendingImages.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {pendingImages.map((image, index) => (
              <li key={image.storage_path} className="border border-gold-400/30 bg-cream-200 p-1.5 text-center">
                <img src={createMediaUrl(image.storage_path)} alt={`Photo ${index + 1}`} className="h-16 w-12 object-cover" />
                <button type="button" onClick={() => setPendingImages((current) => current.filter((_, i) => i !== index))} className="mt-1 block w-full text-[0.65rem] text-rust-600 hover:text-rust-400">Remove</button>
              </li>
            ))}
          </ul>
        )}
        {pendingImages.length < 8 && (
          <label className="mt-2 inline-block cursor-pointer border border-indigo-700/30 px-4 py-2 text-xs font-medium text-indigo-700 hover:border-gold-400">
            {imageBusy ? 'Uploading…' : '+ Add photos'}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={imageBusy} onChange={(event) => { const list = event.target.files; if (list) addImageFiles(list); event.target.value = ''; }} />
          </label>
        )}
      </div>
      <button disabled={busy} className="btn-primary mt-5">{busy ? 'Creating…' : 'Create product'}</button>
      {message && <p className={`mt-3 text-xs ${message.startsWith('Product created') ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}
    </form>
  );
}

function ProductEditor({ product, allProducts, collections, onSaved, onDelete, onCollapse }: { product: ProductRow; allProducts: ProductRow[]; collections: CollectionRow[]; onSaved: () => void; onDelete: () => void; onCollapse: () => void }) {
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(String(product.price));
  const [mrp, setMrp] = useState(String(product.mrp));
  const [published, setPublished] = useState(product.is_published);
  const [vrindavan, setVrindavan] = useState(product.vrindavan_collection);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const link = product.product_collections?.[0];
  const [showInMenu, setShowInMenu] = useState(link?.show_in_menu ?? false);
  const [menuOrder, setMenuOrder] = useState(String(link?.menu_order ?? 0));
  const [isFeatured, setIsFeatured] = useState(link?.is_featured ?? false);
  const [salePrice, setSalePrice] = useState(product.sale_price === null ? '' : String(product.sale_price));
  const [saleStart, setSaleStart] = useState(product.sale_starts_at ? toLocalInput(product.sale_starts_at) : '');
  const [saleEnd, setSaleEnd] = useState(product.sale_ends_at ? toLocalInput(product.sale_ends_at) : '');
  const [selectedCollections, setSelectedCollections] = useState<string[]>((product.product_collections ?? []).map((entry) => entry.collection_id));
  const [colours, setColours] = useState<string[]>(product.colours ?? []);
  const [colourDraft, setColourDraft] = useState('');
  const [audience, setAudience] = useState(product.audience || 'unisex');
  const [themeLine, setThemeLine] = useState(product.theme_line ?? '');
  const [description, setDescription] = useState(product.description ?? '');
  const [designStory, setDesignStory] = useState(product.design_story ?? '');
  const [qualityDetails, setQualityDetails] = useState(product.quality_details ?? '');
  const [relatedIds, setRelatedIds] = useState<string[]>(product.related_product_ids ?? []);
  const [shlokaText, setShlokaText] = useState(product.shloka_text ?? '');
  const [shlokaTranslit, setShlokaTranslit] = useState(product.shloka_transliteration ?? '');
  const [shlokaTranslation, setShlokaTranslation] = useState(product.shloka_translation ?? '');
  const [shlokaSource, setShlokaSource] = useState(product.shloka_source ?? '');
  const [fabric, setFabric] = useState(product.fabric ?? '');
  const [gsm, setGsm] = useState(product.gsm === null ? '' : String(product.gsm));
  const [fit, setFit] = useState(product.fit ?? '');
  const [printMethod, setPrintMethod] = useState(product.print_method ?? '');
  const [washCare, setWashCare] = useState(product.wash_care ?? '');
  const [country, setCountry] = useState(product.country_of_origin || 'India');
  const [collectionMessage, setCollectionMessage] = useState<string | null>(null);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const archived = product.status === 'archived';

  const addColour = () => {
    const value = colourDraft.trim();
    if (value && colours.length < 8 && !colours.some((c) => c.toLowerCase() === value.toLowerCase())) setColours((current) => [...current, value]);
    setColourDraft('');
  };

  const save = async () => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_update_product', {
      p_product_id: product.id,
      p_name: name,
      p_price: Number(price),
      p_mrp: Number(mrp),
      p_is_published: published,
      p_vrindavan_collection: vrindavan,
      p_colours: colours.map((c) => c.trim()).filter((c) => c.length > 0),
      p_audience: audience,
      p_theme_line: themeLine,
      p_description: description,
      p_design_story: designStory,
      p_shloka_text: shlokaText,
      p_shloka_transliteration: shlokaTranslit,
      p_shloka_translation: shlokaTranslation,
      p_shloka_source: shlokaSource,
      p_fabric: fabric,
      p_gsm: gsm.trim() === '' ? null : Number(gsm),
      p_fit: fit,
      p_print_method: printMethod,
      p_wash_care: washCare,
      p_country_of_origin: country,
      p_quality_details: qualityDetails,
      p_related_product_ids: relatedIds,
    });
    if (error) { setMessage(friendlyError(error)); setBusy(false); return; }
    const menuResult = await supabase.rpc('admin_update_vrindavan_menu', { p_product_id: product.id, p_show_in_menu: showInMenu, p_menu_order: Number(menuOrder || 0), p_is_featured: isFeatured });
    setMessage(menuResult.error ? friendlyError(menuResult.error) : 'Saved');
    if (!menuResult.error) onSaved();
    setBusy(false);
  };

  const saveSale = async () => {
    setBusy(true); setMessage(null);
    const trimmed = salePrice.trim();
    const { error } = await supabase.rpc('admin_set_sale_price', {
      p_product_id: product.id,
      p_sale_price: trimmed === '' ? null : Number(trimmed),
      p_sale_starts_at: saleStart ? new Date(saleStart).toISOString() : null,
      p_sale_ends_at: saleEnd ? new Date(saleEnd).toISOString() : null,
    });
    setMessage(error ? friendlyError() : trimmed === '' ? 'Sale removed' : 'Sale saved');
    if (!error) onSaved();
    setBusy(false);
  };

  const executeArchiveToggle = async (archiving: boolean) => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_archive_product', { p_product_id: product.id, p_archive: archiving });
    setMessage(error ? friendlyError() : archiving ? 'Archived' : 'Restored');
    if (!error) onSaved();
    setBusy(false);
  };

  const toggleArchive = async () => {
    const archiving = !archived;
    if (archiving) {
      setConfirmArchiveOpen(true);
      return;
    }
    await executeArchiveToggle(false);
  };

  const saveCollections = async () => {
    setBusy(true); setCollectionMessage(null);
    const { error } = await supabase.rpc('admin_set_product_collections', { p_product_id: product.id, p_collection_ids: selectedCollections });
    setCollectionMessage(error ? friendlyError() : 'Collections saved');
    if (!error) onSaved();
    setBusy(false);
  };

  return <article className={`border bg-ivory-100 p-5 ${archived ? 'border-rust-200 opacity-80' : 'border-gold-400/30'}`}><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-widest2 text-gold-600">Product{archived ? ' · Archived' : ''}</p><h2 className="mt-1 font-heading text-2xl text-indigo-900">{product.name}</h2><p className="mt-1 text-xs text-indigo-500">/{product.slug}</p></div><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} className="accent-indigo-700" /> Published</label><label className="flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={vrindavan} onChange={(event) => setVrindavan(event.target.checked)} className="accent-indigo-700" /> Vrindavan</label><button onClick={toggleArchive} disabled={busy} className={`min-h-[40px] border px-3 text-xs font-medium ${archived ? 'border-green-700/30 text-green-700 hover:bg-green-50' : 'border-rust-200 text-rust-600 hover:bg-rust-50'}`}>{archived ? 'Restore' : 'Archive'}</button><button onClick={onCollapse} disabled={busy} className="min-h-[40px] border border-indigo-700/20 px-3 text-xs font-medium text-indigo-600 hover:bg-cream-300">Close</button><button onClick={onDelete} disabled={busy} className="min-h-[40px] border border-rust-200 px-3 text-xs font-medium text-rust-600 hover:bg-rust-50" aria-label={`Delete ${product.name}`}>Delete</button></div></div><div className="mt-5 grid gap-3 sm:grid-cols-[1.5fr_0.6fr_0.6fr_auto] sm:items-end"><label className="text-xs font-medium text-indigo-600">Name<input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><label className="text-xs font-medium text-indigo-600">Price<input type="number" min="0" value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><label className="text-xs font-medium text-indigo-600">MRP<input type="number" min="0" value={mrp} onChange={(event) => setMrp(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><button onClick={save} disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save'}</button></div>
      <div className="mt-4 border-t border-gold-400/20 pt-4">
        <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Sale price</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-[0.7fr_1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-medium text-indigo-600">Sale price (₹)<input type="number" min="0" value={salePrice} placeholder="No sale" onChange={(event) => setSalePrice(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Starts (optional)<input type="datetime-local" value={saleStart} onChange={(event) => setSaleStart(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Ends (optional)<input type="datetime-local" value={saleEnd} onChange={(event) => setSaleEnd(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <button onClick={saveSale} disabled={busy} className="btn-outline">Save sale</button>
        </div>
        <p className="mt-2 text-xs text-indigo-500">Leave sale price empty to remove a sale. The server checks sale price is below the price, and price below MRP.</p>
      </div>
      <div className="mt-4 border-t border-gold-400/20 pt-4">
        <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Vrindavan menu placement</p>
        <div className="mt-2 flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={showInMenu} onChange={(event) => setShowInMenu(event.target.checked)} className="accent-indigo-700" /> Show in Vrindavan menu</label>
          <label className="text-xs font-medium text-indigo-600">Menu position<input type="number" min="0" value={menuOrder} onChange={(event) => setMenuOrder(event.target.value)} className="mt-1 h-9 w-20 border border-indigo-700/20 bg-cream-200 px-2 text-sm text-indigo-900" /></label>
          <label className="flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={isFeatured} onChange={(event) => setIsFeatured(event.target.checked)} className="accent-indigo-700" /> Featured</label>
          <p className="text-xs text-indigo-500">Saved with the Save button above.</p>
        </div>
      </div>
      <div className="mt-4 border-t border-gold-400/20 pt-4">
        <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Colours (up to 8)</p>
        <div className="mt-2 flex gap-2">
          <input value={colourDraft} maxLength={40} onChange={(event) => setColourDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addColour(); } }} placeholder="e.g. Ivory" className="min-h-[42px] flex-1 border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 sm:max-w-xs" />
          <button type="button" onClick={addColour} disabled={colours.length >= 8} className="btn-outline">Add</button>
        </div>
        {colours.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{colours.map((colour) => <span key={colour} className="flex items-center gap-1.5 border border-gold-400/40 bg-cream-200 px-2.5 py-1 text-xs text-indigo-700">{colour}<button type="button" onClick={() => setColours(colours.filter((c) => c !== colour))} className="text-rust-600 hover:text-rust-400" aria-label={`Remove colour ${colour}`}>×</button></span>)}</div>}
        <p className="mt-2 text-xs text-indigo-500">Saved with the Save button above. Buyers pick from these on the product page.</p>
      </div>
      <details className="mt-4 border-t border-gold-400/20 pt-4">
        <summary className="cursor-pointer text-xs font-medium uppercase tracking-widest2 text-indigo-500">Product page details</summary>
        <p className="mt-2 text-xs text-indigo-500">Everything buyers read on the product page: theme line, description, design story, sacred verse and specifications. Saved with the Save button above. Empty a box to remove that line from the page.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-medium text-indigo-600">Theme line<input maxLength={120} value={themeLine} onChange={(event) => setThemeLine(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Who is it for<select value={audience} onChange={(event) => setAudience(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"><option value="unisex">Unisex</option><option value="men">Men</option><option value="women">Women</option></select></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Description<textarea rows={3} maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Design story<textarea rows={2} maxLength={2000} value={designStory} onChange={(event) => setDesignStory(event.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Shloka (Sanskrit verse)<textarea rows={2} maxLength={500} value={shlokaText} onChange={(event) => setShlokaText(event.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Transliteration<input maxLength={300} value={shlokaTranslit} onChange={(event) => setShlokaTranslit(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Verse source<input maxLength={200} value={shlokaSource} onChange={(event) => setShlokaSource(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Verse meaning (English)<textarea rows={2} maxLength={800} value={shlokaTranslation} onChange={(event) => setShlokaTranslation(event.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Fabric<input maxLength={120} value={fabric} onChange={(event) => setFabric(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">GSM (fabric weight)<input type="number" min="0" max="1000" value={gsm} onChange={(event) => setGsm(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Fit<input maxLength={80} value={fit} onChange={(event) => setFit(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Print method<input maxLength={120} value={printMethod} onChange={(event) => setPrintMethod(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Wash care<input maxLength={300} value={washCare} onChange={(event) => setWashCare(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Country of origin<input maxLength={80} value={country} onChange={(event) => setCountry(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Quality &amp; Craftsmanship details<textarea rows={2} maxLength={1000} value={qualityDetails} onChange={(event) => setQualityDetails(event.target.value)} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900" /></label>
        </div>
      </details>
      {allProducts.filter((p) => p.id !== product.id && p.status !== 'archived').length > 0 && (
        <div className="mt-4 border-t border-gold-400/20 pt-4">
          <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Related products (optional)</p>
          <p className="mt-1 text-xs text-indigo-500">Pick products to show under “You may also like”. Leave empty to auto-match by collection/category.</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {allProducts
              .filter((p) => p.id !== product.id && p.status !== 'archived')
              .map((other) => (
                <label key={other.id} className="flex items-center gap-2 text-xs text-indigo-700">
                  <input
                    type="checkbox"
                    checked={relatedIds.includes(other.id)}
                    onChange={(event) =>
                      setRelatedIds((prev) =>
                        event.target.checked ? [...prev, other.id] : prev.filter((id) => id !== other.id)
                      )
                    }
                    className="accent-indigo-700"
                  />
                  {other.name}
                </label>
              ))}
          </div>
        </div>
      )}
      {collections.length > 0 && (
        <div className="mt-4 border-t border-gold-400/20 pt-4">
          <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Collections</p>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            {collections.map((collection) => <label key={collection.id} className="flex items-center gap-2 text-xs text-indigo-600"><input type="checkbox" checked={selectedCollections.includes(collection.id)} onChange={(event) => setSelectedCollections((current) => event.target.checked ? [...current, collection.id] : current.filter((id) => id !== collection.id))} className="accent-indigo-700" /> {collection.label}</label>)}
            <button onClick={saveCollections} disabled={busy} className="btn-outline">Save collections</button>
          </div>
          {collectionMessage && <p className={`mt-2 text-xs ${collectionMessage === 'Collections saved' ? 'text-green-700' : 'text-rust-600'}`} role="status">{collectionMessage}</p>}
        </div>
      )}
      <ProductGalleryEditor productId={product.id} productName={product.name} />
      {message && <p className={`mt-3 text-xs ${message === 'Saved' || message === 'Sale saved' || message === 'Sale removed' || message === 'Archived' || message === 'Restored' ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}<div className="mt-5 grid gap-2 border-t border-gold-400/20 pt-4 sm:grid-cols-2 lg:grid-cols-4">{(product.product_variants ?? []).map((variant) => <VariantEditor key={variant.id} variant={variant} onSaved={onSaved} />)}</div><ConfirmDialog open={confirmArchiveOpen} title="Archive this product?" description="It disappears from the store but all order history stays safe. You can restore it any time." confirmLabel="Archive product" tone="danger" onClose={() => setConfirmArchiveOpen(false)} onConfirm={async () => { setConfirmArchiveOpen(false); await executeArchiveToggle(true); }} /></article>;
}

function ProductGalleryEditor({ productId, productName }: { productId: string; productName: string }) {
  const [images, setImages] = useState<ProductImage[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmRemoveIdx, setConfirmRemoveIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAdminProductImages(productId)
      .then((rows) => { if (!cancelled) setImages(rows); })
      .catch(() => { if (!cancelled) setImages([]); });
    return () => { cancelled = true; };
  }, [productId]);

  const persist = async (next: { storage_path: string; alt_text: string }[]) => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_set_product_images', { p_product_id: productId, p_images: next });
    setBusy(false);
    if (error) { setMessage(friendlyError()); return; }
    const rows = await fetchAdminProductImages(productId).catch(() => null);
    setImages(rows ?? []);
    setMessage('Images saved');
  };

  const addFiles = async (list: FileList) => {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    if ((images?.length ?? 0) + incoming.length > 8) { setMessage('A product can have at most 8 images.'); return; }
    setBusy(true); setMessage(null);
    const uploaded: { storage_path: string; alt_text: string }[] = [];
    for (const file of incoming) {
      try {
        const result = await uploadProductImage(file, productName);
        uploaded.push({ storage_path: result.path, alt_text: result.alt });
      } catch (e) {
        setBusy(false);
        setMessage(e instanceof Error ? e.message : friendlyError());
        return;
      }
    }
    await persist([...(images ?? []).map((image) => ({ storage_path: image.storage_path, alt_text: image.alt_text })), ...uploaded]);
  };

  const removeImage = (index: number) => {
    setConfirmRemoveIdx(index);
  };

  const confirmRemoveImage = (index: number) => {
    const current = (images ?? []).map((image) => ({ storage_path: image.storage_path, alt_text: image.alt_text }));
    current.splice(index, 1);
    persist(current);
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    const current = (images ?? []).map((image) => ({ storage_path: image.storage_path, alt_text: image.alt_text }));
    const target = index + direction;
    if (target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    persist(current);
  };

  return (
    <div className="mt-4 border-t border-gold-400/20 pt-4">
      <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Photos</p>
      <p className="mt-1 text-xs text-indigo-500">Shown in order on the product page. The first is the main shop image; the second shows on hover. Up to 8, JPG/PNG/WebP, 5 MB each.</p>
      {images === null ? (
        <p className="mt-2 text-xs italic text-indigo-500">Loading photos…</p>
      ) : (
        <>
          {images.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-3">
              {images.map((image, index) => (
                <li key={image.id} className="border border-gold-400/30 bg-cream-200 p-2">
                  <img src={createMediaUrl(image.storage_path)} alt={image.alt_text || 'Product photo'} className="h-20 w-16 object-cover" />
                  <div className="mt-1 flex items-center justify-between gap-1 text-[0.65rem] text-indigo-500">
                    <span>{index === 0 ? 'Main' : `#${index + 1}`}</span>
                    <span className="flex gap-1">
                      {index > 0 && <button type="button" onClick={() => moveImage(index, -1)} disabled={busy} className="hover:text-pink-600" aria-label={`Move photo ${index + 1} earlier`}>←</button>}
                      {index < images.length - 1 && <button type="button" onClick={() => moveImage(index, 1)} disabled={busy} className="hover:text-pink-600" aria-label={`Move photo ${index + 1} later`}>→</button>}
                      <button type="button" onClick={() => removeImage(index)} disabled={busy} className="text-rust-600 hover:text-rust-400" aria-label={`Remove photo ${index + 1}`}>×</button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {images.length < 8 && (
            <label className="mt-3 inline-block cursor-pointer border border-indigo-700/30 px-4 py-2 text-xs font-medium text-indigo-700 hover:border-gold-400">
              {busy ? 'Uploading…' : '+ Add photos'}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={(event) => { const list = event.target.files; if (list) addFiles(list); event.target.value = ''; }} />
            </label>
          )}
        </>
      )}
      {message && <p className={`mt-2 text-xs ${message === 'Images saved' ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}
      <ConfirmDialog
        open={confirmRemoveIdx !== null}
        title="Remove photo?"
        description="Remove this photo from the product gallery?"
        confirmLabel="Remove photo"
        tone="danger"
        onClose={() => setConfirmRemoveIdx(null)}
        onConfirm={async () => {
          if (confirmRemoveIdx !== null) confirmRemoveImage(confirmRemoveIdx);
          setConfirmRemoveIdx(null);
        }}
      />
    </div>
  );
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function VariantEditor({ variant, onSaved }: { variant: VariantRow; onSaved: () => void }) {
  const [stock, setStock] = useState(String(variant.stock));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<StockHistoryRow[] | null>(null);

  useEffect(() => {
    setStock(String(variant.stock));
  }, [variant.stock]);

  const save = async () => {
    setBusy(true); setError(null);
    const { error: adjustError } = await supabase.rpc('admin_adjust_stock', { p_variant_id: variant.id, p_new_stock: Number(stock), p_reason: reason });
    setBusy(false);
    if (adjustError) { setError(friendlyError()); return; }
    setReason('');
    onSaved();
  };
  const loadHistory = async () => {
    const { data, error: historyError } = await supabase.from('stock_history').select('id, old_stock, new_stock, delta, reason, created_at').eq('variant_id', variant.id).order('created_at', { ascending: false }).limit(5);
    if (historyError) { setError(friendlyError()); return; }
    setHistory((data ?? []) as StockHistoryRow[]);
  };
  const isOut = variant.stock === 0;
  const isLow = variant.stock > 0 && variant.stock <= 10;
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${isOut ? 'border-rose-300 bg-rose-50/80' : isLow ? 'border-amber-300 bg-amber-50/80' : 'border-slate-200 bg-cream-200'}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            Size {variant.size}
            {isOut && <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[0.58rem] font-bold uppercase text-white">Out</span>}
            {isLow && <span className="rounded bg-amber-200 px-1.5 py-0.2 text-[0.58rem] font-bold uppercase text-amber-950">Low</span>}
          </p>
          <p className="text-[0.65rem] text-slate-500">{variant.sku} · {variant.stock} in stock</p>
        </div>
        <div className="flex items-center gap-1">
          <label className="sr-only" htmlFor={`stock-${variant.id}`}>Stock for {variant.size}</label>
          <input id={`stock-${variant.id}`} type="number" min="0" max="10000" value={stock} onChange={(event) => setStock(event.target.value)} className="h-9 w-16 rounded border border-slate-300 bg-white px-2 text-sm" />
          <button onClick={save} disabled={busy} className="flex h-9 w-9 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:border-[#64152F] hover:text-[#64152F]" aria-label={`Save stock for size ${variant.size}`}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>
      <label className="mt-2 block text-[0.65rem] text-slate-600">
        Reason (saved in the stock log)
        <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} placeholder="e.g. restocked 50 pcs" className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2 text-xs" />
      </label>
      {history === null ? <button onClick={loadHistory} className="mt-2 text-[0.65rem] font-medium uppercase tracking-widest2 text-indigo-500 hover:text-[#64152F]">Recent changes</button> : history.length === 0 ? <p className="mt-2 text-[0.65rem] italic text-slate-500">No stock changes recorded yet.</p> : <ul className="mt-2 space-y-0.5">{history.map((entry) => <li key={entry.id} className="text-[0.65rem] text-slate-600">{entry.old_stock} → {entry.new_stock} ({entry.delta > 0 ? '+' : ''}{entry.delta}){entry.reason ? ` · ${entry.reason}` : ''} · {new Date(entry.created_at).toLocaleDateString('en-IN', { dateStyle: 'short' })}</li>)}</ul>}
      {error && <p className="mt-2 text-[0.65rem] text-rose-600" role="alert">{error}</p>}
    </div>
  );
}

function CollectionsAdmin({ collections, onRefresh }: { collections: CollectionRow[]; onRefresh: () => void }) {
  const [label, setLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDeleteCollection, setConfirmDeleteCollection] = useState<CollectionRow | null>(null);
  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_upsert_collection', { p_collection_id: null, p_slug: slug.trim(), p_label: label.trim(), p_description: description.trim() || null, p_sort_order: collections.length, p_is_active: true });
    setBusy(false);
    if (error) setMessage(friendlyError());
    else { setMessage('Collection created'); setLabel(''); setSlug(''); setDescription(''); onRefresh(); }
  };
  const toggleActive = async (collection: CollectionRow) => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_upsert_collection', { p_collection_id: collection.id, p_slug: collection.slug, p_label: collection.label, p_description: collection.description, p_sort_order: collection.sort_order, p_is_active: !collection.is_active });
    setBusy(false);
    if (error) setMessage(friendlyError()); else onRefresh();
  };
  const remove = async (collection: CollectionRow) => {
    setConfirmDeleteCollection(collection);
  };
  const executeDeleteCollection = async (collection: CollectionRow) => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_delete_collection', { p_collection_id: collection.id });
    setBusy(false);
    if (error) setMessage('Could not delete — remove its product links first, or the collection is protected.');
    else { setMessage('Collection deleted'); onRefresh(); }
  };
  return <section className="space-y-6"><p className="max-w-3xl text-sm text-indigo-600">Collections group products in the shop menu. The Vrindavan collection drives the navbar menu; each product's position and featured flag is set on its row in the Catalogue tab.</p>
    <form onSubmit={create} className="border border-gold-400/30 bg-ivory-100 p-5"><h2 className="font-heading text-2xl">Create a collection</h2><div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_auto] sm:items-end"><label className="text-xs font-medium text-indigo-600">Name<input required minLength={2} maxLength={60} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Festive 2026" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><label className="text-xs font-medium text-indigo-600">URL slug<input required value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="festive-2026" pattern="[a-z0-9-]+" title="Lowercase letters, numbers and dashes" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><label className="text-xs font-medium text-indigo-600">Description (optional)<input maxLength={300} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><button disabled={busy} className="btn-primary">{busy ? 'Creating…' : 'Create'}</button></div>{message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}</form>
    <div className="grid gap-4 sm:grid-cols-2">{collections.map((collection) => <div key={collection.id} className="border border-gold-400/30 bg-ivory-100 p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-heading text-xl text-indigo-900">{collection.label}</p><p className="mt-1 text-xs text-indigo-500">/{collection.slug}{collection.slug === 'vrindavan' ? ' · navbar menu' : ''}</p>{collection.description && <p className="mt-2 text-sm text-indigo-600">{collection.description}</p>}</div><span className={`border px-3 py-1 text-xs font-medium ${collection.is_active ? 'border-green-700/30 text-green-700' : 'border-indigo-700/20 text-indigo-500'}`}>{collection.is_active ? 'Active' : 'Hidden'}</span></div><div className="mt-4 flex gap-2"><button onClick={() => toggleActive(collection)} disabled={busy} className="btn-outline text-xs">{collection.is_active ? 'Hide from store' : 'Show in store'}</button>{collection.slug !== 'vrindavan' && <button onClick={() => remove(collection)} disabled={busy} className="min-h-[40px] border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50">Delete</button>}</div></div>)}{collections.length === 0 && <EmptyAdmin text="No collections yet." />}</div>
    <ConfirmDialog
      open={Boolean(confirmDeleteCollection)}
      title="Delete collection?"
      description={confirmDeleteCollection ? `Delete the "${confirmDeleteCollection.label}" collection? This only works when no products are linked to it.` : ''}
      confirmLabel="Delete collection"
      tone="danger"
      onClose={() => setConfirmDeleteCollection(null)}
      onConfirm={async () => {
        if (confirmDeleteCollection) await executeDeleteCollection(confirmDeleteCollection);
        setConfirmDeleteCollection(null);
      }}
    />
  </section>;
}

function CategoriesAdmin({ categories, onRefresh }: { categories: CategoryRow[]; onRefresh: () => void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [themeLine, setThemeLine] = useState('');
  const [ctaLabel, setCtaLabel] = useState('View all');
  const [sortOrder, setSortOrder] = useState('0');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reset = () => {
    setEditingId(null);
    setLabel('');
    setSlug('');
    setThemeLine('');
    setCtaLabel('View all');
    setSortOrder(String(categories.length + 1));
  };

  const edit = (category: CategoryRow) => {
    setEditingId(category.id);
    setLabel(category.label);
    setSlug(category.slug);
    setThemeLine(category.theme_line);
    setCtaLabel(category.cta_label);
    setSortOrder(String(category.sort_order));
    setMessage(null);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc('admin_upsert_category', {
      p_category_id: editingId,
      p_slug: slug.trim(),
      p_label: label.trim(),
      p_theme_line: themeLine.trim(),
      p_cta_label: ctaLabel.trim(),
      p_sort_order: Number(sortOrder || 0),
    });
    setBusy(false);
    if (error) {
      setMessage(error.message.includes('duplicate') ? 'That URL slug is already in use.' : friendlyError());
      return;
    }
    setMessage(editingId ? 'Category updated.' : 'Category created — it is now available when you add a product.');
    reset();
    onRefresh();
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-3xl text-sm text-indigo-600">Create the product groups customers browse, then choose them in Catalogue when adding a product. Existing products keep their category when you edit its wording.</p>
        <span className="border border-gold-400/30 bg-ivory-100 px-3 py-2 text-xs text-indigo-600">{categories.length} categories</span>
      </div>
      <form onSubmit={save} className="border border-gold-400/30 bg-ivory-100 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="eyebrow text-gold-600">{editingId ? 'Edit category' : 'New category'}</p><h2 className="mt-1 font-heading text-2xl text-indigo-900">{editingId ? 'Update this product group' : 'Create a product category'}</h2></div>{editingId && <button type="button" onClick={reset} className="btn-outline text-xs">Cancel edit</button>}</div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_0.7fr]">
          <label className="text-xs font-medium text-indigo-600">Category name *<input required minLength={2} maxLength={60} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="T-Shirts" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">URL slug *<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" title="Use lowercase letters, numbers and dashes" maxLength={60} value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase().replace(/\\s+/g, '-'))} placeholder="tshirts" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Theme line (optional)<input maxLength={200} value={themeLine} onChange={(event) => setThemeLine(event.target.value)} placeholder="Everyday devotion, softly spoken." className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
          <label className="text-xs font-medium text-indigo-600">Sort order<input required type="number" min="0" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3"><label className="flex-1 text-xs font-medium text-indigo-600">Shop button label<input maxLength={60} value={ctaLabel} onChange={(event) => setCtaLabel(event.target.value)} placeholder="View all" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" /></label><button disabled={busy} className="btn-primary">{busy ? 'Saving…' : editingId ? 'Save category' : 'Create category'}</button></div>
        {message && <p className={`mt-3 text-xs ${message.includes('created') || message.includes('updated') ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}
      </form>
      <div className="grid gap-4 sm:grid-cols-2">
        {categories.map((category) => <article key={category.id} className="border border-gold-400/30 bg-ivory-100 p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-heading text-xl text-indigo-900">{category.label}</p><p className="mt-1 text-xs text-indigo-500">/{category.slug} · position {category.sort_order}</p>{category.theme_line && <p className="mt-3 text-sm text-indigo-600">{category.theme_line}</p>}</div><button onClick={() => edit(category)} className="btn-outline text-xs">Edit</button></div><p className="mt-4 text-xs text-indigo-500">Shop button: {category.cta_label}</p></article>)}
        {categories.length === 0 && <EmptyAdmin text="No categories yet — create one above before adding a product." />}
      </div>
    </section>
  );
}

function Coupons({ coupons, onRefresh }: { coupons: CouponRow[]; onRefresh: () => void }) {
  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percent' | 'flat'>('percent');
  const [value, setValue] = useState('');
  const [minimum, setMinimum] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmDeleteCoupon, setConfirmDeleteCoupon] = useState<CouponRow | null>(null);
  const create = async (event: React.FormEvent) => { event.preventDefault(); setBusy(true); setMessage(null); const { error } = await supabase.rpc('admin_upsert_coupon', { p_coupon_id: null, p_code: code, p_kind: kind, p_value: Number(value), p_min_order_value: Number(minimum || 0), p_is_active: true }); setBusy(false); if (error) setMessage(friendlyError()); else { setMessage('Coupon created'); setCode(''); setValue(''); setMinimum(''); onRefresh(); } };
  const toggle = async (coupon: CouponRow) => { const { error } = await supabase.rpc('admin_upsert_coupon', { p_coupon_id: coupon.id, p_code: coupon.code, p_kind: coupon.kind, p_value: coupon.value, p_min_order_value: coupon.min_order_value, p_is_active: !coupon.is_active }); if (!error) onRefresh(); };
  const executeDeleteCoupon = async (coupon: CouponRow) => {
    setBusy(true); setMessage(null);
    const { error } = await supabase.rpc('admin_delete_coupon', { p_coupon_id: coupon.id });
    setBusy(false);
    if (error) setMessage(friendlyError());
    else { setMessage('Coupon deleted'); onRefresh(); }
  };
  return <section className="space-y-6"><form onSubmit={create} className="border border-gold-400/30 bg-ivory-100 p-5"><h2 className="font-heading text-2xl">Create a coupon</h2><div className="mt-4 grid gap-3 sm:grid-cols-4"><label className="text-xs font-medium text-indigo-600">Code<input required value={code} onChange={(event) => setCode(event.target.value)} placeholder="RADHE10" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm uppercase" /></label><label className="text-xs font-medium text-indigo-600">Type<select value={kind} onChange={(event) => setKind(event.target.value as 'percent' | 'flat')} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm"><option value="percent">Percent</option><option value="flat">Fixed rupees</option></select></label><label className="text-xs font-medium text-indigo-600">Value<input required type="number" min="1" value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm" /></label><label className="text-xs font-medium text-indigo-600">Minimum order<input type="number" min="0" value={minimum} onChange={(event) => setMinimum(event.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm" /></label></div><button disabled={busy} className="btn-primary mt-4">{busy ? 'Creating…' : 'Create coupon'}</button>{message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}</form><div className="grid gap-4 sm:grid-cols-2">{coupons.map((coupon) => <div key={coupon.id} className="flex items-center justify-between gap-3 border border-gold-400/30 bg-ivory-100 p-5"><div><p className="font-heading text-xl text-indigo-900">{coupon.code}</p><p className="mt-1 text-xs text-indigo-500">{coupon.kind === 'percent' ? `${coupon.value}% off` : `${formatMoney(coupon.value)} off`} · minimum {formatMoney(coupon.min_order_value)}</p></div><div className="flex items-center gap-2"><button onClick={() => toggle(coupon)} className={`min-h-[40px] border px-3 text-xs font-medium ${coupon.is_active ? 'border-green-700/30 text-green-700' : 'border-indigo-700/20 text-indigo-500'}`}>{coupon.is_active ? 'Active' : 'Inactive'}</button><button onClick={() => setConfirmDeleteCoupon(coupon)} className="min-h-[40px] border border-rust-200 px-3 text-xs font-medium text-rust-600 hover:bg-rust-50" aria-label={`Delete coupon ${coupon.code}`}>Delete</button></div></div>)}{coupons.length === 0 && <EmptyAdmin text="No coupons created yet." />}</div><ConfirmDialog open={Boolean(confirmDeleteCoupon)} title="Delete coupon?" description={confirmDeleteCoupon ? `Delete coupon ${confirmDeleteCoupon.code}? Past orders keep the discount they already used. This cannot be undone.` : ''} confirmLabel="Delete coupon" tone="danger" onClose={() => setConfirmDeleteCoupon(null)} onConfirm={async () => { if (confirmDeleteCoupon) await executeDeleteCoupon(confirmDeleteCoupon); setConfirmDeleteCoupon(null); }} /></section>;
}

function DesignRequests({
  requests,
  products,
  onRefresh,
  legacyRole,
}: {
  requests: DesignRequestRow[];
  products: ProductRow[];
  onRefresh: () => void;
  legacyRole: 'owner' | 'manager' | 'order_staff';
}) {
  const [view, setView] = useState<'requests' | 'quoted'>('requests');
  return (
    <section className="space-y-5">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setView('requests')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${view === 'requests' ? 'bg-[#64152F] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          Studio Requests ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setView('quoted')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${view === 'quoted' ? 'bg-[#64152F] text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          Quoted Custom Orders
        </button>
      </div>
      {view === 'requests' ? (
        <div className="space-y-4">
          {requests.map((request) => (
            <DesignRequestEditor
              key={request.id}
              request={request}
              productName={products.find((p) => p.id === request.product_id)?.name ?? 'Custom Piece'}
              onSaved={onRefresh}
              onOpenCustomOrders={() => setView('quoted')}
            />
          ))}
          {requests.length === 0 && <EmptyAdmin text="No design requests yet." />}
        </div>
      ) : (
        <CustomOrdersAdmin role={legacyRole} />
      )}
    </section>
  );
}

function DesignRequestEditor({ request, productName, onSaved, onOpenCustomOrders }: { request: DesignRequestRow; productName: string; onSaved: () => void; onOpenCustomOrders: () => void }) {
  const [status, setStatus] = useState<typeof REQUEST_STATUSES[number]>(request.status);
  const [note, setNote] = useState(request.internal_note);
  const [busy, setBusy] = useState(false);
  const [creatingQuote, setCreatingQuote] = useState(false);
  const [quoteMsg, setQuoteMsg] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [origUrls, setOrigUrls] = useState<string[]>([]);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (request.image_path) {
      createDesignImageUrl(request.image_path).then((url) => {
        if (!cancelled) {
          if (url) setImageUrl(url);
          else setImageError(true);
        }
      });
    } else {
      setImageUrl(null);
    }
    if (request.preview_path) {
      createDesignImageUrl(request.preview_path).then((url) => {
        if (!cancelled && url) setPreviewUrl(url);
      });
    }
    const origs = request.original_file_paths ?? [];
    if (origs.length > 0) {
      Promise.all(origs.map((p) => createDesignImageUrl(p))).then((urls) => {
        if (!cancelled) setOrigUrls(urls.filter(Boolean));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [request.image_path, request.preview_path, request.original_file_paths]);

  const save = async () => { setBusy(true); const { error } = await supabase.rpc('admin_update_design_request', { p_request_id: request.id, p_status: status, p_internal_note: note }); setBusy(false); if (!error) onSaved(); };

  const createCustomTicket = async () => {
    setCreatingQuote(true);
    setQuoteMsg(null);
    const layerDesc = Array.isArray(request.design_layers) && request.design_layers.length > 0
      ? ` | Layers: ${request.design_layers.map((l) => `${String(l.side ?? 'front')}:${String(l.type ?? '')}(${String(l.content ?? l.label ?? '')})`).join(', ')}`
      : '';
    const { data, error } = await supabase.rpc('admin_create_custom_order', {
      p_design_request_id: request.id,
      p_full_name: request.email ? request.email.split('@')[0] : 'Custom Request Customer',
      p_email: request.email || '',
      p_phone: request.phone || '',
      p_base_product_id: request.product_id,
      p_size: request.size,
      p_placement: request.placement,
      p_artwork_description: `${productName}${request.colour ? ` (${request.colour})` : ''} · ${request.message || 'Custom studio design'}${layerDesc}`,
    });
    setCreatingQuote(false);
    if (error || !data) {
      setQuoteMsg(error?.message || 'Could not create custom order ticket.');
      return;
    }
    await supabase.rpc('admin_update_design_request', { p_request_id: request.id, p_status: 'reviewing', p_internal_note: note });
    setQuoteMsg('Custom quote ticket created! Open Custom / POS tab to set price (50% UPI advance).');
    onSaved();
  };

  return <article className="border border-gold-400/30 bg-ivory-100 p-5"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-widest2 text-gold-600">{productName} · {request.placement.replace(/_/g, ' ')}{request.colour ? ` · ${request.colour}` : ''}</p><h2 className="mt-1 font-heading text-2xl text-indigo-900">Size {request.size}</h2><p className="mt-1 text-xs text-indigo-500">{request.email || 'Email not provided'} · {request.phone || 'Phone not provided'}{request.upload_rights_confirmed ? ' · Upload rights confirmed ✓' : ''}</p></div><p className="text-xs text-indigo-500">{new Date(request.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p></div>
  {(previewUrl || imageUrl || origUrls.length > 0) && (
    <div className="mt-4 flex flex-wrap items-start gap-4 border border-gold-400/30 bg-cream-200 p-3">
      {previewUrl && (
        <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="block shrink-0 text-center">
          <img src={previewUrl} alt="Composite garment preview" className="h-32 w-28 border border-gold-400/40 bg-white object-contain" />
          <span className="mt-1 block text-[0.65rem] font-semibold text-[#64152F]">Garment Preview</span>
        </a>
      )}
      {imageUrl && (
        <a href={imageUrl} target="_blank" rel="noopener noreferrer" className="block shrink-0 text-center">
          <img src={imageUrl} alt="Customer design reference" className="h-28 w-28 object-cover" />
          <span className="mt-1 block text-[0.65rem] text-indigo-600">Primary Upload</span>
        </a>
      )}
      {origUrls.map((u, idx) => (
        <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block shrink-0 text-center">
          <img src={u} alt={`Original file ${idx + 1}`} className="h-24 w-24 border border-slate-200 bg-white object-cover" />
          <span className="mt-1 block text-[0.65rem] text-indigo-600">Original #{idx + 1}</span>
        </a>
      ))}
      {!previewUrl && !imageUrl && request.image_path && (
        <div className="flex h-28 w-28 items-center justify-center bg-cream-300 text-xs text-indigo-500">{imageError ? 'Preview unavailable' : 'Loading…'}</div>
      )}
    </div>
  )}
  {Array.isArray(request.design_layers) && request.design_layers.length > 0 && (
    <div className="mt-3 rounded border border-gold-400/25 bg-white p-3 text-xs text-indigo-700">
      <p className="font-semibold uppercase tracking-wider text-[0.65rem] text-indigo-500">Saved Print Layers ({request.design_layers.length})</p>
      <ul className="mt-1.5 space-y-1">
        {request.design_layers.map((l, idx) => (
          <li key={idx}>
            <strong>{String(l.side ?? 'front').toUpperCase()}</strong> · {String(l.type ?? '')} — “{String(l.content ?? l.label ?? '')}” (pos {String(l.x ?? 50)}%, {String(l.y ?? 50)}%, scale {String(l.scale ?? 1)}×, rot {String(l.rotation ?? 0)}°)
          </li>
        ))}
      </ul>
    </div>
  )}
  <p className="mt-4 border-l-2 border-gold-400 pl-4 text-sm leading-relaxed text-indigo-600">{request.message || 'No custom message supplied.'}</p>
  <div className="mt-4 flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => void createCustomTicket()} disabled={creatingQuote} className="btn-outline text-xs font-bold">
      {creatingQuote ? 'Creating Ticket…' : 'Create Quote Order (50% UPI Advance)'}
    </button>
    {quoteMsg && (
      <button type="button" onClick={onOpenCustomOrders} className="text-xs font-semibold text-[#64152F] underline">
        {quoteMsg} Open Custom Orders →
      </button>
    )}
  </div>
  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"><label className="text-xs font-medium text-indigo-600">Status<select value={status} onChange={(event) => setStatus(event.target.value as typeof REQUEST_STATUSES[number])} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm sm:w-44">{REQUEST_STATUSES.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label className="flex-1 text-xs font-medium text-indigo-600">Internal note<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm" /></label><button onClick={save} disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save review'}</button></div></article>;
}

const VERSE_SLOTS: Exclude<VerseSlot, 'divine_names'>[] = ['hero_verse', 'story_verse', 'vrindavan_verse'];
const MEDIA_SLOTS = Object.keys(MEDIA_SLOT_LABELS) as MediaSlot[];

function VersesAdmin({ verses, divineNames, onRefresh }: { verses: Verse[]; divineNames: DivineName[]; onRefresh: () => void }) {
  return (
    <section className="space-y-6">
      <p className="max-w-3xl text-sm text-indigo-600">
        Add authentic shlokas with their traditional source. Each homepage spot shows one published
        verse; publishing a verse here replaces whatever was showing in that spot instantly.
      </p>
      {VERSE_SLOTS.map((slot) => (
        <VerseEditor key={`${slot}-${verses.filter((v) => v.slot === slot)[0]?.id ?? 'none'}`} slot={slot} existing={verses.filter((v) => v.slot === slot)} onSaved={onRefresh} />
      ))}
      <div className="pt-4">
        <h2 className="font-heading text-3xl text-indigo-900">Divine names</h2>
        <p className="mt-2 max-w-3xl text-sm text-indigo-600">
          Devotional names shown together on the homepage (for example श्री राधे). Unlike verses, every
          published name appears at once — add as many as you like and untick any to hide it.
        </p>
        <DivineNamesAdmin names={divineNames} onRefresh={onRefresh} />
      </div>
    </section>
  );
}

function DivineNamesAdmin({ names, onRefresh }: { names: DivineName[]; onRefresh: () => void }) {
  const [draftName, setDraftName] = useState('');
  const [draftMeaning, setDraftMeaning] = useState('');
  const [draftSource, setDraftSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmRemoveName, setConfirmRemoveName] = useState<DivineName | null>(null);

  const add = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc('admin_upsert_divine_name', {
      p_id: null,
      p_name: draftName,
      p_meaning: draftMeaning || null,
      p_source_text: draftSource || null,
      p_is_published: true,
      p_sort_order: names.length,
    });
    setBusy(false);
    if (error) {
      setMessage(friendlyError());
      return;
    }
    setDraftName('');
    setDraftMeaning('');
    setDraftSource('');
    setMessage('Name added and live on the site.');
    onRefresh();
  };

  const toggleLive = async (row: DivineName, isPublished: boolean) => {
    setBusy(true);
    await supabase.rpc('admin_upsert_divine_name', {
      p_id: row.id,
      p_name: row.sanskrit_text,
      p_meaning: row.translation,
      p_source_text: row.source_text,
      p_is_published: isPublished,
      p_sort_order: row.sort_order,
    });
    setBusy(false);
    onRefresh();
  };

  const executeRemoveName = async (row: DivineName) => {
    setBusy(true);
    await supabase.rpc('admin_delete_divine_name', { p_id: row.id });
    setBusy(false);
    window.dispatchEvent(new CustomEvent('shreeji:homepage-updated'));
    onRefresh();
  };

  return (
    <div className="mt-5 space-y-4">
      <div className="border border-gold-400/30 bg-ivory-100 p-5">
        <h3 className="text-sm font-semibold uppercase tracking-widest2 text-indigo-700">Add a divine name</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-medium text-indigo-600">
            Name (in Devanagari)
            <input value={draftName} onChange={(e) => setDraftName(e.target.value)} maxLength={120} placeholder="श्री राधे" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 font-devanagari text-base text-indigo-900" />
          </label>
          <label className="text-xs font-medium text-indigo-600">
            Meaning (optional, shown under the name)
            <input value={draftMeaning} onChange={(e) => setDraftMeaning(e.target.value)} maxLength={300} placeholder="Radhe" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
          </label>
          <label className="text-xs font-medium text-indigo-600">
            Origin note (optional)
            <input value={draftSource} onChange={(e) => setDraftSource(e.target.value)} maxLength={200} placeholder="Srimad Bhagavatam" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
          </label>
          <button onClick={add} disabled={busy || !draftName.trim()} className="btn-primary disabled:opacity-50">Add name</button>
        </div>
        {message && <p className={`mt-3 text-xs ${message.startsWith('Name added') ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}
      </div>
      <div className="border border-gold-400/30 bg-ivory-100">
        {names.length === 0 ? (
          <p className="p-6 text-sm italic text-indigo-500">No divine names added yet — the homepage shows the built-in Radhe Radhe strip until you add one.</p>
        ) : (
          <div className="divide-y divide-gold-400/20">
            {names.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-devanagari text-lg text-indigo-900">{row.sanskrit_text}</p>
                  <p className="text-xs text-indigo-500">{[row.translation, row.source_text].filter(Boolean).join(' · ') || 'No extra details'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-indigo-600">
                    <input type="checkbox" checked={row.is_published} disabled={busy} onChange={(e) => toggleLive(row, e.target.checked)} className="accent-indigo-700" />
                    Live
                  </label>
                  <button onClick={() => setConfirmRemoveName(row)} disabled={busy} className="min-h-[40px] border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50">Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={Boolean(confirmRemoveName)}
        title="Remove divine name?"
        description={confirmRemoveName ? `Remove "${confirmRemoveName.sanskrit_text}" from the site?` : ''}
        confirmLabel="Remove"
        tone="danger"
        onClose={() => setConfirmRemoveName(null)}
        onConfirm={async () => {
          if (confirmRemoveName) await executeRemoveName(confirmRemoveName);
          setConfirmRemoveName(null);
        }}
      />
    </div>
  );
}

function VerseEditor({ slot, existing, onSaved }: { slot: Exclude<VerseSlot, 'divine_names'>; existing: Verse[]; onSaved: () => void }) {
  const current = existing[0];
  const [sanskrit, setSanskrit] = useState(current?.sanskrit_text ?? '');
  const [translation, setTranslation] = useState(current?.translation ?? '');
  const [source, setSource] = useState(current?.source_text ?? '');
  const [published, setPublished] = useState(current?.is_published ?? false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc('admin_upsert_devotional_content', {
      p_id: current?.id ?? null,
      p_slot: slot,
      p_sanskrit_text: sanskrit,
      p_translation: translation || null,
      p_source_text: source,
      p_transliteration: null,
      p_is_published: published,
      p_sort_order: 0,
    });
    setBusy(false);
    if (error) {
      setMessage(friendlyError());
    } else {
      setMessage('Saved');
      window.dispatchEvent(new CustomEvent('shreeji:homepage-updated'));
      onSaved();
    }
  };

  const unpublish = async () => {
    if (!current) return;
    setBusy(true);
    await supabase.rpc('admin_upsert_devotional_content', {
      p_id: current.id,
      p_slot: slot,
      p_sanskrit_text: current.sanskrit_text,
      p_translation: current.translation,
      p_source_text: current.source_text,
      p_transliteration: current.transliteration,
      p_is_published: false,
      p_sort_order: current.sort_order,
    });
    setBusy(false);
    window.dispatchEvent(new CustomEvent('shreeji:homepage-updated'));
    onSaved();
  };

  const executeRemoveVerse = async () => {
    if (!current) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc('admin_delete_devotional_content', { p_id: current.id });
    setBusy(false);
    if (error) { setMessage(friendlyError()); return; }
    setMessage('Verse deleted');
    window.dispatchEvent(new CustomEvent('shreeji:homepage-updated'));
    onSaved();
  };

  return (
    <article className="border border-gold-400/30 bg-ivory-100 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-2xl text-indigo-900">{VERSE_SLOT_LABELS[slot]}</h2>
        {current?.is_published && (
          <span className="border border-green-700/30 px-3 py-1 text-xs font-medium text-green-700">Live on site</span>
        )}
      </div>
      <div className="mt-4 space-y-3">
        <label className="block text-xs font-medium text-indigo-600">
          Sanskrit verse
          <textarea
            value={sanskrit}
            onChange={(e) => setSanskrit(e.target.value)}
            rows={2}
            maxLength={500}
            className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 font-devanagari text-base text-indigo-900"
          />
        </label>
        <label className="block text-xs font-medium text-indigo-600">
          Translation (shown to customers)
          <textarea
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            rows={2}
            maxLength={1000}
            className="mt-1 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900"
          />
        </label>
        <label className="block text-xs font-medium text-indigo-600">
          Source (e.g. Bhagavad Gita 2.47)
          <input
            value={source}
            onChange={(e) => setSource(e.target.value)}
            maxLength={200}
            className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-xs text-indigo-600">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="accent-indigo-700" />
          Publish this verse in this spot
        </label>
        <button onClick={save} disabled={busy || !sanskrit.trim() || !source.trim()} className="btn-primary disabled:opacity-50">
          {busy ? 'Saving…' : 'Save verse'}
        </button>
        {current?.is_published && (
          <button onClick={unpublish} disabled={busy} className="btn-outline">Hide from site</button>
        )}
        {current && (
          <button onClick={() => setConfirmRemoveOpen(true)} disabled={busy} className="min-h-[40px] border border-rust-200 px-4 text-xs font-medium text-rust-600 hover:bg-rust-50">Delete verse</button>
        )}
      </div>
      {message && <p className={`mt-3 text-xs ${message === 'Saved' ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>}
      {!current && !sanskrit && (
        <p className="mt-3 text-xs italic text-indigo-500">Nothing published here yet — the site shows the built-in default verse.</p>
      )}
      <ConfirmDialog
        open={confirmRemoveOpen}
        title="Delete verse?"
        description={`Delete this verse from ${VERSE_SLOT_LABELS[slot]}? The spot falls back to the built-in default verse. This cannot be undone.`}
        confirmLabel="Delete verse"
        tone="danger"
        onClose={() => setConfirmRemoveOpen(false)}
        onConfirm={async () => {
          setConfirmRemoveOpen(false);
          await executeRemoveVerse();
        }}
      />
    </article>
  );
}

function MediaAdmin({ media, onRefresh }: { media: MediaRow[]; onRefresh: () => void }) {
  return (
    <section className="space-y-6">
      <p className="max-w-3xl text-sm text-indigo-600">
        Upload your own artwork for each named spot. Uploaded images appear on the site immediately,
        replacing the placeholders. Keep files under 5 MB, JPG or PNG.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {MEDIA_SLOTS.map((slot) => (
          <MediaSlotCard key={slot} slot={slot} current={media.find((m) => m.slot_key === slot && m.is_active)} onSaved={onRefresh} />
        ))}
      </div>
    </section>
  );
}

function MediaSlotCard({ slot, current, onSaved }: { slot: MediaSlot; current: MediaRow | undefined; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const preview = current ? createMediaUrl(current.storage_path) : null;

  const upload = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('type');
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('size');
      }
      const path = await uploadMediaFile(file, slot);
      const { error } = await supabase.rpc('admin_set_media', {
        p_slot_key: slot,
        p_storage_path: path,
        p_alt_text: MEDIA_SLOT_LABELS[slot],
      });
      if (error) throw new Error('rpc');
      onSaved();
      setMessage('Uploaded');
    } catch (e) {
      setMessage(e instanceof Error && e.message === 'type' ? 'Use a JPG, PNG or WebP file.' : e instanceof Error && e.message === 'size' ? 'That file is larger than 5 MB.' : friendlyError());
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('admin_remove_media', { p_slot_key: slot });
    setBusy(false);
    if (!error) {
      setMessage('Removed');
      onSaved();
    }
  };

  return (
    <article className="border border-gold-400/30 bg-ivory-100 p-4">
      <div className="aspect-[4/3] overflow-hidden bg-cream-300">
        {preview ? (
          <img src={preview} alt={current?.alt_text || MEDIA_SLOT_LABELS[slot]} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs italic text-indigo-400">Artwork pending</div>
        )}
      </div>
      <h3 className="mt-3 text-sm font-medium text-indigo-900">{MEDIA_SLOT_LABELS[slot]}</h3>
      <div className="mt-3 flex items-center gap-2">
        <label className="btn-outline flex-1 cursor-pointer text-center text-xs">
          {busy ? 'Working…' : current ? 'Replace image' : 'Upload image'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = '';
            }}
          />
        </label>
        {current && (
          <button onClick={remove} disabled={busy} className="min-h-[40px] border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50" aria-label={`Remove image for ${MEDIA_SLOT_LABELS[slot]}`}>
            Remove
          </button>
        )}
      </div>
      {message && <p className="mt-2 text-xs text-indigo-600" role="status">{message}</p>}
    </article>
  );
}

function StaffAdmin({
  staff,
  currentRole,
  onRefresh,
}: {
  staff: StaffRow[];
  currentRole: AdminRole;
  onRefresh: () => void;
}) {
  const isSuper = currentRole === 'super_admin';
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>('admin');
  const [modules, setModules] = useState<string[]>(['orders', 'payments', 'pos']);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmRevokeRow, setConfirmRevokeRow] = useState<StaffRow | null>(null);

  const toggleModule = (mod: string) => {
    setModules((prev) => (prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]));
  };

  const grant = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const { data: userId, error: lookupError } = await supabase.rpc('profile_id_by_email', { p_email: email });
    if (lookupError || !userId) {
      setBusy(false);
      setMessage('No account found with that email. Ask them to create an account on the site first.');
      return;
    }
    const { error } = await supabase.rpc('admin_set_staff_role', {
      p_user_id: userId,
      p_role: role,
      p_assigned_modules: role === 'staff' ? modules : [],
    });
    setBusy(false);
    if (error) {
      setMessage(error.message || friendlyError(error));
    } else {
      setMessage(`${email} saved as ${ROLE_LABELS[role]}.`);
      setEmail('');
      onRefresh();
    }
  };

  const executeRevokeStaff = async (row: StaffRow) => {
    if (normalizeAdminRole(row.role) === 'super_admin' && !isSuper) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_staff_role', {
      p_user_id: row.user_id,
      p_role: 'customer',
      p_assigned_modules: [],
    });
    setBusy(false);
    if (error) setMessage(error.message || friendlyError(error));
    onRefresh();
  };

  return (
    <section className="space-y-6">
      <form onSubmit={grant} className="rounded-xl border border-gold-400/35 bg-white p-5 shadow-sm space-y-4">
        <div>
          <h2 className="font-heading text-xl font-bold text-slate-900">Manage Store Team &amp; Permissions</h2>
          <p className="mt-1 text-xs text-slate-500">
            Super Admin controls everything. Admin runs the store but cannot create or edit Super Admins. Staff only access checked modules (enforced on server).
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr_auto] sm:items-end">
          <label className="text-xs font-semibold text-slate-700">
            Account Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="team@shreeji..." className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900" />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as AdminRole)} className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900">
              {isSuper && <option value="super_admin">Super Admin (Full + UPI/WhatsApp)</option>}
              <option value="admin">Admin (Runs store, cannot edit Super Admins)</option>
              <option value="staff">Staff (Assigned modules only)</option>
            </select>
          </label>
          <button disabled={busy} className="min-h-[40px] rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-50">
            {busy ? 'Saving…' : 'Save Access'}
          </button>
        </div>

        {role === 'staff' && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[0.68rem] font-bold uppercase tracking-wider text-slate-600">Assigned Staff Modules</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {ASSIGNABLE_MODULES.map((m) => {
                const modKey = m.id === 'custom' ? 'pos' : m.id;
                const checked = modules.includes(modKey);
                return (
                  <label key={m.id} className="flex items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                    <input type="checkbox" checked={checked} onChange={() => toggleModule(modKey)} className="accent-[#64152F]" />
                    {m.label}
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {message && <p className="text-xs font-semibold text-indigo-700" role="status">{message}</p>}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
        {staff.map((row) => {
          const normRowRole = normalizeAdminRole(row.role) ?? 'staff';
          const rowIsSuper = normRowRole === 'super_admin';
          return (
            <div key={row.user_id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{row.email}</p>
                <p className="text-xs text-slate-500">
                  {ROLE_LABELS[normRowRole]}
                  {normRowRole === 'staff' && row.assigned_modules && row.assigned_modules.length > 0 && (
                    <span> · Modules: {row.assigned_modules.join(', ')}</span>
                  )}
                </p>
              </div>
              {rowIsSuper && !isSuper ? (
                <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Protected (Super Admin)</span>
              ) : rowIsSuper ? (
                <span className="rounded-full bg-[#FFF9F1] border border-gold-400/50 px-3 py-1 text-xs font-semibold text-[#64152F]">Super Admin</span>
              ) : (
                <button onClick={() => setConfirmRevokeRow(row)} disabled={busy} className="min-h-[36px] rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                  Remove access
                </button>
              )}
            </div>
          );
        })}
        {staff.length === 0 && <p className="p-6 text-sm text-slate-500">No staff accounts yet.</p>}
      </div>

      <ConfirmDialog
        open={Boolean(confirmRevokeRow)}
        title="Remove staff access?"
        description={confirmRevokeRow ? `Remove ${confirmRevokeRow.email}'s team access?` : ''}
        confirmLabel="Remove access"
        tone="danger"
        onClose={() => setConfirmRevokeRow(null)}
        onConfirm={async () => {
          if (confirmRevokeRow) await executeRevokeStaff(confirmRevokeRow);
          setConfirmRevokeRow(null);
        }}
      />
    </section>
  );
}

function HomepageAdmin({ canEdit }: { canEdit: boolean }) {
  const [saved, setSaved] = useState<Record<HomepageSlot, unknown> | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchHomepageContentAdmin()
      .then((next) => {
        if (!cancelled) setSaved(next);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loadError) return <EmptyAdmin text="Homepage content could not be loaded. Use Refresh and try again." />;
  if (!saved) return <AdminSkeleton />;

  return (
    <div className="space-y-8">
      <p className="max-w-3xl text-sm text-indigo-600">
        Every heading and piece of text on the homepage is editable here. Save a section and the live
        site updates the moment the page is next opened. Leave a field empty to keep the built-in
        wording for that field.
      </p>
      <HeroAdmin saved={saved.hero} canEdit={canEdit} />
      <SectionAdmin slot="collections_section" title="Collections section" hint="The “Start here / Find your kind of devotion” heading and its description." saved={saved} canEdit={canEdit} />
      <CollectionCardsAdmin saved={saved.collection_cards} canEdit={canEdit} />
      <SectionAdmin slot="edit_section" title="“The edit” section" hint="The tabbed featured-products carousel heading (“The edit / Wear what moves you”). Its products come from the catalogue tabs automatically." saved={saved} canEdit={canEdit} />
      <StyleCardsAdmin saved={saved.style_cards} canEdit={canEdit} />
      <CustomizeSectionAdmin saved={saved.customize_section} canEdit={canEdit} />
      <VrindavanSectionAdmin saved={saved.vrindavan_section} canEdit={canEdit} />
      <VrindavanPageAdmin saved={saved.vrindavan_page} canEdit={canEdit} />
      <WhySectionAdmin saved={saved.why_section} canEdit={canEdit} />
      <NewsletterAdmin saved={saved.newsletter} canEdit={canEdit} />
    </div>
  );
}

async function saveSection(slot: HomepageSlot, value: unknown): Promise<boolean> {
  try {
    await updateHomepageContent(slot, value);
    window.dispatchEvent(new CustomEvent('shreeji:homepage-updated'));
    return true;
  } catch {
    return false;
  }
}

function SaveRow({ onSave, busy, label }: { onSave: () => void; busy: boolean; label: string }) {
  return <button onClick={onSave} disabled={busy} className="btn-primary">{busy ? 'Saving…' : label}</button>;
}

function SaveMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className={`mt-3 text-xs ${message.startsWith('Saved') ? 'text-green-700' : 'text-rust-600'}`} role="status">{message}</p>;
}

function textInputs(fields: { key: string; label: string; placeholder?: string }[], draft: Record<string, string>, setDraft: (next: Record<string, string>) => void, disabled: boolean) {
  return fields.map((field) => (
    <label key={field.key} className="text-xs font-medium text-indigo-600">
      {field.label}
      <input
        value={draft[field.key] ?? ''}
        placeholder={field.placeholder}
        maxLength={300}
        disabled={disabled}
        onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}
        className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60"
      />
    </label>
  ));
}

function cardList(rec: Record<string, unknown>, count: number, keys: string[]): Record<string, string>[] {
  const raw = rec.cards;
  if (Array.isArray(raw) && raw.length === count) {
    return raw.map((c) => pickStrings((c ?? {}) as Record<string, unknown>, keys));
  }
  return [];
}

function pickStrings(rec: Record<string, unknown>, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) out[key] = typeof rec[key] === 'string' ? (rec[key] as string) : '';
  return out;
}

const HEADING_FIELDS = [
  { key: 'eyebrow', label: 'Eyebrow (small line above the title)' },
  { key: 'title', label: 'Title' },
  { key: 'description', label: 'Description' },
];

function SectionAdmin({ slot, title, hint, saved, canEdit }: { slot: HomepageSlot; title: string; hint: string; saved: Record<HomepageSlot, unknown>; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved[slot] ?? {}) as Record<string, unknown>, ['eyebrow', 'title', 'description']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection(slot, draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">{title}</h2>
      <p className="mt-1 text-xs text-indigo-500">{hint}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {textInputs(HEADING_FIELDS, draft, setDraft, !canEdit)}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function HeroAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved ?? {}) as Record<string, unknown>, ['eyebrow', 'title', 'subtitle']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('hero', draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Hero (top of the homepage)</h2>
      <p className="mt-1 text-xs text-indigo-500">The large welcome heading and its supporting line. The hero image itself is in the Media tab (“Homepage hero backdrop”).</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-medium text-indigo-600">
          Eyebrow (Devanagari line above the title)
          <input value={draft.eyebrow ?? ''} placeholder="॥ राधे राधे ॥" maxLength={120} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, eyebrow: e.target.value })} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 font-devanagari text-base text-indigo-900 disabled:opacity-60" />
        </label>
        <label className="text-xs font-medium text-indigo-600">
          Title
          <input value={draft.title ?? ''} placeholder="Wear Your Devotion" maxLength={120} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
        </label>
        <label className="text-xs font-medium text-indigo-600">
          Supporting line
          <input value={draft.subtitle ?? ''} placeholder="Bhakti in every thread…" maxLength={200} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
        </label>
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save hero" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function CollectionCardsAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const rec = (saved ?? {}) as Record<string, unknown>;
  const parsed = cardList(rec, 4, ['label', 'desc']);
  const initial = parsed.length === 4 ? parsed : [
        { label: 'T-Shirts', desc: 'Everyday devotion, softly spoken' },
        { label: 'Oversized T-Shirts', desc: 'Easy fit, deeper meaning' },
        { label: 'Hoodies', desc: 'Warmth for aarti mornings' },
        { label: 'Bags', desc: 'Carry bhakti with you' },
      ];
  const [cards, setCards] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('collection_cards', { cards: cards.map((c) => ({ label: c.label.trim(), desc: c.desc.trim() })) });
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Collection cards</h2>
      <p className="mt-1 text-xs text-indigo-500">The four round-top cards (“T-Shirts”, “Bags”…). Card images are in the Media tab. Each card always links to its matching shop category.</p>
      <div className="mt-4 space-y-3">
        {cards.map((card, index) => (
          <div key={index} className="grid gap-3 sm:grid-cols-[1fr_1.5fr]">
            <label className="text-xs font-medium text-indigo-600">
              Card {index + 1} name
              <input value={card.label} maxLength={60} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, label: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
            </label>
            <label className="text-xs font-medium text-indigo-600">
              Card {index + 1} description
              <input value={card.desc} maxLength={120} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, desc: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
            </label>
          </div>
        ))}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save cards" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function StyleCardsAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const rec = (saved ?? {}) as Record<string, unknown>;
  const initialHeading = pickStrings(rec, ['eyebrow', 'title', 'description']);
  const parsedCards = cardList(rec, 3, ['eyebrow', 'title', 'body', 'cta']);
  const initialCards = parsedCards.length === 3 ? parsedCards : [
        { eyebrow: '01 · Traditional Devotional Art', title: 'Stories in every line.', body: 'Radha Rani, Shri Krishna, temple arches and the visual poetry of Braj.', cta: 'Shop Traditional' },
        { eyebrow: '02 · Minimal Typography', title: 'Quiet words. Deep feeling.', body: 'A modern devotional wardrobe for the days you want your faith to speak softly.', cta: 'Shop Minimal' },
        { eyebrow: '03 · Modern Streetwear', title: 'Bhakti, but make it yours.', body: 'Bold silhouettes, expressive back prints and the spirit of a new generation.', cta: 'Design Your Own' },
      ];
  const [heading, setHeading] = useState(initialHeading);
  const [cards, setCards] = useState(initialCards);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('style_cards', {
      ...heading,
      cards: cards.map((c) => ({ eyebrow: c.eyebrow.trim(), title: c.title.trim(), body: c.body.trim(), cta: c.cta.trim() })),
    });
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">“Three ways to express it” section</h2>
      <p className="mt-1 text-xs text-indigo-500">The section heading plus its three style cards. Card images are in the Media tab. The first card links to the shop, the last to Design Your Own.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {textInputs(HEADING_FIELDS, heading, setHeading, !canEdit)}
      </div>
      <div className="mt-4 space-y-4">
        {cards.map((card, index) => (
          <div key={index} className="border border-gold-400/20 bg-cream-200/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-widest2 text-indigo-700">Card {index + 1}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-indigo-600">Eyebrow<input value={card.eyebrow} maxLength={80} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, eyebrow: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
              <label className="text-xs font-medium text-indigo-600">Title<input value={card.title} maxLength={80} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, title: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
              <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Body<input value={card.body} maxLength={200} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, body: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
              <label className="text-xs font-medium text-indigo-600">Button text<input value={card.cta} maxLength={40} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, cta: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function CustomizeSectionAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved ?? {}) as Record<string, unknown>, ['eyebrow', 'title', 'description', 'preview_line_1', 'preview_line_2']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('customize_section', draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Design Your Own section</h2>
      <p className="mt-1 text-xs text-indigo-500">The homepage banner that links to the design-request studio, including the two preview lines in the teal box.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {textInputs([
          { key: 'eyebrow', label: 'Eyebrow' },
          { key: 'title', label: 'Title' },
          { key: 'description', label: 'Description' },
          { key: 'preview_line_1', label: 'Preview line 1 (Devanagari allowed)' },
          { key: 'preview_line_2', label: 'Preview line 2' },
        ], draft, setDraft, !canEdit)}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function VrindavanSectionAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved ?? {}) as Record<string, unknown>, ['eyebrow', 'title', 'description', 'cta']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('vrindavan_section', draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Vrindavan section (homepage)</h2>
      <p className="mt-1 text-xs text-indigo-500">The teal homepage band for the Vrindavan collection. Its shloka is edited in the Devotional content tab; the banner image in the Media tab (“Vrindavan section banner”). Products shown come from the Vrindavan collection flag in the Catalogue.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {textInputs([
          { key: 'eyebrow', label: 'Eyebrow' },
          { key: 'title', label: 'Title' },
          { key: 'description', label: 'Description' },
          { key: 'cta', label: 'Button text' },
        ], draft, setDraft, !canEdit)}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function VrindavanPageAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved ?? {}) as Record<string, unknown>, ['title', 'intro']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('vrindavan_page', draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Vrindavan collection page</h2>
      <p className="mt-1 text-xs text-indigo-500">The title and introduction at the top of the full Vrindavan collection page.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-indigo-600">
          Page title
          <input value={draft.title ?? ''} maxLength={120} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
        </label>
        <label className="text-xs font-medium text-indigo-600">
          Page introduction
          <input value={draft.intro ?? ''} maxLength={300} disabled={!canEdit} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900 disabled:opacity-60" />
        </label>
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save page text" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function WhySectionAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const rec = (saved ?? {}) as Record<string, unknown>;
  const [heading, setHeading] = useState(() => pickStrings(rec, ['eyebrow', 'title', 'description']));
  const [cards, setCards] = useState(() => {
    const parsed = cardList(rec, 4, ['title', 'body']);
    return parsed.length === 4
      ? parsed
      : [
          { title: 'Verified details', body: 'Fabric, GSM and print method: to be added.' },
          { title: 'Meaningful prints', body: 'Authentic sources and artwork: to be added.' },
          { title: 'Clear delivery', body: 'Shipping timelines and coverage: to be added.' },
          { title: 'Human support', body: 'Support contacts: to be added.' },
        ];
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('why_section', {
      ...heading,
      cards: cards.map((c) => ({ title: c.title.trim(), body: c.body.trim() })),
    });
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">“Why SHREEJI” section</h2>
      <p className="mt-1 text-xs text-indigo-500">The heading plus its four promise cards. Replace the “to be added” wording with real commitments whenever you are ready.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {textInputs(HEADING_FIELDS, heading, setHeading, !canEdit)}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {cards.map((card, index) => (
          <div key={index} className="border border-gold-400/20 bg-cream-200/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-widest2 text-indigo-700">Card {index + 1}</p>
            <label className="mt-2 block text-xs font-medium text-indigo-600">Title<input value={card.title} maxLength={60} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, title: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
            <label className="mt-2 block text-xs font-medium text-indigo-600">Body<input value={card.body} maxLength={160} disabled={!canEdit} onChange={(e) => setCards(cards.map((c, i) => (i === index ? { ...c, body: e.target.value } : c)))} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900 disabled:opacity-60" /></label>
          </div>
        ))}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function NewsletterAdmin({ saved, canEdit }: { saved: unknown; canEdit: boolean }) {
  const [draft, setDraft] = useState(() => pickStrings((saved ?? {}) as Record<string, unknown>, ['eyebrow', 'title', 'description', 'consent_note']));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await saveSection('newsletter', draft);
    setBusy(false);
    setMessage(ok ? 'Saved — the live site now shows this.' : friendlyError());
  };
  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Newsletter section</h2>
      <p className="mt-1 text-xs text-indigo-500">The email signup band near the bottom of the homepage, including the small consent note under the form.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {textInputs([
          { key: 'eyebrow', label: 'Eyebrow' },
          { key: 'title', label: 'Title' },
          { key: 'description', label: 'Description' },
          { key: 'consent_note', label: 'Consent note (small text under the form)' },
        ], draft, setDraft, !canEdit)}
      </div>
      <div className="mt-4"><SaveRow onSave={save} busy={busy} label="Save section" /></div>
      <SaveMessage message={message} />
    </section>
  );
}

function SiteSettingsAdmin({ canEdit, isSuperAdmin }: { canEdit: boolean; isSuperAdmin: boolean }) {
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchSiteSettings()
      .then((next) => {
        if (!cancelled) setSettings(next);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <AdminSkeleton />;
  if (loadError || !settings) return <EmptyAdmin text="Settings could not be loaded. Use Refresh and try again." />;

  return (
    <div className="space-y-8">
      <p className="max-w-3xl text-sm text-indigo-600">
        Everything here updates the live site the moment you save: the scrolling messages at the very
        top, your social media links, UPI / WhatsApp / COD rules, shipping fees, and legal/contact details. Empty fields are
        automatically hidden from the site.
      </p>
      <BusinessSettingsPanel canEdit={canEdit} isSuperAdmin={isSuperAdmin} />
      <AnnouncementsEditor items={settings.announcements} />
      <VisibilityEditor visibility={settings.visibility} />
      <SocialEditor social={settings.social} />
      <TaglineEditor tagline={settings.tagline} />
    </div>
  );
}

function VisibilityEditor({ visibility }: { visibility: SiteSettings['visibility'] }) {
  const [draft, setDraft] = useState(visibility);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(visibility);
  }, [visibility]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await updateSiteSettingsSafe({ section_visibility: draft });
    setBusy(false);
    setMessage(error ? friendlyError() : 'Visibility saved — the site updates right away.');
  };

  const entries = (Object.keys(VISIBILITY_LABELS) as (keyof SectionVisibility)[]).map((key) => ({ key, label: VISIBILITY_LABELS[key] }));

  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">What shows on the website</h2>
      <p className="mt-2 text-xs text-indigo-500">
        Untick anything you want to hide from visitors. Hidden sections keep their saved content —
        tick the box again to bring them back.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {entries.map(({ key, label }) => (
          <label key={key} className="flex items-center gap-2 border border-gold-400/25 bg-cream-200 px-3 py-2.5 text-xs text-indigo-600">
            <input
              type="checkbox"
              checked={draft[key]}
              onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.checked }))}
              className="accent-indigo-700"
            />
            {label}
          </label>
        ))}
      </div>
      <button onClick={save} disabled={busy} className="btn-primary mt-4">{busy ? 'Saving…' : 'Save visibility'}</button>
      {message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}
    </section>
  );
}

function AnnouncementsEditor({ items }: { items: AnnouncementItem[] }) {
  const [draft, setDraft] = useState<AnnouncementItem[]>(items);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(items);
  }, [items]);

  const update = (index: number, patch: Partial<AnnouncementItem>) => {
    setDraft((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const cleaned = draft
      .map((item) => ({ text: item.text.trim(), to: item.to?.trim() || null }))
      .filter((item) => item.text.length > 0);
    const { error } = await updateSiteSettingsSafe({ announcements: cleaned });
    setBusy(false);
    setMessage(error ? friendlyError() : 'Announcements saved — the top bar updates right away.');
  };

  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Announcement bar</h2>
      <p className="mt-2 text-xs text-indigo-500">Up to 6 scrolling messages. A link must start with / (e.g. /shop). Leave the link empty for plain text.</p>
      <div className="mt-4 space-y-3">
        {draft.map((item, index) => (
          <div key={index} className="grid gap-3 sm:grid-cols-[1.6fr_1fr_auto] sm:items-end">
            <label className="text-xs font-medium text-indigo-600">
              Message {index + 1}
              <input
                value={item.text}
                maxLength={120}
                onChange={(e) => update(index, { text: e.target.value })}
                className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
              />
            </label>
            <label className="text-xs font-medium text-indigo-600">
              Link (optional)
              <input
                value={item.to ?? ''}
                placeholder="/shop"
                onChange={(e) => update(index, { to: e.target.value })}
                className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
              />
            </label>
            <button
              onClick={() => setDraft((prev) => prev.filter((_, i) => i !== index))}
              className="min-h-[42px] border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50"
              aria-label={`Remove message ${index + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        {draft.length === 0 && <p className="text-xs italic text-indigo-500">No messages — the announcement bar stays hidden until you add one.</p>}
      </div>
      <div className="mt-4 flex items-center gap-3">
        {draft.length < 6 && (
          <button onClick={() => setDraft((prev) => [...prev, { text: '', to: '' }])} className="btn-outline">
            Add message
          </button>
        )}
        <button onClick={save} disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save announcements'}</button>
      </div>
      {message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}
    </section>
  );
}

function SocialEditor({ social }: { social: SiteSettings['social'] }) {
  const [draft, setDraft] = useState(social);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(social);
  }, [social]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await updateSiteSettingsSafe({ social_links: draft });
    setBusy(false);
    setMessage(error ? friendlyError() : 'Social links saved.');
  };

  const fields: { key: keyof SiteSettings['social']; label: string; placeholder: string }[] = [
    { key: 'instagram', label: 'Instagram URL', placeholder: 'https://instagram.com/…' },
    { key: 'facebook', label: 'Facebook URL', placeholder: 'https://facebook.com/…' },
    { key: 'youtube', label: 'YouTube URL', placeholder: 'https://youtube.com/@…' },
    { key: 'whatsapp', label: 'WhatsApp link', placeholder: 'https://wa.me/91…' },
  ];

  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Social media links</h2>
      <p className="mt-2 text-xs text-indigo-500">Paste the full address starting with https://. Empty fields are automatically hidden on the website.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.key} className="text-xs font-medium text-indigo-600">
            {field.label}
            <input
              value={draft[field.key] ?? ''}
              placeholder={field.placeholder}
              onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
              className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900"
            />
          </label>
        ))}
      </div>
      <button onClick={save} disabled={busy} className="btn-primary mt-4">{busy ? 'Saving…' : 'Save social links'}</button>
      {message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}
    </section>
  );
}

function TaglineEditor({ tagline }: { tagline: string }) {
  const [draft, setDraft] = useState(tagline);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft(tagline);
  }, [tagline]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const { error } = await updateSiteSettingsSafe({ footer_tagline: draft.trim() });
    setBusy(false);
    setMessage(error ? friendlyError() : 'Tagline saved.');
  };

  return (
    <section className="border border-gold-400/30 bg-ivory-100 p-6">
      <h2 className="font-heading text-2xl text-indigo-900">Footer tagline</h2>
      <p className="mt-2 text-xs text-indigo-500">The short line under the logo in the footer. Empty shows the default wording.</p>
      <textarea
        value={draft}
        rows={3}
        maxLength={300}
        onChange={(e) => setDraft(e.target.value)}
        className="mt-3 w-full border border-indigo-700/20 bg-cream-200 px-3 py-2 text-sm text-indigo-900"
      />
      <button onClick={save} disabled={busy} className="btn-primary mt-4">{busy ? 'Saving…' : 'Save tagline'}</button>
      {message && <p className="mt-3 text-xs text-indigo-600" role="status">{message}</p>}
    </section>
  );
}

async function updateSiteSettingsSafe(payload: Record<string, unknown>): Promise<{ error: boolean }> {
  try {
    await updateSiteSettings(payload);
    return { error: false };
  } catch {
    return { error: true };
  }
}

// EmptyAdmin moved to its own component file (imported above).
