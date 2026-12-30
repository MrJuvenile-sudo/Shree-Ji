import { Suspense, lazy, useEffect, useRef } from 'react';
import { Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { initCapacitorListeners } from '@/lib/capacitor';
import Layout from '@/components/Layout';
import HomePage from '@/pages/HomePage';

const ShopPage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.ShopPage })));
const ShopCategoryPage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.ShopCategoryPage })));
const ShopAudiencePage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.ShopAudiencePage })));
const VrindavanCollectionPage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.VrindavanCollectionPage })));
const StorefrontCollectionPage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.StorefrontCollectionPage })));
const SearchResultsPage = lazy(() => import('@/pages/ShopPages').then((m) => ({ default: m.SearchResultsPage })));

const AboutPage = lazy(() => import('@/pages/ContentPages').then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import('@/pages/ContentPages').then((m) => ({ default: m.ContactPage })));

const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage'));
const CartPage = lazy(() => import('@/pages/CartPage'));
const CheckoutPage = lazy(() => import('@/pages/CheckoutPage'));
const OrderConfirmationPage = lazy(() => import('@/pages/OrderPages').then((m) => ({ default: m.OrderConfirmationPage })));
const TrackOrderPage = lazy(() => import('@/pages/OrderPages').then((m) => ({ default: m.TrackOrderPage })));
const PaymentPage = lazy(() => import('@/pages/PaymentPage').then((m) => ({ default: m.PaymentPage })));
const OrderHistoryPage = lazy(() => import('@/pages/OrderAccountPages').then((m) => ({ default: m.OrderHistoryPage })));
const OrderDetailPage = lazy(() => import('@/pages/OrderAccountPages').then((m) => ({ default: m.OrderDetailPage })));
const InvoicePage = lazy(() => import('@/pages/OrderAccountPages').then((m) => ({ default: m.InvoicePage })));
const WishlistPage = lazy(() => import('@/pages/SimplePages').then((m) => ({ default: m.WishlistPage })));
const AccountPage = lazy(() => import('@/pages/SimplePages').then((m) => ({ default: m.AccountPage })));
const NotFoundPage = lazy(() => import('@/pages/SimplePages').then((m) => ({ default: m.NotFoundPage })));
const AddressBookPage = lazy(() => import('@/pages/AddressBookPage'));

const SizeGuidePage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.SizeGuidePage })));
const FabricCarePage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.FabricCarePage })));
const TechSpecsPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.TechSpecsPage })));
const ShippingPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.ShippingPage })));
const ReturnsPolicyPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.ReturnsPolicyPage })));
const RefundPolicyPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.RefundPolicyPage })));
const PackagePolicyPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.PackagePolicyPage })));
const TermsPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.PrivacyPage })));
const GrievancePage = lazy(() => import('@/pages/InfoPages').then((m) => ({ default: m.GrievancePage })));

const CustomizePage = lazy(() => import('@/pages/CustomizePage'));
const CustomOrderPage = lazy(() => import('@/pages/CustomOrderPage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));

function RouteFallback() {
  return (
    <div className="container-site flex min-h-[55vh] flex-col items-center justify-center gap-3 py-16">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-800/20 border-t-indigo-800" aria-hidden="true" />
      <p className="text-xs font-medium uppercase tracking-widest text-indigo-700/70">Loading SHREEJI…</p>
    </div>
  );
}

function ScrollToTop() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const routeKey = `${location.pathname}${location.search}`;
  const isFirstMount = useRef(true);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useEffect(() => {
    const storageKey = `shreeji.scroll.${routeKey}`;
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const isPageReload = isFirstMount.current && navEntry?.type === 'reload';
    isFirstMount.current = false;

    if (isPageReload) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // ignore storage errors
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } else if (navigationType === 'POP') {
      try {
        const saved = sessionStorage.getItem(storageKey);
        if (saved !== null) {
          const y = Number(saved);
          if (Number.isFinite(y)) {
            requestAnimationFrame(() => window.scrollTo({ top: y, left: 0, behavior: 'auto' }));
          }
        } else {
          window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        }
      } catch {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }

    const saveScroll = () => {
      try {
        sessionStorage.setItem(storageKey, String(window.scrollY));
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('scroll', saveScroll, { passive: true });
    window.addEventListener('pagehide', saveScroll);
    return () => {
      saveScroll();
      window.removeEventListener('scroll', saveScroll);
      window.removeEventListener('pagehide', saveScroll);
    };
  }, [routeKey, navigationType]);

  return null;
}

function StoreRoutes() {
  return (
    <Layout>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/shop" element={<ShopPage />} />
          <Route path="/shop/category/:categoryId" element={<ShopCategoryPage />} />
          <Route path="/shop/audience/:audience" element={<ShopAudiencePage />} />
          <Route path="/collections/vrindavan" element={<VrindavanCollectionPage />} />
          <Route path="/collections/:slug" element={<StorefrontCollectionPage />} />
          <Route path="/search" element={<SearchResultsPage />} />
          <Route path="/products/:slug" element={<ProductDetailPage />} />
          <Route path="/products/:slug/:colour" element={<ProductDetailPage />} />
          <Route path="/customize" element={<CustomizePage />} />
          <Route path="/custom-order" element={<CustomOrderPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/order-confirmation" element={<OrderConfirmationPage />} />
          <Route path="/pay/:token" element={<PaymentPage />} />
          <Route path="/account/orders" element={<OrderHistoryPage />} />
          <Route path="/account/addresses" element={<AddressBookPage />} />
          <Route path="/orders/:orderId" element={<OrderDetailPage />} />
          <Route path="/invoice/:orderId" element={<InvoicePage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/track-order" element={<TrackOrderPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/size-guide" element={<SizeGuidePage />} />
          <Route path="/fabric-care" element={<FabricCarePage />} />
          <Route path="/tech-specs" element={<TechSpecsPage />} />
          <Route path="/shipping" element={<ShippingPage />} />
          <Route path="/returns" element={<ReturnsPolicyPage />} />
          <Route path="/refund-policy" element={<RefundPolicyPage />} />
          <Route path="/package-policy" element={<PackagePolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/grievance" element={<GrievancePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}

export default function App() {
  const navigate = useNavigate();

  useEffect(() => {
    return initCapacitorListeners((path) => navigate(path));
  }, [navigate]);

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<StoreRoutes />} />
        </Routes>
      </Suspense>
    </>
  );
}
