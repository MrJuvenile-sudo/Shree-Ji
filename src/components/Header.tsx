import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Search, Heart, ShoppingBag, User, Menu, X, ChevronDown, ArrowUpRight, TrendingUp, Package } from 'lucide-react';
import Logo, { SocialIcons } from '@/components/Logo';
import { IMAGES } from '@/data/images';
import SearchOverlay from '@/components/SearchOverlay';
import { useStore } from '@/lib/store-context';
import { fetchCategories, fetchProducts, fetchVrindavanMenu, productImageUrl, type Category, type Product, type VrindavanMenuItem } from '@/lib/products';
import { useSiteSettings } from '@/lib/settings';

const SHOP_LINKS = [
  { label: 'Shop All', to: '/shop' },
  { label: 'T-Shirts', to: '/shop/category/tshirts' },
  { label: 'Oversized T-Shirts', to: '/shop/category/oversized' },
  { label: 'Hoodies', to: '/shop/category/hoodies' },
  { label: 'Bags', to: '/shop/category/bags' },
];

const FIT_LINKS = [
  { label: 'Men', to: '/shop/audience/men' },
  { label: 'Women', to: '/shop/audience/women' },
  { label: 'Unisex', to: '/shop/audience/unisex' },
];

const INFO_LINKS = [
  { label: 'My Orders', to: '/account/orders' },
  { label: 'Track Order', to: '/track-order' },
  { label: 'Shipping', to: '/shipping' },
  { label: 'Return Policy', to: '/returns' },
  { label: 'Size Guide', to: '/size-guide' },
  { label: 'Fabric & Wash Care', to: '/fabric-care' },
  { label: 'Contact', to: '/contact' },
];

type OpenMenu = 'shop' | 'vrindavan' | null;

export default function Header() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [menuProducts, setMenuProducts] = useState<Product[]>([]);
  const [menuCategories, setMenuCategories] = useState<Category[]>([]);
  const settings = useSiteSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const { count, wishlist, setCartOpen } = useStore();
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 3 })
      .then((all) => {
        if (!cancelled) setMenuProducts(all.slice(0, 3));
      })
      .catch(() => {
        if (!cancelled) setMenuProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchCategories()
      .then((all) => {
        if (!cancelled) setMenuCategories(all);
      })
      .catch(() => {
        if (!cancelled) setMenuCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenMenu(null);
  }, [location.pathname]);

  useEffect(() => {
    const onOpenSearch = () => setSearchOpen(true);
    window.addEventListener('shreeji:open-search', onOpenSearch);
    return () => window.removeEventListener('shreeji:open-search', onOpenSearch);
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!openMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [openMenu]);

  const hoverTimer = useRef<number | undefined>(undefined);
  const openWithHover = useCallback((menu: Exclude<OpenMenu, null>) => {
    window.clearTimeout(hoverTimer.current);
    setOpenMenu(menu);
  }, []);
  const closeWithDelay = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpenMenu(null), 180);
  }, []);
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `relative flex min-h-[44px] items-center text-sm font-medium tracking-wide transition-colors duration-300 hover:text-gold-600 ${
      isActive ? 'text-gold-600' : 'text-indigo-700'
    } after:absolute after:bottom-[6px] after:left-3 after:right-3 after:h-px after:bg-gold-500 after:transition-all after:duration-300 ${
      isActive ? 'after:opacity-100' : 'after:opacity-0'
    }`;

  const dropdownWrap = 'absolute left-1/2 top-full z-70 w-[min(820px,calc(100vw-32px))] -translate-x-1/2 pt-3';
  const dropdownPanel = 'grid max-h-[75vh] overflow-y-auto border border-gold-400/30 bg-ivory-100 shadow-[0_20px_50px_rgba(23,38,75,0.16)] md:grid-cols-[1.1fr_0.9fr_1fr]';

  return (
    <>
      {/* Announcement bar */}
      {settings?.visibility?.announcements !== false && (settings?.announcements?.length ?? 0) > 0 && (
      <div className="bg-peacock text-ivory-100" role="region" aria-label="Announcements">
        <div className="overflow-hidden">
          <div className="flex w-max animate-marquee items-center gap-10 py-2 pr-10 sm:w-full sm:justify-center sm:animate-none sm:gap-6">
            {settings?.announcements?.map((a) => (
              <span key={a.text} className="flex items-center gap-10 sm:gap-6">
                {a.to ? (
                  <Link
                    to={a.to}
                    className="whitespace-nowrap text-[0.72rem] font-semibold tracking-wide text-gold-300 underline-offset-4 transition-colors hover:text-ivory-100 hover:underline"
                  >
                    {a.text} →
                  </Link>
                ) : (
                  <span className="whitespace-nowrap text-[0.72rem] tracking-wide text-ivory-200/90">{a.text}</span>
                )}
                <span className="text-[0.6rem] text-gold-400/70" aria-hidden="true">✦</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      )}
      <header
        className={`relative z-50 border-b transition-all duration-300 lg:sticky lg:top-0 ${
          scrolled
            ? 'border-gold-400/35 bg-ivory-100/98 shadow-[0_4px_20px_rgba(49,10,24,0.10)] backdrop-blur'
            : 'border-gold-400/20 bg-ivory-100'
        }`}
      >
        {/* Main header row — Amazon / Flipkart style */}
        <div ref={navRef} className="container-site relative flex items-center justify-between gap-3 py-2 lg:gap-6 lg:py-2.5">
          {/* Mobile menu button + Logo */}
          <div className="flex items-center gap-1 lg:hidden">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
              className="flex h-11 w-11 shrink-0 items-center justify-center text-indigo-800 hover:text-pink-600"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex shrink-0 items-center">
            <Logo className="max-w-[125px] sm:max-w-[150px] lg:max-w-[140px]" />
          </div>

          {/* Desktop center inline Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const q = headerQuery.trim();
              if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
              else setSearchOpen(true);
            }}
            className="hidden max-w-2xl flex-1 items-center overflow-hidden rounded-md border border-indigo-700/25 bg-white shadow-xs focus-within:border-gold-500 focus-within:ring-1 focus-within:ring-gold-400 lg:flex"
            role="search"
          >
            <input
              type="search"
              value={headerQuery}
              onChange={(e) => setHeaderQuery(e.target.value)}
              placeholder="Search SHREEJI for T-Shirts, Oversized, Hoodies, Bags…"
              aria-label="Search products"
              className="h-10 w-full bg-transparent px-4 text-sm text-indigo-900 placeholder:text-indigo-400 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="flex h-10 shrink-0 items-center justify-center bg-gold-400 px-4 text-indigo-900 transition-colors hover:bg-gold-300"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {/* Right Utility Actions */}
          <div className="flex items-center gap-1 lg:gap-4">
            <Link
              to="/account"
              aria-label="Account"
              className="hidden items-center gap-2 rounded-sm px-2 py-1.5 text-indigo-800 transition-colors hover:bg-cream-200/70 hover:text-indigo-950 lg:flex"
            >
              <User className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <span className="leading-tight">
                <span className="block text-[0.65rem] text-indigo-500">Hello, Devotee</span>
                <span className="block text-xs font-semibold">Account</span>
              </span>
            </Link>

            <Link
              to="/account/orders"
              aria-label="My Orders"
              className="hidden items-center gap-1.5 rounded-sm px-2 py-1.5 text-indigo-800 transition-colors hover:bg-cream-200/70 hover:text-indigo-950 lg:flex"
            >
              <Package className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <span className="leading-tight">
                <span className="block text-[0.65rem] text-indigo-500">Returns &amp;</span>
                <span className="block text-xs font-semibold">Orders</span>
              </span>
            </Link>

            <Link
              to="/wishlist"
              aria-label={`Wishlist, ${wishlist.length} item${wishlist.length === 1 ? '' : 's'}`}
              className="relative flex h-11 w-11 items-center justify-center rounded-sm text-indigo-800 transition-colors hover:bg-cream-200/70 lg:h-10 lg:w-auto lg:gap-1.5 lg:px-2.5"
            >
              <Heart className="h-5 w-5" aria-hidden="true" />
              <span className="hidden text-xs font-semibold lg:inline">Wishlist</span>
              {wishlist.length > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pink-600 px-1 text-[0.6rem] font-semibold tabular-nums text-white lg:static">
                  {wishlist.length > 9 ? '9+' : wishlist.length}
                </span>
              )}
            </Link>

            <button
              onClick={() => setCartOpen(true)}
              aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`}
              className="relative hidden items-center gap-1.5 rounded-sm px-2.5 py-2 text-indigo-900 transition-colors hover:bg-cream-200/70 lg:flex"
            >
              <ShoppingBag className="h-5 w-5 text-indigo-800" aria-hidden="true" />
              <span className="text-xs font-semibold">Cart</span>
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gold-400 px-1.5 text-[0.68rem] font-bold tabular-nums text-indigo-900">
                {count > 9 ? '9+' : count}
              </span>
            </button>
          </div>

          {/* Dropdown panels (Shop & Vrindavan) */}
          {openMenu === 'vrindavan' && settings?.visibility?.trending_vrindavan !== false && (
            <div
              className="absolute left-1/2 top-full z-70 hidden w-[min(680px,calc(100vw-32px))] -translate-x-1/2 pt-11 lg:block"
              onMouseEnter={() => openWithHover('vrindavan')}
              onMouseLeave={closeWithDelay}
            >
              <div className="max-h-[75vh] overflow-y-auto border border-gold-400/30 bg-ivory-100 p-4 shadow-[0_20px_50px_rgba(23,38,75,0.16)] sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5 eyebrow text-gold-600"><TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> Trending in Vrindavan</p>
                  <Link
                    to="/collections/vrindavan"
                    className="inline-flex min-h-[40px] items-center gap-1 text-sm font-medium text-indigo-800 transition-colors hover:text-pink-600"
                  >
                    View all <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <VrindavanPanel onNavigate={() => setOpenMenu(null)} />
              </div>
            </div>
          )}

          {openMenu === 'shop' && (
            <div className={`${dropdownWrap} hidden pt-11 lg:block`} onMouseEnter={() => openWithHover('shop')} onMouseLeave={closeWithDelay}>
              <div className={dropdownPanel}>
                <div className="p-4 sm:p-6">
                  <p className="eyebrow text-gold-600">Shop by piece</p>
                  <Link to="/shop" className="mt-2 flex items-center justify-between border-b border-gold-400/20 pb-3 font-heading text-2xl text-indigo-800 transition-colors hover:text-pink-600">
                    All pieces <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <ul className="mt-3 space-y-0.5">
                    {(menuCategories.length > 0
                      ? menuCategories.map((c) => ({ label: c.label, line: c.theme_line, to: `/shop/category/${c.slug}` }))
                      : SHOP_LINKS.slice(1).map((l) => ({ label: l.label, line: '', to: l.to }))
                    ).map((c) => (
                      <li key={c.to}>
                        <Link to={c.to} className="block rounded-sm px-2 py-2 transition-colors hover:bg-cream-200">
                          <span className="block text-sm font-medium text-indigo-800 transition-colors hover:text-pink-600">{c.label}</span>
                          {c.line && <span className="mt-0.5 block text-xs leading-snug text-indigo-500">{c.line}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="border-y border-gold-400/20 bg-cream-200/60 p-4 md:border-y-0 md:border-x sm:p-6">
                  <p className="eyebrow text-gold-600">Find your fit</p>
                  <ul className="mt-3 space-y-1">
                    {FIT_LINKS.map((l) => (
                      <li key={l.to}><Link to={l.to} className="flex min-h-[40px] items-center justify-between text-sm text-indigo-700 transition-colors hover:text-pink-600">{l.label}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link></li>
                    ))}
                  </ul>
                  <Link to="/collections/vrindavan" className="mt-4 flex min-h-[44px] items-center text-sm font-medium text-indigo-800 transition-colors hover:text-pink-600">Vrindavan <ArrowUpRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" /></Link>
                  <Link to="/customize" className="flex min-h-[44px] items-center text-sm font-medium text-pink-600 transition-colors hover:text-indigo-800">Design Your Own <ArrowUpRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" /></Link>
                </div>
                <div className="relative min-h-[220px] overflow-hidden bg-peacock p-4 text-ivory-100 sm:p-6">
                  <img src={IMAGES.krishnaTemple} alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover opacity-30" />
                  <div className="relative flex h-full flex-col">
                    <p className="eyebrow text-gold-300">New arrivals</p>
                    <p className="mt-1 font-heading text-2xl">This week's picks</p>
                    {menuProducts.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {menuProducts.map((p) => (
                          <li key={p.id}>
                            <Link to={`/products/${p.slug}`} className="group/link flex items-center gap-3 rounded-sm bg-ivory-100/10 p-2 transition-colors hover:bg-ivory-100/20">
                              <img src={productImageUrl(p.image_url)} alt="" aria-hidden="true" loading="lazy" decoding="async" width={40} height={40} className="h-10 w-10 rounded-sm object-cover" />
                              <span>
                                <span className="block text-xs font-medium leading-tight text-ivory-100">{p.name}</span>
                                <span className="block text-[0.68rem] text-gold-300">₹{p.price.toLocaleString('en-IN')}</span>
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                    <Link to="/shop" className="mt-auto inline-flex min-h-[40px] items-center gap-1 pt-3 text-sm font-medium text-gold-300 hover:text-ivory-100">See everything <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Secondary Category Bar — Amazon/Flipkart style */}
        <div className="hidden bg-indigo-900 text-ivory-100 lg:block">
          <div className="container-site flex h-10 items-center justify-between gap-4 text-xs font-medium">
            <nav className="flex items-center gap-5" aria-label="Primary categories">
              <div
                className="relative"
                onMouseEnter={() => openWithHover('shop')}
                onMouseLeave={closeWithDelay}
              >
                <button
                  onClick={() => setOpenMenu(openMenu === 'shop' ? null : 'shop')}
                  aria-haspopup="true"
                  aria-expanded={openMenu === 'shop'}
                  className="inline-flex h-10 items-center gap-1 text-ivory-100 transition-colors hover:text-gold-300"
                >
                  <Menu className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Shop All</span>
                  <ChevronDown className={`h-3 w-3 transition-transform ${openMenu === 'shop' ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </div>
              {SHOP_LINKS.slice(1).map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  className={({ isActive }) =>
                    `whitespace-nowrap transition-colors ${isActive ? 'text-gold-300 font-semibold' : 'text-ivory-200/90 hover:text-gold-300'}`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
              <div
                className="relative flex items-center"
                onMouseEnter={() => openWithHover('vrindavan')}
                onMouseLeave={closeWithDelay}
              >
                <NavLink
                  to="/collections/vrindavan"
                  className={({ isActive }) =>
                    `whitespace-nowrap transition-colors ${isActive ? 'text-gold-300 font-semibold' : 'text-ivory-200/90 hover:text-gold-300'}`
                  }
                >
                  Vrindavan
                </NavLink>
                <button
                  onClick={() => setOpenMenu(openMenu === 'vrindavan' ? null : 'vrindavan')}
                  aria-label="Preview trending Vrindavan designs"
                  className="ml-0.5 text-ivory-200/80 hover:text-gold-300"
                >
                  <ChevronDown className={`h-3 w-3 transition-transform ${openMenu === 'vrindavan' ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </div>
              <NavLink
                to="/customize"
                className={({ isActive }) =>
                  `whitespace-nowrap transition-colors ${isActive ? 'text-gold-300 font-semibold' : 'text-gold-300/90 hover:text-gold-200'}`
                }
              >
                Design Your Own
              </NavLink>
              <NavLink
                to="/track-order"
                className={({ isActive }) =>
                  `whitespace-nowrap transition-colors ${isActive ? 'text-gold-300 font-semibold' : 'text-ivory-200/90 hover:text-gold-300'}`
                }
              >
                Track Order
              </NavLink>
              <NavLink
                to="/about"
                className={({ isActive }) =>
                  `whitespace-nowrap transition-colors ${isActive ? 'text-gold-300 font-semibold' : 'text-ivory-200/90 hover:text-gold-300'}`
                }
              >
                About
              </NavLink>
            </nav>

            {settings?.visibility?.footer_social !== false && (
              <div className="hidden xl:block">
                <SocialIcons variant="light" links={settings?.social} />
              </div>
            )}
          </div>
        </div>

        {/* Mobile full-width search bar + Amazon/Flipkart quick category strip */}
        <div className="container-site space-y-2 pb-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-indigo-700/20 bg-white px-3.5 text-left text-xs text-indigo-500 shadow-xs transition-colors hover:border-gold-400"
          >
            <Search className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
            <span className="truncate">Search T-Shirts, Hoodies, Vrindavan collection…</span>
          </button>
          {(location.pathname === '/' || location.pathname.startsWith('/shop') || location.pathname.startsWith('/collections')) && (
            <nav className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5" aria-label="Quick categories">
              {[
                { label: 'All', to: '/shop' },
                ...SHOP_LINKS.slice(1),
                { label: 'Vrindavan', to: '/collections/vrindavan' },
              ].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/shop'}
                  className={({ isActive }) =>
                    `shrink-0 rounded-full border px-3 py-1 text-[0.7rem] font-semibold transition-colors ${
                      isActive
                        ? 'border-indigo-800 bg-indigo-800 text-ivory-100'
                        : 'border-indigo-700/15 bg-cream-200/70 text-indigo-800'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </div>
      </header>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-60 lg:hidden">
          <div
            className="absolute inset-0 bg-peacock/75 animate-fade-in"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm animate-slide-in-left flex-col bg-ivory-100 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-gold-400/30 px-5 py-4">
              <Logo />
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="flex h-11 w-11 items-center justify-center text-indigo-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-5 py-4" aria-label="Mobile">
              <ul className="space-y-1">
                <li>
                  <Link
                    to="/"
                    className="flex min-h-[48px] items-center font-heading text-xl text-indigo-800"
                  >
                    Home
                  </Link>
                </li>
                <li>
                  <button
                    onClick={() => setMobileShopOpen((v) => !v)}
                    aria-expanded={mobileShopOpen}
                    className="flex min-h-[48px] w-full items-center justify-between font-heading text-xl text-indigo-800"
                  >
                    Shop
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${mobileShopOpen ? 'rotate-180' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {mobileShopOpen && (
                    <ul className="ml-4 space-y-0.5 border-l border-gold-400/40 pl-4">
                      {SHOP_LINKS.map((l) => (
                        <li key={l.to}>
                          <Link to={l.to} className="flex min-h-[44px] items-center text-sm text-indigo-700">
                            {l.label}
                          </Link>
                        </li>
                      ))}
                      {FIT_LINKS.map((l) => (
                        <li key={l.to}>
                          <Link to={l.to} className="flex min-h-[44px] items-center text-sm text-indigo-700">
                            {l.label}
                          </Link>
                        </li>
                      ))}
                      <li className="pt-2">
                        <span className="eyebrow text-indigo-400">Express it</span>
                      </li>
                      <li>
                        <Link to="/customize" className="flex min-h-[44px] items-center text-sm font-medium text-indigo-800">
                          Design Your Own
                        </Link>
                      </li>
                    </ul>
                  )}
                </li>
                <li>
                  <Link
                    to="/collections/vrindavan"
                    className="flex min-h-[48px] items-center font-heading text-xl text-indigo-800"
                  >
                    Vrindavan
                  </Link>
                </li>
                <li>
                  <Link
                    to="/about"
                    className="flex min-h-[48px] items-center font-heading text-xl text-indigo-800"
                  >
                    About
                  </Link>
                </li>
                <li>
                  <Link
                    to="/account/orders"
                    className="flex min-h-[48px] items-center font-heading text-xl text-indigo-800"
                  >
                    My Orders
                  </Link>
                </li>
                <li>
                  <Link
                    to="/account"
                    className="flex min-h-[48px] items-center font-heading text-xl text-indigo-800"
                  >
                    My Account
                  </Link>
                </li>
              </ul>
              <div className="my-4 h-px bg-gold-400/30" aria-hidden="true" />
              <ul className="space-y-0.5">
                {INFO_LINKS.map((l) => (
                  <li key={l.to}>
                    <Link to={l.to} className="flex min-h-[44px] items-center text-sm text-indigo-600">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="border-t border-gold-400/30 px-5 py-4">
              <SocialIcons links={settings?.social} />
            </div>
          </div>
        </div>
      )}

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} />}
    </>
  );
}

function VrindavanPanel({ onNavigate }: { onNavigate: () => void }) {
  const [items, setItems] = useState<VrindavanMenuItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchVrindavanMenu(12)
      .then((all) => {
        if (!cancelled) {
          const ranked = [...all].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || a.menuOrder - b.menuOrder);
          setItems(ranked.slice(0, 6));
        }
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (items.length === 0) {
    return (
      <p className="mt-4 text-sm italic text-indigo-500">
        The trending Vrindavan picks are being curated — check back shortly.
      </p>
    );
  }

  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map(({ productId, product, isFeatured }) => (
        <li key={productId}>
          <Link
            to={`/products/${product.slug}`}
            onClick={onNavigate}
            className="group/link block bg-cream-200/60 p-2 transition-colors hover:bg-cream-300"
          >
            <span className="relative block aspect-square overflow-hidden">
              <img
                src={productImageUrl(product.image_url)}
                alt={product.name}
                loading="lazy"
                decoding="async"
                width={200}
                height={200}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover/link:scale-[1.04]"
              />
              {isFeatured && (
                <span className="absolute left-1.5 top-1.5 bg-gold-400 px-1.5 py-0.5 text-[0.58rem] font-semibold uppercase tracking-widest2 text-indigo-900">
                  Featured
                </span>
              )}
            </span>
            <span className="mt-2 block truncate text-xs font-medium text-indigo-800">{product.name}</span>
            <span className="mt-0.5 block text-[0.68rem] text-indigo-500">
              ₹{product.price.toLocaleString('en-IN')}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
