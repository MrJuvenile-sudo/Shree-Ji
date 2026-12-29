import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Eye, ImagePlus, RotateCcw, Sparkles, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { createMediaUrl } from '@/lib/content';
import { uploadProductImage } from '@/lib/products';
import { friendlyError, formatMoney } from '@/lib/adminShared';

export interface WizardCategory {
  id: string;
  label: string;
}

const SIZE_OPTIONS = ['S', 'M', 'L', 'XL'] as const;
const DRAFT_KEY = 'shreeji_add_product_wizard_draft_v1';

interface WizardDraft {
  step: number;
  name: string;
  categoryId: string;
  audience: string;
  themeLine: string;
  colours: string[];
  pendingImages: { storage_path: string; alt_text: string }[];
  price: string;
  mrp: string;
  stock: Record<string, string>;
  vrindavan: boolean;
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
}

const EMPTY_DRAFT: WizardDraft = {
  step: 1,
  name: '',
  categoryId: '',
  audience: 'unisex',
  themeLine: '',
  colours: [],
  pendingImages: [],
  price: '',
  mrp: '',
  stock: { S: '', M: '', L: '', XL: '' },
  vrindavan: false,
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
};

const STEPS = [
  { id: 1, title: 'Basics & Photos' },
  { id: 2, title: 'Price, Sizes & Stock' },
  { id: 3, title: 'Page Details' },
  { id: 4, title: 'Preview & Publish' },
] as const;

export function AddProductWizard({
  categories,
  onCreated,
}: {
  categories: WizardCategory[];
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WizardDraft>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<WizardDraft>;
        return { ...EMPTY_DRAFT, ...parsed, stock: { ...EMPTY_DRAFT.stock, ...(parsed.stock ?? {}) } };
      }
    } catch {
      // ignore storage errors
    }
    return EMPTY_DRAFT;
  });
  const [colourInput, setColourInput] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const patch = (u: Partial<WizardDraft>) => {
    setDraft((prev) => ({ ...prev, ...u }));
    setError(null);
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

  const addImageFiles = async (list: FileList) => {
    const incoming = Array.from(list);
    if (incoming.length === 0) return;
    if (draft.pendingImages.length + incoming.length > 8) {
      setError('A product can have at most 8 photos.');
      return;
    }
    setImageBusy(true);
    setError(null);
    for (const file of incoming) {
      try {
        const result = await uploadProductImage(file, draft.name || 'new-product');
        patch({ pendingImages: [...draft.pendingImages, { storage_path: result.path, alt_text: result.alt }] });
      } catch (e) {
        setError(e instanceof Error ? e.message : friendlyError());
        break;
      }
    }
    setImageBusy(false);
  };

  const resetDraft = () => {
    setDraft(EMPTY_DRAFT);
    setColourInput('');
    setError(null);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const step1Valid = draft.name.trim().length >= 2 && Boolean(draft.categoryId);
  const step2Valid = Number(draft.price) > 0 && SIZE_OPTIONS.some((s) => draft.stock[s] !== '' && Number(draft.stock[s]) >= 0);

  const submitProduct = async (publishNow: boolean) => {
    if (!step1Valid) {
      patch({ step: 1 });
      setError('Enter product name and choose a category.');
      return;
    }
    if (!step2Valid) {
      patch({ step: 2 });
      setError('Enter a valid price and at least one size stock count.');
      return;
    }
    setBusy(true);
    setError(null);
    const sizes = SIZE_OPTIONS.filter((s) => draft.stock[s] !== '').map((s) => ({
      size: s,
      stock: Math.max(0, Number(draft.stock[s] || 0)),
    }));
    const colourList = draft.colours.map((c) => c.trim()).filter(Boolean);

    const { data, error: rpcError } = await supabase.rpc('admin_create_product', {
      p_name: draft.name.trim(),
      p_category_id: draft.categoryId,
      p_price: Math.round(Number(draft.price)),
      p_mrp: Math.round(Number(draft.mrp || draft.price)),
      p_colour: colourList[0] ?? '',
      p_theme_line: draft.themeLine.trim(),
      p_description: draft.description.trim() || null,
      p_vrindavan: draft.vrindavan,
      p_sizes: sizes,
      p_images: draft.pendingImages,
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
      p_country_of_origin: draft.country.trim(),
      p_quality_details: draft.qualityDetails.trim(),
    });

    if (rpcError || !data) {
      setBusy(false);
      setError(friendlyError(rpcError));
      return;
    }

    if (publishNow) {
      await supabase.rpc('admin_set_product_published', { p_product_id: data, p_published: true });
    }

    setBusy(false);
    resetDraft();
    setOpen(false);
    setDoneMsg(
      publishNow
        ? 'Product created & published live on the store!'
        : 'Product saved as Draft (unpublished) — publish anytime from Catalogue below.'
    );
    onCreated();
  };

  if (!open) {
    const hasDraft = Boolean(draft.name.trim() || draft.price || draft.pendingImages.length > 0);
    return (
      <div className="rounded-xl border border-gold-400/40 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-bold text-slate-900">Add a New Product</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              4-step guided wizard with live storefront preview and automatic draft saving.
            </p>
          </div>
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
        {doneMsg && (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">
            {doneMsg}
          </p>
        )}
      </div>
    );
  }

  const catLabel = categories.find((c) => c.id === draft.categoryId)?.label ?? 'Category';

  return (
    <div className="rounded-xl border border-[#64152F]/30 bg-white p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-gold-700">
            Step {draft.step} of 4 · {STEPS[draft.step - 1].title}
          </p>
          <h2 className="mt-0.5 font-heading text-xl font-bold text-slate-900">New Product Wizard</h2>
        </div>
        <div className="flex items-center gap-2">
          {savedAt && <span className="text-[0.68rem] text-slate-400">Draft autosaved {savedAt}</span>}
          <button
            type="button"
            onClick={resetDraft}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> Clear Draft
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close wizard"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Stepper bar */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Wizard steps">
        {STEPS.map((s) => {
          const active = draft.step === s.id;
          const completed = draft.step > s.id;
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
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold ${
                    active ? 'bg-white text-[#64152F]' : completed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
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

      {/* Step 1: Basics & Photos */}
      {draft.step === 1 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Product Name *
              <input
                value={draft.name}
                maxLength={120}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="e.g. Radha Rani Classic White Tee"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Category *
              <select
                value={draft.categoryId}
                onChange={(e) => patch({ categoryId: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              >
                <option value="">Choose category…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Fit / Audience
              <select
                value={draft.audience}
                onChange={(e) => patch({ audience: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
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
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Colours (up to 8)</p>
            <div className="mt-1 flex gap-2">
              <input
                value={colourInput}
                onChange={(e) => setColourInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const v = colourInput.trim();
                    if (v && !draft.colours.some((c) => c.toLowerCase() === v.toLowerCase()) && draft.colours.length < 8) {
                      patch({ colours: [...draft.colours, v] });
                    }
                    setColourInput('');
                  }
                }}
                placeholder="Ivory — press Enter or Add"
                className="min-h-[38px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
              <button
                type="button"
                onClick={() => {
                  const v = colourInput.trim();
                  if (v && !draft.colours.some((c) => c.toLowerCase() === v.toLowerCase()) && draft.colours.length < 8) {
                    patch({ colours: [...draft.colours, v] });
                  }
                  setColourInput('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Add
              </button>
            </div>
            {draft.colours.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {draft.colours.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-full border border-gold-400/50 bg-ivory-100 px-2.5 py-1 text-xs font-medium text-indigo-900">
                    {c}
                    <button
                      type="button"
                      onClick={() => patch({ colours: draft.colours.filter((x) => x !== c) })}
                      aria-label={`Remove ${c}`}
                      className="text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Photos (first photo becomes main store card image)</p>
            {draft.pendingImages.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {draft.pendingImages.map((img, i) => (
                  <li key={img.storage_path} className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-center">
                    <img src={createMediaUrl(img.storage_path)} alt={`Photo ${i + 1}`} className="h-20 w-16 rounded object-cover" />
                    <button
                      type="button"
                      onClick={() => patch({ pendingImages: draft.pendingImages.filter((_, idx) => idx !== i) })}
                      className="mt-1 text-[0.65rem] font-semibold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {draft.pendingImages.length < 8 && (
              <label className="mt-2 inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                {imageBusy ? 'Uploading…' : 'Upload Photos'}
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
          </div>
        </div>
      )}

      {/* Step 2: Price, Sizes & Stock */}
      {draft.step === 2 && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Selling Price (₹) *
              <input
                type="number"
                min={1}
                value={draft.price}
                onChange={(e) => patch({ price: e.target.value })}
                placeholder="799"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              MRP (₹) — leave blank to match selling price
              <input
                type="number"
                min={0}
                value={draft.mrp}
                onChange={(e) => patch({ mrp: e.target.value })}
                placeholder="999"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Stock by Size * (leave blank to skip a size)</p>
            <div className="mt-2 grid max-w-md grid-cols-4 gap-3">
              {SIZE_OPTIONS.map((sz) => (
                <label key={sz} className="text-xs font-semibold text-slate-700">
                  {sz}
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={draft.stock[sz] ?? ''}
                    onChange={(e) => patch({ stock: { ...draft.stock, [sz]: e.target.value } })}
                    placeholder="—"
                    className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-sm text-slate-900"
                  />
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={draft.vrindavan}
              onChange={(e) => patch({ vrindavan: e.target.checked })}
              className="accent-[#64152F]"
            />
            Feature in the Vrindavan Collection menu
          </label>
        </div>
      )}

      {/* Step 3: Page Details */}
      {draft.step === 3 && (
        <div className="space-y-4">
          <label className="block text-xs font-semibold text-slate-700">
            Description (leave blank to use Website Settings default description)
            <textarea
              rows={2}
              maxLength={2000}
              value={draft.description}
              onChange={(e) => patch({ description: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
              Design Story (“Meaning Behind the Design”)
              <textarea
                rows={2}
                maxLength={2000}
                value={draft.designStory}
                onChange={(e) => patch({ designStory: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Fabric
              <input value={draft.fabric} maxLength={120} onChange={(e) => patch({ fabric: e.target.value })} placeholder="Combed Cotton" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              GSM
              <input type="number" min={0} max={1000} value={draft.gsm} onChange={(e) => patch({ gsm: e.target.value })} placeholder="240" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Fit
              <input value={draft.fit} maxLength={80} onChange={(e) => patch({ fit: e.target.value })} placeholder="Oversized" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Print Method
              <input value={draft.printMethod} maxLength={120} onChange={(e) => patch({ printMethod: e.target.value })} placeholder="DTG" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Wash Care
              <input value={draft.washCare} maxLength={300} onChange={(e) => patch({ washCare: e.target.value })} placeholder="Cold wash inside out" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Origin
              <input value={draft.country} maxLength={80} onChange={(e) => patch({ country: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">
              Quality &amp; Craftsmanship Details
              <input value={draft.qualityDetails} maxLength={1000} onChange={(e) => patch({ qualityDetails: e.target.value })} placeholder="Bio-washed 100% cotton, pre-shrunk" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
              Sanskrit Shloka (optional)
              <input value={draft.shlokaText} maxLength={500} onChange={(e) => patch({ shlokaText: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Verse Source
              <input value={draft.shlokaSource} maxLength={200} onChange={(e) => patch({ shlokaSource: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
          </div>
        </div>
      )}

      {/* Step 4: Preview & Publish */}
      {draft.step === 4 && (
        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          <div className="overflow-hidden rounded-lg border border-gold-400/35 bg-ivory-100 p-3">
            <p className="mb-2 flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-wider text-gold-700">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Storefront Card Preview
            </p>
            <div className="aspect-[4/5] overflow-hidden rounded bg-ivory-300">
              {draft.pendingImages[0] ? (
                <img src={createMediaUrl(draft.pendingImages[0].storage_path)} alt={draft.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-indigo-400">No photo uploaded</div>
              )}
            </div>
            <p className="mt-2 font-heading text-base font-bold text-indigo-900">{draft.name || 'Untitled Product'}</p>
            {draft.themeLine && <p className="text-xs text-indigo-500">{draft.themeLine}</p>}
            <p className="mt-1 text-sm font-bold text-indigo-900">
              {draft.price ? formatMoney(Number(draft.price)) : '₹0'}
            </p>
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
            <p className="font-bold uppercase tracking-wider text-slate-500">Summary Check</p>
            <dl className="grid grid-cols-2 gap-2 text-slate-700">
              <dt className="font-semibold">Category:</dt><dd>{catLabel}</dd>
              <dt className="font-semibold">Audience:</dt><dd className="capitalize">{draft.audience}</dd>
              <dt className="font-semibold">Sizes &amp; Stock:</dt>
              <dd>{SIZE_OPTIONS.filter((s) => draft.stock[s] !== '').map((s) => `${s}:${draft.stock[s]}`).join(', ') || 'None'}</dd>
              <dt className="font-semibold">Colours:</dt><dd>{draft.colours.join(', ') || 'Default'}</dd>
              <dt className="font-semibold">Photos:</dt><dd>{draft.pendingImages.length} uploaded</dd>
              <dt className="font-semibold">Specs filled:</dt>
              <dd>{[draft.fabric, draft.gsm, draft.fit, draft.printMethod, draft.washCare, draft.qualityDetails].filter(Boolean).length} fields (empty hidden)</dd>
            </dl>
            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitProduct(true)}
                className="min-h-[40px] rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Publish Live Now'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitProduct(false)}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
              >
                Save as Draft (Hidden)
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between border-t border-slate-100 pt-3">
        <button
          type="button"
          disabled={draft.step <= 1}
          onClick={() => patch({ step: Math.max(1, draft.step - 1) })}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back
        </button>
        {draft.step < 4 && (
          <button
            type="button"
            onClick={() => {
              if (draft.step === 1 && !step1Valid) {
                setError('Enter product name and choose a category first.');
                return;
              }
              if (draft.step === 2 && !step2Valid) {
                setError('Enter selling price and at least one size stock quantity.');
                return;
              }
              patch({ step: draft.step + 1 });
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
          >
            Next Step <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
