import { useEffect } from 'react';
import { effectivePrice, productImageUrl, stockState, type Product } from '@/lib/products';

interface SeoInput {
  title: string;
  description: string;
  image?: string;
  canonicalPath?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | null;
}

export function normalizeCanonicalUrl(origin: string, rawPath: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const pathOnly = rawPath.split('?')[0].split('#')[0] || '/';
  const normalizedPath = pathOnly === '/' ? '/' : pathOnly.replace(/\/+$/, '');
  return `${cleanOrigin}${normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`}`;
}

export function buildProductSchema(
  product: Product,
  opts: {
    origin: string;
    description?: string;
    imageUrl?: string;
    ratingValue?: number;
    reviewCount?: number;
  }
): Record<string, unknown> {
  const canonicalUrl = normalizeCanonicalUrl(opts.origin, `/products/${product.slug}`);
  const resolvedImage = opts.imageUrl || productImageUrl(product.image_url);
  const price = effectivePrice(product);
  const availability =
    stockState(product) === 'out_of_stock'
      ? 'https://schema.org/OutOfStock'
      : 'https://schema.org/InStock';

  const colourList =
    product.colours && product.colours.length > 0
      ? product.colours
      : product.colour
        ? [product.colour]
        : [];

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonicalUrl}#product`,
    url: canonicalUrl,
    name: product.name,
    description: (opts.description || product.description || product.theme_line || '').trim() || undefined,
    image: resolvedImage || undefined,
    sku: product.product_variants?.[0]?.sku ?? undefined,
    category: product.categories?.label ?? undefined,
    brand: { '@type': 'Brand', name: 'SHREEJI' },
    color: colourList.length <= 1 ? colourList[0] : colourList,
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'INR',
      price: String(price),
      availability,
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  if (opts.reviewCount && opts.reviewCount > 0 && opts.ratingValue && opts.ratingValue > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(opts.ratingValue.toFixed(1)),
      reviewCount: opts.reviewCount,
    };
  }

  return schema;
}

export function buildCatalogSchema(opts: {
  origin: string;
  canonicalPath: string;
  title: string;
  description: string;
  products: Product[];
}): Record<string, unknown> {
  const canonicalUrl = normalizeCanonicalUrl(opts.origin, opts.canonicalPath);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: opts.title,
    description: opts.description,
    url: canonicalUrl,
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: opts.products.length,
      itemListElement: opts.products.slice(0, 48).map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: normalizeCanonicalUrl(opts.origin, `/products/${p.slug}`),
        item: buildProductSchema(p, { origin: opts.origin }),
      })),
    },
  };
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function useSeo({ title, description, image, canonicalPath, noindex, jsonLd }: SeoInput): void {
  useEffect(() => {
    document.title = title;

    const url = normalizeCanonicalUrl(
      window.location.origin,
      canonicalPath ?? window.location.pathname
    );

    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', url);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);

    const existingRobots = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (noindex) {
      upsertMeta('name', 'robots', 'noindex, follow');
    } else if (existingRobots) {
      existingRobots.remove();
    }

    const link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (link) {
      link.href = url;
    } else {
      const canonical = document.createElement('link');
      canonical.rel = 'canonical';
      canonical.href = url;
      document.head.appendChild(canonical);
    }

    if (image) {
      upsertMeta('property', 'og:image', image);
      upsertMeta('name', 'twitter:image', image);
    }

    document.head.querySelectorAll('script[data-seo-dynamic="true"]').forEach((node) => node.remove());

    let script: HTMLScriptElement | null = null;
    if (jsonLd) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.dataset.seoDynamic = 'true';
      script.textContent = JSON.stringify(jsonLd);
      document.head.appendChild(script);
    }

    return () => {
      if (script) script.remove();
    };
  }, [title, description, image, canonicalPath, noindex, jsonLd]);
}
