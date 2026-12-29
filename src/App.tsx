import { useEffect, useRef } from 'react';
import { Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { initCapacitorListeners } from '@/lib/capacitor';
import Layout from '@/components/Layout';
import HomePage from '@/pages/HomePage';
import {
  ShopPage,
  ShopCategoryPage,
  ShopAudiencePage,
  VrindavanCollectionPage,
  StorefrontCollectionPage,
  SearchResultsPage,
} from '@/pages/ShopPages';
import { AboutPage, ContactPage } from '@/pages/ContentPages';
import ProductDetailPage from '@/pages/ProductDetailPage';
import CartPage from '@/pages/CartPage';
import CheckoutPage from '@/pages/CheckoutPage';
import { OrderConfirmationPage, TrackOrderPage } from '@/pages/OrderPages';
import { PaymentPage } from '@/pages/PaymentPage';
import {
  OrderHistoryPage,
  OrderDetailPage,
  InvoicePage,
} from '@/pages/OrderAccountPages';
import { WishlistPage, AccountPage, NotFoundPage } from '@/pages/SimplePages';
import AddressBookPage from '@/pages/AddressBookPage';
import {
  SizeGuidePage,
  FabricCarePage,
  TechSpecsPage,
  ShippingPage,
  ReturnsPolicyPage,
  RefundPolicyPage,
  PackagePolicyPage,
  TermsPage,
  PrivacyPage,
  GrievancePage,
} from '@/pages/InfoPages';
import CustomizePage from '@/pages/CustomizePage';
import CustomOrderPage from '@/pages/CustomOrderPage';
import AdminPage from '@/pages/AdminPage';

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
      <Routes>
      <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<StoreRoutes />} />
      </Routes>
    </>
  );
}
