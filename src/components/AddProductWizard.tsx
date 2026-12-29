import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  ExternalLink,
  ImagePlus,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { createMediaUrl } from '@/lib/content';
import { fetchAdminProductImages, uploadProductImage } from '@/lib/products';
import {
  buildSlugPreview,
  evaluateProductSeoAudit,
  generateProductImageAlt,
  generateProductSeo,
} from '@/lib/seoOptimizer';
import {
  friendlyError,
  formatMoney,
  type AdminCollectionRow,
  type AdminProductRow,
} from '@/lib/adminShared';

export interface WizardCategory {
  id: string;
  label: string;
}

const SIZE_OPTIONS = ['S', 'M', 'L', 'XL'] as const;
const DRAFT_KEY = 'shreeji_add_product_wizard_draft_v1';

const QUICK_COLOURS = [
  'Ivory',
  'White',
  'Maroon',
  'Black',
  'Gold',
  'Saffron',
  'Blush Pink',
  'Peacock Blue',
] as const;

const SPEC_PRESETS = [
  {
    label: '220 GSM Combed Tee',
    fabric: '100% Super Combed Cotton',
    gsm: '220',
    fit: 'Regular Fit',
    printMethod: 'DTG High-Definition',
    washCare: 'Cold wash inside out; do not iron print',
    qualityDetails: 'Bio-washed & pre-shrunk cotton with reinforced collar ribbing and fade-resistant devotional ink.',
  },
  {
    label: '240 GSM Oversized',
    fabric: 'Heavyweight Combed Cotton',
    gsm: '240',
    fit: 'Relaxed Oversized',
    printMethod: 'DTG & Puff Accent',
    washCare: 'Gentle cold wash inside out; dry in shade',
    qualityDetails: '240 GSM drop-shoulder knit, double-stitched seams, breathable all-season drape.',
  },
  {
    label: '320 GSM Fleece Hoodie',
    fabric: '100% Cotton Loop-Knit Fleece',
    gsm: '320',
    fit: 'Relaxed Comfort Fit',
    printMethod: 'High-Density DTF / Embroidery',
    washCare: 'Machine wash cold gentle cycle; tumble dry low',
    qualityDetails: 'Brushed soft interior fleece, double-lined hood, ribbed cuffs with zero pilling finish.',
  },
] as const;

interface WizardState {
  step: number;
  name: string;
  categoryId: string;
  audience: string;
  themeLine: string;
  colours: string[];
  pendingImages: { storage_path: string; alt_text: string }[];
  price: string;
  mrp: string;
  salePrice: string;
  saleStart: string;
  saleEnd: string;
  stock: Record<string, string>;
  variantStock: Record<string, string>;
  variantReasons: Record<string, string>;
  vrindavan: boolean;
  showInMenu: boolean;
  menuOrder: string;
  isFeatured: boolean;
  selectedCollections: string[];
  description: string;
  designStory: string;
  shlokaText: string;
  shlokaTranslit: string;
  shlokaTranslation: string;
  shlokaSource: string;
  fabric: string;
  gsm: string;
  fit: string;
  printMethod: string;
  washCare: string;
  country: string;
  qualityDetails: string;
  relatedIds: string[];
  reviewsEnabled: boolean;
  isPublished: boolean;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  seoAuto: boolean;
}

const EMPTY_WIZARD_STATE: WizardState = {
  step: 1,
  name: '',
  categoryId: '',
  audience: 'unisex',
  themeLine: '',
  colours: [],
  pendingImages: [],
  price: '',
  mrp: '',
  salePrice: '',
  saleStart: '',
  saleEnd: '',
  stock: { S: '', M: '', L: '', XL: '' },
  variantStock: {},
  variantReasons: {},
  vrindavan: false,
  showInMenu: false,
  menuOrder: '0',
  isFeatured: false,
  selectedCollections: [],
  description: '',
  designStory: '',
  shlokaText: '',
  shlokaTranslit: '',
  shlokaTranslation: '',
  shlokaSource: '',
  fabric: '',
  gsm: '',
  fit: '',
  printMethod: '',
  washCare: '',
  country: 'India',
  qualityDetails: '',
  relatedIds: [],
  reviewsEnabled: true,
  isPublished: true,
  seoTitle: '',
  seoDescription: '',
  seoKeywords: '',
  seoAuto: true,
};

const STEPS = [
  { id: 1, title: 'Basics & Photos' },
  { id: 2, title: 'Price, Stock & Collections' },
  { id: 3, title: 'Story & Specifications' },
  { id: 4, title: 'Preview & Save' },
] as const;

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildStateFromProduct(product: AdminProductRow): WizardState {
  const link =
    product.product_collections?.find((c) => c.show_in_menu || c.is_featured || c.menu_order > 0) ??
    product.product_collections?.[0];
  const variantStock: Record<string, string> = {};
  for (const v of product.product_variants ?? []) {
    variantStock[v.id] = String(v.stock);
  }
  return {
    ...EMPTY_WIZARD_STATE,
    step: 1,
    name: product.name,
    categoryId: product.category_id ?? '',
    audience: product.audience || 'unisex',
    themeLine: product.theme_line ?? '',
    colours: product.colours ?? [],
    pendingImages: product.image_url ? [{ storage_path: product.image_url, alt_text: product.name }] : [],
    price: String(product.price),
    mrp: String(product.mrp),
    salePrice: product.sale_price === null ? '' : String(product.sale_price),
    saleStart: product.sale_starts_at ? toLocalInput(product.sale_starts_at) : '',
    saleEnd: product.sale_ends_at ? toLocalInput(product.sale_ends_at) : '',
    variantStock,
    variantReasons: {},
    vrindavan: product.vrindavan_collection,
    showInMenu: link?.show_in_menu ?? false,
    menuOrder: String(link?.menu_order ?? 0),
    isFeatured: link?.is_featured ?? false,
    selectedCollections: (product.product_collections ?? []).map((c) => c.collection_id),
    description: product.description ?? '',
    designStory: product.design_story ?? '',
    shlokaText: product.shloka_text ?? '',
    shlokaTranslit: product.shloka_transliteration ?? '',
    shlokaTranslation: product.shloka_translation ?? '',
    shlokaSource: product.shloka_source ?? '',
    fabric: product.fabric ?? '',
    gsm: product.gsm === null ? '' : String(product.gsm),
    fit: product.fit ?? '',
    printMethod: product.print_method ?? '',
    washCare: product.wash_care ?? '',
    country: product.country_of_origin || 'India',
    qualityDetails: product.quality_details ?? '',
    relatedIds: product.related_product_ids ?? [],
    reviewsEnabled: product.reviews_enabled ?? true,
    isPublished: product.is_published,
    seoTitle: product.seo_title ?? '',
    seoDescription: product.seo_description ?? '',
    seoKeywords: product.seo_keywords ?? '',
    seoAuto: !product.seo_title && !product.seo_description,
  };
}

export function buildDuplicateSeed(product: AdminProductRow): Partial<WizardState> {
  const stock: Record<string, string> = { S: '', M: '', L: '', XL: '' };
  for (const v of product.product_variants ?? []) {
    if (v.size in stock) stock[v.size] = String(v.stock);
  }
  return {
    step: 1,
    name: `${product.name} (Copy)`.slice(0, 120),
    categoryId: product.category_id ?? '',
    audience: product.audience || 'unisex',
    themeLine: product.theme_line ?? '',
    colours: product.colours ?? [],
    pendingImages: [],
    price: String(product.price),
    mrp: String(product.mrp),
    stock,
    vrindavan: product.vrindavan_collection,
    selectedCollections: (product.product_collections ?? []).map((c) => c.collection_id),
    description: product.description ?? '',
    designStory: product.design_story ?? '',
    shlokaText: product.shloka_text ?? '',
    shlokaTranslit: product.shloka_transliteration ?? '',
    shlokaTranslation: product.shloka_translation ?? '',
    shlokaSource: product.shloka_source ?? '',
    fabric: product.fabric ?? '',
    gsm: product.gsm === null ? '' : String(product.gsm),
    fit: product.fit ?? '',
    printMethod: product.print_method ?? '',
    washCare: product.wash_care ?? '',
    country: product.country_of_origin || 'India',
    qualityDetails: product.quality_details ?? '',
    relatedIds: product.related_product_ids ?? [],
    reviewsEnabled: product.reviews_enabled ?? true,
    isPublished: false,
  };
}

interface StockHistoryRow {
  id: string;
  old_stock: number;
  new_stock: number;
  delta: number;
  reason: string | null;
  created_at: string;
}

function ProductWizardBody({
  mode,
  product,
  categories,
  collections = [],
  allProducts = [],
  draft,
  patch,
  onResetDraft,
  savedAt,
  onClose,
  onSaved,
  onDeleteRequest,
  onArchiveToggle,
}: {
  mode: 'create' | 'edit';
  product?: AdminProductRow;
  categories: WizardCategory[];
  collections?: AdminCollectionRow[];
  allProducts?: AdminProductRow[];
  draft: WizardState;
  patch: (u: Partial<WizardState>) => void;
  onResetDraft?: () => void;
  savedAt?: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onDeleteRequest?: () => void;
  onArchiveToggle?: () => Promise<void>;
}) {
  const [colourInput, setColourInput] = useState('');
  const [bulkStockFill, setBulkStockFill] = useState('25');
  const [imageBusy, setImageBusy] = useState(false);
  const [imagesLoading, setImagesLoading] = useState(mode === 'edit');
  const [dropActive, setDropActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [relatedSearch, setRelatedSearch] = useState('');
  const [historyByVariant, setHistoryByVariant] = useState<Record<string, StockHistoryRow[]>>({});

  useEffect(() => {
    if (mode !== 'edit' || !product) return;
    let cancelled = false;
    setImagesLoading(true);
    fetchAdminProductImages(product.id)
      .then((rows) => {
        if (!cancelled) {
          patch({
            pendingImages: rows.map((r) => ({ storage_path: r.storage_path, alt_text: r.alt_text || product.name })),
          });
        }
      })
      .catch(() => {
        // fallback retains image_url preview already seeded
      })
      .finally(() => {
        if (!cancelled) setImagesLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, product?.id]);

  const addImageFiles = async (list: FileList) => {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    if (draft.pendingImages.length + incoming.length > 8) {
      setError('A product can have at most 8 photos.');
      return;
    }
    setImageBusy(true);
    setError(null);
    const resultImages: { storage_path: string; alt_text: string }[] = [...draft.pendingImages];
    for (const file of incoming) {
      try {
        const result = await uploadProductImage(file, draft.name || product?.name || 'product');
        const nextIdx = resultImages.length;
        const catObj = categories.find((c) => c.id === draft.categoryId);
        const autoAlt = generateProductImageAlt(
          {
            name: draft.name || product?.name || 'SHREEJI Piece',
            categoryLabel: catObj?.label,
            colours: draft.colours,
            fabric: draft.fabric,
            gsm: draft.gsm,
            fit: draft.fit,
          },
          nextIdx
        );
        resultImages.push({ storage_path: result.path, alt_text: autoAlt });
      } catch (e) {
        setError(e instanceof Error ? e.message : friendlyError());
        break;
      }
    }
    patch({ pendingImages: resultImages });
    setImageBusy(false);
  };

  const moveImage = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= draft.pendingImages.length) return;
    const copy = [...draft.pendingImages];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    patch({ pendingImages: copy });
  };

  const makeMainImage = (index: number) => {
    if (index <= 0 || index >= draft.pendingImages.length) return;
    const copy = [...draft.pendingImages];
    const [chosen] = copy.splice(index, 1);
    patch({ pendingImages: [chosen, ...copy] });
  };

  const addColourValue = (raw: string) => {
    const v = raw.trim();
    if (!v || draft.colours.length >= 8) return;
    if (draft.colours.some((c) => c.toLowerCase() === v.toLowerCase())) return;
    patch({ colours: [...draft.colours, v] });
  };

  const loadVariantHistory = async (variantId: string) => {
    const { data, error: hErr } = await supabase
      .from('stock_history')
      .select('id, old_stock, new_stock, delta, reason, created_at')
      .eq('variant_id', variantId)
      .order('created_at', { ascending: false })
      .limit(5);
    if (hErr) {
      setError(friendlyError(hErr));
      return;
    }
    setHistoryByVariant((prev) => ({ ...prev, [variantId]: (data ?? []) as StockHistoryRow[] }));
  };

  const step1Valid =
    mode === 'edit'
      ? draft.name.trim().length >= 2
      : draft.name.trim().length >= 2 && Boolean(draft.categoryId);

  const numericPrice = Number(draft.price);
  const numericMrp = draft.mrp.trim() === '' ? numericPrice : Number(draft.mrp);
  const numericSale = draft.salePrice.trim() === '' ? null : Number(draft.salePrice);

  const step2Valid =
    !Number.isNaN(numericPrice) &&
    numericPrice > 0 &&
    !Number.isNaN(numericMrp) &&
    numericMrp >= numericPrice &&
    (numericSale === null || (!Number.isNaN(numericSale) && numericSale > 0 && numericSale < numericPrice)) &&
    (mode === 'edit' || SIZE_OPTIONS.some((s) => draft.stock[s] !== '' && Number(draft.stock[s]) >= 0));

  const discountPct =
    numericMrp > numericPrice && numericPrice > 0
      ? Math.round(((numericMrp - numericPrice) / numericMrp) * 100)
      : 0;

  const submitWizard = async (publishOverride?: boolean) => {
    if (!step1Valid) {
      patch({ step: 1 });
      setError(
        mode === 'create'
          ? 'Enter a product name (2–120 chars) and select a category.'
          : 'Enter a valid product name (2–120 chars).'
      );
      return;
    }
    if (!step2Valid) {
      patch({ step: 2 });
      setError('Check Selling Price (> 0), MRP (>= Selling Price), Sale Price (< Selling Price), and size stocks.');
      return;
    }

    setBusy(true);
    setError(null);

    const publishState = publishOverride ?? draft.isPublished;
    const colourList = draft.colours.map((c) => c.trim()).filter(Boolean);

    if (mode === 'create') {
      const sizes = SIZE_OPTIONS.filter((s) => draft.stock[s] !== '').map((s) => ({
        size: s,
        stock: Math.max(0, Math.min(10000, Math.round(Number(draft.stock[s] || 0)))),
      }));

      const enrichedImages = draft.pendingImages.map((img, idx) => ({
        storage_path: img.storage_path,
        alt_text:
          img.alt_text && img.alt_text !== draft.name.trim()
            ? img.alt_text
            : generateProductImageAlt(
                {
                  name: draft.name.trim(),
                  categoryLabel: catLabel,
                  colours: colourList,
                  fabric: draft.fabric,
                  gsm: draft.gsm,
                  fit: draft.fit,
                },
                idx
              ),
      }));

      const { data: newId, error: rpcError } = await supabase.rpc('admin_create_product', {
        p_name: draft.name.trim(),
        p_category_id: draft.categoryId,
        p_price: Math.round(numericPrice),
        p_mrp: Math.round(numericMrp),
        p_colour: colourList[0] ?? '',
        p_theme_line: draft.themeLine.trim(),
        p_description: draft.description.trim() || null,
        p_vrindavan: draft.vrindavan,
        p_sizes: sizes,
        p_images: enrichedImages,
        p_colours: colourList,
        p_audience: draft.audience,
        p_design_story: draft.designStory.trim(),
        p_shloka_text: draft.shlokaText.trim(),
        p_shloka_transliteration: draft.shlokaTranslit.trim(),
        p_shloka_translation: draft.shlokaTranslation.trim(),
        p_shloka_source: draft.shlokaSource.trim(),
        p_fabric: draft.fabric.trim(),
        p_gsm: draft.gsm.trim() === '' ? null : Number(draft.gsm),
        p_fit: draft.fit.trim(),
        p_print_method: draft.printMethod.trim(),
        p_wash_care: draft.washCare.trim(),
        p_country_of_origin: draft.country.trim() || 'India',
        p_quality_details: draft.qualityDetails.trim(),
        p_related_product_ids: draft.relatedIds,
      });

      if (rpcError || !newId) {
        setBusy(false);
        setError(friendlyError(rpcError));
        return;
      }

      await supabase.rpc('admin_set_product_seo', {
        p_product_id: newId,
        p_seo_title: effectiveSeoTitle,
        p_seo_description: effectiveSeoDesc,
        p_seo_keywords: effectiveSeoKeywords,
      });

      if (numericSale !== null) {
        const saleCreateRes = await supabase.rpc('admin_set_sale_price', {
          p_product_id: newId,
          p_sale_price: Math.round(numericSale),
          p_sale_starts_at: draft.saleStart ? new Date(draft.saleStart).toISOString() : null,
          p_sale_ends_at: draft.saleEnd ? new Date(draft.saleEnd).toISOString() : null,
        });
        if (saleCreateRes.error) {
          setBusy(false);
          setError(friendlyError(saleCreateRes.error));
          return;
        }
      }

      if (draft.selectedCollections.length > 0) {
        const colCreateRes = await supabase.rpc('admin_set_product_collections', {
          p_product_id: newId,
          p_collection_ids: draft.selectedCollections,
        });
        if (colCreateRes.error) {
          setBusy(false);
          setError(friendlyError(colCreateRes.error));
          return;
        }
      }

      if (draft.vrindavan || draft.showInMenu || draft.isFeatured) {
        const menuCreateRes = await supabase.rpc('admin_update_vrindavan_menu', {
          p_product_id: newId,
          p_show_in_menu: draft.showInMenu,
          p_menu_order: Number(draft.menuOrder || 0),
          p_is_featured: draft.isFeatured,
        });
        if (menuCreateRes.error) {
          setBusy(false);
          setError(friendlyError(menuCreateRes.error));
          return;
        }
      }

      if (!draft.reviewsEnabled) {
        await supabase.rpc('admin_toggle_product_reviews', { p_product_id: newId, p_enabled: false });
      }

      if (publishState) {
        const pubRes = await supabase.rpc('admin_set_product_published', { p_product_id: newId, p_published: true });
        if (pubRes.error) {
          setBusy(false);
          setError(friendlyError(pubRes.error));
          return;
        }
      }

      setBusy(false);
      onResetDraft?.();
      onSaved(
        publishState
          ? `"${draft.name.trim()}" created & published live on the store!`
          : `"${draft.name.trim()}" saved as Draft (unpublished) — publish anytime from Catalogue.`
      );
      return;
    }

    // EDIT MODE — persist every changed facet in one atomic wizard save
    if (!product) {
      setBusy(false);
      return;
    }

    const { error: updateErr } = await supabase.rpc('admin_update_product', {
      p_product_id: product.id,
      p_name: draft.name.trim(),
      p_price: Math.round(numericPrice),
      p_mrp: Math.round(numericMrp),
      p_is_published: publishState,
      p_vrindavan_collection: draft.vrindavan,
      p_colours: colourList,
      p_audience: draft.audience,
      p_theme_line: draft.themeLine,
      p_description: draft.description,
      p_design_story: draft.designStory,
      p_shloka_text: draft.shlokaText,
      p_shloka_transliteration: draft.shlokaTranslit,
      p_shloka_translation: draft.shlokaTranslation,
      p_shloka_source: draft.shlokaSource,
      p_fabric: draft.fabric,
      p_gsm: draft.gsm.trim() === '' ? null : Number(draft.gsm),
      p_fit: draft.fit,
      p_print_method: draft.printMethod,
      p_wash_care: draft.washCare,
      p_country_of_origin: draft.country,
      p_quality_details: draft.qualityDetails,
      p_related_product_ids: draft.relatedIds,
    });
    if (updateErr) {
      setBusy(false);
      setError(friendlyError(updateErr));
      return;
    }

    const saleRes = await supabase.rpc('admin_set_sale_price', {
      p_product_id: product.id,
      p_sale_price: numericSale === null ? null : Math.round(numericSale),
      p_sale_starts_at: numericSale !== null && draft.saleStart ? new Date(draft.saleStart).toISOString() : null,
      p_sale_ends_at: numericSale !== null && draft.saleEnd ? new Date(draft.saleEnd).toISOString() : null,
    });
    if (saleRes.error) {
      setBusy(false);
      setError(friendlyError(saleRes.error));
      return;
    }

    const colRes = await supabase.rpc('admin_set_product_collections', {
      p_product_id: product.id,
      p_collection_ids: draft.selectedCollections,
    });
    if (colRes.error) {
      setBusy(false);
      setError(friendlyError(colRes.error));
      return;
    }

    const vrindavanCol = collections.find((c) => c.slug === 'vrindavan');
    const inVrindavan =
      draft.vrindavan ||
      draft.showInMenu ||
      draft.isFeatured ||
      (vrindavanCol ? draft.selectedCollections.includes(vrindavanCol.id) : false);
    if (inVrindavan) {
      const menuRes = await supabase.rpc('admin_update_vrindavan_menu', {
        p_product_id: product.id,
        p_show_in_menu: draft.showInMenu,
        p_menu_order: Number(draft.menuOrder || 0),
        p_is_featured: draft.isFeatured,
      });
      if (menuRes.error) {
        setBusy(false);
        setError(friendlyError(menuRes.error));
        return;
      }
    }

    if (!imagesLoading) {
      const imgRes = await supabase.rpc('admin_set_product_images', {
        p_product_id: product.id,
        p_images: draft.pendingImages.map((img, i) => ({
          storage_path: img.storage_path,
          alt_text:
            img.alt_text && img.alt_text !== draft.name.trim()
              ? img.alt_text
              : generateProductImageAlt(
                  {
                    name: draft.name.trim(),
                    categoryLabel: catLabel,
                    colours: colourList,
                    fabric: draft.fabric,
                    gsm: draft.gsm,
                    fit: draft.fit,
                  },
                  i
                ),
          sort_order: i,
        })),
      });
      if (imgRes.error) {
        setBusy(false);
        setError(friendlyError(imgRes.error));
        return;
      }
    }

    await supabase.rpc('admin_set_product_seo', {
      p_product_id: product.id,
      p_seo_title: effectiveSeoTitle,
      p_seo_description: effectiveSeoDesc,
      p_seo_keywords: effectiveSeoKeywords,
    });

    if (draft.reviewsEnabled !== (product.reviews_enabled ?? true)) {
      await supabase.rpc('admin_toggle_product_reviews', {
        p_product_id: product.id,
        p_enabled: draft.reviewsEnabled,
      });
    }

    for (const variant of product.product_variants ?? []) {
      const nextStockRaw = draft.variantStock[variant.id];
      const nextStock = Number(nextStockRaw);
      if (nextStockRaw !== undefined && !Number.isNaN(nextStock) && nextStock !== variant.stock) {
        const stockRes = await supabase.rpc('admin_adjust_stock', {
          p_variant_id: variant.id,
          p_new_stock: Math.max(0, Math.min(10000, Math.round(nextStock))),
          p_reason: draft.variantReasons[variant.id]?.trim() || 'Updated in Edit Wizard',
        });
        if (stockRes.error) {
          setBusy(false);
          setError(friendlyError(stockRes.error));
          return;
        }
      }
    }

    setBusy(false);
    onSaved(`Saved all updates for "${draft.name.trim()}"!`);
  };

  const catLabel =
    categories.find((c) => c.id === draft.categoryId)?.label ??
    (mode === 'edit' ? 'Assigned Category' : 'Category');

  const computedSeo = useMemo(
    () =>
      generateProductSeo({
        name: draft.name,
        categoryLabel: catLabel,
        audience: draft.audience,
        colours: draft.colours,
        fabric: draft.fabric,
        gsm: draft.gsm,
        fit: draft.fit,
        printMethod: draft.printMethod,
        themeLine: draft.themeLine,
        description: draft.description,
        price: draft.price,
        mrp: draft.mrp,
        vrindavan: draft.vrindavan,
        slug: product?.slug ?? buildSlugPreview(draft.name),
        imageCount: draft.pendingImages.length,
        hasCustomAlt: draft.pendingImages.length > 0,
      }),
    [
      draft.name,
      catLabel,
      draft.audience,
      draft.colours,
      draft.fabric,
      draft.gsm,
      draft.fit,
      draft.printMethod,
      draft.themeLine,
      draft.description,
      draft.price,
      draft.mrp,
      draft.vrindavan,
      product?.slug,
      draft.pendingImages.length,
    ]
  );

  const effectiveSeoTitle = (draft.seoAuto ? computedSeo.seoTitle : draft.seoTitle) || computedSeo.seoTitle;
  const effectiveSeoDesc =
    (draft.seoAuto ? computedSeo.seoDescription : draft.seoDescription) || computedSeo.seoDescription;
  const effectiveSeoKeywords =
    (draft.seoAuto ? computedSeo.seoKeywords : draft.seoKeywords) || computedSeo.seoKeywords;

  const liveSeoChecks = useMemo(
    () =>
      evaluateProductSeoAudit({
        name: draft.name,
        seoTitle: effectiveSeoTitle,
        seoDescription: effectiveSeoDesc,
        seoKeywords: effectiveSeoKeywords,
        imageCount: draft.pendingImages.length,
        hasCustomAlt: draft.pendingImages.every((img) => Boolean(img.alt_text.trim())),
        fabric: draft.fabric,
        gsm: draft.gsm,
        description: draft.description,
      }),
    [
      draft.name,
      effectiveSeoTitle,
      effectiveSeoDesc,
      effectiveSeoKeywords,
      draft.pendingImages,
      draft.fabric,
      draft.gsm,
      draft.description,
    ]
  );
  const liveSeoScore = Math.round(
    (liveSeoChecks.filter((c) => c.passed).length / liveSeoChecks.length) * 100
  );

  const applySpecialistSeoNow = () => {
    const updatedImages = draft.pendingImages.map((img, idx) => ({
      ...img,
      alt_text: generateProductImageAlt(
        {
          name: draft.name || product?.name || 'SHREEJI Piece',
          categoryLabel: catLabel,
          colours: draft.colours,
          fabric: draft.fabric,
          gsm: draft.gsm,
          fit: draft.fit,
        },
        idx
      ),
    }));
    patch({
      seoTitle: computedSeo.seoTitle,
      seoDescription: computedSeo.seoDescription,
      seoKeywords: computedSeo.seoKeywords,
      seoAuto: false,
      pendingImages: updatedImages,
    });
  };

  const relatedCandidates = useMemo(() => {
    const others = allProducts.filter((p) => p.id !== product?.id && p.status !== 'archived');
    const q = relatedSearch.trim().toLowerCase();
    if (!q) return others;
    return others.filter((p) => p.name.toLowerCase().includes(q));
  }, [allProducts, product?.id, relatedSearch]);

  const totalEditStock =
    mode === 'edit' && product
      ? (product.product_variants ?? []).reduce((sum, v) => sum + Number(draft.variantStock[v.id] ?? v.stock), 0)
      : SIZE_OPTIONS.reduce((sum, s) => sum + (draft.stock[s] === '' ? 0 : Number(draft.stock[s] || 0)), 0);

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-gold-700">
            Step {draft.step} of 4 · {STEPS[draft.step - 1].title}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <h2 className="truncate font-heading text-lg font-bold text-slate-900 sm:text-xl">
              {mode === 'edit' ? `Edit Product: ${product?.name}` : 'New Product Wizard'}
            </h2>
            {mode === 'edit' && product && (
              <>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-semibold ${
                    product.status === 'archived'
                      ? 'bg-rose-100 text-rose-700'
                      : draft.isPublished
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {product.status === 'archived' ? 'Archived' : draft.isPublished ? 'Published' : 'Draft'}
                </span>
                {product.is_published && product.status !== 'archived' && (
                  <a
                    href={`/products/${product.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#64152F] hover:underline"
                  >
                    View Live <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'create' && savedAt && (
            <span className="hidden text-[0.68rem] text-slate-400 sm:inline">Draft autosaved {savedAt}</span>
          )}
          {mode === 'create' && onResetDraft && (
            <button
              type="button"
              onClick={onResetDraft}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" /> Clear Draft
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close wizard"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Stepper Bar */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Wizard steps">
        {STEPS.map((s) => {
          const active = draft.step === s.id;
          const completed = mode === 'create' ? draft.step > s.id : false;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => patch({ step: s.id })}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#64152F] bg-[#64152F] text-white'
                    : completed
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold ${
                    active ? 'bg-white text-[#64152F]' : completed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {completed ? <Check className="h-3 w-3" /> : s.id}
                </span>
                <span className="truncate">{s.title}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {/* STEP 1: Basics & Photos */}
      {draft.step === 1 && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Product Name *
              <input
                value={draft.name}
                maxLength={120}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="e.g. Radha Rani Classic White Tee"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
            {mode === 'create' ? (
              <label className="text-xs font-semibold text-slate-700">
                Category *
                <select
                  value={draft.categoryId}
                  onChange={(e) => patch({ categoryId: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
                >
                  <option value="">Choose category…</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="text-xs font-semibold text-slate-700">
                Category &amp; URL Slug
                <div className="mt-1 flex min-h-[42px] items-center justify-between rounded-lg border border-slate-200 bg-slate-100 px-3 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">{catLabel}</span>
                  <span className="font-mono text-[0.68rem] text-slate-500">/{product?.slug}</span>
                </div>
              </div>
            )}

            <label className="text-xs font-semibold text-slate-700">
              Fit / Audience
              <select
                value={draft.audience}
                onChange={(e) => patch({ audience: e.target.value })}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              >
                <option value="unisex">Unisex (default)</option>
                <option value="men">Men</option>
                <option value="women">Women</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Short Theme Line
              <input
                value={draft.themeLine}
                maxLength={120}
                onChange={(e) => patch({ themeLine: e.target.value })}
                placeholder="e.g. Everyday devotion, softly spoken"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
          </div>

          {/* Colours with 1-click quick chips */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-xs font-semibold text-slate-800">Colours ({draft.colours.length}/8)</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_COLOURS.map((preset) => {
                const selected = draft.colours.some((c) => c.toLowerCase() === preset.toLowerCase());
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      if (selected) patch({ colours: draft.colours.filter((c) => c.toLowerCase() !== preset.toLowerCase()) });
                      else addColourValue(preset);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold transition-colors ${
                      selected
                        ? 'border-[#64152F] bg-[#64152F] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {selected ? `✓ ${preset}` : `+ ${preset}`}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                value={colourInput}
                onChange={(e) => setColourInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addColourValue(colourInput);
                    setColourInput('');
                  }
                }}
                placeholder="Or type custom colour (e.g. Vrindavan Cream) & press Enter"
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
              />
              <button
                type="button"
                disabled={draft.colours.length >= 8}
                onClick={() => {
                  addColourValue(colourInput);
                  setColourInput('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Add
              </button>
            </div>
            {draft.colours.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {draft.colours.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1 rounded-full border border-gold-400/50 bg-[#FFF9F1] px-2.5 py-1 text-xs font-medium text-[#64152F]"
                  >
                    {c}
                    <button
                      type="button"
                      onClick={() => patch({ colours: draft.colours.filter((x) => x !== c) })}
                      aria-label={`Remove ${c}`}
                      className="text-rose-600 hover:text-rose-800"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Drag-and-drop & Reorderable Gallery */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Product Photos ({draft.pendingImages.length}/8)
                </p>
                <p className="text-[0.68rem] text-slate-500">
                  Photo #1 is the Main store card image; Photo #2 shows on hover. Drag files here or click Upload.
                </p>
              </div>
            </div>

            {imagesLoading ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading saved gallery photos…
              </p>
            ) : (
              <>
                {draft.pendingImages.length > 0 && (
                  <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {draft.pendingImages.map((img, i) => (
                      <li
                        key={`${img.storage_path}-${i}`}
                        className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5 shadow-sm"
                      >
                        <div className="relative aspect-[4/5] w-full overflow-hidden rounded bg-ivory-200">
                          <img
                            src={createMediaUrl(img.storage_path)}
                            alt={img.alt_text || `Photo ${i + 1}`}
                            className="h-full w-full object-cover"
                          />
                          {i === 0 && (
                            <span className="absolute left-1.5 top-1.5 rounded bg-[#64152F] px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-white">
                              Main
                            </span>
                          )}
                          {i === 1 && (
                            <span className="absolute left-1.5 top-1.5 rounded bg-slate-800/85 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-white">
                              Hover
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1 text-[0.65rem]">
                          <div className="flex items-center gap-1">
                            {i > 0 && (
                              <button
                                type="button"
                                onClick={() => moveImage(i, -1)}
                                title="Move left"
                                aria-label={`Move photo ${i + 1} earlier`}
                                className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                              >
                                <ArrowLeft className="h-3 w-3" />
                              </button>
                            )}
                            {i < draft.pendingImages.length - 1 && (
                              <button
                                type="button"
                                onClick={() => moveImage(i, 1)}
                                title="Move right"
                                aria-label={`Move photo ${i + 1} later`}
                                className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-100"
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            )}
                            {i > 0 && (
                              <button
                                type="button"
                                onClick={() => makeMainImage(i)}
                                title="Set as Main"
                                className="inline-flex items-center gap-0.5 rounded border border-gold-400/50 bg-[#FFF9F1] px-1.5 py-0.5 font-semibold text-[#64152F] hover:bg-gold-100"
                              >
                                <Star className="h-2.5 w-2.5" /> Main
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => patch({ pendingImages: draft.pendingImages.filter((_, idx) => idx !== i) })}
                            aria-label={`Remove photo ${i + 1}`}
                            className="font-semibold text-rose-600 hover:text-rose-800"
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {draft.pendingImages.length < 8 && (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropActive(true);
                    }}
                    onDragLeave={() => setDropActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDropActive(false);
                      if (e.dataTransfer.files?.length) void addImageFiles(e.dataTransfer.files);
                    }}
                    className={`mt-3 flex min-h-[76px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-3 text-center transition-colors ${
                      dropActive
                        ? 'border-[#64152F] bg-[#FFF9F1]'
                        : 'border-slate-300 bg-white hover:border-[#64152F]/60 hover:bg-slate-50'
                    }`}
                  >
                    <ImagePlus className="h-5 w-5 text-[#64152F]" aria-hidden="true" />
                    <span className="mt-1 text-xs font-semibold text-slate-700">
                      {imageBusy ? 'Uploading photos…' : 'Drop photos here or click to browse (JPG, PNG, WebP · up to 8)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      disabled={imageBusy}
                      onChange={(e) => {
                        if (e.target.files) void addImageFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Pricing, Stock & Collections */}
      {draft.step === 2 && (
        <div className="space-y-5">
          {/* Pricing + Discount Preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                <Tag className="h-3.5 w-3.5 text-[#64152F]" /> Pricing &amp; Scheduled Sale
              </p>
              {discountPct > 0 && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[0.68rem] font-bold text-emerald-800">
                  {discountPct}% off MRP (Save ₹{(numericMrp - numericPrice).toLocaleString('en-IN')})
                </span>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">
                Selling Price (₹) *
                <input
                  type="number"
                  min={1}
                  value={draft.price}
                  onChange={(e) => patch({ price: e.target.value })}
                  placeholder="799"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                MRP (₹) — leave blank to match Selling Price
                <input
                  type="number"
                  min={0}
                  value={draft.mrp}
                  onChange={(e) => patch({ mrp: e.target.value })}
                  placeholder="999"
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                />
              </label>
            </div>

            <div className="grid gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700">
                Festive / Sale Price (₹, optional)
                <input
                  type="number"
                  min={0}
                  value={draft.salePrice}
                  onChange={(e) => patch({ salePrice: e.target.value })}
                  placeholder="Must be < Selling Price"
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Sale Starts (optional)
                <input
                  type="datetime-local"
                  value={draft.saleStart}
                  onChange={(e) => patch({ saleStart: e.target.value })}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Sale Ends (optional)
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="datetime-local"
                    value={draft.saleEnd}
                    onChange={(e) => patch({ saleEnd: e.target.value })}
                    className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                  />
                  {draft.salePrice && (
                    <button
                      type="button"
                      onClick={() => patch({ salePrice: '', saleStart: '', saleEnd: '' })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 text-[0.68rem] font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </label>
            </div>
          </div>

          {/* Inventory & Sizes */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Sizes &amp; Inventory ({totalEditStock} pcs total)
                </p>
                <p className="text-[0.68rem] text-slate-500">
                  {mode === 'create'
                    ? 'Enter stock per size (leave a size empty to skip it).'
                    : 'Update stock quantities below — changes are logged automatically in Stock History.'}
                </p>
              </div>
              {mode === 'create' && (
                <div className="flex items-center gap-1.5 text-xs">
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={bulkStockFill}
                    onChange={(e) => setBulkStockFill(e.target.value)}
                    aria-label="Fill stock for all sizes"
                    className="h-8 w-16 rounded border border-slate-300 bg-white px-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patch({
                        stock: {
                          S: bulkStockFill,
                          M: bulkStockFill,
                          L: bulkStockFill,
                          XL: bulkStockFill,
                        },
                      })
                    }
                    className="h-8 rounded-lg bg-slate-800 px-3 text-[0.68rem] font-bold text-white hover:bg-slate-700"
                  >
                    Fill All Sizes
                  </button>
                </div>
              )}
            </div>

            {mode === 'create' ? (
              <div className="grid max-w-lg grid-cols-4 gap-3">
                {SIZE_OPTIONS.map((sz) => (
                  <label key={sz} className="text-xs font-semibold text-slate-700">
                    Size {sz}
                    <input
                      type="number"
                      min={0}
                      max={10000}
                      value={draft.stock[sz] ?? ''}
                      onChange={(e) => patch({ stock: { ...draft.stock, [sz]: e.target.value } })}
                      placeholder="—"
                      className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-900"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(product?.product_variants ?? []).map((v) => {
                  const val = Number(draft.variantStock[v.id] ?? v.stock);
                  const isOut = val <= 0;
                  const isLow = val > 0 && val <= 10;
                  const hist = historyByVariant[v.id];
                  return (
                    <div
                      key={v.id}
                      className={`rounded-lg border p-3 ${
                        isOut
                          ? 'border-rose-300 bg-rose-50/70'
                          : isLow
                            ? 'border-amber-300 bg-amber-50/70'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900">Size {v.size}</span>
                        {isOut ? (
                          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-white">
                            Out
                          </span>
                        ) : isLow ? (
                          <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-amber-950">
                            Low
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-emerald-800">
                            In Stock
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[0.65rem] text-slate-500">{v.sku}</p>
                      <label className="mt-2 block text-[0.65rem] font-semibold text-slate-600">
                        Quantity
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          value={draft.variantStock[v.id] ?? String(v.stock)}
                          onChange={(e) =>
                            patch({ variantStock: { ...draft.variantStock, [v.id]: e.target.value } })
                          }
                          className="mt-0.5 h-9 w-full rounded border border-slate-300 bg-white px-2 text-sm text-slate-900"
                        />
                      </label>
                      <input
                        value={draft.variantReasons[v.id] ?? ''}
                        onChange={(e) =>
                          patch({ variantReasons: { ...draft.variantReasons, [v.id]: e.target.value } })
                        }
                        maxLength={200}
                        placeholder="Reason (if changing stock)"
                        className="mt-1.5 h-8 w-full rounded border border-slate-200 bg-white px-2 text-[0.68rem] text-slate-800"
                      />
                      {hist === undefined ? (
                        <button
                          type="button"
                          onClick={() => void loadVariantHistory(v.id)}
                          className="mt-2 text-[0.65rem] font-semibold text-[#64152F] hover:underline"
                        >
                          Stock History
                        </button>
                      ) : hist.length === 0 ? (
                        <p className="mt-2 text-[0.65rem] italic text-slate-500">No changes logged yet.</p>
                      ) : (
                        <ul className="mt-2 space-y-0.5 text-[0.62rem] text-slate-600">
                          {hist.map((entry) => (
                            <li key={entry.id}>
                              {entry.old_stock} → {entry.new_stock} ({entry.delta > 0 ? `+${entry.delta}` : entry.delta})
                              {entry.reason ? ` · ${entry.reason}` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collections & Vrindavan Menu */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
              <Layers className="h-3.5 w-3.5 text-[#64152F]" /> Collections &amp; Menu Placement
            </p>
            {collections.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {collections.map((c) => {
                  const checked = draft.selectedCollections.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        checked
                          ? 'border-[#64152F] bg-[#FFF9F1] text-[#64152F]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          patch({
                            selectedCollections: e.target.checked
                              ? [...draft.selectedCollections, c.id]
                              : draft.selectedCollections.filter((id) => id !== c.id),
                          })
                        }
                        className="accent-[#64152F]"
                      />
                      {c.label}
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 border-t border-slate-200/80 pt-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.vrindavan}
                  onChange={(e) => patch({ vrindavan: e.target.checked })}
                  className="accent-[#64152F]"
                />
                Include in Vrindavan Collection
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.showInMenu}
                  onChange={(e) => patch({ showInMenu: e.target.checked })}
                  className="accent-[#64152F]"
                />
                Show in Vrindavan top menu
              </label>
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                Position
                <input
                  type="number"
                  min={0}
                  value={draft.menuOrder}
                  onChange={(e) => patch({ menuOrder: e.target.value })}
                  className="h-8 w-16 rounded border border-slate-300 bg-white px-2 text-xs"
                />
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.isFeatured}
                  onChange={(e) => patch({ isFeatured: e.target.checked })}
                  className="accent-[#64152F]"
                />
                Featured highlight
              </label>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Story, Specs & Product Discovery */}
      {draft.step === 3 && (
        <div className="space-y-4">
          {/* Quick Spec Presets */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gold-400/35 bg-[#FFF9F1] px-3.5 py-2.5">
            <span className="text-[0.68rem] font-bold uppercase tracking-wider text-gold-700">
              Quick Fill Specs:
            </span>
            {SPEC_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  patch({
                    fabric: preset.fabric,
                    gsm: preset.gsm,
                    fit: preset.fit,
                    printMethod: preset.printMethod,
                    washCare: preset.washCare,
                    qualityDetails: draft.qualityDetails.trim() ? draft.qualityDetails : preset.qualityDetails,
                  })
                }
                className="rounded-full border border-[#64152F]/25 bg-white px-2.5 py-1 text-[0.68rem] font-semibold text-[#64152F] hover:bg-[#64152F] hover:text-white"
              >
                + {preset.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Product Description (leave blank to use Website Settings default description)
              <textarea
                rows={2}
                maxLength={2000}
                value={draft.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="Describe comfort, fit, occasion, and craftsmanship…"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Design Story (“Meaning Behind the Design”)
              <textarea
                rows={2}
                maxLength={2000}
                value={draft.designStory}
                onChange={(e) => patch({ designStory: e.target.value })}
                placeholder="Share the devotional inspiration behind this artwork…"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
              />
            </label>
          </div>

          {/* Fabric & Quality Specs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-700">
              Fabric
              <input
                value={draft.fabric}
                maxLength={120}
                onChange={(e) => patch({ fabric: e.target.value })}
                placeholder="Combed Cotton"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              GSM (weight)
              <input
                type="number"
                min={0}
                max={1000}
                value={draft.gsm}
                onChange={(e) => patch({ gsm: e.target.value })}
                placeholder="240"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Fit
              <input
                value={draft.fit}
                maxLength={80}
                onChange={(e) => patch({ fit: e.target.value })}
                placeholder="Oversized / Regular"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Print Method
              <input
                value={draft.printMethod}
                maxLength={120}
                onChange={(e) => patch({ printMethod: e.target.value })}
                placeholder="DTG"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Wash Care
              <input
                value={draft.washCare}
                maxLength={300}
                onChange={(e) => patch({ washCare: e.target.value })}
                placeholder="Cold wash inside out"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Country of Origin
              <input
                value={draft.country}
                maxLength={80}
                onChange={(e) => patch({ country: e.target.value })}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
              Quality &amp; Craftsmanship Details
              <input
                value={draft.qualityDetails}
                maxLength={1000}
                onChange={(e) => patch({ qualityDetails: e.target.value })}
                placeholder="Bio-washed 100% cotton, pre-shrunk"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </label>
          </div>

          {/* Sacred Shloka */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 sm:col-span-2">
              Sacred Shloka / Verse (optional — blank hides verse block)
            </p>
            <label className="text-xs font-semibold text-slate-700">
              Sanskrit Verse
              <input
                value={draft.shlokaText}
                maxLength={500}
                onChange={(e) => patch({ shlokaText: e.target.value })}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Verse Source
              <input
                value={draft.shlokaSource}
                maxLength={200}
                onChange={(e) => patch({ shlokaSource: e.target.value })}
                placeholder="e.g. Bhagavad Gita 2.47"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Transliteration
              <input
                value={draft.shlokaTranslit}
                maxLength={300}
                onChange={(e) => patch({ shlokaTranslit: e.target.value })}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              English Meaning
              <input
                value={draft.shlokaTranslation}
                maxLength={800}
                onChange={(e) => patch({ shlokaTranslation: e.target.value })}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs"
              />
            </label>
          </div>

          {/* Related Products & Customer Reviews */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Related Products (“You may also like”) &amp; Reviews
              </p>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.reviewsEnabled}
                  onChange={(e) => patch({ reviewsEnabled: e.target.checked })}
                  className="accent-[#64152F]"
                />
                Allow Verified Buyer Reviews
              </label>
            </div>

            {allProducts.filter((p) => p.id !== product?.id && p.status !== 'archived').length > 0 && (
              <>
                <input
                  value={relatedSearch}
                  onChange={(e) => setRelatedSearch(e.target.value)}
                  placeholder="Filter related products…"
                  className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs sm:max-w-xs"
                />
                <div className="flex max-h-36 flex-wrap gap-2 overflow-y-auto pt-1">
                  {relatedCandidates.map((other) => {
                    const selected = draft.relatedIds.includes(other.id);
                    return (
                      <label
                        key={other.id}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                          selected
                            ? 'border-[#64152F] bg-[#FFF9F1] font-semibold text-[#64152F]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(e) =>
                            patch({
                              relatedIds: e.target.checked
                                ? [...draft.relatedIds, other.id]
                                : draft.relatedIds.filter((id) => id !== other.id),
                            })
                          }
                          className="accent-[#64152F]"
                        />
                        {other.name}
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Automatic Deep SEO Optimizer Panel */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Deep SEO Optimizer (Auto-Applied on Upload)
                </p>
                <p className="text-[0.7rem] text-slate-600">
                  Automatically writes search-ready Title, Meta Description, Keywords &amp; Image Alt attributes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[0.68rem] font-bold ${
                    liveSeoScore >= 85
                      ? 'bg-emerald-100 text-emerald-800'
                      : liveSeoScore >= 60
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  SEO Score: {liveSeoScore}/100
                </span>
                <button
                  type="button"
                  onClick={applySpecialistSeoNow}
                  className="rounded-lg border border-emerald-600/30 bg-white px-2.5 py-1 text-[0.7rem] font-semibold text-emerald-800 hover:bg-emerald-100/60"
                >
                  Auto-Optimize SEO
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 text-left">
              <p className="text-[0.62rem] font-semibold uppercase tracking-wider text-slate-400">Google Search Preview</p>
              <p className="mt-1 truncate text-[0.7rem] text-emerald-700">
                https://shreeji-alpha.vercel.app/products/{product?.slug ?? buildSlugPreview(draft.name)}
              </p>
              <p className="truncate text-sm font-semibold text-blue-700">{effectiveSeoTitle}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{effectiveSeoDesc}</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                SEO Title ({effectiveSeoTitle.length}/64)
                <input
                  value={effectiveSeoTitle}
                  maxLength={120}
                  onChange={(e) => patch({ seoTitle: e.target.value, seoAuto: false })}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                SEO Meta Description ({effectiveSeoDesc.length}/160)
                <textarea
                  rows={2}
                  maxLength={240}
                  value={effectiveSeoDesc}
                  onChange={(e) => patch({ seoDescription: e.target.value, seoAuto: false })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Semantic Keywords
                <input
                  value={effectiveSeoKeywords}
                  maxLength={300}
                  onChange={(e) => patch({ seoKeywords: e.target.value, seoAuto: false })}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900"
                />
              </label>
            </div>

            <ul className="grid gap-1.5 sm:grid-cols-2">
              {liveSeoChecks.map((chk) => (
                <li
                  key={chk.key}
                  className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[0.68rem] ${
                    chk.passed
                      ? 'border-emerald-200 bg-white text-emerald-800'
                      : 'border-amber-200 bg-amber-50/70 text-amber-800'
                  }`}
                >
                  <span className="font-semibold">{chk.passed ? '✓' : '!'} {chk.label}</span>
                  <span className="text-slate-500">{chk.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* STEP 4: Preview & Save / Publish */}
      {draft.step === 4 && (
        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          <div className="overflow-hidden rounded-xl border border-gold-400/35 bg-ivory-100 p-3">
            <p className="mb-2 flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-wider text-gold-700">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Storefront Card Preview
            </p>
            <div className="relative aspect-[4/5] overflow-hidden rounded bg-ivory-300">
              {draft.pendingImages[0] ? (
                <img
                  src={createMediaUrl(draft.pendingImages[0].storage_path)}
                  alt={draft.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-indigo-400">
                  No photo uploaded
                </div>
              )}
              {draft.vrindavan && (
                <span className="absolute left-2 top-2 rounded bg-gold-400 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-wider text-indigo-900">
                  Vrindavan
                </span>
              )}
            </div>
            <p className="mt-2 font-heading text-base font-bold text-indigo-900">
              {draft.name || 'Untitled Product'}
            </p>
            {draft.themeLine && <p className="text-xs text-indigo-500">{draft.themeLine}</p>}
            <div className="mt-1 flex items-baseline gap-2">
              <p className="text-sm font-bold text-indigo-900">
                {numericSale !== null && numericSale > 0
                  ? formatMoney(numericSale)
                  : numericPrice > 0
                    ? formatMoney(numericPrice)
                    : '₹0'}
              </p>
              {numericSale !== null && numericSale > 0 && numericPrice > numericSale && (
                <span className="text-xs text-slate-400 line-through">{formatMoney(numericPrice)}</span>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="space-y-3">
              <p className="font-bold uppercase tracking-wider text-slate-500">Summary Check</p>
              <dl className="grid grid-cols-2 gap-2 text-slate-700">
                <dt className="font-semibold">Category:</dt>
                <dd>{catLabel}</dd>
                <dt className="font-semibold">Audience:</dt>
                <dd className="capitalize">{draft.audience}</dd>
                <dt className="font-semibold">Total Stock:</dt>
                <dd>{totalEditStock} pcs</dd>
                <dt className="font-semibold">Colours:</dt>
                <dd>{draft.colours.join(', ') || 'Default'}</dd>
                <dt className="font-semibold">Photos:</dt>
                <dd>{draft.pendingImages.length} uploaded</dd>
                <dt className="font-semibold">Collections:</dt>
                <dd>{draft.selectedCollections.length} assigned</dd>
                <dt className="font-semibold">Specs filled:</dt>
                <dd>
                  {[draft.fabric, draft.gsm, draft.fit, draft.printMethod, draft.washCare, draft.qualityDetails]
                    .filter(Boolean)
                    .length}{' '}
                  fields (empty hidden)
                </dd>
                <dt className="font-semibold">Deep SEO Score:</dt>
                <dd className="font-semibold text-emerald-700">
                  {liveSeoScore}/100 (Schema + Sitemap + Meta Auto-Ready)
                </dd>
              </dl>

              {mode === 'edit' && (
                <label className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={draft.isPublished}
                    onChange={(e) => patch({ isPublished: e.target.checked })}
                    className="accent-emerald-700"
                  />
                  Published (visible live on SHREEJI storefront)
                </label>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-3">
              {mode === 'create' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitWizard(true)}
                    className="min-h-[42px] rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
                  >
                    {busy ? 'Saving…' : 'Publish Live Now'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitWizard(false)}
                    className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                  >
                    Save as Draft (Hidden)
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void submitWizard()}
                    className="min-h-[42px] rounded-lg bg-[#64152F] px-6 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
                  >
                    {busy ? 'Saving Changes…' : 'Save All Changes'}
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {onArchiveToggle && product && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onArchiveToggle()}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {product.status === 'archived' ? 'Restore' : 'Archive'}
                      </button>
                    )}
                    {onDeleteRequest && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onDeleteRequest}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700" role="alert">
          {error}
        </p>
      )}

      {/* Bottom Step Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          disabled={draft.step <= 1}
          onClick={() => patch({ step: Math.max(1, draft.step - 1) })}
          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
        </button>

        <div className="flex items-center gap-2">
          {mode === 'edit' && draft.step < 4 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void submitWizard()}
              className="min-h-[38px] rounded-lg border border-[#64152F]/40 bg-[#FFF9F1] px-4 text-xs font-bold text-[#64152F] hover:bg-[#64152F] hover:text-white disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save Changes'}
            </button>
          )}
          {draft.step < 4 && (
            <button
              type="button"
              onClick={() => {
                if (draft.step === 1 && !step1Valid) {
                  setError(
                    mode === 'create'
                      ? 'Enter product name and choose a category first.'
                      : 'Enter product name first.'
                  );
                  return;
                }
                if (draft.step === 2 && !step2Valid) {
                  setError('Check price (> 0), MRP (>= price), and at least one stock value.');
                  return;
                }
                patch({ step: draft.step + 1 });
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
            >
              Next Step <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AddProductWizard({
  categories,
  collections = [],
  allProducts = [],
  onCreated,
  externalSeed,
  onClearExternalSeed,
  headerActions,
}: {
  categories: WizardCategory[];
  collections?: AdminCollectionRow[];
  allProducts?: AdminProductRow[];
  onCreated: () => void;
  externalSeed?: Partial<WizardState> | null;
  onClearExternalSeed?: () => void;
  headerActions?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WizardState>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WizardState>;
        return {
          ...EMPTY_WIZARD_STATE,
          ...parsed,
          stock: { ...EMPTY_WIZARD_STATE.stock, ...(parsed.stock ?? {}) },
        };
      }
    } catch {
      // ignore storage errors
    }
    return EMPTY_WIZARD_STATE;
  });
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!externalSeed) return;
    setDraft({
      ...EMPTY_WIZARD_STATE,
      ...externalSeed,
      stock: { ...EMPTY_WIZARD_STATE.stock, ...(externalSeed.stock ?? {}) },
      step: 1,
    });
    setDoneMsg(null);
    setOpen(true);
    onClearExternalSeed?.();
  }, [externalSeed, onClearExternalSeed]);

  const patch = (u: Partial<WizardState>) => {
    setDraft((prev) => ({ ...prev, ...u }));
  };

  useEffect(() => {
    if (!open) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // ignore storage errors
    }
  }, [draft, open]);

  const resetDraft = () => {
    setDraft(EMPTY_WIZARD_STATE);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  if (!open) {
    const hasDraft = Boolean(draft.name.trim() || draft.price || draft.pendingImages.length > 0);
    return (
      <div className="rounded-xl border border-gold-400/40 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-bold text-slate-900">Catalogue Products &amp; Bulk Importer</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Guided 4-step wizard for single items, or fast CSV/sheet bulk upload for multiple products at once.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {headerActions}
            <button
              type="button"
              onClick={() => {
                setDoneMsg(null);
                setOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#64152F] px-4 text-xs font-bold text-white hover:bg-[#4C0F23]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {hasDraft ? 'Resume Draft Product' : '+ Add Product Wizard'}
            </button>
          </div>
        </div>
        {doneMsg && (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">
            {doneMsg}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#64152F]/30 bg-white p-5 shadow-sm">
      <ProductWizardBody
        mode="create"
        categories={categories}
        collections={collections}
        allProducts={allProducts}
        draft={draft}
        patch={patch}
        onResetDraft={resetDraft}
        savedAt={savedAt}
        onClose={() => setOpen(false)}
        onSaved={(message) => {
          resetDraft();
          setOpen(false);
          setDoneMsg(message);
          onCreated();
        }}
      />
    </div>
  );
}

export function EditProductWizardModal({
  product,
  categories,
  collections,
  allProducts,
  onClose,
  onSaved,
  onDeleteRequest,
  onArchiveToggle,
}: {
  product: AdminProductRow | null;
  categories: WizardCategory[];
  collections: AdminCollectionRow[];
  allProducts: AdminProductRow[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onDeleteRequest: (product: AdminProductRow) => void;
  onArchiveToggle: (product: AdminProductRow) => Promise<void>;
}) {
  const [draft, setDraft] = useState<WizardState>(EMPTY_WIZARD_STATE);

  useEffect(() => {
    if (product) {
      setDraft(buildStateFromProduct(product));
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const modal = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-5" role="presentation">
      <div
        className="fixed inset-0 bg-[#310A18]/65 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Edit Product Wizard: ${product.name}`}
        className="relative z-10 max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-gold-400/45 bg-white p-5 shadow-2xl sm:p-6"
      >
        <ProductWizardBody
          mode="edit"
          product={product}
          categories={categories}
          collections={collections}
          allProducts={allProducts}
          draft={draft}
          patch={(u) => setDraft((prev) => ({ ...prev, ...u }))}
          onClose={onClose}
          onSaved={onSaved}
          onDeleteRequest={() => onDeleteRequest(product)}
          onArchiveToggle={() => onArchiveToggle(product)}
        />
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
