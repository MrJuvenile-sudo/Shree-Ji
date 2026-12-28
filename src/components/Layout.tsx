import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, LayoutGrid, ShoppingBag, User, ArrowLeft, Lock } from 'lucide-react';
import Logo, { SocialIcons } from '@/components/Logo';
import Header from '@/components/Header';
import CartDrawer from '@/components/CartDrawer';
import { useStore } from '@/lib/store-context';
import { useAuth } from '@/lib/auth';
import { usePaymentSettings, useSiteSettings } from '@/lib/settings';

const FOOTER_INFO_LINKS = [
  { label: 'Search', to: '/search' },
  { label: 'Track Order', to: '/track-order' },
  { label: 'Size Guide', to: '/size-guide' },
  { label: 'Fabric & Wash Care', to: '/fabric-care' },
  { label: 'Tech Specs', to: '/tech-specs' },
  { label: 'Shipping', to: '/shipping' },
  { label: 'Return Policy', to: '/returns' },
  { label: 'Refund Policy', to: '/refund-policy' },
  { label: 'Package Policy', to: '/package-policy' },
  { label: 'Terms & Conditions', to: '/terms' },
  { label: 'Privacy Policy', to: '/privacy' },
  { label: 'Grievance Redressal', to: '/grievance' },
  { label: 'Contact', to: '/contact' },
];

const SHOP_LINKS = [
  { label: 'Shop All', to: '/shop' },
  { label: 'T-Shirts', to: '/shop/category/tshirts' },
  { label: 'Oversized T-Shirts', to: '/shop/category/oversized' },
  { label: 'Hoodies', to: '/shop/category/hoodies' },
  { label: 'Bags', to: '/shop/category/bags' },
  { label: 'Men', to: '/shop/audience/men' },
  { label: 'Women', to: '/shop/audience/women' },
  { label: 'Unisex', to: '/shop/audience/unisex' },
  { label: 'Vrindavan', to: '/collections/vrindavan' },
];

const MOBILE_BAR = [
  { label: 'Home', to: '/', Icon: Home, end: true },
  { label: 'Shop', to: '/shop', Icon: LayoutGrid, end: false },
  { label: 'Cart', to: '/cart', Icon: ShoppingBag, end: false },
  { label: 'Account', to: '/account', Icon: User, end: false },
];

function MobileBottomBar() {
  const { count } = useStore();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-gold-400/40 bg-white shadow-[0_-6px_24px_rgba(49,10,24,0.10)] md:hidden"
      aria-label="Mobile bottom navigation"
    >
      <ul className="grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
        {MOBILE_BAR.map(({ label, to, Icon, end }) => {
          const isCart = to === '/cart';
          return (
            <li key={label}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[0.65rem] tracking-wide transition-colors ${
                    isActive
                      ? 'font-semibold text-indigo-900 before:absolute before:top-0 before:h-0.5 before:w-10 before:rounded-full before:bg-gold-500'
                      : 'font-medium text-indigo-600 hover:text-indigo-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                        isActive ? 'bg-gold-400/20 text-indigo-900' : ''
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span>{label}</span>
                    {isCart && count > 0 && (
                      <span className="absolute right-[24%] top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-400 px-1 text-[0.6rem] font-bold tabular-nums text-indigo-900 shadow-sm">
                        {count > 9 ? '9+' : count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Footer() {
  const settings = useSiteSettings();
  const paymentSettings = usePaymentSettings();
  const contact = settings?.contact ?? {};
  const contactDetails = [
    ['Email', contact.email],
    ['Customer care', contact.customer_care],
    ['Grievance officer', contact.grievance_name ? `${contact.grievance_name}${contact.grievance_details ? ` · ${contact.grievance_details}` : ''}` : contact.grievance_details],
    ['Registered business name & address', contact.business_name_address],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]?.trim()));
  const paymentMethods = paymentSettings
    ? [
        paymentSettings.upi_enabled && 'UPI',
        paymentSettings.whatsapp_enabled && 'WhatsApp order',
        paymentSettings.cod_enabled && 'Cash on delivery',
      ].filter((method): method is string => Boolean(method))
    : [];

  return (
    <footer className="mt-20 bg-indigo-900 text-ivory-200 pb-24 md:pb-0" role="contentinfo">
      {/* Top gold line */}
      <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-gold-400 to-transparent" aria-hidden="true" />

      <div className="container-site grid gap-10 py-12 md:grid-cols-2 lg:grid-cols-4 lg:py-16">
        {/* Brand */}
        <div>
          <Logo variant="light" className="!items-start" />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-ivory-200/80">
            {settings?.tagline ||
              'Bhakti in every thread. Grace in every design. A devotional fashion house inspired by Radha Rani, Shri Krishna and Vrindavan.'}
          </p>
          <div className="mt-6">
            {settings?.visibility?.footer_social !== false && (
              <SocialIcons
                variant="light"
                links={settings?.social}
                whatsappNumber={paymentSettings?.whatsapp_number}
              />
            )}
          </div>

        </div>

        {/* Shop */}
        <nav aria-label="Footer shop links">
          <h3 className="font-heading text-lg text-ivory-100">Shop</h3>
          <span className="mt-2 block h-px w-10 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-0.5">
            {SHOP_LINKS.map((l) => (
              <li key={l.to + l.label}>
                <Link
                  to={l.to}
                  className="flex min-h-[40px] items-center text-sm text-ivory-200/80 transition-colors hover:text-gold-300"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* Information */}
        <nav aria-label="Footer information links">
          <h3 className="font-heading text-lg text-ivory-100">Information</h3>
          <span className="mt-2 block h-px w-10 bg-gold-400" aria-hidden="true" />
          <ul className="mt-4 space-y-0.5">
            {FOOTER_INFO_LINKS.map((l) => (
              <li key={l.to}>
                {l.to === '/search' ? (
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('shreeji:open-search'))}
                    className="flex min-h-[40px] items-center text-sm text-ivory-200/80 transition-colors hover:text-gold-300"
                  >
                    {l.label}
                  </button>
                ) : (
                  <NavLink
                    to={l.to}
                    className={({ isActive }) =>
                      `flex min-h-[40px] items-center text-sm transition-colors ${
                        isActive ? 'text-gold-300' : 'text-ivory-200/80 hover:text-gold-300'
                      }`
                    }
                  >
                    {l.label}
                  </NavLink>
                )}
              </li>
            ))}
          </ul>
        </nav>

        {/* Contact & legal */}
        {(contactDetails.length > 0 || paymentMethods.length > 0) && (
          <div>
            {contactDetails.length > 0 && (
              <>
                <h3 className="font-heading text-lg text-ivory-100">Contact</h3>
                <span className="mt-2 block h-px w-10 bg-gold-400" aria-hidden="true" />
                <ul className="mt-4 space-y-2 text-sm text-ivory-200/80">
                  {contactDetails.map(([label, value]) => <li key={label}>{label}: <span className="text-ivory-200/90">{value}</span></li>)}
                </ul>
              </>
            )}
            {paymentMethods.length > 0 && (
              <div className={contactDetails.length > 0 ? 'mt-6' : ''}>
                <p className="eyebrow text-ivory-200/60">We accept</p>
                <p className="mt-2 text-sm text-ivory-200/60">{paymentMethods.join(' · ')}</p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-ivory-200/10">
        <div className="container-site flex flex-col items-center justify-between gap-2 py-5 text-xs text-ivory-200/60 sm:flex-row">
          <p>© {new Date().getFullYear()} SHREEJI. All rights reserved.</p>
          <p>Made with devotion in India · Radhe Radhe</p>
        </div>
      </div>
    </footer>
  );
}

function SubpageBackBar() {
  const location = useLocation();
  const navigate = useNavigate();

  if (location.pathname === '/') return null;

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="hidden border-b border-gold-400/20 bg-ivory-100 lg:block">
      <div className="container-site flex h-10 items-center">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-indigo-700 transition-colors hover:text-gold-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
        </button>
      </div>
    </div>
  );
}

function FocusedFlowHeader({ label }: { label: string }) {
  const navigate = useNavigate();
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) navigate(-1);
    else navigate('/');
  };

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white text-slate-900 shadow-sm">
      <div className="container-site flex h-14 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="truncate font-heading text-base font-bold tracking-tight text-slate-900">
            {label}
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[0.68rem] font-semibold text-emerald-700">
          <Lock className="h-3 w-3 text-emerald-600" aria-hidden="true" />
          <span className="hidden sm:inline">256-Bit SSL · 100% Secure</span>
          <span className="sm:hidden">100% Secure</span>
        </span>
      </div>
    </header>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { user } = useAuth();
  const path = location.pathname;

  // Focused full-screen flows (Amazon / Flipkart / Razorpay pattern):
  // Checkout, Payment Gateway, Order Confirmation, and Printable Invoice are clean & distraction-free.
  const isCheckoutOrPay =
    path.startsWith('/checkout') ||
    path.startsWith('/pay/') ||
    path.startsWith('/order-confirmation');
  const isInvoice = path.startsWith('/invoice/');
  const isGuestAuthMobile = path === '/account' && !user;
  const focusedLabel = path.startsWith('/pay/')
    ? 'Secure Payment'
    : path.startsWith('/order-confirmation')
      ? 'Order Confirmation'
      : 'Checkout';

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-70 focus:bg-indigo-900 focus:px-4 focus:py-2 focus:text-ivory-100"
      >
        Skip to content
      </a>

      {isCheckoutOrPay ? (
        <FocusedFlowHeader label={focusedLabel} />
      ) : isInvoice ? null : (
        <div className={isGuestAuthMobile ? 'hidden lg:block' : undefined}>
          <Header />
        </div>
      )}

      <main
        id="main-content"
        className={`flex-1 ${isCheckoutOrPay || isInvoice || isGuestAuthMobile ? '' : 'pb-16 md:pb-0'}`}
      >
        {!isCheckoutOrPay && !isInvoice && <SubpageBackBar />}
        {children}
      </main>

      {!isCheckoutOrPay && !isInvoice && <Footer />}
      {(!isCheckoutOrPay || path.startsWith('/order-confirmation')) && !isInvoice && !isGuestAuthMobile && <MobileBottomBar />}
      <CartDrawer />
    </div>
  );
}
