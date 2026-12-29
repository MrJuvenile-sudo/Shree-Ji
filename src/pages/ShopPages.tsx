import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { buildBreadcrumbSchema, buildCatalogSchema, useSeo } from '@/lib/seo';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  fetchCategories,
  fetchCollectionBySlug,
  fetchProducts,
  type Category,
  type Product,
  type StoreCollection,
} from '@/lib/products';
import { searchQuickLinks, suggestProductsWhenEmpty } from '@/lib/search';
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
    <div className="bg-indigo-900">
      <div className="container-site py-3.5 sm:py-6">
        <nav aria-label="Breadcrumb" className="mb-1 sm:mb-1.5">
          <ol className="flex flex-wrap items-center gap-1 text-[0.68rem] text-ivory-200/75 sm:text-xs">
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
        <h1 className="font-heading text-xl font-bold text-ivory-100 sm:text-3xl xl:text-4xl">{title}</h1>
        <p className="mt-1 hidden max-w-2xl text-sm leading-relaxed text-ivory-200/80 sm:block line-clamp-2">{intro}</p>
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
  const [categories, setCategories] = useState<Category[]>([]);
  const [hasVrindavan, setHasVrindavan] = useState(false);
  const [suggested, setSuggested] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quickView, setQuickView] = useState<Product | null>(null);
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchCategories(), fetchProducts({ vrindavan: true, limit: 1 })])
      .then(([cats, vr]) => {
        if (!cancelled) {
          setCategories(cats);
          setHasVrindavan(vr.length > 0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const catalogTitle = searchQuery ? `Search “${searchQuery}” — SHREEJI` : `${title} — SHREEJI`;
  const catalogJsonLd = useMemo(() => {
    const origin = window.location.origin;
    const breadcrumb = buildBreadcrumbSchema(
      origin,
      crumbs.map((c) => ({ name: c.label, path: c.to }))
    );
    if (!products || products.length === 0) return [breadcrumb];
    return [
      breadcrumb,
      buildCatalogSchema({
        origin,
        canonicalPath: location.pathname,
        title: catalogTitle,
        description: intro,
        products,
      }),
    ];
  }, [products, location.pathname, catalogTitle, intro, crumbs]);

  useSeo({
    title: catalogTitle,
    description: intro,
    keywords: `SHREEJI, ${title}, devotional clothing, cotton t-shirts India, Vrindavan fashion`,
    canonicalPath: location.pathname,
    noindex: Boolean(searchQuery),
    jsonLd: catalogJsonLd,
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
      if (searchQuery && data.length === 0) {
        const all = await fetchProducts({ limit: 40 });
        setSuggested(suggestProductsWhenEmpty(all, searchQuery, 4));
      } else {
        setSuggested([]);
      }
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
    <div className="min-h-screen bg-slate-50/70 animate-fade-in">
      <ShopHeader
        title={title}
        intro={intro}
        crumbs={[{ label: 'Home', to: '/' }, ...crumbs.slice(0, -1), crumbs[crumbs.length - 1]]}
      />

      {/* Category chips + Filter & Sort toolbar */}
      {showFilters && (
        <div className="border-b border-slate-200 bg-white">
          <div className="container-site space-y-2 py-2 sm:py-2.5">
            {categories.length > 0 && !searchQuery && (
              <nav className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5" aria-label="Shop categories">
                <Link
                  to="/shop"
                  className={`min-h-[32px] shrink-0 inline-flex items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                    !categoryId && !vrindavan && !collectionId && !audience
                      ? 'border-[#64152F] bg-[#64152F] text-ivory-100 shadow-sm'
                      : 'border-gold-400/35 bg-ivory-100 text-indigo-800 hover:border-gold-500'
                  }`}
                >
                  All Pieces
                </Link>
                {categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/shop/category/${cat.slug}`}
                    className={`min-h-[32px] shrink-0 inline-flex items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                      categoryId === cat.id
                        ? 'border-[#64152F] bg-[#64152F] text-ivory-100 shadow-sm'
                        : 'border-gold-400/35 bg-ivory-100 text-indigo-800 hover:border-gold-500'
                    }`}
                  >
                    {cat.label}
                  </Link>
                ))}
                {hasVrindavan && (
                  <Link
                    to="/collections/vrindavan"
                    className={`min-h-[32px] shrink-0 inline-flex items-center rounded-full border px-3 text-xs font-semibold transition-colors ${
                      vrindavan
                        ? 'border-[#64152F] bg-[#64152F] text-ivory-100 shadow-sm'
                        : 'border-gold-400/40 bg-gold-400/15 text-indigo-900 hover:border-gold-500'
                    }`}
                  >
                    Vrindavan
                  </Link>
                )}
              </nav>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto" role="group" aria-label="Filter products">
                {!audience && AUDIENCE_FILTERS.map((f) => {
                  const active = (f.id || undefined) === fit;
                  return (
                    <button
                      key={f.id || 'all'}
                      onClick={() => setParam('fit', f.id)}
                      aria-pressed={active}
                      className={`min-h-[32px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-[34px] sm:px-3.5 ${
                        active
                          ? 'border-indigo-800 bg-indigo-800 text-ivory-100 shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:bg-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
                <button
                  onClick={() => setParam('instock', inStock ? '' : '1')}
                  aria-pressed={inStock}
                  className={`min-h-[32px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-[34px] sm:px-3.5 ${
                    inStock
                      ? 'border-gold-500 bg-gold-400 text-indigo-900 shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:bg-white'
                  }`}
                >
                  In stock
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                {!loading && products && (
                  <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                    {products.length} piece{products.length === 1 ? '' : 's'}
                  </span>
                )}
                <label htmlFor="sort" className="sr-only">Sort products</label>
                <select
                  id="sort"
                  value={sort}
                  onChange={(e) => setParam('sort', e.target.value)}
                  className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-700 focus:bg-white focus:outline-none sm:min-h-[34px]"
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="container-site py-4 sm:py-8">
        {searchQuery && (
          <div className="mb-4 space-y-2.5">
            <p className="text-sm text-indigo-500">
              Showing results for <span className="font-medium text-indigo-800">“{searchQuery}”</span>
            </p>
            {searchQuickLinks(searchQuery, 4).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {searchQuickLinks(searchQuery, 4).map((qlink) => (
                  <Link
                    key={qlink.to}
                    to={qlink.to}
                    className="inline-flex items-center gap-1 rounded-full border border-indigo-700/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-indigo-800 hover:border-gold-400"
                  >
                    {qlink.label} <ArrowUpRight className="h-3 w-3 text-indigo-400" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {loading && <ProductGridSkeleton />}
        {!loading && error && <ErrorState message={error} retry={load} />}
        {!loading && !error && products && products.length === 0 && (
          <div className="space-y-8">
            <EmptyState
              title={searchQuery ? `No exact product matches for “${searchQuery}”` : 'Nothing here yet'}
              body={
                searchQuery
                  ? 'Try a different keyword or explore suggested collections and pieces below.'
                  : 'No products match this view right now. Browse our live collection below.'
              }
            />
            {searchQuery && suggested.length > 0 && (
              <div>
                <h2 className="mb-4 font-heading text-xl font-bold text-indigo-900">
                  Suggested on SHREEJI
                </h2>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-5 lg:grid-cols-4">
                  {suggested.map((p) => (
                    <DbProductCard key={p.id} product={p} onQuickView={setQuickView} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {!loading && !error && products && products.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5 sm:gap-5 lg:grid-cols-4">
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
      <div className="border-b border-gold-400/20 bg-ivory-100 py-2.5 text-center sm:py-4">
        <p className="font-devanagari text-sm text-gold-600 sm:text-base">॥ राधे राधे ॥</p>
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
