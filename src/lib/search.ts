import type { Product } from '@/lib/products';

export interface SiteQuickLink {
  label: string;
  subtitle: string;
  to: string;
  keywords: string;
}

export const SITE_QUICK_LINKS: SiteQuickLink[] = [
  { label: 'Shop All Products', subtitle: 'Browse complete collection', to: '/shop', keywords: 'all shop catalog store collection clothes apparel' },
  { label: 'T-Shirts', subtitle: 'Classic devotional tees', to: '/shop/category/tshirts', keywords: 'tshirt t-shirt tees cotton round neck top' },
  { label: 'Oversized T-Shirts', subtitle: 'Relaxed drop-shoulder fits', to: '/shop/category/oversized', keywords: 'oversized baggy loose streetwear tees t-shirt' },
  { label: 'Hoodies', subtitle: 'Heavyweight winter comfort', to: '/shop/category/hoodies', keywords: 'hoodie hoodies sweatshirt winter fleece' },
  { label: 'Bags', subtitle: 'Devotional totes & carryalls', to: '/shop/category/bags', keywords: 'bag bags tote carry jhola' },
  { label: 'Vrindavan Collection', subtitle: 'Sacred Braj inspired edit', to: '/collections/vrindavan', keywords: 'vrindavan braj radha krishna prem mandir yamuna' },
  { label: 'Men Collection', subtitle: "Men's devotional wear", to: '/shop/audience/men', keywords: 'men mens boys gents' },
  { label: 'Women Collection', subtitle: "Women's devotional wear", to: '/shop/audience/women', keywords: 'women womens girls ladies' },
  { label: 'Unisex Collection', subtitle: 'Fits made for everyone', to: '/shop/audience/unisex', keywords: 'unisex couple everyone' },
  { label: 'Design Your Own', subtitle: 'Request a custom design', to: '/customize', keywords: 'customize custom design own print personalized' },
  { label: 'Track Order', subtitle: 'Live 8-step dispatch status', to: '/track-order', keywords: 'track order status delivery courier shipment' },
  { label: 'My Orders', subtitle: 'Order history & GST invoices', to: '/account/orders', keywords: 'orders history invoice receipt' },
  { label: 'Your Addresses', subtitle: 'Add, change & update delivery addresses', to: '/account/addresses', keywords: 'address addresses delivery shipping pincode change edit update' },
  { label: 'Wishlist', subtitle: 'Saved favourite designs', to: '/wishlist', keywords: 'wishlist saved heart favourites favorites' },
  { label: 'Shopping Bag', subtitle: 'View cart & checkout', to: '/cart', keywords: 'cart bag checkout buy' },
  { label: 'Size Guide', subtitle: 'Chest, length & fit measurements', to: '/size-guide', keywords: 'size guide measurement chart small medium large xl' },
  { label: 'Fabric & Wash Care', subtitle: 'GSM, cotton & care tips', to: '/fabric-care', keywords: 'fabric cotton gsm wash care print' },
  { label: 'Shipping & Delivery', subtitle: 'Free shipping ₹999+ & timelines', to: '/shipping', keywords: 'shipping delivery free cod pincode days' },
  { label: 'Return & Exchange Policy', subtitle: '7-day easy returns', to: '/returns', keywords: 'return exchange refund policy' },
  { label: 'About SHREEJI', subtitle: 'Our story & craftsmanship', to: '/about', keywords: 'about shreeji story brand bhakti' },
  { label: 'Contact & Support', subtitle: 'Email, customer care & WhatsApp', to: '/contact', keywords: 'contact help support whatsapp email grievance' },
];

const SYNONYMS: [RegExp, string][] = [
  [/\btees?\b/g, 'tshirt t-shirt tee'],
  [/\bt-?shirts?\b/g, 'tshirt t-shirt tee'],
  [/\bhoodies?\b/g, 'hoodie sweatshirt'],
  [/\bbags?\b/g, 'bag tote'],
  [/\boversized\b/g, 'oversized loose baggy'],
  [/\bradh[ae]\b/g, 'radha radhe radharani'],
  [/\bkrishn[ae]?\b/g, 'krishna kanha govind'],
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandToken(token: string): string[] {
  const variants = new Set<string>([token]);
  for (const [pattern, expansion] of SYNONYMS) {
    if (pattern.test(token)) {
      for (const word of expansion.split(' ')) variants.add(word);
    }
    pattern.lastIndex = 0;
  }
  return Array.from(variants);
}

export function buildProductSearchBlob(p: Product): string {
  const variantText = (p.product_variants ?? [])
    .map((v) => `${v.size} ${v.sku}`)
    .join(' ');
  const coloursText = (p.colours ?? []).join(' ');
  return normalizeText(
    [
      p.name,
      p.slug,
      p.theme_line,
      p.colour,
      coloursText,
      p.description ?? '',
      p.design_story ?? '',
      p.shloka_text ?? '',
      p.shloka_transliteration ?? '',
      p.shloka_translation ?? '',
      p.fabric ?? '',
      p.fit ?? '',
      p.print_method ?? '',
      p.audience,
      p.categories?.label ?? '',
      p.categories?.slug ?? '',
      p.vrindavan_collection ? 'vrindavan braj' : '',
      variantText,
    ].join(' ')
  );
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle) return false;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++;
  }
  return i === needle.length;
}

export function scoreProductMatch(p: Product, rawQuery: string): number {
  const q = normalizeText(rawQuery);
  if (!q) return 0;

  const name = normalizeText(p.name);
  const category = normalizeText(p.categories?.label ?? '');
  const theme = normalizeText(p.theme_line);
  const colour = normalizeText(`${p.colour} ${(p.colours ?? []).join(' ')}`);
  const blob = buildProductSearchBlob(p);

  const tokens = q.split(' ').filter(Boolean);
  let totalScore = 0;

  for (const token of tokens) {
    const candidates = expandToken(token);
    let tokenBest = 0;

    for (const cand of candidates) {
      if (name === cand) tokenBest = Math.max(tokenBest, 120);
      else if (name.startsWith(cand)) tokenBest = Math.max(tokenBest, 95);
      else if (name.split(' ').some((w) => w.startsWith(cand))) tokenBest = Math.max(tokenBest, 80);
      else if (name.includes(cand)) tokenBest = Math.max(tokenBest, 65);
      else if (category.startsWith(cand) || category.includes(cand)) tokenBest = Math.max(tokenBest, 55);
      else if (theme.includes(cand) || colour.includes(cand)) tokenBest = Math.max(tokenBest, 45);
      else if (blob.split(' ').some((w) => w.startsWith(cand))) tokenBest = Math.max(tokenBest, 35);
      else if (blob.includes(cand)) tokenBest = Math.max(tokenBest, 25);
    }

    if (tokenBest === 0) return 0;
    totalScore += tokenBest;
  }

  return totalScore;
}

export function suggestProductsWhenEmpty(products: Product[], rawQuery: string, limit = 4): Product[] {
  const q = normalizeText(rawQuery).replace(/\s+/g, '');
  if (!q) return products.slice(0, limit);

  const scored = products
    .map((p) => {
      const nameNoSpace = normalizeText(p.name).replace(/\s+/g, '');
      const catNoSpace = normalizeText(p.categories?.label ?? '').replace(/\s+/g, '');
      let score = 0;
      if (isSubsequence(q, nameNoSpace)) score += 30;
      if (isSubsequence(q, catNoSpace)) score += 20;
      // Shared prefix length bonus
      let prefix = 0;
      while (prefix < q.length && prefix < nameNoSpace.length && q[prefix] === nameNoSpace[prefix]) {
        prefix++;
      }
      score += prefix * 10;
      return { p, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) return scored.slice(0, limit).map((s) => s.p);
  return products.slice(0, limit);
}

export function searchQuickLinks(rawQuery: string, limit = 5): SiteQuickLink[] {
  const q = normalizeText(rawQuery);
  if (!q) return SITE_QUICK_LINKS.slice(0, limit);
  const tokens = q.split(' ').filter(Boolean);

  return SITE_QUICK_LINKS
    .map((link) => {
      const label = normalizeText(link.label);
      const subtitle = normalizeText(link.subtitle);
      const keywords = normalizeText(link.keywords);
      let score = 0;
      for (const t of tokens) {
        const cands = expandToken(t);
        let best = 0;
        for (const c of cands) {
          if (label.startsWith(c)) best = Math.max(best, 80);
          else if (label.split(' ').some((w) => w.startsWith(c))) best = Math.max(best, 65);
          else if (label.includes(c)) best = Math.max(best, 50);
          else if (keywords.includes(c) || subtitle.includes(c)) best = Math.max(best, 30);
        }
        if (best === 0) return { link, score: 0 };
        score += best;
      }
      return { link, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.link);
}
