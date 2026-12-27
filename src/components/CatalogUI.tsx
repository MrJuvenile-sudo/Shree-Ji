import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, AlertTriangle, Heart } from 'lucide-react';
import { effectivePrice, isOnSale, productImageUrl, stockState, type Product } from '@/lib/products';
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
    <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="Loading products">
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
  body = 'No products match this view right now. Everything is being prepared with care.',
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
}

export function DbProductCard({ product, onQuickView }: DbProductCardProps) {
  const state = stockState(product);
  const { toggleWishlist, isWishlisted } = useStore();
  const wishlisted = isWishlisted(product.id);
  const onSale = isOnSale(product);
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

      <div className="flex flex-1 items-start justify-between gap-2 p-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-heading text-base font-semibold leading-snug text-indigo-900">
            <Link to={`/products/${product.slug}`} className="line-clamp-2 transition-colors hover:text-gold-600">
              {product.name}
            </Link>
          </h3>
          <p className="mt-0.5 truncate text-xs text-indigo-500">{product.theme_line}</p>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-1.5 text-sm tabular-nums">
            {onSale ? (
              <>
                <span className="font-bold text-rust-600">₹{effectivePrice(product).toLocaleString('en-IN')}</span>
                <span className="text-xs text-indigo-400 line-through">₹{product.price.toLocaleString('en-IN')}</span>
                {product.price > effectivePrice(product) && (
                  <span className="text-[0.68rem] font-semibold text-green-700">
                    {Math.round(((product.price - effectivePrice(product)) / product.price) * 100)}% OFF
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="font-bold text-indigo-900">₹{product.price.toLocaleString('en-IN')}</span>
                {product.mrp > product.price && (
                  <span className="text-xs text-indigo-400 line-through">₹{product.mrp.toLocaleString('en-IN')}</span>
                )}
                <span className="text-[0.65rem] text-indigo-400">MRP</span>
              </>
            )}
          </p>
        </div>
        <button
          onClick={() => toggleWishlist(product)}
          aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
          aria-pressed={wishlisted}
          className={`flex h-10 w-10 items-center justify-center transition-colors ${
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
