import { supabase } from '@/lib/supabase';
import { friendlyError, type AdminCategoryRow } from '@/lib/adminShared';
import { generateProductImageAlt, generateProductSeo } from '@/lib/seoOptimizer';

export const BULK_SIZES = ['S', 'M', 'L', 'XL'] as const;

export interface BulkProductRow {
  rowKey: string;
  name: string;
  categoryId: string;
  price: string;
  mrp: string;
  audience: 'unisex' | 'men' | 'women';
  themeLine: string;
  description: string;
  colours: string;
  stock: Record<(typeof BULK_SIZES)[number], string>;
  fabric: string;
  gsm: string;
  fit: string;
  printMethod: string;
  washCare: string;
  country: string;
  vrindavan: boolean;
  publish: boolean;
  images: { storage_path: string; alt_text: string }[];
  uploadState?: 'idle' | 'uploading' | 'success' | 'error';
  uploadMessage?: string;
}

export function createEmptyBulkRow(defaultCategoryId = ''): BulkProductRow {
  return {
    rowKey: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    categoryId: defaultCategoryId,
    price: '',
    mrp: '',
    audience: 'unisex',
    themeLine: '',
    description: '',
    colours: '',
    stock: { S: '10', M: '10', L: '10', XL: '10' },
    fabric: '',
    gsm: '',
    fit: '',
    printMethod: '',
    washCare: '',
    country: 'India',
    vrindavan: false,
    publish: true,
    images: [],
    uploadState: 'idle',
  };
}

export function validateBulkRow(row: BulkProductRow): string[] {
  const issues: string[] = [];
  const name = row.name.trim();
  if (name.length < 2 || name.length > 120) issues.push('Name (2–120 chars)');
  if (!row.categoryId) issues.push('Category');
  const price = Number(row.price);
  if (!row.price || Number.isNaN(price) || price <= 0) issues.push('Selling Price > 0');
  const mrp = row.mrp.trim() ? Number(row.mrp) : price;
  if (Number.isNaN(mrp) || mrp < price) issues.push('MRP >= Price');
  const hasStock = BULK_SIZES.some((sz) => {
    const val = row.stock[sz]?.trim();
    return val !== '' && !Number.isNaN(Number(val)) && Number(val) >= 0 && Number(val) <= 10000;
  });
  if (!hasStock) issues.push('Stock for >= 1 size');
  return issues;
}

/** RFC-4180 compliant CSV parser handling quotes, escaped double-quotes, CRLF/LF & BOM. */
export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function matchCategoryId(raw: string, categories: AdminCategoryRow[]): string {
  const q = raw.trim().toLowerCase();
  if (!q) return '';
  const exact = categories.find(
    (c) => c.id.toLowerCase() === q || c.slug.toLowerCase() === q || c.label.toLowerCase() === q
  );
  if (exact) return exact.id;
  const fuzzy = categories.find(
    (c) => c.label.toLowerCase().includes(q) || q.includes(c.slug.toLowerCase())
  );
  return fuzzy?.id ?? '';
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  if (['true', 'yes', '1', 'y', 'live', 'published'].includes(v)) return true;
  if (['false', 'no', '0', 'n', 'draft', 'hidden'].includes(v)) return false;
  return fallback;
}

function parseAudience(raw: string | undefined): 'unisex' | 'men' | 'women' {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'men' || v === 'male') return 'men';
  if (v === 'women' || v === 'female') return 'women';
  return 'unisex';
}

export function parseCsvToBulkRows(csvText: string, categories: AdminCategoryRow[]): BulkProductRow[] {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return [];

  const headers = matrix[0].map(normalizeHeader);
  const idx = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const nameIdx = idx(['name', 'product_name', 'title']);
  const catIdx = idx(['category', 'category_slug', 'category_label', 'category_id']);
  const priceIdx = idx(['price', 'selling_price']);
  const mrpIdx = idx(['mrp', 'compare_at_price', 'original_price']);
  const audIdx = idx(['audience', 'fit_for', 'gender']);
  const themeIdx = idx(['theme_line', 'theme', 'subtitle', 'tagline']);
  const descIdx = idx(['description', 'desc', 'details']);
  const colIdx = idx(['colours', 'colors', 'colour', 'color']);
  const sIdx = idx(['stock_s', 's', 'size_s']);
  const mIdx = idx(['stock_m', 'm', 'size_m']);
  const lIdx = idx(['stock_l', 'l', 'size_l']);
  const xlIdx = idx(['stock_xl', 'xl', 'size_xl']);
  const fabIdx = idx(['fabric', 'material']);
  const gsmIdx = idx(['gsm']);
  const fitIdx = idx(['fit']);
  const printIdx = idx(['print_method', 'print']);
  const careIdx = idx(['wash_care', 'care']);
  const originIdx = idx(['country', 'country_of_origin', 'origin']);
  const vrindIdx = idx(['vrindavan', 'vrindavan_collection']);
  const pubIdx = idx(['publish', 'published', 'is_published', 'status']);

  return matrix.slice(1).map((cells) => {
    const get = (i: number) => (i >= 0 ? (cells[i] ?? '').trim() : '');
    const row = createEmptyBulkRow('');
    row.name = get(nameIdx);
    row.categoryId = matchCategoryId(get(catIdx), categories) || (categories[0]?.id ?? '');
    row.price = get(priceIdx).replace(/[^0-9.]/g, '');
    row.mrp = get(mrpIdx).replace(/[^0-9.]/g, '');
    row.audience = parseAudience(get(audIdx));
    row.themeLine = get(themeIdx);
    row.description = get(descIdx);
    row.colours = get(colIdx).replace(/[;|]/g, ', ');
    row.stock = {
      S: sIdx >= 0 ? get(sIdx).replace(/[^0-9]/g, '') : '',
      M: mIdx >= 0 ? get(mIdx).replace(/[^0-9]/g, '') : '',
      L: lIdx >= 0 ? get(lIdx).replace(/[^0-9]/g, '') : '',
      XL: xlIdx >= 0 ? get(xlIdx).replace(/[^0-9]/g, '') : '',
    };
    row.fabric = get(fabIdx);
    row.gsm = get(gsmIdx).replace(/[^0-9]/g, '');
    row.fit = get(fitIdx);
    row.printMethod = get(printIdx);
    row.washCare = get(careIdx);
    row.country = get(originIdx) || 'India';
    row.vrindavan = parseBool(get(vrindIdx), false);
    row.publish = parseBool(get(pubIdx), true);
    return row;
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildSampleBulkCsv(categories: AdminCategoryRow[]): string {
  const firstCat = categories[0]?.label ?? 'T-Shirts';
  const secondCat = categories[1]?.label ?? firstCat;
  const header = [
    'name',
    'category',
    'price',
    'mrp',
    'audience',
    'theme_line',
    'description',
    'colours',
    'stock_s',
    'stock_m',
    'stock_l',
    'stock_xl',
    'fabric',
    'gsm',
    'fit',
    'print_method',
    'wash_care',
    'country_of_origin',
    'vrindavan',
    'publish',
  ];
  const sampleRows = [
    [
      'Radha Rani Classic Tee',
      firstCat,
      '799',
      '999',
      'unisex',
      'Everyday devotion, softly spoken',
      'Breathable bio-washed devotional tee made for temple visits and daily wear.',
      'Ivory, White',
      '15',
      '25',
      '25',
      '15',
      '100% Combed Cotton',
      '220',
      'Regular Fit',
      'DTG',
      'Cold wash inside out',
      'India',
      'yes',
      'yes',
    ],
    [
      'Vrindavan Heritage Piece',
      secondCat,
      '1299',
      '1599',
      'unisex',
      'Sacred craft from Braj',
      'Crafted with subtle sacred motifs and fade-resistant devotional print.',
      'Maroon, Charcoal',
      '10',
      '20',
      '20',
      '10',
      'Combed Cotton',
      '240',
      'Oversized',
      'Screen Print',
      'Gentle wash, dry in shade',
      'India',
      'no',
      'no',
    ],
  ];
  return '\uFEFF' + [header, ...sampleRows].map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export async function createSingleBulkRow(row: BulkProductRow): Promise<{ ok: boolean; error?: string }> {
  const issues = validateBulkRow(row);
  if (issues.length > 0) {
    return { ok: false, error: `Missing or invalid: ${issues.join(', ')}` };
  }

  const price = Math.round(Number(row.price));
  const mrp = row.mrp.trim() ? Math.round(Number(row.mrp)) : price;
  const colours = row.colours
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c.length > 0)
    .slice(0, 8);
  const sizes = BULK_SIZES.filter((sz) => row.stock[sz].trim() !== '').map((sz) => ({
    size: sz,
    stock: Math.max(0, Math.min(10000, Math.round(Number(row.stock[sz])))),
  }));

  const seo = generateProductSeo({
    name: row.name.trim(),
    audience: row.audience,
    colours,
    fabric: row.fabric.trim(),
    gsm: row.gsm.trim(),
    fit: row.fit.trim(),
    printMethod: row.printMethod.trim(),
    themeLine: row.themeLine.trim(),
    description: row.description.trim(),
    price,
    mrp,
    vrindavan: row.vrindavan,
    imageCount: row.images.length,
  });

  const enrichedImages = row.images.slice(0, 8).map((img, idx) => ({
    ...img,
    alt_text:
      img.alt_text && img.alt_text !== row.name.trim()
        ? img.alt_text
        : generateProductImageAlt(
            {
              name: row.name.trim(),
              colours,
              fabric: row.fabric.trim(),
              gsm: row.gsm.trim(),
              fit: row.fit.trim(),
            },
            idx
          ),
  }));

  const { data, error } = await supabase.rpc('admin_create_product', {
    p_name: row.name.trim(),
    p_category_id: row.categoryId,
    p_price: price,
    p_mrp: mrp,
    p_colour: colours[0] ?? '',
    p_theme_line: row.themeLine.trim(),
    p_description: row.description.trim() || null,
    p_vrindavan: row.vrindavan,
    p_sizes: sizes,
    p_images: enrichedImages,
    p_colours: colours,
    p_audience: row.audience,
    p_design_story: '',
    p_shloka_text: '',
    p_shloka_transliteration: '',
    p_shloka_translation: '',
    p_shloka_source: '',
    p_fabric: row.fabric.trim(),
    p_gsm: row.gsm.trim() === '' ? null : Number(row.gsm),
    p_fit: row.fit.trim(),
    p_print_method: row.printMethod.trim(),
    p_wash_care: row.washCare.trim(),
    p_country_of_origin: row.country.trim() || 'India',
    p_quality_details: '',
  });

  if (error || !data) {
    return { ok: false, error: friendlyError(error) };
  }

  await supabase.rpc('admin_set_product_seo', {
    p_product_id: data,
    p_seo_title: seo.seoTitle,
    p_seo_description: seo.seoDescription,
    p_seo_keywords: seo.seoKeywords,
  });

  if (row.publish) {
    const pubRes = await supabase.rpc('admin_set_product_published', {
      p_product_id: data,
      p_published: true,
    });
    if (pubRes.error) {
      return { ok: false, error: `Created draft, publish failed: ${friendlyError(pubRes.error)}` };
    }
  }

  return { ok: true };
}
