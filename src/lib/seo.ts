import { useEffect } from 'react';
import { effectivePrice, productImageUrl, stockState, type Product } from '@/lib/products';
import type { BusinessSettings } from '@/lib/settings';

export type JsonLdNode = Record<string, unknown>;

interface SeoInput {
  title: string;
  description: string;
  keywords?: string;
  image?: string;
  imageAlt?: string;
  type?: 'website' | 'product' | 'article';
  canonicalPath?: string;
  noindex?: boolean;
  jsonLd?: JsonLdNode | JsonLdNode[] | null;
}

export function normalizeCanonicalUrl(origin: string, rawPath: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const pathOnly = rawPath.split('?')[0].split('#')[0] || '/';
  const normalizedPath = pathOnly === '/' ? '/' : pathOnly.replace(/\/+$/, '');
  return `${cleanOrigin}${normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`}`;
}

export function buildBreadcrumbSchema(
  origin: string,
  crumbs: { name: string; path?: string }[]
): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      ...(c.path ? { item: normalizeCanonicalUrl(origin, c.path) } : {}),
    })),
  };
}

export function buildOrganizationAndWebsiteSchema(
  origin: string,
  settings?: Pick<
    BusinessSettings,
    'business_name' | 'support_email' | 'support_phone' | 'social_links'
  > | null
): JsonLdNode[] {
  const cleanOrigin = normalizeCanonicalUrl(origin, '/').replace(/\/$/, '');
  const sameAs = Object.values(settings?.social_links ?? {})
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => /^https?:\/\//i.test(u));

  const org: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${cleanOrigin}/#organization`,
    name: settings?.business_name?.trim() || 'SHREEJI',
    url: `${cleanOrigin}/`,
    logo: `${cleanOrigin}/Shreeji_Divine_Craft_Logo.png`,
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(settings?.support_email || settings?.support_phone
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            areaServed: 'IN',
            availableLanguage: ['English', 'Hindi'],
            ...(settings?.support_email ? { email: settings.support_email } : {}),
            ...(settings?.support_phone ? { telephone: settings.support_phone } : {}),
          },
        }
      : {}),
  };

  const website: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${cleanOrigin}/#website`,
    url: `${cleanOrigin}/`,
    name: 'SHREEJI — Divine Craft, Timeless Grace',
    publisher: { '@id': `${cleanOrigin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${cleanOrigin}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };

  return [org, website];
}

export function buildFaqSchema(items: { question: string; answer: string }[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export function buildWebPageSchema(opts: {
  origin: string;
  canonicalPath: string;
  title: string;
  description: string;
  pageType?: 'WebPage' | 'AboutPage' | 'ContactPage';
}): JsonLdNode {
  const url = normalizeCanonicalUrl(opts.origin, opts.canonicalPath);
  return {
    '@context': 'https://schema.org',
    '@type': opts.pageType ?? 'WebPage',
    name: opts.title,
    description: opts.description,
    url,
    inLanguage: 'en-IN',
  };
}

export function buildProductSchema(
  product: Product,
  opts: {
    origin: string;
    description?: string;
    imageUrl?: string;
    imageUrls?: string[];
    ratingValue?: number;
    reviewCount?: number;
    shippingFee?: number;
    freeShippingThreshold?: number;
  }
): JsonLdNode {
  const canonicalUrl = normalizeCanonicalUrl(opts.origin, `/products/${product.slug}`);
  const cleanOrigin = normalizeCanonicalUrl(opts.origin, '/').replace(/\/$/, '');
  const resolvedPrimary = opts.imageUrl || productImageUrl(product.image_url);
  const allImages = Array.from(
    new Set([resolvedPrimary, ...(opts.imageUrls ?? [])].map((u) => u.trim()).filter(Boolean))
  );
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

  const priceValidUntil = new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10);

  const offer: JsonLdNode = {
    '@type': 'Offer',
    url: canonicalUrl,
    priceCurrency: 'INR',
    price: String(price),
    priceValidUntil,
    availability,
    itemCondition: 'https://schema.org/NewCondition',
    seller: { '@type': 'Organization', name: 'SHREEJI', url: `${cleanOrigin}/` },
    hasMerchantReturnPolicy: {
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'IN',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 7,
      returnMethod: 'https://schema.org/ReturnByMail',
      url: `${cleanOrigin}/returns`,
    },
  };

  if (typeof opts.shippingFee === 'number') {
    const isFree =
      typeof opts.freeShippingThreshold === 'number' &&
      opts.freeShippingThreshold > 0 &&
      price >= opts.freeShippingThreshold;
    offer.shippingDetails = {
      '@type': 'OfferShippingDetails',
      shippingRate: {
        '@type': 'MonetaryAmount',
        value: String(isFree ? 0 : opts.shippingFee),
        currency: 'INR',
      },
      shippingDestination: {
        '@type': 'DefinedRegion',
        addressCountry: 'IN',
      },
    };
  }

  const schema: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonicalUrl}#product`,
    url: canonicalUrl,
    name: product.name,
    description:
      (opts.description || product.seo_description || product.description || product.theme_line || '').trim() ||
      undefined,
    image: allImages.length > 1 ? allImages : allImages[0] || undefined,
    sku: product.product_variants?.[0]?.sku ?? undefined,
    mpn: product.product_variants?.[0]?.sku ?? product.slug,
    category: product.categories?.label ?? undefined,
    material: product.fabric || undefined,
    pattern: product.print_method || undefined,
    countryOfOrigin: product.country_of_origin || 'India',
    audience: {
      '@type': 'PeopleAudience',
      suggestedGender:
        product.audience === 'men'
          ? 'male'
          : product.audience === 'women'
            ? 'female'
            : 'unisex',
    },
    brand: { '@type': 'Brand', name: 'SHREEJI' },
    color: colourList.length <= 1 ? colourList[0] : colourList,
    offers: offer,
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
}): JsonLdNode {
  const canonicalUrl = normalizeCanonicalUrl(opts.origin, opts.canonicalPath);
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: opts.title,
    description: opts.description,
    url: canonicalUrl,
    inLanguage: 'en-IN',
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

export function useSeo({
  title,
  description,
  keywords,
  image,
  imageAlt,
  type = 'website',
  canonicalPath,
  noindex,
  jsonLd,
}: SeoInput): void {
  useEffect(() => {
    document.title = title;

    const url = normalizeCanonicalUrl(
      window.location.origin,
      canonicalPath ?? window.location.pathname
    );

    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:type', type);
    upsertMeta('property', 'og:locale', 'en_IN');
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', url);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);

    const existingKeywords = document.head.querySelector<HTMLMetaElement>('meta[name="keywords"]');
    if (keywords?.trim()) {
      upsertMeta('name', 'keywords', keywords.trim());
    } else if (existingKeywords) {
      existingKeywords.remove();
    }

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
      if (imageAlt) {
        upsertMeta('property', 'og:image:alt', imageAlt);
      }
    }

    document.head.querySelectorAll('script[data-seo-dynamic="true"]').forEach((node) => node.remove());

    const scripts: HTMLScriptElement[] = [];
    const nodes = Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [];
    for (const node of nodes) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.dataset.seoDynamic = 'true';
      script.textContent = JSON.stringify(node);
      document.head.appendChild(script);
      scripts.push(script);
    }

    return () => {
      for (const s of scripts) s.remove();
    };
  }, [title, description, keywords, image, imageAlt, type, canonicalPath, noindex, jsonLd]);
}
