const DEFAULT_SITE_URL = 'https://shreeji-alpha.vercel.app';
const DEFAULT_SUPABASE_URL = 'https://cwaunngnverqkstmgonx.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImN3YXVubmdudmVycWtzdG1nb254Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgzOTIyMTksImV4cCI6MjExMzk2ODIxOX0.3gj4XJl6bXZALJ7hXMZrscEXvX4WNfXph5ex-wWKq7Y';

const STATIC_ROUTES = [
  { path: '/', changefreq: 'weekly', priority: '1.0' },
  { path: '/shop', changefreq: 'daily', priority: '0.9' },
  { path: '/shop/audience/men', changefreq: 'weekly', priority: '0.6' },
  { path: '/shop/audience/women', changefreq: 'weekly', priority: '0.6' },
  { path: '/shop/audience/unisex', changefreq: 'weekly', priority: '0.6' },
  { path: '/customize', changefreq: 'monthly', priority: '0.6' },
  { path: '/about', changefreq: 'monthly', priority: '0.5' },
  { path: '/contact', changefreq: 'monthly', priority: '0.5' },
  { path: '/size-guide', changefreq: 'monthly', priority: '0.4' },
  { path: '/fabric-care', changefreq: 'monthly', priority: '0.4' },
  { path: '/tech-specs', changefreq: 'monthly', priority: '0.4' },
  { path: '/shipping', changefreq: 'monthly', priority: '0.4' },
  { path: '/returns', changefreq: 'monthly', priority: '0.4' },
  { path: '/refund-policy', changefreq: 'monthly', priority: '0.4' },
  { path: '/package-policy', changefreq: 'monthly', priority: '0.4' },
  { path: '/terms', changefreq: 'monthly', priority: '0.3' },
  { path: '/privacy', changefreq: 'monthly', priority: '0.3' },
  { path: '/grievance', changefreq: 'monthly', priority: '0.3' },
];

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function resolveProductImageUrl(supabaseUrl, raw) {
  const val = typeof raw === 'string' ? raw.trim() : '';
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith('/')) return `${DEFAULT_SITE_URL}${val}`;
  return `${supabaseUrl}/storage/v1/object/public/site-media/${val.replace(/^\/+/, '')}`;
}

export function buildSitemapXml({
  baseUrl = DEFAULT_SITE_URL,
  supabaseUrl = DEFAULT_SUPABASE_URL,
  products = [],
  categories = [],
  collections = [],
} = {}) {
  const origin = String(baseUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const storageBase = String(supabaseUrl || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const seen = new Set();
  const entries = [];

  const pushEntry = (path, changefreq, priority, lastmod = null, image = null) => {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const loc = `${origin}${cleanPath}`;
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push({ loc, changefreq, priority, lastmod, image });
  };

  for (const r of STATIC_ROUTES) {
    pushEntry(r.path, r.changefreq, r.priority);
  }

  for (const cat of categories) {
    const slug = typeof cat?.slug === 'string' ? cat.slug.trim() : '';
    if (slug) {
      pushEntry(`/shop/category/${encodeURIComponent(slug)}`, 'weekly', '0.8');
    }
  }

  const hasVrindavanProduct = products.some((p) => Boolean(p?.vrindavan_collection));
  if (hasVrindavanProduct) {
    pushEntry('/collections/vrindavan', 'weekly', '0.9');
  }

  for (const col of collections) {
    const slug = typeof col?.slug === 'string' ? col.slug.trim() : '';
    if (!slug) continue;
    if (slug === 'vrindavan' && !hasVrindavanProduct) continue;
    pushEntry(`/collections/${encodeURIComponent(slug)}`, 'weekly', '0.8');
  }

  for (const prod of products) {
    const slug = typeof prod?.slug === 'string' ? prod.slug.trim() : '';
    if (!slug) continue;
    const lastmod = toIsoDate(prod.updated_at || prod.created_at);
    const imgLoc = resolveProductImageUrl(storageBase, prod.image_url);
    const image = imgLoc
      ? {
          loc: imgLoc,
          title: typeof prod?.name === 'string' && prod.name.trim() ? prod.name.trim() : slug,
        }
      : null;
    pushEntry(`/products/${encodeURIComponent(slug)}`, 'weekly', '0.9', lastmod, image);
  }

  const urlNodes = entries
    .map((e) => {
      const parts = [
        `<loc>${escapeXml(e.loc)}</loc>`,
        e.lastmod ? `<lastmod>${escapeXml(e.lastmod)}</lastmod>` : '',
        `<changefreq>${escapeXml(e.changefreq)}</changefreq>`,
        `<priority>${escapeXml(e.priority)}</priority>`,
        e.image
          ? `<image:image><image:loc>${escapeXml(e.image.loc)}</image:loc><image:title>${escapeXml(e.image.title)}</image:title></image:image>`
          : '',
      ].filter(Boolean);
      return `  <url>${parts.join('')}</url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urlNodes}\n</urlset>\n`;
}

async function fetchSupabaseJson(baseUrl, anonKey, path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${baseUrl}/rest/v1/${path}`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function resolveRequestOrigin(req) {
  const rawHost = req?.headers?.['x-forwarded-host'] || req?.headers?.host || '';
  const host = Array.isArray(rawHost) ? rawHost[0] : String(rawHost).split(',')[0].trim();
  if (!host || /^localhost(?::|$)|^127\.0\.0\.1(?::|$)/.test(host)) {
    return DEFAULT_SITE_URL;
  }
  const rawProto = req?.headers?.['x-forwarded-proto'] || 'https';
  const proto = Array.isArray(rawProto) ? rawProto[0] : String(rawProto).split(',')[0].trim();
  return `${proto || 'https'}://${host}`;
}

export default async function handler(req, res) {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
  const origin = resolveRequestOrigin(req);

  const [products, categories, collections] = await Promise.all([
    fetchSupabaseJson(
      supabaseUrl,
      anonKey,
      'products?is_published=eq.true&status=eq.active&select=slug,name,image_url,vrindavan_collection,updated_at,created_at&order=created_at.asc&limit=500'
    ),
    fetchSupabaseJson(supabaseUrl, anonKey, 'categories?select=slug&order=sort_order.asc&limit=100'),
    fetchSupabaseJson(supabaseUrl, anonKey, 'collections?is_active=eq.true&select=slug&order=sort_order.asc&limit=100'),
  ]);

  const xml = buildSitemapXml({ baseUrl: origin, supabaseUrl, products, categories, collections });

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
  res.end(xml);
}
