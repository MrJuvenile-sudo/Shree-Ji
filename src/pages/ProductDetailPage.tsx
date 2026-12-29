import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  RefreshCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react';
import { useBusinessSettings } from '@/lib/settings';
import { buildProductWhatsAppMessage, buildWhatsAppChatUrl } from '@/lib/whatsapp';
import {
  effectivePrice,
  fetchProductBySlug,
  fetchRelatedProducts,
  fetchVerifiedPriorPrices,
  imageSrcSet,
  productImageUrl,
  stockState,
  type Product,
  type ProductImage,
} from '@/lib/products';
import { ErrorState } from '@/components/CatalogUI';
import { supabase } from '@/lib/supabase';
import { buildBreadcrumbSchema, buildProductSchema, useSeo } from '@/lib/seo';
import ProductCarousel from '@/components/ProductCarousel';
import { ReviewsSection } from '@/components/ReviewsSection';
import { evaluateShippingAndPincode } from '@/lib/cart';
import { useStore } from '@/lib/store-context';

function DetailSkeleton() {
  return (
    <div className="container-site grid gap-10 py-12 lg:grid-cols-2" aria-busy="true">
      <div className="aspect-[4/5] animate-pulse bg-ivory-300" />
      <div>
        <div className="h-6 w-1/3 animate-pulse bg-ivory-300" />
        <div className="mt-4 h-10 w-3/4 animate-pulse bg-ivory-300" />
        <div className="mt-6 h-6 w-1/4 animate-pulse bg-ivory-300" />
        <div className="mt-8 h-12 w-full animate-pulse bg-ivory-300" />
      </div>
    </div>
  );
}

export default function ProductDetailPage() {
  const { slug, colour: routeColour } = useParams<{ slug: string; colour?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isWishlisted } = useStore();
  const { settings } = useBusinessSettings();
  const [product, setProduct] = useState<Product | null>(null);
  const [verifiedPriorPrice, setVerifiedPriorPrice] = useState<number | null>(null);
  const [gallery, setGallery] = useState<ProductImage[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [pincode, setPincode] = useState('');
  const [pincodeMsg, setPincodeMsg] = useState<string | null>(null);
  const [reviewSummary, setReviewSummary] = useState<{ average: number; count: number; canReview: boolean }>({
    average: 0,
    count: 0,
    canReview: false,
  });
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const touchSwipeXRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);
    setProduct(null);
    setRelated([]);
    setSize(null);
    setQty(1);
    setPincodeMsg(null);
    setPincode('');

    (async () => {
      try {
        const p = await fetchProductBySlug(slug ?? '');
        if (cancelled) return;
        if (!p) {
          setNotFound(true);
        } else {
          setProduct(p);
          setActiveImage(0);
          supabase
            .from('product_images')
            .select('id, product_id, storage_path, alt_text, sort_order')
            .eq('product_id', p.id)
            .order('sort_order')
            .then(
              ({ data }: { data: ProductImage[] | null }) => {
                if (cancelled) return;
                const currentPaths: string[] = [];
                for (const path of [p.image_url, p.hover_image_url]) {
                  if (path && !currentPaths.includes(path)) currentPaths.push(path);
                }
                const currentImages: ProductImage[] = currentPaths.map((path, index) => ({
                  id: `${p.id}-current-${index}`,
                  product_id: p.id,
                  storage_path: path,
                  alt_text: `${p.name} photo ${index + 1}`,
                  sort_order: index,
                }));
                const extraImages = (data ?? [])
                  .filter((image) => !currentPaths.includes(image.storage_path))
                  .map((image, index) => ({ ...image, sort_order: currentImages.length + index }));
                setGallery([...currentImages, ...extraImages]);
              },
              () => {
                if (cancelled) return;
                const fallbackPaths = [p.image_url, p.hover_image_url].filter(Boolean);
                setGallery(
                  fallbackPaths.map((path, index) => ({
                    id: `${p.id}-fallback-${index}`,
                    product_id: p.id,
                    storage_path: path,
                    alt_text: `${p.name} photo ${index + 1}`,
                    sort_order: index,
                  }))
                );
              }
            );
          const firstAvailable = (p.product_variants ?? []).find((v) => v.stock > 0);
          if (firstAvailable) setSize(firstAvailable.size);
          const rel = await fetchRelatedProducts(p);
          if (!cancelled) setRelated(rel);
          const priors = await fetchVerifiedPriorPrices();
          if (!cancelled) setVerifiedPriorPrice(priors[p.id] ?? null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load this product.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    window.scrollTo(0, 0);
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const variants = useMemo(() => product?.product_variants ?? [], [product]);
  const selectedVariant = variants.find((v) => v.size === size) ?? null;
  const state = product ? stockState(product) : 'in_stock';
  const currentPrice = product ? effectivePrice(product) : 0;
  const onSale = Boolean(product && verifiedPriorPrice && verifiedPriorPrice > currentPrice);

  const seoProduct = product;
  const onReviewSummaryChange = useCallback(
    (s: { average: number; count: number; canReview: boolean }) => setReviewSummary(s),
    []
  );

  const colourFromUrl = routeColour || searchParams.get('colour') || searchParams.get('color') || '';
  const availableColours = useMemo(() => {
    if (!product) return [];
    const list = product.colours && product.colours.length > 0 ? product.colours : product.colour ? [product.colour] : [];
    return Array.from(new Set(list.map((c) => c.trim()).filter(Boolean)));
  }, [product]);
  const selectedColour =
    availableColours.find((c) => c.toLowerCase() === colourFromUrl.trim().toLowerCase()) ??
    availableColours[0] ??
    product?.colour ??
    '';

  const resolvedDescription =
    seoProduct?.seo_description?.trim() ||
    seoProduct?.description?.trim() ||
    settings.default_product_description.trim() ||
    '';

  const resolvedTitle = seoProduct
    ? seoProduct.seo_title?.trim() || `${seoProduct.name} — SHREEJI`
    : notFound
      ? 'Piece Not Found — SHREEJI'
      : 'Product — SHREEJI';

  const productJsonLd = useMemo(() => {
    if (!seoProduct) return null;
    const origin = window.location.origin;
    const crumbs: { name: string; path?: string }[] = [
      { name: 'Home', path: '/' },
      { name: 'Shop', path: '/shop' },
    ];
    if (seoProduct.categories?.slug && seoProduct.categories?.label) {
      crumbs.push({
        name: seoProduct.categories.label,
        path: `/shop/category/${seoProduct.categories.slug}`,
      });
    }
    crumbs.push({ name: seoProduct.name, path: `/products/${seoProduct.slug}` });

    const allGalleryUrls = Array.from(
      new Set(
        [seoProduct.image_url, seoProduct.hover_image_url, ...gallery.map((g) => g.storage_path)]
          .map((p) => productImageUrl(p))
          .filter(Boolean)
      )
    );

    return [
      buildBreadcrumbSchema(origin, crumbs),
      buildProductSchema(seoProduct, {
        origin,
        description: resolvedDescription,
        imageUrl: productImageUrl(seoProduct.image_url),
        imageUrls: allGalleryUrls,
        ratingValue: reviewSummary.average,
        reviewCount: reviewSummary.count,
        shippingFee: settings.shipping_fee,
        freeShippingThreshold: settings.free_shipping_threshold,
      }),
    ];
  }, [
    seoProduct,
    resolvedDescription,
    gallery,
    reviewSummary.average,
    reviewSummary.count,
    settings.shipping_fee,
    settings.free_shipping_threshold,
  ]);

  useSeo({
    title: resolvedTitle,
    description:
      resolvedDescription ||
      'Devotional fashion inspired by Radha Rani, Shri Krishna and Vrindavan. Divine Craft, Timeless Grace.',
    keywords: seoProduct?.seo_keywords?.trim() || undefined,
    type: seoProduct ? 'product' : 'website',
    image: seoProduct ? productImageUrl(seoProduct.image_url) : undefined,
    imageAlt: seoProduct ? `${seoProduct.name} — SHREEJI` : undefined,
    canonicalPath: seoProduct ? `/products/${seoProduct.slug}` : undefined,
    noindex: notFound,
    jsonLd: productJsonLd,
  });

  const checkPincode = () => {
    const valid = /^[1-9][0-9]{5}$/.test(pincode);
    if (!valid) {
      setPincodeMsg('Enter a valid 6-digit Indian pincode.');
      return;
    }
    const evalPin = evaluateShippingAndPincode(
      currentPrice,
      true,
      pincode,
      {
        shippingFee: settings.shipping_fee,
        freeShippingThreshold: settings.free_shipping_threshold,
      },
      settings.pincode_rules
    );
    if (!evalPin.serviceable) {
      setPincodeMsg(evalPin.serviceabilityReason ?? 'Delivery is currently unavailable to this pincode.');
      return;
    }
    const parts: string[] = [
      evalPin.shippingTotal === 0
        ? 'Serviceable · FREE shipping on this piece'
        : `Serviceable · Estimated shipping ₹${evalPin.shippingTotal}`,
    ];
    if (evalPin.pincodeSurcharge > 0) {
      parts.push(`(includes ₹${evalPin.pincodeSurcharge} remote pincode surcharge)`);
    }
    if (!evalPin.codAllowedForPin && settings.cod_enabled) {
      parts.push('· COD unavailable for this pincode (UPI/WhatsApp open)');
    }
    setPincodeMsg(parts.join(' '));
  };

  if (loading) return <DetailSkeleton />;

  if (notFound) {
    return (
      <div className="container-site flex flex-col items-center py-24 text-center">
        <p className="font-devanagari text-lg text-gold-600">॥ राधे राधे ॥</p>
        <h1 className="mt-4 font-heading text-4xl text-indigo-800">This piece could not be found</h1>
        <p className="mt-3 max-w-md text-sm text-indigo-500">
          It may have been retired or renamed. Explore the collection for designs that are available now.
        </p>
        <Link to="/shop" className="btn-primary mt-8">Browse the Shop</Link>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container-site py-16">
        <ErrorState message={error ?? 'Product unavailable.'} />
      </div>
    );
  }

  const category = product.categories;
  const selectedVariantId = selectedVariant?.id ?? null;
  const canBuy = !!selectedVariant && selectedVariant.stock > 0;
  const wishlisted = isWishlisted(product.id);

  const displayImages =
    gallery.length > 0
      ? gallery.map((g) => ({
          id: g.id,
          url: productImageUrl(g.storage_path),
          alt: g.alt_text || `${product.name} — ${product.colour}`,
        }))
      : [
          {
            id: `${product.id}-main`,
            url: productImageUrl(product.image_url),
            alt: `${product.name} — ${product.colour}`,
          },
        ];
  const safeIndex = Math.min(activeImage, Math.max(0, displayImages.length - 1));
  const currentImg = displayImages[safeIndex];

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareText = `Check out ${product.name} on SHREEJI — ₹${currentPrice.toLocaleString('en-IN')}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `${product.name} — SHREEJI`, text: shareText, url: shareUrl });
        return;
      } catch {
        // User dismissed or native share unavailable; fall back to share popover
      }
    }
    setShareMenuOpen((v) => !v);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const scrollToReviews = () => {
    const el = document.getElementById('reviews');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleAdd = () => {
    if (selectedVariantId) addToCart(product, selectedVariantId, qty);
  };
  const handleBuyNow = () => {
    if (selectedVariantId && addToCart(product, selectedVariantId, qty, false)) navigate('/checkout');
  };

  const audienceLabel =
    product.audience === 'unisex' ? 'Unisex' : product.audience === 'men' ? "Men's" : "Women's";
  const detailRows: [string, string][] = (
    [
      ['Fabric', product.fabric?.trim()],
      ['GSM', product.gsm != null ? `${product.gsm} GSM` : ''],
      ['Fit', product.fit?.trim()],
      ['Print method', product.print_method?.trim()],
      ['Wash care', product.wash_care?.trim()],
      ['Quality details', product.quality_details?.trim()],
      ['Country of origin', product.country_of_origin?.trim()],
    ] as [string, string | undefined][]
  ).filter((row): row is [string, string] => Boolean(row[1]));

  return (
    <div className="animate-fade-in pb-36 lg:pb-0">
      {/* Breadcrumb */}
      <div className="container-site pt-6">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-xs text-indigo-500">
            <li><Link to="/" className="hover:text-gold-600">Home</Link></li>
            <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
            <li><Link to="/shop" className="hover:text-gold-600">Shop</Link></li>
            {category && (
              <>
                <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
                <li>
                  <Link to={`/shop/category/${category.slug}`} className="hover:text-gold-600">
                    {category.label}
                  </Link>
                </li>
              </>
            )}
            <li><ChevronRight className="h-3 w-3" aria-hidden="true" /></li>
            <li className="text-indigo-800">{product.name}</li>
          </ol>
        </nav>
      </div>

      <div className="container-site grid gap-8 py-6 sm:py-8 lg:grid-cols-2 lg:gap-16">
        {/* Image Gallery with Wishlist, Share & Swipe */}
        <div>
          <div
            className="group relative aspect-[4/5] overflow-hidden rounded-lg border border-gold-400/20 bg-ivory-300 select-none"
            onTouchStart={(e) => {
              touchSwipeXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchSwipeXRef.current === null || displayImages.length <= 1) return;
              const endX = e.changedTouches[0]?.clientX ?? touchSwipeXRef.current;
              const dx = endX - touchSwipeXRef.current;
              touchSwipeXRef.current = null;
              if (Math.abs(dx) > 40) {
                setActiveImage((prev) =>
                  dx < 0 ? (prev + 1) % displayImages.length : (prev - 1 + displayImages.length) % displayImages.length
                );
              }
            }}
          >
            <img
              src={currentImg.url}
              srcSet={imageSrcSet(currentImg.url, [480, 720, 960])}
              sizes="(max-width: 1024px) 100vw, 50vw"
              alt={currentImg.alt}
              width={720}
              height={900}
              {...({ fetchpriority: 'high' } as Record<string, string>)}
              loading="eager"
              className="absolute inset-0 h-full w-full object-cover"
            />

            {/* Floating Wishlist & Share actions (top-right) */}
            <div className="absolute right-3 top-3 z-10 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => toggleWishlist(product)}
                aria-label={wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
                aria-pressed={wishlisted}
                className={`flex h-10 w-10 items-center justify-center rounded-full border bg-white/95 shadow-sm backdrop-blur-sm transition-colors ${
                  wishlisted ? 'border-pink-300 text-pink-600' : 'border-gold-400/30 text-indigo-800 hover:text-pink-600'
                }`}
              >
                <Heart className="h-4 w-4" fill={wishlisted ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  aria-label={`Share ${product.name}`}
                  aria-expanded={shareMenuOpen}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-gold-400/30 bg-white/95 text-indigo-800 shadow-sm backdrop-blur-sm transition-colors hover:text-[#64152F]"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </button>
                {shareMenuOpen && (
                  <div className="absolute right-0 top-12 z-20 w-44 rounded-xl border border-gold-400/35 bg-white p-1.5 text-xs shadow-xl">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left font-medium text-indigo-900 hover:bg-cream-200/70"
                    >
                      <span>{copiedLink ? 'Link Copied!' : 'Copy Product Link'}</span>
                      {copiedLink && <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${product.name} — SHREEJI\n${window.location.href}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setShareMenuOpen(false)}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 font-medium text-emerald-800 hover:bg-emerald-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Share on WhatsApp
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Left / Right gallery arrows when multiple photos */}
            {displayImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveImage((prev) => (prev - 1 + displayImages.length) % displayImages.length)}
                  aria-label="Previous product photo"
                  className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gold-400/30 bg-white/90 text-indigo-900 shadow-sm transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImage((prev) => (prev + 1) % displayImages.length)}
                  aria-label="Next product photo"
                  className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gold-400/30 bg-white/90 text-indigo-900 shadow-sm transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}

            {/* Bottom dots for multiple images */}
            {displayImages.length > 1 && (
              <div className="absolute bottom-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-indigo-950/45 px-2.5 py-1 backdrop-blur-sm">
                {displayImages.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`Photo ${i + 1}`}
                    onClick={() => setActiveImage(i)}
                    className={`h-1.5 rounded-full transition-all ${i === safeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/55'}`}
                  />
                ))}
              </div>
            )}
          </div>
          {gallery.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {gallery.map((image, index) => (
                <button
                  key={image.id}
                  onClick={() => setActiveImage(index)}
                  aria-label={`Show photo ${index + 1} of ${product.name}`}
                  aria-pressed={index === safeIndex}
                  className={`h-16 w-14 overflow-hidden rounded border-2 transition-colors ${
                    index === safeIndex ? 'border-gold-500' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={productImageUrl(image.storage_path)} alt={image.alt_text || product.name} loading="lazy" decoding="async" width={112} height={128} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Buy panel */}
        <div>
          {product.theme_line && <p className="eyebrow text-gold-600">{product.theme_line}</p>}
          <h1 className="mt-2 font-heading text-3xl leading-tight text-indigo-800 sm:text-5xl">
            {product.name}
          </h1>

          {/* Amazon / Flipkart Rating Pill + Quick Share */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={scrollToReviews}
              className="inline-flex items-center gap-1.5 rounded-full border border-gold-400/40 bg-ivory-100 px-3 py-1 text-xs font-semibold text-indigo-900 transition-colors hover:border-[#64152F]"
            >
              {reviewSummary.count > 0 ? (
                <>
                  <span className="inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[0.7rem] font-bold text-white">
                    {reviewSummary.average.toFixed(1)} <Star className="h-2.5 w-2.5 fill-white text-white" aria-hidden="true" />
                  </span>
                  <span>
                    {reviewSummary.count} Verified Rating{reviewSummary.count === 1 ? '' : 's'}
                  </span>
                </>
              ) : (
                <>
                  <Star className="h-3.5 w-3.5 text-gold-600" aria-hidden="true" />
                  <span>Rate &amp; Review</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-700/20 bg-white px-3 py-1 text-xs font-semibold text-indigo-700 transition-colors hover:border-[#64152F] hover:text-[#64152F]"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share
            </button>
          </div>
          <p className="mt-4 text-xl">
            {onSale && verifiedPriorPrice ? (
              <>
                <span className="font-medium text-rust-600">₹{currentPrice.toLocaleString('en-IN')}</span>{' '}
                <span className="text-indigo-400 line-through">₹{verifiedPriorPrice.toLocaleString('en-IN')}</span>{' '}
                <span className="text-xs font-medium uppercase tracking-widest2 text-green-700">Sale</span>
              </>
            ) : (
              <span className="font-medium text-indigo-800">₹{currentPrice.toLocaleString('en-IN')}</span>
            )}
          </p>
          <p className="mt-1 text-sm text-indigo-500">
            {availableColours.length > 0 ? `Colour: ${selectedColour}` : product.colour ? `Colour: ${product.colour}` : 'Classic devotional edition'} · {audienceLabel} fit
          </p>
          {availableColours.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Select colour variant">
              {availableColours.map((col) => {
                const active = col.toLowerCase() === selectedColour.toLowerCase();
                return (
                  <button
                    key={col}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = new URLSearchParams(searchParams);
                      next.set('colour', col);
                      setSearchParams(next, { replace: true });
                    }}
                    className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#64152F] bg-[#64152F] text-white'
                        : 'border-indigo-700/25 bg-white text-indigo-800 hover:border-gold-400'
                    }`}
                  >
                    {col}
                  </button>
                );
              })}
            </div>
          )}
          <p className="mt-3 text-sm font-medium" aria-live="polite">
            {state === 'out_of_stock' && <span className="text-rust-400">Out of stock</span>}
            {state === 'low_stock' && <span className="text-rust-400">Low stock — order soon</span>}
            {state === 'in_stock' && <span className="text-indigo-600">In stock</span>}
          </p>

          {variants.length > 1 && (
            <fieldset className="mt-6">
              <legend className="eyebrow mb-2 text-indigo-500">Size</legend>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => v.stock > 0 && (setSize(v.size), setQty(1))}
                    disabled={v.stock === 0}
                    aria-pressed={size === v.size}
                    className={`min-h-[44px] min-w-[56px] border px-3 text-sm transition-colors ${
                      size === v.size
                        ? 'border-indigo-700 bg-indigo-700 text-ivory-100'
                        : v.stock === 0
                          ? 'cursor-not-allowed border-indigo-700/15 text-indigo-300 line-through'
                          : 'border-indigo-700/30 text-indigo-700 hover:border-gold-400'
                    }`}
                  >
                    {v.size}
                  </button>
                ))}
              </div>
              {!canBuy && variants.length > 1 && (
                <p className="mt-2 text-xs text-rust-400">Please select an available size.</p>
              )}
            </fieldset>
          )}

          <div className="mt-6 flex items-center gap-4">
            <div className="flex items-center border border-indigo-700/30">
              <button
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="flex h-11 w-11 items-center justify-center text-indigo-700 hover:text-gold-600"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="w-8 text-center text-sm text-indigo-800" aria-live="polite">{qty}</span>
              <button
                onClick={() =>
                  setQty((q) => Math.min(selectedVariant ? Math.max(1, selectedVariant.stock) : 9, q + 1))
                }
                aria-label="Increase quantity"
                className="flex h-11 w-11 items-center justify-center text-indigo-700 hover:text-gold-600"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {selectedVariant && selectedVariant.stock > 0 && selectedVariant.stock <= 5 && (
              <p className="text-xs text-rust-400">Only {selectedVariant.stock} left in this size</p>
            )}
          </div>

          {/* Buy buttons */}
          <div className="mt-6 flex flex-col gap-3">
            {state === 'out_of_stock' ? (
              <p className="w-full bg-ivory-300 px-4 py-3 text-center text-sm text-indigo-600">
                Out of stock — back-in-stock alerts will be available soon.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button onClick={handleAdd} disabled={!canBuy} className="btn-primary flex-1 disabled:opacity-50">
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Add to Cart
                  </button>
                  <button onClick={handleBuyNow} disabled={!canBuy} className="btn-gold flex-1 disabled:opacity-50">
                    Buy Now
                  </button>
                </div>
                {settings.whatsapp_enabled && settings.whatsapp_number && canBuy && (
                  <a
                    href={buildWhatsAppChatUrl(
                      settings.whatsapp_number,
                      buildProductWhatsAppMessage(product, selectedVariant.size, qty, settings)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-outline flex w-full items-center justify-center gap-2 border-green-700/40 text-green-800 hover:border-green-700 hover:bg-green-700 hover:text-white"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" /> Order Directly on WhatsApp
                  </a>
                )}
              </>
            )}
          </div>

          {/* Pincode check + delivery info */}
          <div className="mt-6 space-y-3 border-t border-gold-400/30 pt-5 text-sm">
            <div className="flex items-center gap-2 rounded-sm border border-gold-400/25 bg-cream-200/50 px-3 py-2 text-xs font-medium text-indigo-800">
              <ShieldCheck className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
              <span>
                Secure Checkout
                {[
                  settings.upi_enabled && settings.upi_vpa ? 'UPI' : '',
                  settings.whatsapp_enabled && settings.whatsapp_number ? 'WhatsApp' : '',
                  settings.cod_enabled ? 'Cash on Delivery' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
                  ? ` · ${[
                      settings.upi_enabled && settings.upi_vpa ? 'UPI' : '',
                      settings.whatsapp_enabled && settings.whatsapp_number ? 'WhatsApp' : '',
                      settings.cod_enabled ? 'Cash on Delivery' : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}`
                  : ''}
              </span>
            </div>
            <div className="flex items-center gap-2 text-indigo-600">
              <Truck className="h-4 w-4 text-gold-600" aria-hidden="true" />
              <span>
                {settings.free_shipping_threshold <= 0
                  ? 'Free shipping on all orders.'
                  : `Pan-India delivery · Free shipping on orders ₹${settings.free_shipping_threshold.toLocaleString('en-IN')}+.`}
              </span>
            </div>
            <div className="flex items-center gap-2 text-indigo-600">
              <RefreshCcw className="h-4 w-4 text-gold-600" aria-hidden="true" />
              <span>
                Easy returns &amp; exchanges —{' '}
                <Link to="/returns" className="underline underline-offset-2 hover:text-gold-600">
                  view 7-day return policy
                </Link>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-gold-600" aria-hidden="true" />
              <label htmlFor="pincode" className="sr-only">Check delivery by pincode</label>
              <input
                id="pincode"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => {
                  setPincode(e.target.value.replace(/[^0-9]/g, ''));
                  setPincodeMsg(null);
                }}
                placeholder="Delivery pincode"
                className="min-h-[44px] w-40 border border-indigo-700/30 bg-ivory-100 px-3 text-sm text-indigo-800 placeholder:text-indigo-400/70 focus:border-gold-400 focus:outline-none"
              />
              <button onClick={checkPincode} className="btn-outline px-4">
                Check
              </button>
            </div>
            {pincodeMsg && <p className="text-xs text-indigo-500" aria-live="polite">{pincodeMsg}</p>}
          </div>
        </div>
      </div>

      {/* Details: story, shloka, fabric */}
      <div className="container-site grid gap-10 py-10 lg:grid-cols-2 lg:gap-16">
        {(Boolean(product.description?.trim() || settings.default_product_description.trim()) ||
          Boolean(product.design_story?.trim()) ||
          Boolean(product.shloka_text?.trim())) && (
          <section aria-labelledby="story-heading">
            <h2 id="story-heading" className="font-heading text-2xl text-indigo-800">The Design</h2>
            <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
            {(product.description?.trim() || settings.default_product_description.trim()) && (
              <p className="mt-4 text-sm leading-relaxed text-indigo-600">
                {product.description?.trim() || settings.default_product_description.trim()}
              </p>
            )}
            {product.design_story?.trim() && (
              <>
                <h3 className="mt-8 font-heading text-xl text-indigo-800">Meaning Behind the Design</h3>
                <p className="mt-3 text-sm leading-relaxed text-indigo-600">{product.design_story}</p>
              </>
            )}
            {product.shloka_text?.trim() && (
              <figure className="mt-6 border-l-2 border-gold-400 pl-5">
                <blockquote>
                  <p className="font-devanagari text-lg leading-relaxed text-indigo-800">{product.shloka_text}</p>
                  {product.shloka_transliteration && (
                    <p className="mt-2 text-sm italic text-indigo-600">{product.shloka_transliteration}</p>
                  )}
                  {product.shloka_translation && (
                    <p className="mt-2 text-sm text-indigo-600">{product.shloka_translation}</p>
                  )}
                </blockquote>
                {product.shloka_source && (
                  <figcaption className="mt-3 text-xs text-indigo-400">Source: {product.shloka_source}</figcaption>
                )}
              </figure>
            )}
          </section>
        )}

        <section aria-labelledby="specs-heading">
          <h2 id="specs-heading" className="font-heading text-2xl text-indigo-800">Details & Care</h2>
          <span className="mt-3 block h-px w-12 bg-gold-400" aria-hidden="true" />
          <dl className="mt-4 divide-y divide-gold-400/20">
            {detailRows.map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-6 py-3">
                <dt className="text-sm font-medium text-indigo-700">{k}</dt>
                <dd className="text-right text-sm text-indigo-500">{v}</dd>
              </div>
            ))}
            <div className="flex items-start justify-between gap-6 py-3">
              <dt className="text-sm font-medium text-indigo-700">SKU</dt>
              <dd className="text-right text-sm text-indigo-500">
                {selectedVariant ? selectedVariant.sku : variants[0]?.sku ?? '—'}
              </dd>
            </div>
          </dl>
          <Link
            to="/size-guide"
            className="mt-4 inline-flex min-h-[44px] items-center text-sm text-indigo-600 underline underline-offset-4 hover:text-gold-600"
          >
            See the Size Guide
          </Link>
        </section>
      </div>

      {/* Verified Buyer Reviews */}
      <ReviewsSection productId={product.id} productName={product.name} onSummaryChange={onReviewSummaryChange} />
      {/* Related products */}
      {related.length > 0 && (
        <section className="bg-ivory-100 py-14" aria-labelledby="related-heading">
          <div className="container-site">
            <div className="flex items-end justify-between gap-4">
              <h2 id="related-heading" className="font-heading text-2xl text-indigo-800 sm:text-3xl">
                You may also like
              </h2>
              {category && (
                <Link
                  to={`/shop/category/${category.slug}`}
                  className="hidden min-h-[44px] items-center text-sm font-medium text-indigo-700 underline-offset-4 hover:text-gold-600 hover:underline sm:inline-flex"
                >
                  View all {category.label}
                </Link>
              )}
            </div>
            <div className="mt-8">
              <ProductCarousel products={related} />
            </div>
          </div>
        </section>
      )}

      {/* Sticky mobile buy bar */}
      {state !== 'out_of_stock' && (
        <div className="fixed inset-x-0 bottom-[58px] z-40 border-t border-gold-400/40 bg-white px-4 py-3 shadow-[0_-6px_20px_rgba(49,10,24,0.12)] md:bottom-0 lg:hidden">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-sm font-semibold text-indigo-900 sm:text-base">{product.name}</p>
              <p className="text-sm font-bold tabular-nums text-indigo-800">
                ₹{effectivePrice(product).toLocaleString('en-IN')}
                {size && <span className="ml-2 text-xs font-normal text-indigo-500">Size {size}</span>}
              </p>
            </div>
            <button onClick={handleAdd} disabled={!canBuy} className="btn-primary shrink-0 rounded-md px-4 text-xs font-semibold disabled:opacity-50 sm:px-5 sm:text-sm">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Add
            </button>
            <button onClick={handleBuyNow} disabled={!canBuy} className="btn-gold shrink-0 rounded-md px-4 text-xs font-semibold disabled:opacity-50 sm:px-5 sm:text-sm">Buy Now</button>
          </div>
        </div>
      )}
    </div>
  );
}
