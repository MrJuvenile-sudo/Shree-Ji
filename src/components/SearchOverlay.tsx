import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Search, Sparkles, TrendingUp, X } from 'lucide-react';
import { effectivePrice, fetchProducts, productImageUrl, type Product } from '@/lib/products';
import { scoreProductMatch, searchQuickLinks, suggestProductsWhenEmpty } from '@/lib/search';

const SEARCH_CATEGORIES = [
  { label: 'All Products', to: '/shop' },
  { label: 'T-Shirts', to: '/shop/category/tshirts' },
  { label: 'Oversized T-Shirts', to: '/shop/category/oversized' },
  { label: 'Hoodies', to: '/shop/category/hoodies' },
  { label: 'Bags', to: '/shop/category/bags' },
  { label: 'Vrindavan', to: '/collections/vrindavan' },
];

const POPULAR_TERMS = ['Radha', 'Krishna', 'Hoodie', 'Oversized', 'White', 'Vrindavan', 'Tote', 'Size Guide'];

export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<Product[] | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    fetchProducts({ limit: 120 })
      .then((data) => {
        if (!cancelled) setCatalog(data);
      })
      .catch(() => {
        if (!cancelled) setCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const trimmed = query.trim();

  const { matchedProducts, suggestedProducts, matchedLinks } = useMemo(() => {
    const links = trimmed.length >= 1 ? searchQuickLinks(trimmed, 5) : [];
    if (!catalog || trimmed.length === 0) {
      return { matchedProducts: [] as Product[], suggestedProducts: [] as Product[], matchedLinks: links };
    }
    const ranked = catalog
      .map((p) => ({ p, score: scoreProductMatch(p, trimmed) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.p);

    const suggestions = ranked.length === 0 ? suggestProductsWhenEmpty(catalog, trimmed, 4) : [];
    return { matchedProducts: ranked.slice(0, 8), suggestedProducts: suggestions, matchedLinks: links };
  }, [catalog, trimmed]);

  const loadingCatalog = trimmed.length >= 1 && catalog === null;

  return (
    <div className="fixed inset-0 z-60">
      <div className="absolute inset-0 bg-indigo-900/60 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search products and pages"
        className="relative max-h-[90vh] overflow-y-auto bg-ivory-100 shadow-2xl"
      >
        <div className="container-site py-5">
          <div className="flex items-center gap-3 border-b border-gold-400/60 pb-3">
            <Search className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && trimmed) {
                  navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                  onClose();
                }
              }}
              placeholder="Type any letter or word — T-shirts, Radha, Hoodies, Track Order…"
              aria-label="Search products and pages"
              className="w-full bg-transparent text-base text-indigo-900 placeholder:text-indigo-400/80 focus:outline-none sm:text-lg"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs font-semibold text-indigo-500 hover:text-indigo-800"
              >
                Clear
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close search"
              className="flex h-10 w-10 items-center justify-center text-indigo-600 hover:text-indigo-800"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {loadingCatalog && (
            <p className="mt-5 text-sm text-indigo-400" role="status">Searching…</p>
          )}

          {/* Matching categories & pages */}
          {trimmed.length >= 1 && matchedLinks.length > 0 && (
            <div className="mt-4">
              <p className="text-[0.65rem] font-bold uppercase tracking-wider text-indigo-500">
                Quick Links &amp; Categories
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {matchedLinks.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full border border-indigo-700/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-indigo-800 transition-colors hover:border-gold-400 hover:bg-cream-200/50"
                  >
                    <span>{link.label}</span>
                    <ArrowUpRight className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Matching products */}
          {!loadingCatalog && trimmed.length >= 1 && matchedProducts.length > 0 && (
            <div className="mt-4">
              <p className="text-[0.65rem] font-bold uppercase tracking-wider text-indigo-500">
                Matching Products
              </p>
              <ul className="mt-2 divide-y divide-gold-400/15">
                {matchedProducts.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`/products/${p.slug}`}
                      onClick={onClose}
                      className="flex items-center gap-3.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-white"
                    >
                      <img
                        src={productImageUrl(p.image_url)}
                        alt=""
                        className="h-14 w-11 shrink-0 rounded-md object-cover"
                        loading="lazy"
                        decoding="async"
                        width={44}
                        height={56}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate font-heading text-base font-semibold text-indigo-900">
                          {p.name}
                        </span>
                        <span className="block truncate text-xs text-indigo-500">
                          {p.categories?.label ? `${p.categories.label} · ` : ''}{p.colour}
                        </span>
                      </div>
                      <span className="shrink-0 text-sm font-bold tabular-nums text-indigo-900">
                        ₹{effectivePrice(p).toLocaleString('en-IN')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => {
                  navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                  onClose();
                }}
                className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-gold-700 underline-offset-4 hover:underline"
              >
                See all results for “{trimmed}” <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Fuzzy / Helpful Suggestions when direct match is empty */}
          {!loadingCatalog && trimmed.length >= 1 && matchedProducts.length === 0 && (
            <div className="mt-5">
              <p className="text-sm text-indigo-600">
                No exact match for <span className="font-semibold">“{trimmed}”</span>.
                {suggestedProducts.length > 0 && ' Here are similar pieces available on SHREEJI:'}
              </p>
              {suggestedProducts.length > 0 && (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {suggestedProducts.map((p) => (
                    <li key={p.id}>
                      <Link
                        to={`/products/${p.slug}`}
                        onClick={onClose}
                        className="flex items-center gap-3 rounded-lg border border-gold-400/25 bg-white p-2.5 transition-colors hover:border-gold-400"
                      >
                        <img
                          src={productImageUrl(p.image_url)}
                          alt=""
                          className="h-12 w-10 shrink-0 rounded object-cover"
                          loading="lazy"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-indigo-900">{p.name}</span>
                          <span className="block text-xs text-indigo-500">₹{effectivePrice(p).toLocaleString('en-IN')}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Empty state: Popular searches + Browse categories */}
          {!trimmed && (
            <div className="mt-5">
              <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-indigo-500">
                <TrendingUp className="h-3.5 w-3.5 text-gold-600" aria-hidden="true" /> Popular Searches
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {POPULAR_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="inline-flex items-center gap-1 rounded-full border border-gold-400/35 bg-white px-3.5 py-1.5 text-xs font-medium text-indigo-800 transition-colors hover:border-gold-400 hover:bg-cream-200/60"
                  >
                    <Sparkles className="h-3 w-3 text-gold-600" aria-hidden="true" />
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-gold-400/30 pt-4">
            <p className="eyebrow text-indigo-500">Browse Collections</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SEARCH_CATEGORIES.map((c) => (
                <Link
                  key={c.to}
                  to={c.to}
                  onClick={onClose}
                  className="rounded-full border border-indigo-700/20 bg-white px-4 py-2 text-xs font-semibold text-indigo-800 transition-colors hover:border-gold-400 hover:bg-gold-50"
                >
                  {c.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
