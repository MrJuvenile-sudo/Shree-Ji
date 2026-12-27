import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { fetchProducts, productImageUrl, type Product } from '@/lib/products';

const SEARCH_CATEGORIES = [
  { label: 'All Products', to: '/shop' },
  { label: 'T-Shirts', to: '/shop/category/tshirts' },
  { label: 'Oversized T-Shirts', to: '/shop/category/oversized' },
  { label: 'Hoodies', to: '/shop/category/hoodies' },
  { label: 'Bags', to: '/shop/category/bags' },
  { label: 'Vrindavan', to: '/collections/vrindavan' },
];

export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[] | null>(null);
  const [searching, setSearching] = useState(false);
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
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await fetchProducts({ search: q, limit: 6 });
        if (!cancelled) setResults(data);
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <div className="fixed inset-0 z-60">
      <div className="absolute inset-0 bg-indigo-900/60 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search products"
        className="relative bg-ivory-100 shadow-2xl"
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
                if (e.key === 'Enter' && query.trim()) {
                  navigate(`/search?q=${encodeURIComponent(query.trim())}`);
                  onClose();
                }
              }}
              placeholder="Search by name, design or theme…"
              aria-label="Search products"
              className="w-full bg-transparent text-lg text-indigo-700 placeholder:text-indigo-400/70 focus:outline-none"
            />
            <button
              onClick={onClose}
              aria-label="Close search"
              className="flex h-11 w-11 items-center justify-center text-indigo-600 hover:text-indigo-800"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {searching && (
            <p className="mt-6 text-sm text-indigo-400" role="status">Searching…</p>
          )}
          {!searching && results && results.length > 0 ? (
            <ul className="mt-4 space-y-1">
              {results.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/products/${p.slug}`}
                    onClick={onClose}
                    className="flex items-center gap-4 rounded-sm px-2 py-2 hover:bg-ivory-300/50"
                  >
                    <img
                      src={productImageUrl(p.image_url)}
                      alt=""
                      className="h-14 w-11 rounded-sm object-cover"
                      loading="lazy"
                      decoding="async"
                      width={56}
                      height={70}
                    />
                    <span>
                      <span className="block font-heading text-lg text-indigo-800">{p.name}</span>
                      <span className="block text-xs text-indigo-500">{p.theme_line}</span>
                    </span>
                  </Link>
                </li>
              ))}
              <li>
                <button
                  onClick={() => {
                    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
                    onClose();
                  }}
                  className="mt-2 px-2 text-sm font-medium text-gold-600 underline-offset-4 hover:underline"
                >
                  See all results for “{query.trim()}”
                </button>
              </li>
            </ul>
          ) : (
            !searching && query.trim().length >= 2 && results && (
              <p className="mt-6 text-sm text-indigo-500">
                No products matched “{query.trim()}”. Try a different word, or browse the collections below.
              </p>
            )
          )}

          <div className="mt-6 border-t border-gold-400/30 pt-4">
            <p className="eyebrow text-indigo-500">Browse</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {SEARCH_CATEGORIES.map((c) => (
                <Link
                  key={c.to}
                  to={c.to}
                  onClick={onClose}
                  className="border border-indigo-700/25 px-4 py-2.5 text-sm text-indigo-700 transition-colors hover:border-gold-400 hover:bg-gold-50"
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
