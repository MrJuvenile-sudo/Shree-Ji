import { supabase } from '@/lib/supabase';
import { productImageUrl, type Product } from '@/lib/products';
import { createMediaUrl } from '@/lib/content';

export interface Campaign {
  id: string;
  title: string;
  subtitle: string | null;
  festival_name: string | null;
  banner_path: string | null;
  cta_label: string | null;
  cta_href: string | null;
  start_at: string | null;
  end_at: string | null;
  sort_order: number;
  is_active: boolean;
  campaign_products: { product_id: string; position: number }[] | null;
}

export interface CampaignProductLink {
  product_id: string;
  position: number;
  products: { id: string; name: string; image_url: string } | null;
}

export interface AdminCampaign extends Campaign {
  campaign_products: CampaignProductLink[] | null;
}

export function campaignBannerUrl(value: string | null | undefined): string {
  if (!value) return '';
  if (/^(https?:)?\/\//i.test(value) || value.startsWith('data:')) return value;
  return createMediaUrl(value);
}

export async function fetchActiveCampaigns(): Promise<Campaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('id, title, subtitle, festival_name, banner_path, cta_label, cta_href, start_at, end_at, sort_order, is_active, campaign_products(product_id, position)')
    .order('sort_order')
    .order('created_at');
  if (error) throw new Error('Could not load campaigns.');
  return (data ?? []) as Campaign[];
}

export async function fetchAdminCampaigns(): Promise<AdminCampaign[]> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('id, title, subtitle, festival_name, banner_path, cta_label, cta_href, start_at, end_at, sort_order, is_active, campaign_products(position, products(id, name, image_url))')
    .order('sort_order')
    .order('created_at');
  if (error) throw new Error('Could not load campaigns.');
  return (data ?? []) as unknown as AdminCampaign[];
}

export interface CampaignUploadResult {
  path: string;
  alt: string;
}

export async function uploadCampaignBanner(file: File, campaignTitle: string): Promise<CampaignUploadResult> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Please choose a JPG, PNG or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('That image is larger than 5 MB. Please choose a smaller file.');
  }
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'jpg';
  const safeName = campaignTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campaign';
  const path = `campaigns/${safeName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
  const { error } = await supabase.storage.from('site-media').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error('The image could not be uploaded. Please try again.');
  return { path, alt: campaignTitle.trim() };
}

export function resolveCampaignProducts(campaign: Campaign, products: Product[]): Product[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const picks = (campaign.campaign_products ?? [])
    .slice()
    .sort((a, b) => a.position - b.position)
    .map((link) => byId.get(link.product_id))
    .filter((p): p is Product => Boolean(p) && p!.is_published && p!.status === 'active');
  return picks;
}

export function isCampaignLive(campaign: Campaign): boolean {
  if (!campaign.is_active) return false;
  const now = Date.now();
  if (campaign.start_at && new Date(campaign.start_at).getTime() > now) return false;
  if (campaign.end_at && new Date(campaign.end_at).getTime() < now) return false;
  return true;
}

export function campaignWindowLabel(campaign: Campaign): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  const fmt = new Intl.DateTimeFormat('en-IN', opts);
  if (!campaign.start_at && !campaign.end_at) return 'Limited-Time Festive Offer';
  const start = campaign.start_at ? fmt.format(new Date(campaign.start_at)) : null;
  const end = campaign.end_at ? fmt.format(new Date(campaign.end_at)) : null;
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  return `Until ${end ?? ''}`;
}

export { productImageUrl };
