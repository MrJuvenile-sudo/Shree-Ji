import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  buildBreadcrumbSchema,
  buildOrganizationAndWebsiteSchema,
  buildProductSchema,
  useSeo,
} from '@/lib/seo';
import {
  generateProductImageAlt,
  generateProductSeo,
} from '@/lib/seoOptimizer';
import { triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import type { Product } from '@/lib/products';
// @ts-expect-error ESM serverless sitemap module typed via runtime JS
import { buildSitemapXml } from '../../api/sitemap.js';

function MultiSchemaHost() {
  useSeo({
    title: 'About SHREEJI — Our Story & Craftsmanship',
    description: 'Devotional clothing brand inspired by Radha Rani and Vrindavan.',
    keywords: 'SHREEJI, Vrindavan devotional wear',
    type: 'website',
    canonicalPath: '/about',
    jsonLd: [
      buildBreadcrumbSchema('https://shreeji-alpha.vercel.app', [
        { name: 'Home', path: '/' },
        { name: 'About', path: '/about' },
      ]),
      ...buildOrganizationAndWebsiteSchema('https://shreeji-alpha.vercel.app', {
        business_name: 'SHREEJI',
        support_email: 'care@shreeji.example',
        support_phone: '+91 7987578460',
        social_links: { instagram: 'https://instagram.com/shreeji' },
      }),
    ],
  });
  return <div>About host</div>;
}

describe('Deep SEO & Specialist Auto-Optimizer', () => {
  it('automatically generates search-ready Title, Meta Description, Keywords & Image Alts on product upload', () => {
    const seo = generateProductSeo({
      name: 'Radha Raman The Best White Oversized Tee',
      categoryLabel: 'Oversized T-Shirts',
      audience: 'unisex',
      colours: ['Pure White'],
      fabric: 'Premium combed cotton',
      gsm: 240,
      fit: 'Oversized',
      printMethod: 'DTG',
      price: 349,
      mrp: 599,
      vrindavan: true,
      imageCount: 2,
    });

    expect(seo.seoTitle.length).toBeGreaterThanOrEqual(25);
    expect(seo.seoTitle.length).toBeLessThanOrEqual(64);
    expect(seo.seoTitle).toContain('SHREEJI');
    expect(seo.seoDescription).toContain('240 GSM');
    expect(seo.seoDescription).toContain('₹349');
    expect(seo.seoDescription.length).toBeLessThanOrEqual(160);
    expect(seo.seoKeywords).toContain('Vrindavan collection');
    expect(seo.imageAlts).toHaveLength(2);
    expect(seo.imageAlts[0]).toContain('Front View');
    expect(seo.imageAlts[1]).toContain('Back & Drape View');
    expect(seo.score).toBe(100);
    expect(seo.grade).toBe('Excellent');
  });

  it('builds descriptive image alt attributes for product gallery slots', () => {
    const alt = generateProductImageAlt(
      {
        name: 'Radha Ramano Vijayate Ivory Tee',
        colours: ['Ivory'],
        fabric: '100% Super Combed Cotton',
        gsm: 220,
        fit: 'Regular Fit',
      },
      0
    );
    expect(alt).toContain('Radha Ramano Vijayate Ivory Tee');
    expect(alt).toContain('Ivory');
    expect(alt).toContain('220 GSM');
    expect(alt).toContain('Front View | SHREEJI');
  });

  it('emits rich Product Schema with INR pricing, material, shipping, return policy & full gallery', () => {
    const product: Product = {
      id: 'prod-1',
      slug: 'radha-raman-the-best-white-oversized-tee',
      name: 'Radha Raman The Best White Oversized Tee',
      category_id: 'cat-1',
      audience: 'unisex',
      price: 349,
      mrp: 599,
      colour: 'Pure White',
      colours: ['Pure White'],
      theme_line: 'Faith meets high-contrast street discipline.',
      description: 'Heavyweight 240 GSM drop-shoulder tee.',
      design_story: null,
      shloka_text: null,
      shloka_transliteration: null,
      shloka_translation: null,
      shloka_source: null,
      fabric: 'Premium combed cotton',
      gsm: 240,
      fit: 'Oversized',
      print_method: 'DTG',
      wash_care: 'Cold wash',
      country_of_origin: 'India',
      image_url: 'https://example.com/front.webp',
      hover_image_url: 'https://example.com/back.webp',
      is_demo: false,
      is_published: true,
      vrindavan_collection: true,
      sale_price: null,
      sale_starts_at: null,
      sale_ends_at: null,
      status: 'active',
      categories: { id: 'cat-1', slug: 'oversized', label: 'Oversized T-Shirts' },
      product_variants: [{ id: 'v1', product_id: 'prod-1', size: 'M', sku: 'RR-M', stock: 15 }],
    };

    const schema = buildProductSchema(product, {
      origin: 'https://shreeji-alpha.vercel.app',
      imageUrls: ['https://example.com/front.webp', 'https://example.com/back.webp'],
      shippingFee: 79,
      freeShippingThreshold: 999,
    });

    expect(schema['@type']).toBe('Product');
    expect(schema.material).toBe('Premium combed cotton');
    expect(schema.countryOfOrigin).toBe('India');
    expect(schema.image).toEqual(['https://example.com/front.webp', 'https://example.com/back.webp']);
    const offers = schema.offers as Record<string, unknown>;
    expect(offers.priceCurrency).toBe('INR');
    expect(offers.price).toBe('349');
    expect(offers.hasMerchantReturnPolicy).toBeTruthy();
    expect(offers.shippingDetails).toBeTruthy();
  });

  it('supports multi-schema JSON-LD graphs, keywords meta, and canonical tags in useSeo', async () => {
    render(
      <MemoryRouter>
        <MultiSchemaHost />
      </MemoryRouter>
    );

    await waitFor(() => {
      const scripts = document.head.querySelectorAll('script[data-seo-dynamic="true"]');
      expect(scripts.length).toBe(3);
    });

    const kwMeta = document.head.querySelector('meta[name="keywords"]');
    expect(kwMeta?.getAttribute('content')).toContain('SHREEJI');
    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    expect(canonical?.href).toBe(`${window.location.origin}/about`);
  });

  it('generates image sitemap entries with xmlns:image in sitemap.xml', () => {
    const xml = buildSitemapXml({
      baseUrl: 'https://shreeji-alpha.vercel.app',
      products: [
        {
          slug: 'radha-raman-the-best-white-oversized-tee',
          name: 'Radha Raman The Best White Oversized Tee',
          image_url: 'products/white-tee.png',
          vrindavan_collection: true,
          updated_at: '2026-12-29T10:00:00Z',
        },
      ],
      categories: [{ slug: 'tshirts' }],
      collections: [{ slug: 'vrindavan' }],
    });

    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain('<image:image>');
    expect(xml).toContain('site-media/products/white-tee.png');
    expect(xml).toContain('Radha Raman The Best White Oversized Tee');
  });

  it('invokes non-blocking owner dispatch helper safely without throwing', () => {
    expect(() => triggerOwnerNotificationDispatch()).not.toThrow();
    expect(typeof vi.fn).toBe('function');
  });
});
