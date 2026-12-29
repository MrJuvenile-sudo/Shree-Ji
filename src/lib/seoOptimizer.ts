export interface ProductSeoInput {
  name: string;
  categoryLabel?: string;
  audience?: string;
  colour?: string;
  colours?: string[];
  fabric?: string;
  gsm?: number | string | null;
  fit?: string;
  printMethod?: string;
  themeLine?: string;
  description?: string;
  price?: number | string | null;
  mrp?: number | string | null;
  vrindavan?: boolean;
  slug?: string;
  imageCount?: number;
  hasCustomAlt?: boolean;
}

export interface SeoAuditItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface GeneratedProductSeo {
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  imageAlts: string[];
  score: number;
  grade: 'Excellent' | 'Good' | 'Needs Boost';
  checks: SeoAuditItem[];
}

function cleanSpaces(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function trimToWordBoundary(text: string, maxLen: number): string {
  const clean = cleanSpaces(text);
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced).trim();
}

export function buildSlugPreview(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'product-slug'
  );
}

export function generateProductImageAlt(
  input: Pick<ProductSeoInput, 'name' | 'categoryLabel' | 'colour' | 'colours' | 'fabric' | 'gsm' | 'fit'>,
  index: number
): string {
  const name = cleanSpaces(input.name || 'SHREEJI Devotional Piece');
  const primaryColour = cleanSpaces(input.colours?.[0] ?? input.colour ?? '');
  const gsmNum = Number(input.gsm);
  const fabricSpec = [
    gsmNum > 0 ? `${gsmNum} GSM` : '',
    cleanSpaces(input.fabric ?? ''),
    cleanSpaces(input.fit ?? ''),
  ]
    .filter(Boolean)
    .join(' ');

  const viewLabel =
    index === 0 ? 'Front View' : index === 1 ? 'Back & Drape View' : `Detail View ${index + 1}`;

  return [
    name,
    primaryColour ? `in ${primaryColour}` : '',
    fabricSpec ? `(${fabricSpec})` : '',
    `— ${viewLabel} | SHREEJI`,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, 140);
}

export function generateProductSeo(input: ProductSeoInput): GeneratedProductSeo {
  const name = cleanSpaces(input.name || '');
  const cat = cleanSpaces(input.categoryLabel || '');
  const aud = cleanSpaces(input.audience || 'unisex').toLowerCase();
  const colourList = Array.from(
    new Set([input.colour ?? '', ...(input.colours ?? [])].map((c) => cleanSpaces(c)).filter(Boolean))
  );
  const primaryColour = colourList[0] ?? '';
  const gsmNum = Number(input.gsm);
  const gsmLabel = gsmNum > 0 ? `${gsmNum} GSM` : '';
  const fabric = cleanSpaces(input.fabric || '');
  const fit = cleanSpaces(input.fit || '');
  const printMethod = cleanSpaces(input.printMethod || '');
  const themeLine = cleanSpaces(input.themeLine || '');
  const desc = cleanSpaces(input.description || '');
  const priceNum = Number(input.price);
  const mrpNum = Number(input.mrp);

  // 1. Specialist SEO Title (target 48–64 chars)
  const suffix = gsmLabel
    ? `${gsmLabel} ${cat || 'Apparel'} — SHREEJI`
    : fit
      ? `${fit} — SHREEJI`
      : cat
        ? `${cat} — SHREEJI`
        : 'Devotional Wear — SHREEJI';

  let seoTitle = name ? `Buy ${name} | ${suffix}` : 'SHREEJI Devotional Apparel — Buy Online';
  if (seoTitle.length > 64) {
    seoTitle = name ? `${name} — SHREEJI` : seoTitle;
  }
  if (seoTitle.length > 64) {
    seoTitle = `${trimToWordBoundary(name, 52)} — SHREEJI`;
  }

  // 2. Specialist SEO Meta Description (target 125–158 chars)
  const specSummary = [gsmLabel, fabric, fit, primaryColour].filter(Boolean).join(', ');
  const savingsPct =
    mrpNum > priceNum && priceNum > 0 ? Math.round(((mrpNum - priceNum) / mrpNum) * 100) : 0;
  const priceSnippet =
    priceNum > 0
      ? ` at ₹${Math.round(priceNum).toLocaleString('en-IN')}${savingsPct >= 10 ? ` (${savingsPct}% off MRP)` : ''}`
      : '';
  const originClause = input.vrindavan
    ? 'Vrindavan bhakti edit with pan-India delivery.'
    : 'Devotional craft by SHREEJI with pan-India delivery.';

  let seoDescription = `Shop ${name || 'SHREEJI devotional apparel'}${specSummary ? ` (${specSummary})` : ''}${priceSnippet}. ${originClause}`;
  if (seoDescription.length < 115 && (desc || themeLine)) {
    seoDescription = `${seoDescription} ${desc || themeLine}`;
  }
  seoDescription = trimToWordBoundary(seoDescription, 158);

  // 3. Semantic Keywords
  const kwCandidates = [
    name,
    cat ? `${cat} online India` : '',
    cat ? `SHREEJI ${cat}` : 'SHREEJI devotional wear',
    aud === 'men' || aud === 'women' ? `${aud} devotional clothing` : 'unisex devotional clothing',
    primaryColour ? `${primaryColour} ${cat || 'tee'}` : '',
    gsmLabel ? `${gsmLabel} cotton ${cat || 't-shirt'}` : '',
    fabric,
    printMethod ? `${printMethod} print apparel` : '',
    input.vrindavan ? 'Vrindavan collection' : 'Radha Krishna bhakti wear',
    'Braj devotional fashion',
  ]
    .map((k) => cleanSpaces(k))
    .filter(Boolean);

  const seenKw = new Set<string>();
  const uniqueKw: string[] = [];
  for (const kw of kwCandidates) {
    const key = kw.toLowerCase();
    if (!seenKw.has(key)) {
      seenKw.add(key);
      uniqueKw.push(kw);
    }
  }
  const seoKeywords = uniqueKw.join(', ').slice(0, 280);

  // 4. Image Alts
  const count = Math.max(1, Math.min(8, input.imageCount ?? 1));
  const imageAlts = Array.from({ length: count }, (_, idx) => generateProductImageAlt(input, idx));

  const checks = evaluateProductSeoAudit({
    name,
    seoTitle,
    seoDescription,
    seoKeywords,
    imageCount: input.imageCount ?? 0,
    hasCustomAlt: true,
    fabric,
    gsm: input.gsm,
    description: desc,
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const grade = score >= 85 ? 'Excellent' : score >= 60 ? 'Good' : 'Needs Boost';

  return { seoTitle, seoDescription, seoKeywords, imageAlts, score, grade, checks };
}

export function evaluateProductSeoAudit(input: {
  name: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  imageCount: number;
  hasCustomAlt: boolean;
  fabric?: string;
  gsm?: number | string | null;
  description?: string;
}): SeoAuditItem[] {
  const titleLen = cleanSpaces(input.seoTitle).length;
  const descLen = cleanSpaces(input.seoDescription).length;
  const kwCount = input.seoKeywords
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length;

  return [
    {
      key: 'title',
      label: 'SERP Title Tag',
      passed: titleLen >= 25 && titleLen <= 68,
      detail: `${titleLen} chars (ideal 30–64)`,
    },
    {
      key: 'description',
      label: 'Meta Description',
      passed: descLen >= 90 && descLen <= 165,
      detail: `${descLen} chars (ideal 110–158)`,
    },
    {
      key: 'keywords',
      label: 'Semantic Keywords',
      passed: kwCount >= 4,
      detail: `${kwCount} targeted keywords`,
    },
    {
      key: 'images',
      label: 'Product Images & Alt Text',
      passed: input.imageCount >= 1 && input.hasCustomAlt,
      detail:
        input.imageCount >= 1
          ? `${input.imageCount} photo(s) with descriptive alt attributes`
          : 'Upload at least 1 product photo',
    },
    {
      key: 'specs',
      label: 'Rich Schema Specs (Fabric / GSM / Copy)',
      passed: Boolean(cleanSpaces(input.fabric ?? '') || Number(input.gsm) > 0 || cleanSpaces(input.description ?? '').length >= 30),
      detail: 'Populates Product Schema & rich search results',
    },
  ];
}
