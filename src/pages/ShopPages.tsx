import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useSeo } from '@/lib/seo';
import { ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  fetchCategories,
  fetchCollectionBySlug,
  fetchProducts,
  type Category,
  type Product,
  type StoreCollection,
} from '@/lib/products';
import {
  DbProductCard,
  EmptyState,
  ErrorState,
  ProductGridSkeleton,
} from '@/components/CatalogUI';
import QuickViewModal from '@/components/QuickViewModalDb';

function ShopHeader({
  title,
  intro,
  crumbs,
}: {
  title: string;
  intro: string;
  crumbs: { label: string; to?: string }[];
}) {
  return (
    <div className="bg-indigo-800">
      <div className="container-site py-12 sm:py-16">
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-ivory-200/70">
            {crumbs.map((b, i) => (
              <li key={i} className="flex items-center gap-1">
                {b.to ? (
                  <Link to={b.to} className="hover:text-gold-300">
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-ivory-100">{b.label}</span>
                )}
                {i < crumbs.length - 1 && <ChevronRight className="h-3 w-3" aria-hidden="true" />}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="font-heading text-4xl font-medium text-ivory-100 sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ivory-200/80 sm:text-base">{intro}</p>
      </div>
    </div>
  );
}

const SORTS = [
  { id: 'featured', label: 'Featured' },
  { id: 'price_asc', label: 'Price: Low to High' },
  { id: 'price_desc', label: 'Price: High to Low' },
  { id: 'name_asc', label: 'Name: A to Z' },
] as const;

const AUDIENCE_FILTERS = [
  { id: '', label: 'All fits' },
  { id: 'men', label: 'Men' },
  { id: 'women', label: 'Women' },
  { id: 'unisex', label: 'Unisex' },
] as const;

interface ListingProps {
  title: string;
  intro: string;
  categoryId?: string;
  collectionId?: string;
  audience?: 'men' | 'women' | 'unisex';
  vrindavan?: boolean;
  searchQuery?: string;
  crumbs: { label: string; to?: string }[];
  showFilters?: boolean;
}

export function ProductListing({
  title,
  intro,
  categoryId,
  collectionId,
  audience,
  vrindavan,
  searchQuery,
  crumbs,
  showFilters = true,
}: ListingProps) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickView, setQuickView] = useState<Product | null>(null);
  const [params, setParams] = useSearchParams();

  useSeo({
    title: searchQuery ? `Search “${searchQuery}” — SHREEJI` : `${title} — SHREEJI`,
    description: intro,
  });

  const sort = (params.get('sort') as 'featured' | 'price_asc' | 'price_desc' | 'name_asc') ?? 'featured';
  const fit = (params.get('fit') as 'men' | 'women' | 'unisex' | undefined) ?? audience;
  const inStock = params.get('instock') === '1';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProducts({
        categoryId,
        collectionId,
        audience: fit,
        vrindavan,
        search: searchQuery,
        inStockOnly: inStock,
        sort,
      });
      setProducts(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load products.');
      setProducts(null);
    } finally {
      setLoading(false);
    }
  }, [categoryId, collectionId, fit, vrindavan, searchQuery, inStock, sort]);

  useEffect(() => {
    load();
  }, [load]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  };

  return (
    <div className="animate-fade-in">
      <ShopHeader
        title={title}
        intro={intro}
        crumbs={[{ label: 'Home', to: '/' }, ...crumbs.slice(0, -1), crumbs[crumbs.length - 1]]}
      />
      <div className="container-site py-10 sm:py-14">
        {showFilters && (
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by fit">
              {AUDIENCE_FILTERS.map((f) => {
                const active = (f.id || undefined) === fit;
                return (
                  <button
                    key={f.id || 'all'}
                    onClick={() => setParam('fit', f.id)}
                    aria-pressed={active}
                    className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold transition-colors sm:min-h-[42px] sm:text-sm ${
                      active
                        ? 'border-indigo-800 bg-indigo-800 text-ivory-100 shadow-xs'
                        : 'border-indigo-700/20 bg-ivory-100 text-indigo-700 hover:border-gold-400'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
              <button
                onClick={() => setParam('instock', inStock ? '' : '1')}
                aria-pressed={inStock}
                className={`min-h-[38px] rounded-full border px-4 text-xs font-semibold transition-colors sm:min-h-[42px] sm:text-sm ${
                  inStock
                    ? 'border-gold-500 bg-gold-400 text-indigo-900 shadow-xs'
                    : 'border-indigo-700/20 bg-ivory-100 text-indigo-700 hover:border-gold-400'
                }`}
              >
                In stock only
              </button>
            </div>
            <div>
              <label htmlFor="sort" className="sr-only">Sort products</label>
              <select
                id="sort"
                value={sort}
                onChange={(e) => setParam('sort', e.target.value)}
                className="min-h-[44px] border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-700 focus:border-gold-400 focus:outline-none"
              >
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {searchQuery && (
          <p className="mb-6 text-sm text-indigo-500">
            Showing results for <span className="font-medium text-indigo-800">“{searchQuery}”</span>
          </p>
        )}

        {loading && <ProductGridSkeleton />}
        {!loading && error && <ErrorState message={error} retry={load} />}
        {!loading && !error && products && products.length === 0 && (
          <EmptyState
            title={searchQuery ? `No matches for “${searchQuery}”` : 'Nothing here yet'}
            body={
              searchQuery
                ? 'Try a different word, or browse the full collection — new pieces are on the way.'
                : 'No products match this view right now. Everything is being prepared with care.'
            }
          />
        )}
        {!loading && !error && products && products.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((p) => (
              <DbProductCard key={p.id} product={p} onQuickView={setQuickView} />
            ))}
          </div>
        )}
      </div>
      {quickView && <QuickViewModal product={quickView} onClose={() => setQuickView(null)} />}
    </div>
  );
}

export function ShopPage() {
  return (
    <ProductListing
      title="Shop All"
      intro="Every SHREEJI piece in one place — t-shirts, oversized fits, hoodies and bags, each designed with meaning."
      crumbs={[{ label: 'Shop All' }]}
    />
  );
}

export function ShopCategoryPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCategories()
      .then(setCategories)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load categories.'));
  }, []);

  const category = useMemo(
    () => categories?.find((c) => c.slug === categoryId),
    [categories, categoryId]
  );

  if (error) {
    return (
      <div className="container-site py-16">
        <ErrorState message={error} />
      </div>
    );
  }
  if (!categories) {
    return (
      <div className="container-site py-16">
        <ProductGridSkeleton count={4} />
      </div>
    );
  }
  if (!category) return <Navigate to="/shop" replace />;

  return (
    <ProductListing
      key={category.id}
      title={category.label}
      intro={`Browse our ${category.label.toLowerCase()} — every design carries a theme rooted in devotion.`}
      categoryId={category.id}
      crumbs={[{ label: 'Shop', to: '/shop' }, { label: category.label }]}
    />
  );
}

export function ShopAudiencePage() {
  const { audience } = useParams<{ audience: string }>();
  if (audience !== 'men' && audience !== 'women' && audience !== 'unisex') {
    return <Navigate to="/shop" replace />;
  }
  const label = audience!.charAt(0).toUpperCase() + audience!.slice(1);
  return (
    <ProductListing
      key={audience}
      title={`${label}'s Fit`}
      intro={`A filter on one shared catalogue — ${label.toLowerCase()}'s fits across all four categories.`}
      audience={audience}
      crumbs={[{ label: 'Shop', to: '/shop' }, { label: `${label}'s Fit` }]}
    />
  );
}

export function VrindavanCollectionPage() {
  const [pageContent, setPageContent] = useState<{ title: string; intro: string } | null>(null);
  const [contentError, setContentError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('homepage_content')
      .select('slot, value')
      .eq('slot', 'vrindavan_page')
      .then(({ data, error }) => {
        if (cancelled || error) {
          if (!cancelled) setContentError(Boolean(error));
          return;
        }
        const row = (data ?? []).find((r) => r.slot === 'vrindavan_page');
        const value = row && typeof row.value === 'object' ? (row.value as Record<string, unknown>) : null;
        const title = value && typeof value.title === 'string' && value.title.trim() ? value.title : null;
        const intro = value && typeof value.intro === 'string' && value.intro.trim() ? value.intro : null;
        if (title || intro) setPageContent({ title: title ?? '', intro: intro ?? '' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="animate-fade-in">
      <div className="bg-indigo-800/5 py-10">
        <div className="container-site text-center">
          <p className="font-devanagari text-lg text-gold-600">॥ राधे राधे ॥</p>
        </div>
      </div>
      <ProductListing
        title={pageContent?.title || 'The Vrindavan Collection'}
        intro={pageContent?.intro || 'Radha Rani and Shri Krishna themed designs — drawn from the town where every street remembers His name.'}
        vrindavan
        showFilters={false}
        crumbs={[{ label: 'Vrindavan Collection' }]}
      />
      {contentError && <div className="container-site pb-8"><p className="text-center text-xs italic text-indigo-500">The collection description could not be loaded.</p></div>}
    </div>
  );
}

export function SearchResultsPage() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  return (
    <ProductListing
      key={q}
      title="Search"
      intro="Search by name, design or theme."
      searchQuery={q || undefined}
      crumbs={[{ label: 'Search' }]}
    />
  );
}

export function StorefrontCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const [collection, setCollection] = useState<StoreCollection | null | 'error'>(null);

  useEffect(() => {
    let cancelled = false;
    setCollection(null);
    if (!slug) return;
    fetchCollectionBySlug(slug)
      .then((row) => { if (!cancelled) setCollection(row ?? 'error'); })
      .catch(() => { if (!cancelled) setCollection('error'); });
    return () => { cancelled = true; };
  }, [slug]);

  if (collection === 'error') {
    return (
      <div className="container-site py-16">
        <ErrorState message="This collection could not be loaded." />
      </div>
    );
  }
  if (!collection) {
    return (
      <div className="container-site py-16">
        <ProductGridSkeleton count={4} />
      </div>
    );
  }
  if (collection === null) return <Navigate to="/shop" replace />;

  return (
    <ProductListing
      key={collection.id}
      title={collection.label}
      intro={collection.description || `A curated SHREEJI grouping — pieces brought together under “${collection.label}”.`}
      collectionId={collection.id}
      crumbs={[{ label: 'Shop', to: '/shop' }, { label: collection.label }]}
    />
  );
}
