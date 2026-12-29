import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, AlertTriangle, Heart } from 'lucide-react';
import { effectivePrice, fetchVerifiedPriorPrices, imageSrcSet, isOnSale, productImageUrl, stockState, type Product } from '@/lib/products';
import { useStore } from '@/lib/store-context';

interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: 'center' | 'left';
  tone?: 'dark' | 'light';
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  tone = 'dark',
}: SectionHeadingProps) {
  const titleColor = tone === 'dark' ? 'text-indigo-800' : 'text-ivory-100';
  const descColor = tone === 'dark' ? 'text-indigo-500' : 'text-ivory-200/75';
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      {eyebrow && (
        <p className={`eyebrow ${tone === 'dark' ? 'text-gold-600' : 'text-gold-300'}`}>{eyebrow}</p>
      )}
      <h2 className={`mt-3 font-heading text-3xl font-medium leading-tight sm:text-4xl ${titleColor}`}>
        {title}
      </h2>
      <span
        className={`mt-4 block h-px w-16 bg-gold-400 ${align === 'center' ? 'mx-auto' : ''}`}
        aria-hidden="true"
      />
      {description && <p className={`mt-4 text-sm leading-relaxed sm:text-base ${descColor}`}>{description}</p>}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i}>
          <div className="aspect-[4/5] animate-pulse bg-ivory-300" />
          <div className="mt-3 h-5 w-3/4 animate-pulse bg-ivory-300" />
          <div className="mt-2 h-4 w-1/2 animate-pulse bg-ivory-300" />
        </div>
      ))}
    </div>
  );
}

export function CarouselSkeleton() {
  return (
    <div className="no-scrollbar flex gap-4 overflow-hidden sm:gap-6" aria-busy="true" aria-label="Loading products">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="w-[72%] shrink-0 sm:w-[46%] lg:w-[31%] xl:w-[23.5%]">
          <div className="aspect-[4/5] animate-pulse bg-ivory-300" />
          <div className="mt-3 h-5 w-3/4 animate-pulse bg-ivory-300" />
          <div className="mt-2 h-4 w-1/2 animate-pulse bg-ivory-300" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="mx-auto max-w-md border border-rust-200 bg-rust-50 p-8 text-center" role="alert">
      <AlertTriangle className="mx-auto h-6 w-6 text-rust-400" aria-hidden="true" />
      <h2 className="mt-3 font-heading text-xl text-indigo-800">Something went wrong</h2>
      <p className="mt-2 text-sm text-indigo-500">{message}</p>
      {retry && (
        <button onClick={retry} className="btn-outline mt-5">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title = 'Nothing here yet',
  body = 'No products match this view right now. Browse all available pieces in our shop.',
}: {
  title?: string;
  body?: string;
}) {
  return (
    <div className="mx-auto max-w-md border border-gold-400/40 bg-ivory-100 p-10 text-center">
      <span className="mx-auto block h-px w-16 bg-gold-400" aria-hidden="true" />
      <h2 className="mt-5 font-heading text-2xl text-indigo-800">{title}</h2>
      <p className="mt-3 text-sm leading-relaxed text-indigo-500">{body}</p>
      <Link to="/shop" className="btn-outline mt-6">
        Browse all products
      </Link>
    </div>
  );
}

interface DbProductCardProps {
  product: Product;
  onQuickView?: (product: Product) => void;
  verifiedPriorPrice?: number | null;
}

let cachedPriorPrices: Record<string, number> | null = null;
let inflightPriorPrices: Promise<Record<string, number>> | null = null;

function useVerifiedPriorPrice(productId: string, override?: number | null): number | null {
  const [map, setMap] = useState<Record<string, number> | null>(() => cachedPriorPrices);
  useEffect(() => {
    if (override !== undefined) return;
    if (cachedPriorPrices) {
      setMap(cachedPriorPrices);
      return;
    }
    let cancelled = false;
    if (!inflightPriorPrices) {
      inflightPriorPrices = fetchVerifiedPriorPrices().finally(() => {
        inflightPriorPrices = null;
      });
    }
    inflightPriorPrices.then((res) => {
      cachedPriorPrices = res;
      if (!cancelled) setMap(res);
    });
    return () => {
      cancelled = true;
    };
  }, [override]);
  if (override !== undefined) return override;
  return map?.[productId] ?? null;
}

export function DbProductCard({ product, onQuickView, verifiedPriorPrice }: DbProductCardProps) {
  const state = stockState(product);
  const { toggleWishlist, isWishlisted } = useStore();
  const wishlisted = isWishlisted(product.id);
  const currentPrice = effectivePrice(product);
  const prior30d = useVerifiedPriorPrice(product.id, verifiedPriorPrice);
  const verifiedComparePrice =
    prior30d && prior30d > currentPrice
      ? prior30d
      : isOnSale(product) && prior30d && prior30d > currentPrice
        ? prior30d
        : null;
  const onSale = Boolean(verifiedComparePrice && verifiedComparePrice > currentPrice);
  // Hover image is only fetched the first time the card is hovered —
  // avoids downloading a second photo for every card on page load.
  const [hoverArmed, setHoverArmed] = useState(false);
  useEffect(() => {
    if (!hoverArmed) return;
    const img = new Image();
    img.src = productImageUrl(product.hover_image_url as string);
  }, [hoverArmed, product.hover_image_url]);
  return (
    <article
      className="group relative flex w-full flex-col overflow-hidden border border-gold-400/25 bg-ivory-100 shadow-sm transition-shadow duration-300 hover:shadow-md"
      onMouseEnter={() => setHoverArmed(true)}
      onTouchStart={() => setHoverArmed(true)}
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-ivory-300">
        <img
          src={productImageUrl(product.image_url)}
          srcSet={imageSrcSet(productImageUrl(product.image_url), [320, 480, 720])}
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
          alt={`${product.name} — ${product.colour}${product.is_demo ? ', placeholder image' : ''}`}
          width={400}
          height={500}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-500 group-hover:opacity-0"
        />
        {product.hover_image_url && hoverArmed && (
          <img
            src={productImageUrl(product.hover_image_url)}
            srcSet={imageSrcSet(productImageUrl(product.hover_image_url), [320, 480, 720])}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            alt=""
            aria-hidden="true"
            width={400}
            height={500}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover opacity-0 transition-all duration-700 group-hover:scale-[1.03] group-hover:opacity-100"
          />
        )}
        {state !== 'in_stock' && (
          <span className="absolute left-3 top-3 bg-indigo-800/90 px-2.5 py-1 text-[0.65rem] font-medium uppercase tracking-widest2 text-ivory-100">
            {state === 'out_of_stock' ? 'Out of stock' : 'Low stock'}
          </span>
        )}
        {state === 'in_stock' && onSale && (
          <span className="absolute left-3 top-3 bg-rust-600 px-2.5 py-1 text-[0.65rem] font-medium uppercase tracking-widest2 text-ivory-100">
            Sale
          </span>
        )}
        {state === 'in_stock' && !onSale && product.vrindavan_collection && (
          <span className="absolute left-3 top-3 bg-gold-400 px-2.5 py-1 text-[0.65rem] font-medium uppercase tracking-widest2 text-indigo-900">
            Vrindavan
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 flex translate-y-2 items-stretch justify-center gap-px opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          {onQuickView && (
            <button
              onClick={() => onQuickView(product)}
              aria-label={`Quick view ${product.name}`}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 bg-indigo-800/95 py-2.5 text-xs font-medium text-ivory-100 transition-colors hover:bg-indigo-900"
            >
              Quick view
            </button>
          )}
          <Link
            to={`/products/${product.slug}`}
            aria-label={`View ${product.name}`}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 bg-gold-400 py-2.5 text-xs font-medium text-indigo-900 transition-colors hover:bg-gold-300"
          >
            View
          </Link>
        </div>
      </div>

      <div className="flex flex-1 items-start justify-between gap-1.5 p-2.5 sm:gap-2 sm:p-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-sm font-semibold leading-snug text-indigo-900 sm:text-base">
            <Link to={`/products/${product.slug}`} className="line-clamp-2 transition-colors hover:text-gold-600">
              {product.name}
            </Link>
          </h3>
          {product.theme_line && (
            <p className="mt-0.5 truncate text-[0.7rem] text-indigo-500 sm:text-xs">{product.theme_line}</p>
          )}
          <p className="mt-1.5 flex flex-wrap items-baseline gap-1.5 text-sm tabular-nums">
            {onSale && verifiedComparePrice ? (
              <>
                <span className="font-bold text-rust-600">₹{currentPrice.toLocaleString('en-IN')}</span>
                <span className="text-xs text-indigo-400 line-through">₹{verifiedComparePrice.toLocaleString('en-IN')}</span>
                <span className="text-[0.68rem] font-semibold text-green-700">
                  {Math.round(((verifiedComparePrice - currentPrice) / verifiedComparePrice) * 100)}% OFF
                </span>
              </>
            ) : (
              <span className="font-bold text-indigo-900">₹{currentPrice.toLocaleString('en-IN')}</span>
            )}
          </p>
        </div>
        <button
          onClick={() => toggleWishlist(product)}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={wishlisted}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
            wishlisted ? 'text-pink-600' : 'text-indigo-500 hover:text-rust-400'
          }`}
        >
          <Heart
            className="h-[18px] w-[18px]"
            fill={wishlisted ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>
    </article>
  );
}

export function Loader() {
  return (
    <div className="flex justify-center py-16" role="status" aria-label="Loading">
      <Loader2 className="h-6 w-6 animate-spin text-gold-500" aria-hidden="true" />
    </div>
  );
}
