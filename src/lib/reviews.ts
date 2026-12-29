import { supabase } from '@/lib/supabase';

export interface ProductReview {
  id: string;
  product_id: string;
  order_item_id: string;
  reviewer_name: string;
  rating: number;
  title: string;
  body: string;
  photo_paths: string[];
  admin_reply: string;
  admin_replied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductReviewsPayload {
  enabled: boolean;
  global_enabled: boolean;
  product_enabled: boolean;
  reviews: ProductReview[];
}

export interface EligibleReviewItem {
  order_item_id: string;
  order_id: string;
  order_number: string;
  delivered_at: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  size: string;
  review: {
    id: string;
    rating: number;
    title: string;
    body: string;
    photo_paths: string[];
    status: 'pending' | 'approved' | 'rejected';
    rejection_reason: string;
    admin_reply: string;
    updated_at: string;
  } | null;
}

export interface AdminReviewRow {
  id: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  order_item_id: string;
  order_number: string;
  reviewer_name: string;
  rating: number;
  title: string;
  body: string;
  photo_paths: string[];
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string;
  admin_reply: string;
  admin_replied_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ReviewSortOption = 'newest' | 'highest' | 'lowest';
export type ReviewStarFilter = 'all' | 5 | 4 | 3 | 2 | 1 | 'photos';

export function reviewPhotoUrl(path: string): string {
  const clean = path.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const { data } = supabase.storage.from('review-photos').getPublicUrl(clean);
  return data.publicUrl;
}

export async function uploadReviewPhoto(file: File, userId: string): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Only JPG, PNG, or WebP images are supported.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Each review photo must be 4 MB or smaller.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${safeExt}`;
  const { error } = await supabase.storage.from('review-photos').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(error.message || 'Could not upload review photo.');
  return path;
}

export async function fetchProductReviews(productId: string): Promise<ProductReviewsPayload> {
  const { data, error } = await supabase.rpc('get_product_reviews_public', {
    p_product_id: productId,
  });
  if (error || !data) {
    return { enabled: true, global_enabled: true, product_enabled: true, reviews: [] };
  }
  const raw = data as Partial<ProductReviewsPayload>;
  return {
    enabled: raw.enabled ?? true,
    global_enabled: raw.global_enabled ?? true,
    product_enabled: raw.product_enabled ?? true,
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
  };
}

export async function fetchEligibleReviewItems(productId?: string): Promise<EligibleReviewItem[]> {
  const { data, error } = await supabase.rpc('get_eligible_review_items', {
    p_product_id: productId ?? null,
  });
  if (error || !Array.isArray(data)) return [];
  return data as EligibleReviewItem[];
}

export async function submitCustomerReview(payload: {
  orderItemId: string;
  rating: number;
  title: string;
  body: string;
  photoPaths: string[];
}): Promise<void> {
  const { error } = await supabase.rpc('upsert_customer_review', {
    p_order_item_id: payload.orderItemId,
    p_rating: payload.rating,
    p_title: payload.title,
    p_body: payload.body,
    p_photo_paths: payload.photoPaths,
  });
  if (error) throw new Error(error.message || 'Could not save review.');
}

export async function adminListReviews(): Promise<AdminReviewRow[]> {
  const { data, error } = await supabase.rpc('admin_list_reviews');
  if (error || !Array.isArray(data)) return [];
  return data as AdminReviewRow[];
}

export async function adminModerateReview(payload: {
  reviewId: string;
  status: 'pending' | 'approved' | 'rejected';
  adminReply?: string;
  rejectionReason?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('admin_moderate_review', {
    p_review_id: payload.reviewId,
    p_status: payload.status,
    p_admin_reply: payload.adminReply ?? null,
    p_rejection_reason: payload.rejectionReason ?? null,
  });
  if (error) throw new Error(error.message || 'Could not update review.');
}

export async function adminToggleGlobalReviews(enabled: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('admin_toggle_reviews_global', { p_enabled: enabled });
  if (error) throw new Error(error.message || 'Could not toggle reviews.');
  return Boolean(data);
}

export async function adminToggleProductReviews(productId: string, enabled: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('admin_toggle_product_reviews', {
    p_product_id: productId,
    p_enabled: enabled,
  });
  if (error) throw new Error(error.message || 'Could not toggle product reviews.');
  return Boolean(data);
}

export function summarizeReviews(reviews: Pick<ProductReview, 'rating'>[]) {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  if (reviews.length === 0) {
    return { count: 0, average: 0, counts };
  }
  let sum = 0;
  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
    counts[star] += 1;
    sum += r.rating;
  }
  return {
    count: reviews.length,
    average: Math.round((sum / reviews.length) * 10) / 10,
    counts,
  };
}

export function filterAndSortReviews(
  reviews: ProductReview[],
  filter: ReviewStarFilter,
  sort: ReviewSortOption
): ProductReview[] {
  const filtered = reviews.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'photos') return Array.isArray(r.photo_paths) && r.photo_paths.length > 0;
    return Math.round(r.rating) === filter;
  });
  const sorted = [...filtered];
  if (sort === 'highest') {
    sorted.sort((a, b) => b.rating - a.rating || b.created_at.localeCompare(a.created_at));
  } else if (sort === 'lowest') {
    sorted.sort((a, b) => a.rating - b.rating || b.created_at.localeCompare(a.created_at));
  } else {
    sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  return sorted;
}
