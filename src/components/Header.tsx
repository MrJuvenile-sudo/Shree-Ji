import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Search, Heart, ShoppingBag, User, Menu, X, ChevronDown, ChevronRight, ArrowUpRight, TrendingUp, Package, Truck, Sparkles, Home } from 'lucide-react';
import Logo, { SocialIcons } from '@/components/Logo';
import { IMAGES } from '@/data/images';
import SearchOverlay from '@/components/SearchOverlay';
import { useStore } from '@/lib/store-context';
import { useAuth } from '@/lib/auth';
import { effectivePrice, fetchCategories, fetchProducts, fetchVrindavanMenu, imageSrcSet, productImageUrl, type Category, type Product, type VrindavanMenuItem } from '@/lib/products';
import { scoreProductMatch, searchQuickLinks, suggestProductsWhenEmpty } from '@/lib/search';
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

export default function Header({ hideOnMobile = false }: { hideOnMobile?: boolean } = {}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [headerQuery, setHeaderQuery] = useState('');
  const [desktopSearchFocused, setDesktopSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const [mobileVrindavanOpen, setMobileVrindavanOpen] = useState(false);
  const [vrindavanItems, setVrindavanItems] = useState<VrindavanMenuItem[]>([]);
  const [vrindavanLoaded, setVrindavanLoaded] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const vrindavanTriggerRef = useRef<HTMLButtonElement | null>(null);
  const vrindavanPanelRef = useRef<HTMLDivElement | null>(null);
  const [menuProducts, setMenuProducts] = useState<Product[]>([]);
  const [searchCatalog, setSearchCatalog] = useState<Product[]>([]);
  const [menuCategories, setMenuCategories] = useState<Category[]>([]);
  const desktopSearchRef = useRef<HTMLDivElement | null>(null);
  const settings = useSiteSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const { count, wishlist, setCartOpen } = useStore();
  const { user } = useAuth();
  const hasVrindavan = searchCatalog.some((p) => p.vrindavan_collection);
  const userFirstName =
    (typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim().split(/\s+/)[0]) ||
    user?.email?.split('@')[0] ||
    null;
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 120 })
      .then((all) => {
        if (!cancelled) {
          setSearchCatalog(all);
          setMenuProducts(all.slice(0, 3));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSearchCatalog([]);
          setMenuProducts([]);
        }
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
    setDesktopSearchFocused(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!desktopSearchFocused) return;
    const onOutside = (e: MouseEvent) => {
      if (desktopSearchRef.current && !desktopSearchRef.current.contains(e.target as Node)) {
        setDesktopSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [desktopSearchFocused]);

  const trimmedHeaderQuery = headerQuery.trim();
  const desktopResults = useMemo(() => {
    if (!trimmedHeaderQuery) {
      return {
        products: [] as Product[],
        suggestions: searchCatalog.slice(0, 4),
        links: searchQuickLinks('', 5),
      };
    }
    const ranked = searchCatalog
      .map((p) => ({ p, score: scoreProductMatch(p, trimmedHeaderQuery) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.p);
    return {
      products: ranked.slice(0, 6),
      suggestions: ranked.length === 0 ? suggestProductsWhenEmpty(searchCatalog, trimmedHeaderQuery, 4) : [],
      links: searchQuickLinks(trimmedHeaderQuery, 4),
    };
  }, [searchCatalog, trimmedHeaderQuery]);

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
      if (e.key === 'Escape') {
        const prev = openMenu;
        setOpenMenu(null);
        if (prev === 'vrindavan') vrindavanTriggerRef.current?.focus();
      }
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

  useEffect(() => {
    if (!hasVrindavan || vrindavanLoaded) return;
    let cancelled = false;
    fetchVrindavanMenu(12)
      .then((rows) => {
        if (!cancelled) {
          setVrindavanItems([...rows].sort((a, b) => a.menuOrder - b.menuOrder));
          setVrindavanLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setVrindavanLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [hasVrindavan, vrindavanLoaded]);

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

  const dropdownWrap = 'absolute left-1/2 top-full z-70 w-[min(820px,calc(100vw-32px))] -translate-x-1/2 pt-3';
  const dropdownPanel = 'grid max-h-[75vh] overflow-y-auto border border-gold-400/30 bg-ivory-100 shadow-[0_20px_50px_rgba(23,38,75,0.16)] md:grid-cols-[1.1fr_0.9fr_1fr]';

  const isHome = location.pathname === '/';
  const showQuickCategoryStrip =
    isHome || location.pathname.startsWith('/shop') || location.pathname.startsWith('/collections');

  return (
    <>
      {/* Announcement bar — Home only for cleaner inner pages */}
      {isHome && settings?.visibility?.announcements !== false && (settings?.announcements?.length ?? 0) > 0 && (
      <div className={`${hideOnMobile ? 'hidden lg:block ' : ''}bg-peacock text-ivory-100`} role="region" aria-label="Announcements">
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
        className={`${hideOnMobile ? 'hidden lg:block ' : ''}sticky top-0 z-50 border-b transition-all duration-300 ${
          scrolled
            ? 'border-gold-400/35 bg-ivory-100 shadow-[0_4px_20px_rgba(49,10,24,0.10)]'
            : 'border-gold-400/20 bg-ivory-100'
        }`}
      >
        {/* Main header row — Slim sticky Mobile Top Bar (Menu left · Logo centre · Search + Cart right) */}
        <div ref={navRef} className="container-site relative flex h-14 items-center justify-between gap-2 lg:h-auto lg:gap-6 lg:py-2.5">
          {/* Mobile Left: Menu */}
          <div className="flex flex-1 items-center lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-indigo-900 transition-colors hover:bg-cream-200"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Mobile Centre: Brand Logo */}
          <div className="flex shrink-0 items-center justify-center lg:hidden">
            <Logo className="max-w-[110px]" />
          </div>

          {/* Desktop Left: Always render the canonical SHREEJI brand logo */}
          <div className="hidden shrink-0 items-center lg:flex">
            <Logo className="max-w-[135px]" />
          </div>

          {/* Desktop center inline Search Bar with instant 1-letter live suggestions */}
          <div ref={desktopSearchRef} className="relative hidden max-w-2xl flex-1 lg:block">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = headerQuery.trim();
                setDesktopSearchFocused(false);
                if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
                else setSearchOpen(true);
              }}
              className="flex items-center overflow-hidden rounded-md border border-indigo-700/25 bg-white shadow-sm focus-within:border-gold-500 focus-within:ring-1 focus-within:ring-gold-400"
              role="search"
            >
              <input
                type="search"
                value={headerQuery}
                onFocus={() => setDesktopSearchFocused(true)}
                onChange={(e) => {
                  setHeaderQuery(e.target.value);
                  setDesktopSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setDesktopSearchFocused(false);
                }}
                placeholder="Search SHREEJI for T-Shirts, Radha, Hoodies, Bags, Track Order…"
                aria-label="Search products and pages"
                aria-expanded={desktopSearchFocused}
                className="h-10 w-full bg-transparent px-4 text-sm text-indigo-900 placeholder:text-indigo-400 focus:outline-none"
              />
              {headerQuery && (
                <button
                  type="button"
                  onClick={() => setHeaderQuery('')}
                  aria-label="Clear search"
                  className="px-2 text-xs font-medium text-indigo-400 hover:text-indigo-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search"
                className="flex h-10 shrink-0 items-center justify-center bg-gold-400 px-4 text-indigo-900 transition-colors hover:bg-gold-300"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            {desktopSearchFocused && (
              <div className="absolute inset-x-0 top-full z-70 mt-1.5 max-h-[70vh] overflow-y-auto rounded-lg border border-gold-400/35 bg-white p-3 shadow-xl">
                {desktopResults.links.length > 0 && (
                  <div className="pb-2.5">
                    <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-indigo-500">
                      {trimmedHeaderQuery ? 'Matching Categories & Pages' : 'Quick Links'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 px-2">
                      {desktopResults.links.map((link) => (
                        <Link
                          key={link.to}
                          to={link.to}
                          onClick={() => setDesktopSearchFocused(false)}
                          className="inline-flex items-center gap-1 rounded-full border border-indigo-700/15 bg-slate-50 px-3 py-1 text-xs font-semibold text-indigo-900 transition-colors hover:border-gold-400 hover:bg-cream-200/60"
                        >
                          {link.label}
                          <ArrowUpRight className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

                {trimmedHeaderQuery && desktopResults.products.length > 0 && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-indigo-500">
                      Products
                    </p>
                    <ul className="mt-1 divide-y divide-slate-100">
                      {desktopResults.products.map((p) => (
                        <li key={p.id}>
                          <Link
                            to={`/products/${p.slug}`}
                            onClick={() => setDesktopSearchFocused(false)}
                            className="flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-slate-50"
                          >
                            <img
                              src={productImageUrl(p.image_url)}
                              alt=""
                              className="h-11 w-9 shrink-0 rounded object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-indigo-900">{p.name}</p>
                              <p className="truncate text-xs text-indigo-500">
                                {p.categories?.label ? `${p.categories.label} · ` : ''}{p.colour}
                              </p>
                            </div>
                            <span className="shrink-0 text-xs font-bold tabular-nums text-indigo-900">
                              ₹{effectivePrice(p).toLocaleString('en-IN')}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        setDesktopSearchFocused(false);
                        navigate(`/search?q=${encodeURIComponent(trimmedHeaderQuery)}`);
                      }}
                      className="mt-2 w-full rounded-md bg-slate-50 px-3 py-2 text-center text-xs font-semibold text-indigo-800 hover:bg-cream-200/70"
                    >
                      View all results for “{trimmedHeaderQuery}” →
                    </button>
                  </div>
                )}

                {(!trimmedHeaderQuery || desktopResults.products.length === 0) && desktopResults.suggestions.length > 0 && (
                  <div className="border-t border-slate-100 pt-2.5">
                    <p className="px-2 text-[0.65rem] font-bold uppercase tracking-wider text-indigo-500">
                      {trimmedHeaderQuery ? `No exact match for “${trimmedHeaderQuery}” — Suggested Picks` : 'Suggested Pieces'}
                    </p>
                    <ul className="mt-1 grid grid-cols-2 gap-1.5 px-1">
                      {desktopResults.suggestions.map((p) => (
                        <li key={p.id}>
                          <Link
                            to={`/products/${p.slug}`}
                            onClick={() => setDesktopSearchFocused(false)}
                            className="flex items-center gap-2.5 rounded-md p-2 transition-colors hover:bg-slate-50"
                          >
                            <img src={productImageUrl(p.image_url)} alt="" className="h-10 w-8 shrink-0 rounded object-cover" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-indigo-900">{p.name}</p>
                              <p className="text-[0.68rem] text-indigo-500">₹{effectivePrice(p).toLocaleString('en-IN')}</p>
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Utility Actions */}
          <div className="flex flex-1 items-center justify-end gap-0.5 lg:flex-initial lg:gap-4">
            <Link
              to="/account"
              aria-label="Account"
              className="hidden items-center gap-2 rounded-sm px-2 py-1.5 text-indigo-800 transition-colors hover:bg-cream-200/70 hover:text-indigo-950 lg:flex"
            >
              <User className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <span className="leading-tight">
                <span className="block text-[0.65rem] text-indigo-500">
                  {userFirstName ? `Hello, ${userFirstName}` : 'Hello, Sign in'}
                </span>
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

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search products"
              className="flex h-10 w-10 items-center justify-center rounded-full text-indigo-900 transition-colors hover:bg-cream-200/70 lg:hidden"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>

            <Link
              to="/wishlist"
              aria-label={`Wishlist, ${wishlist.length} item${wishlist.length === 1 ? '' : 's'}`}
              className="relative hidden items-center justify-center rounded-sm px-2.5 text-indigo-800 transition-colors hover:bg-cream-200/70 lg:flex lg:h-10 lg:gap-1.5"
            >
              <Heart className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold">Wishlist</span>
              {wishlist.length > 0 && (
                <span className="flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-pink-600 px-1 text-[0.6rem] font-semibold tabular-nums text-white">
                  {wishlist.length > 9 ? '9+' : wishlist.length}
                </span>
              )}
            </Link>

            <Link
              to="/cart"
              aria-label={`Cart, ${count} item${count === 1 ? '' : 's'}`}
              className="relative flex h-10 w-10 items-center justify-center rounded-full text-indigo-900 transition-colors hover:bg-cream-200/70 lg:hidden"
            >
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              {count > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-gold-400 px-1 text-[0.6rem] font-bold tabular-nums text-indigo-900">
                  {count > 9 ? '9+' : count}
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
          {openMenu === 'vrindavan' && hasVrindavan && settings?.visibility?.trending_vrindavan !== false && (
            <div
              ref={vrindavanPanelRef}
              className="absolute left-1/2 top-full z-70 hidden w-[min(680px,calc(100vw-32px))] -translate-x-1/2 pt-11 lg:block"
              onMouseEnter={() => openWithHover('vrindavan')}
              onMouseLeave={closeWithDelay}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpenMenu(null);
                  vrindavanTriggerRef.current?.focus();
                }
              }}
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
                <VrindavanPanel items={vrindavanItems} loaded={vrindavanLoaded} onNavigate={() => setOpenMenu(null)} />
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
                  {hasVrindavan && (
                    <Link to="/collections/vrindavan" className="mt-4 flex min-h-[44px] items-center text-sm font-medium text-indigo-800 transition-colors hover:text-pink-600">Vrindavan <ArrowUpRight className="ml-2 h-3.5 w-3.5" aria-hidden="true" /></Link>
                  )}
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
              {hasVrindavan && settings?.visibility?.trending_vrindavan !== false && (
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
                  ref={vrindavanTriggerRef}
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'vrindavan'}
                  onClick={() => setOpenMenu(openMenu === 'vrindavan' ? null : 'vrindavan')}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setOpenMenu('vrindavan');
                      window.requestAnimationFrame(() => {
                        vrindavanPanelRef.current?.querySelector<HTMLElement>('a')?.focus();
                      });
                    } else if (e.key === 'Escape') {
                      setOpenMenu(null);
                    }
                  }}
                  aria-label="Preview trending Vrindavan designs"
                  className="ml-0.5 rounded p-0.5 text-ivory-200/80 hover:text-gold-300 focus:outline-none focus:ring-1 focus:ring-gold-300"
                >
                  <ChevronDown className={`h-3 w-3 transition-transform ${openMenu === 'vrindavan' ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </div>
              )}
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

        {/* Mobile full-width search bar on Home + Quick Category Strip on Home/Shop */}
        {(isHome || showQuickCategoryStrip) && (
          <div className="container-site space-y-2 pb-2.5 lg:hidden">
            {isHome && (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg border border-indigo-700/20 bg-white px-3.5 text-left text-xs text-indigo-500 shadow-sm transition-colors hover:border-gold-400"
              >
                <Search className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
                <span className="truncate">Search T-Shirts, Hoodies, Vrindavan collection…</span>
              </button>
            )}
            {showQuickCategoryStrip && (
              <nav className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5" aria-label="Quick categories">
                {[
                  { label: 'All', to: '/shop' },
                  ...SHOP_LINKS.slice(1),
                  ...(hasVrindavan ? [{ label: 'Vrindavan', to: '/collections/vrindavan' }] : []),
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
        )}
      </header>

      {/* Premium Amazon/Flipkart-style Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-60 lg:hidden">
          <div
            className="absolute inset-0 bg-indigo-900/70 backdrop-blur-sm animate-fade-in"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm animate-slide-in-left flex-col bg-white shadow-2xl"
          >
            {/* Branded User Greeting Header */}
            <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-peacock px-5 py-4 text-ivory-100">
              <div className="flex items-center justify-between gap-3">
                <Link
                  to="/account"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-w-0 items-center gap-3"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold-400/50 bg-gold-400/20 font-heading text-base font-bold text-gold-300">
                    {userFirstName ? userFirstName.charAt(0).toUpperCase() : <User className="h-5 w-5" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-ivory-100">
                      {userFirstName ? `Hello, ${userFirstName}` : 'Hello, Sign in'}
                    </span>
                    <span className="block text-[0.68rem] text-gold-300/90">
                      {user ? 'Manage account & orders' : 'Tap to sign in or create account'}
                    </span>
                  </span>
                </Link>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close menu"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ivory-100/10 text-ivory-100 transition-colors hover:bg-ivory-100/20"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto px-4 py-4" aria-label="Mobile">
              {/* Quick 2x2 Action Tiles */}
              <div className="grid grid-cols-2 gap-2 pb-4">
                <Link
                  to="/account/orders"
                  className="flex items-center gap-2.5 rounded-md border border-gold-400/30 bg-cream-200/50 px-3 py-2.5 text-xs font-semibold text-indigo-900 transition-colors hover:border-gold-400"
                >
                  <Package className="h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                  <span>Your Orders</span>
                </Link>
                <Link
                  to="/track-order"
                  className="flex items-center gap-2.5 rounded-md border border-gold-400/30 bg-cream-200/50 px-3 py-2.5 text-xs font-semibold text-indigo-900 transition-colors hover:border-gold-400"
                >
                  <Truck className="h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                  <span>Track Order</span>
                </Link>
                <Link
                  to="/wishlist"
                  className="flex items-center gap-2.5 rounded-md border border-gold-400/30 bg-cream-200/50 px-3 py-2.5 text-xs font-semibold text-indigo-900 transition-colors hover:border-gold-400"
                >
                  <Heart className="h-4 w-4 shrink-0 text-pink-600" aria-hidden="true" />
                  <span>Wishlist ({wishlist.length})</span>
                </Link>
                <Link
                  to="/cart"
                  className="flex items-center gap-2.5 rounded-md border border-gold-400/30 bg-cream-200/50 px-3 py-2.5 text-xs font-semibold text-indigo-900 transition-colors hover:border-gold-400"
                >
                  <ShoppingBag className="h-4 w-4 shrink-0 text-gold-600" aria-hidden="true" />
                  <span>Cart ({count})</span>
                </Link>
              </div>

              <div className="h-px bg-gold-400/25" aria-hidden="true" />

              {/* Trending & Collections */}
              <div className="py-3">
                <p className="px-2 pb-1.5 text-[0.65rem] font-bold uppercase tracking-widest2 text-gold-700">
                  Explore SHREEJI
                </p>
                <ul className="space-y-0.5">
                  <li>
                    <Link
                      to="/"
                      className="flex min-h-[44px] items-center justify-between rounded-md px-2 text-sm font-medium text-indigo-900 hover:bg-cream-200/60"
                    >
                      <span className="flex items-center gap-2.5">
                        <Home className="h-4 w-4 text-indigo-600" aria-hidden="true" /> Home
                      </span>
                      <ChevronRight className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    </Link>
                  </li>
                  {hasVrindavan && settings?.visibility?.trending_vrindavan !== false && (
                    <li>
                      <div className="flex items-center justify-between rounded-md px-2 hover:bg-cream-200/60">
                        <Link
                          to="/collections/vrindavan"
                          className="flex min-h-[44px] flex-1 items-center gap-2.5 text-sm font-medium text-indigo-900"
                        >
                          <TrendingUp className="h-4 w-4 text-gold-600" aria-hidden="true" /> Vrindavan Collection
                        </Link>
                        <button
                          type="button"
                          onClick={() => setMobileVrindavanOpen((v) => !v)}
                          aria-expanded={mobileVrindavanOpen}
                          aria-label="Toggle Vrindavan products"
                          className="flex h-10 w-10 items-center justify-center rounded-md text-indigo-600 hover:bg-cream-300/60"
                        >
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${mobileVrindavanOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      {mobileVrindavanOpen && vrindavanItems.length > 0 && (
                        <ul className="mt-1 space-y-1 pl-4 pr-2 pb-1">
                          {vrindavanItems.slice(0, 6).map(({ productId, product }) => (
                            <li key={productId}>
                              <Link
                                to={`/products/${product.slug}`}
                                className="flex min-h-[38px] items-center gap-2.5 rounded-md px-2 py-1 text-xs text-indigo-800 hover:bg-cream-200/70"
                              >
                                <img
                                  src={productImageUrl(product.image_url)}
                                  alt=""
                                  width={32}
                                  height={32}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-8 w-8 rounded object-cover"
                                />
                                <span className="flex-1 truncate font-medium">{product.name}</span>
                                <span className="shrink-0 text-[0.7rem] text-indigo-500">₹{product.price.toLocaleString('en-IN')}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )}
                  <li>
                    <Link
                      to="/customize"
                      className="flex min-h-[44px] items-center justify-between rounded-md px-2 text-sm font-semibold text-pink-700 hover:bg-pink-50"
                    >
                      <span className="flex items-center gap-2.5">
                        <Sparkles className="h-4 w-4 text-pink-600" aria-hidden="true" /> Design Your Own
                      </span>
                      <ChevronRight className="h-4 w-4 text-pink-400" aria-hidden="true" />
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="h-px bg-gold-400/25" aria-hidden="true" />

              {/* Shop by Category */}
              <div className="py-3">
                <button
                  type="button"
                  onClick={() => setMobileShopOpen((v) => !v)}
                  aria-expanded={mobileShopOpen}
                  className="flex w-full items-center justify-between px-2 py-1.5 text-[0.65rem] font-bold uppercase tracking-widest2 text-gold-700"
                >
                  <span>Shop by Category</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${mobileShopOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <ul className="mt-1 space-y-0.5">
                  {(menuCategories.length > 0
                    ? [{ label: 'Shop All Pieces', to: '/shop' }, ...menuCategories.map((c) => ({ label: c.label, to: `/shop/category/${c.slug}` }))]
                    : SHOP_LINKS
                  ).map((l) => (
                    <li key={l.to}>
                      <Link
                        to={l.to}
                        className="flex min-h-[42px] items-center justify-between rounded-md px-2 text-sm font-medium text-indigo-800 hover:bg-cream-200/60"
                      >
                        <span>{l.label}</span>
                        <ChevronRight className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>

                {mobileShopOpen && (
                  <div className="mt-3 px-2">
                    <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-indigo-500">
                      Shop by Fit
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {FIT_LINKS.map((l) => (
                        <Link
                          key={l.to}
                          to={l.to}
                          className="rounded-full border border-indigo-700/20 bg-cream-200/60 px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:border-gold-400"
                        >
                          {l.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="h-px bg-gold-400/25" aria-hidden="true" />

              {/* Help & Policies */}
              <div className="py-3">
                <p className="px-2 pb-1.5 text-[0.65rem] font-bold uppercase tracking-widest2 text-gold-700">
                  Help &amp; Information
                </p>
                <ul className="space-y-0.5">
                  <li>
                    <Link
                      to="/about"
                      className="flex min-h-[40px] items-center justify-between rounded-md px-2 text-sm text-indigo-700 hover:bg-cream-200/60"
                    >
                      <span>About SHREEJI</span>
                      <ChevronRight className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                    </Link>
                  </li>
                  {INFO_LINKS.filter((l) => l.to !== '/account/orders' && l.to !== '/track-order').map((l) => (
                    <li key={l.to}>
                      <Link
                        to={l.to}
                        className="flex min-h-[40px] items-center justify-between rounded-md px-2 text-sm text-indigo-700 hover:bg-cream-200/60"
                      >
                        <span>{l.label}</span>
                        <ChevronRight className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </nav>

            {/* Drawer Footer */}
            <div className="flex items-center justify-between border-t border-gold-400/30 bg-cream-200/40 px-4 py-3">
              <SocialIcons links={settings?.social} />
              <span className="text-[0.65rem] font-medium text-indigo-500">Radhe Radhe</span>
            </div>
          </div>
        </div>
      )}

      {searchOpen && <SearchOverlay onClose={() => setSearchOpen(false)} />}
    </>
  );
}

function VrindavanPanel({
  items,
  loaded,
  onNavigate,
}: {
  items: VrindavanMenuItem[];
  loaded: boolean;
  onNavigate: () => void;
}) {
  const topItems = items.slice(0, 6);

  if (!loaded) {
    return (
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded bg-cream-200/70" />
        ))}
      </div>
    );
  }

  if (topItems.length === 0) {
    return (
      <p className="mt-4 text-sm italic text-indigo-500">
        The trending Vrindavan picks are being curated — check back shortly.
      </p>
    );
  }

  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {topItems.map(({ productId, product, isFeatured }) => (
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
