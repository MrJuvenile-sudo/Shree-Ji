import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ImagePlus, Loader2, Save, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  fetchAdminCampaigns,
  uploadCampaignBanner,
  campaignBannerUrl,
  campaignWindowLabel,
  isCampaignLive,
  type AdminCampaign,
} from '@/lib/campaigns';
import { formatMoney } from '@/lib/adminShared';
import { EmptyAdmin } from '@/components/EmptyAdmin';
import { ConfirmDialog } from '@/components/ConfirmDialog';

type ProductLite = { id: string; name: string; price: number; sale_price: number | null; mrp: number; is_published: boolean; status: 'active' | 'archived'; product_variants: { stock: number }[] | null };

interface CampaignDraft {
  id: string | null;
  title: string;
  subtitle: string;
  festival_name: string;
  cta_label: string;
  cta_href: string;
  start_date: string;
  end_date: string;
  sort_order: string;
  is_active: boolean;
  banner_path: string | null;
  product_ids: string[];
}

function emptyDraft(): CampaignDraft {
  return {
    id: null,
    title: '',
    subtitle: '',
    festival_name: '',
    cta_label: '',
    cta_href: '',
    start_date: '',
    end_date: '',
    sort_order: '0',
    is_active: true,
    banner_path: null,
    product_ids: [],
  };
}

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function draftFromCampaign(c: AdminCampaign): CampaignDraft {
  return {
    id: c.id,
    title: c.title,
    subtitle: c.subtitle ?? '',
    festival_name: c.festival_name ?? '',
    cta_label: c.cta_label ?? '',
    cta_href: c.cta_href ?? '',
    start_date: toLocalInput(c.start_at),
    end_date: toLocalInput(c.end_at),
    sort_order: String(c.sort_order),
    is_active: c.is_active,
    banner_path: c.banner_path,
    product_ids: (c.campaign_products ?? [])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((link) => link.products?.id ?? link.product_id),
  };
}

function stockOf(p: ProductLite): number {
  return (p.product_variants ?? []).reduce((sum, v) => sum + v.stock, 0);
}

export function CampaignsAdmin({ products, onRefresh }: { products: ProductLite[]; onRefresh: () => void }) {
  const [campaigns, setCampaigns] = useState<AdminCampaign[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CampaignDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCampaign | null>(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [pickerFilter, setPickerFilter] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoadError(null);
    try {
      setCampaigns(await fetchAdminCampaigns());
    } catch {
      setLoadError('Could not load campaigns. Press Refresh to try again.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const set = <K extends keyof CampaignDraft>(key: K, value: CampaignDraft[K]) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  };

  const toggleProduct = (id: string) => {
    if (!draft) return;
    set('product_ids', draft.product_ids.includes(id)
      ? draft.product_ids.filter((p) => p !== id)
      : draft.product_ids.length >= 24
        ? draft.product_ids
        : [...draft.product_ids, id]);
  };

  const move = (id: string, dir: -1 | 1) => {
    if (!draft) return;
    const list = [...draft.product_ids];
    const index = list.indexOf(id);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    set('product_ids', list);
  };

  const handleBanner = async (file: File | undefined) => {
    if (!file || !draft) return;
    setBannerBusy(true);
    setActionError(null);
    try {
      const result = await uploadCampaignBanner(file, draft.title || 'campaign');
      set('banner_path', result.path);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Image upload failed.');
    } finally {
      setBannerBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setMessage(null);
    setActionError(null);
    const toIso = (value: string) => (value ? new Date(value).toISOString() : null);
    const { data, error } = await supabase.rpc('admin_upsert_campaign', {
      p_id: draft.id,
      p_title: draft.title,
      p_subtitle: draft.subtitle,
      p_festival_name: draft.festival_name,
      p_banner_path: draft.banner_path,
      p_cta_label: draft.cta_label,
      p_cta_href: draft.cta_href,
      p_start_at: toIso(draft.start_date),
      p_end_at: toIso(draft.end_date),
      p_sort_order: Number(draft.sort_order || 0),
      p_is_active: draft.is_active,
      p_product_ids: draft.product_ids,
    });
    setBusy(false);
    if (error || !data) {
      setActionError(error?.message ?? 'Could not save the campaign.');
      return;
    }
    setMessage(draft.id ? 'Campaign updated.' : 'Campaign created — it is live on the homepage now.');
    setDraft(null);
    await load();
    onRefresh();
  };

  const remove = (campaign: AdminCampaign) => {
    setDeleteTarget(campaign);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    setBusy(true);
    const { error } = await supabase.rpc('admin_delete_campaign', { p_campaign_id: deleteTarget.id });
    setBusy(false);
    if (error) {
      setActionError(error.message ?? 'Could not delete the campaign.');
      return;
    }
    if (draft?.id === deleteTarget.id) setDraft(null);
    setDeleteTarget(null);
    await load();
    onRefresh();
  };

  const pickerList = useMemo(() => {
    const term = pickerFilter.trim().toLowerCase();
    const base = term ? products.filter((p) => p.name.toLowerCase().includes(term)) : products;
    return base.slice(0, 40);
  }, [products, pickerFilter]);

  return (
    <section className="space-y-5">
      <p className="max-w-3xl text-sm text-indigo-600">
        Create themed blocks for festivals and offers — for example a Janmashtami drop or a weekend sale —
        and choose exactly which products each one shows. Live campaigns appear on the homepage in your
        chosen order.
      </p>
      {actionError && <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">{actionError}</p>}
      {loadError && !campaigns && <p className="border border-rust-200 bg-rust-50 px-4 py-3 text-sm text-rust-600" role="alert">{loadError}</p>}

      {!draft && (
        <div className="border border-gold-400/30 bg-ivory-100 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl text-indigo-900">Add a festival or offer block</h2>
              <p className="mt-1 text-xs text-indigo-500">Give it a name, pick products and a display window — it appears on the homepage automatically.</p>
            </div>
            <button onClick={() => { setDraft(emptyDraft()); setMessage(null); setActionError(null); }} className="btn-primary">+ New campaign</button>
          </div>
          {message && <p className="mt-3 text-xs text-green-700" role="status">{message}</p>}
        </div>
      )}

      {draft && (
        <form onSubmit={save} className="border border-gold-400/30 bg-ivory-100 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-2xl text-indigo-900">{draft.id ? 'Edit campaign' : 'New campaign'}</h2>
            <button type="button" onClick={() => { setDraft(null); setMessage(null); }} className="min-h-[40px] border border-indigo-700/20 px-3 text-xs text-indigo-600 hover:bg-cream-300">Close</button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-indigo-600">Title *
              <input required minLength={2} maxLength={120} value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="Janmashtami Grace" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            </label>
            <label className="text-xs font-medium text-indigo-600">Festival / occasion name
              <input maxLength={80} value={draft.festival_name} onChange={(e) => set('festival_name', e.target.value)} placeholder="Janmashtami 2026" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            </label>
            <label className="text-xs font-medium text-indigo-600 sm:col-span-2">Subtitle
              <input maxLength={160} value={draft.subtitle} onChange={(e) => set('subtitle', e.target.value)} placeholder="Midnight bhakti drops — limited pieces" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            </label>
            <label className="text-xs font-medium text-indigo-600">Button label
              <input maxLength={60} value={draft.cta_label} onChange={(e) => set('cta_label', e.target.value)} placeholder="Shop the drop" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            </label>
            <label className="text-xs font-medium text-indigo-600">Button link (starts with /)
              <input maxLength={200} value={draft.cta_href} onChange={(e) => set('cta_href', e.target.value)} placeholder="/shop" className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
            </label>
            <label className="text-xs font-medium text-indigo-600">Shows from
              <input type="datetime-local" value={draft.start_date} onChange={(e) => set('start_date', e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
              <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">Leave empty to start immediately.</span>
            </label>
            <label className="text-xs font-medium text-indigo-600">Shows until
              <input type="datetime-local" value={draft.end_date} onChange={(e) => set('end_date', e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
              <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">Leave empty to keep it running.</span>
            </label>
            <label className="text-xs font-medium text-indigo-600">Position on homepage
              <input type="number" min="0" max="999" value={draft.sort_order} onChange={(e) => set('sort_order', e.target.value)} className="mt-1 min-h-[42px] w-full border border-indigo-700/20 bg-cream-200 px-3 text-sm text-indigo-900" />
              <span className="mt-1 block text-[0.68rem] font-normal text-indigo-500">Lower numbers appear first.</span>
            </label>
            <label className="flex items-end gap-2 pb-2 text-xs text-indigo-600">
              <input type="checkbox" checked={draft.is_active} onChange={(e) => set('is_active', e.target.checked)} className="accent-indigo-700" />
              Campaign is live
            </label>
          </div>

          <div className="mt-4 border border-gold-400/20 bg-cream-200 p-4">
            <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Banner image (optional)</p>
            <div className="mt-2 flex flex-wrap items-center gap-4">
              {draft.banner_path && (
                <img src={campaignBannerUrl(draft.banner_path)} alt="Campaign banner" className="h-20 w-32 border border-gold-400/40 object-cover" />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleBanner(e.target.files?.[0])} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={bannerBusy} className="inline-flex min-h-[40px] items-center gap-2 border border-indigo-700/30 px-4 text-xs font-medium text-indigo-700 hover:border-gold-400 disabled:opacity-50">
                  {bannerBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
                  {bannerBusy ? 'Uploading…' : draft.banner_path ? 'Replace image' : 'Upload image'}
                </button>
                {draft.banner_path && (
                  <button type="button" onClick={() => set('banner_path', null)} className="inline-flex min-h-[40px] items-center gap-1 border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50">
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 border border-gold-400/20 bg-cream-200 p-4">
            <p className="text-xs font-medium uppercase tracking-widest2 text-indigo-500">Products to showcase * ({draft.product_ids.length}/24)</p>
            {draft.product_ids.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {draft.product_ids.map((id, index) => {
                  const product = products.find((p) => p.id === id);
                  return (
                    <li key={id} className="flex flex-wrap items-center justify-between gap-2 border border-gold-400/30 bg-ivory-100 px-3 py-2">
                      <span className="text-sm text-indigo-900">
                        <span className="mr-2 text-xs text-indigo-500">{index + 1}.</span>
                        {product?.name ?? id}
                        {product && <span className="ml-2 text-xs text-indigo-500">{formatMoney(product.sale_price ?? product.price)}</span>}
                      </span>
                      <span className="flex items-center gap-1">
                        <button type="button" onClick={() => move(id, -1)} disabled={index === 0} className="min-h-[32px] border border-indigo-700/20 px-2 text-xs text-indigo-600 disabled:opacity-30" aria-label={`Move ${product?.name ?? 'product'} earlier`}>↑</button>
                        <button type="button" onClick={() => move(id, 1)} disabled={index === draft.product_ids.length - 1} className="min-h-[32px] border border-indigo-700/20 px-2 text-xs text-indigo-600 disabled:opacity-30" aria-label={`Move ${product?.name ?? 'product'} later`}>↓</button>
                        <button type="button" onClick={() => toggleProduct(id)} className="min-h-[32px] border border-rust-200 px-2 text-xs text-rust-600 hover:bg-rust-50" aria-label={`Remove ${product?.name ?? 'product'} from campaign`}>×</button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="mt-3">
              <input value={pickerFilter} onChange={(e) => setPickerFilter(e.target.value)} placeholder="Search products to add…" className="min-h-[40px] w-full border border-indigo-700/20 bg-ivory-100 px-3 text-sm text-indigo-900" />
              <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                {pickerList.map((p) => {
                  const chosen = draft.product_ids.includes(p.id);
                  return (
                    <li key={p.id}>
                      <button type="button" onClick={() => toggleProduct(p.id)} className={`flex w-full items-center justify-between gap-2 border px-3 py-2 text-left text-sm transition-colors ${chosen ? 'border-gold-400 bg-gold-400/10 text-indigo-900' : 'border-transparent bg-ivory-100 text-indigo-700 hover:border-gold-400/40'}`}>
                        <span className="min-w-0 truncate">{p.name}{!p.is_published || p.status !== 'active' ? ' (hidden from store)' : ''}</span>
                        <span className="shrink-0 text-xs text-indigo-500">{formatMoney(p.sale_price ?? p.price)} · {stockOf(p)} in stock{chosen ? ' · ✓' : ''}</span>
                      </button>
                    </li>
                  );
                })}
                {pickerList.length === 0 && <li className="px-3 py-2 text-sm text-indigo-500">No products match that search.</li>}
              </ul>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="btn-primary inline-flex items-center gap-2 disabled:opacity-60">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {busy ? 'Saving…' : draft.id ? 'Save changes' : 'Create campaign'}
            </button>
            <span className="text-xs text-indigo-500">The banner shows behind the block; without one a rich theme colour is used.</span>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {(campaigns ?? []).map((campaign) => {
          const live = isCampaignLive(campaign);
          return (
            <div key={campaign.id} className={`flex flex-wrap items-center justify-between gap-3 border bg-ivory-100 px-4 py-3 ${live ? 'border-gold-400/30' : 'border-rust-200 opacity-80'}`}>
              <div className="min-w-0">
                <p className="truncate font-heading text-lg text-indigo-900">
                  {campaign.title}
                  {live ? <span className="ml-2 align-middle text-[0.65rem] font-semibold uppercase tracking-widest2 text-green-700">Live</span> : <span className="ml-2 align-middle text-[0.65rem] font-semibold uppercase tracking-widest2 text-rust-600">Off</span>}
                </p>
                <p className="mt-0.5 text-xs text-indigo-500">
                  <CalendarClock className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                  {campaignWindowLabel(campaign)} · {(campaign.campaign_products ?? []).length} product{(campaign.campaign_products ?? []).length === 1 ? '' : 's'} · position {campaign.sort_order}
                  {campaign.festival_name ? ` · ${campaign.festival_name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => { setDraft(draftFromCampaign(campaign)); setMessage(null); setActionError(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="btn-outline text-xs">Edit</button>
                <button onClick={() => remove(campaign)} className="inline-flex min-h-[36px] items-center gap-1.5 border border-rust-200 px-3 text-xs text-rust-600 hover:bg-rust-50" aria-label={`Delete campaign ${campaign.title}`}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                </button>
              </div>
            </div>
          );
        })}
        {campaigns && campaigns.length === 0 && !draft && (
          <EmptyAdmin text="No festival or offer blocks yet — use “Add a festival or offer block” above to create your first one." />
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete campaign "${deleteTarget?.title ?? ''}"?`}
        description="This permanently removes the campaign banner and its product links."
        confirmLabel="Delete Campaign"
        tone="danger"
        busy={busy}
        errorMessage={actionError}
        onConfirm={() => void confirmDelete()}
        onClose={() => !busy && setDeleteTarget(null)}
      />
    </section>
  );
}


