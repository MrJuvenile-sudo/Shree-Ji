import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ImagePlus, MessageSquare, ShieldCheck, Star, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import {
  fetchEligibleReviewItems,
  fetchProductReviews,
  filterAndSortReviews,
  reviewPhotoUrl,
  submitCustomerReview,
  summarizeReviews,
  uploadReviewPhoto,
  type EligibleReviewItem,
  type ProductReviewsPayload,
  type ReviewSortOption,
  type ReviewStarFilter,
} from '@/lib/reviews';

export function ReviewsSection({
  productId,
  productName,
  onSummaryChange,
}: {
  productId: string;
  productName: string;
  onSummaryChange?: (summary: { average: number; count: number; canReview: boolean }) => void;
}) {
  const { user } = useAuth();
  const [payload, setPayload] = useState<ProductReviewsPayload | null>(null);
  const [eligibleItems, setEligibleItems] = useState<EligibleReviewItem[]>([]);
  const [filter, setFilter] = useState<ReviewStarFilter>('all');
  const [sort, setSort] = useState<ReviewSortOption>('newest');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [hoverQuickStar, setHoverQuickStar] = useState<number>(0);
  const [quickStarNotice, setQuickStarNotice] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async () => {
    const res = await fetchProductReviews(productId);
    setPayload(res);
    if (user) {
      const items = await fetchEligibleReviewItems(productId);
      setEligibleItems(items);
      if (items.length > 0 && !selectedOrderItemId) {
        setSelectedOrderItemId(items[0].order_item_id);
      }
    } else {
      setEligibleItems([]);
    }
  }, [productId, user, selectedOrderItemId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeEligible = useMemo(
    () => eligibleItems.find((i) => i.order_item_id === selectedOrderItemId) ?? eligibleItems[0] ?? null,
    [eligibleItems, selectedOrderItemId]
  );

  const openEditor = (item: EligibleReviewItem) => {
    setSelectedOrderItemId(item.order_item_id);
    if (item.review) {
      setRating(item.review.rating);
      setTitle(item.review.title);
      setBody(item.review.body);
      setPhotoPaths(item.review.photo_paths ?? []);
    } else {
      setRating(5);
      setTitle('');
      setBody('');
      setPhotoPaths([]);
    }
    setFormMsg(null);
    setComposerOpen(true);
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || !user) return;
    const list = Array.from(files);
    if (photoPaths.length + list.length > 4) {
      setFormMsg({ type: 'err', text: 'You can attach up to 4 photos per review.' });
      return;
    }
    setUploadingPhoto(true);
    setFormMsg(null);
    try {
      const next: string[] = [];
      for (const f of list) {
        next.push(await uploadReviewPhoto(f, user.id));
      }
      setPhotoPaths((prev) => [...prev, ...next]);
    } catch (e) {
      setFormMsg({ type: 'err', text: e instanceof Error ? e.message : 'Photo upload failed.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeEligible) return;
    setSubmitting(true);
    setFormMsg(null);
    try {
      await submitCustomerReview({
        orderItemId: activeEligible.order_item_id,
        rating,
        title: title.trim(),
        body: body.trim(),
        photoPaths,
      });
      triggerOwnerNotificationDispatch();
      setFormMsg({
        type: 'ok',
        text: 'Thank you! Your verified review has been saved and will appear after moderation.',
      });
      setComposerOpen(false);
      await loadAll();
    } catch (err) {
      setFormMsg({ type: 'err', text: err instanceof Error ? err.message : 'Could not save review.' });
    } finally {
      setSubmitting(false);
    }
  };

  const summary = useMemo(
    () => (payload ? summarizeReviews(payload.reviews) : { average: 0, count: 0, counts: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } }),
    [payload]
  );

  useEffect(() => {
    if (!onSummaryChange || !payload) return;
    onSummaryChange({
      average: summary.average,
      count: summary.count,
      canReview: Boolean(user && activeEligible),
    });
  }, [onSummaryChange, payload, summary.average, summary.count, user, activeEligible]);

  if (!payload || !payload.enabled) return null;

  const visibleReviews = filterAndSortReviews(payload.reviews, filter, sort);

  const handleQuickStarPick = (star: number) => {
    setQuickStarNotice(null);
    if (user && activeEligible) {
      setSelectedOrderItemId(activeEligible.order_item_id);
      setRating(star);
      if (activeEligible.review) {
        setTitle(activeEligible.review.title);
        setBody(activeEligible.review.body);
        setPhotoPaths(activeEligible.review.photo_paths ?? []);
      } else {
        setTitle('');
        setBody('');
        setPhotoPaths([]);
      }
      setFormMsg(null);
      setComposerOpen(true);
    } else if (!user) {
      setQuickStarNotice('Sign in to your account with a delivered order to give a verified star rating.');
    } else {
      setQuickStarNotice('Verified star ratings unlock once your order containing this product is marked Delivered.');
    }
  };

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="border-t border-gold-400/30 bg-[#FFF9F1] py-12 sm:py-16"
    >
      <div className="container-site max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow text-[#C6A15B]">Verified Buyer Reviews</p>
            <h2 id="reviews-heading" className="mt-1 font-heading text-2xl text-[#310A18] sm:text-3xl">
              Customer Feedback for {productName}
            </h2>
          </div>

          {user && activeEligible && (
            <button
              type="button"
              onClick={() => openEditor(activeEligible)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#64152F] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#4C0F23]"
            >
              <Star className="h-4 w-4 text-[#C6A15B]" aria-hidden="true" />
              {activeEligible.review ? 'Edit Your Review' : 'Write a Verified Review'}
            </button>
          )}
        </div>

        {/* Summary & Star Breakdown */}
        {summary.count > 0 ? (
          <div className="mt-6 grid gap-6 rounded-2xl border border-[#C6A15B]/30 bg-white p-5 shadow-sm sm:grid-cols-[220px_1fr] sm:p-6">
            <div className="flex flex-col items-center justify-center border-b border-slate-100 pb-4 text-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-6">
              <p className="font-heading text-4xl font-bold text-[#310A18]">{summary.average.toFixed(1)}</p>
              <div className="mt-1.5 flex items-center gap-0.5 text-[#C6A15B]" aria-label={`${summary.average} out of 5 stars`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-4 w-4 ${n <= Math.round(summary.average) ? 'fill-[#C6A15B] text-[#C6A15B]' : 'text-slate-300'}`}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Based on {summary.count} verified purchase{summary.count === 1 ? '' : 's'}
              </p>
            </div>

            <div className="space-y-2">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const n = summary.counts[star];
                const pct = summary.count > 0 ? Math.round((n / summary.count) * 100) : 0;
                const active = filter === star;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setFilter(active ? 'all' : star)}
                    className={`flex w-full items-center gap-3 rounded px-1.5 py-0.5 text-xs transition-colors ${
                      active ? 'bg-[#FFF9F1] font-bold text-[#64152F]' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="w-8 text-left tabular-nums">{star} ★</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-[#C6A15B]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-10 text-right tabular-nums text-slate-500">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-[#C6A15B]/25 bg-white p-6 text-center shadow-sm">
            <p className="font-heading text-lg text-[#310A18]">No reviews yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Reviews open to signed-in customers once an order for this piece is Delivered.
            </p>
          </div>
        )}

        {/* Amazon / Flipkart interactive "Rate this Product" bar */}
        <div className="mt-4 rounded-2xl border border-[#C6A15B]/30 bg-white p-4 shadow-sm sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#310A18]">
                {activeEligible?.review ? 'Update your star rating' : 'Rate this product'}
              </p>
              <p className="text-xs text-slate-500">
                {user && activeEligible
                  ? 'Tap a star to open your verified review form.'
                  : 'Verified buyers can rate 1 to 5 stars and add photos after delivery.'}
              </p>
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="Give star rating">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= (hoverQuickStar || (activeEligible?.review?.rating ?? 0));
                return (
                  <button
                    key={star}
                    type="button"
                    onMouseEnter={() => setHoverQuickStar(star)}
                    onMouseLeave={() => setHoverQuickStar(0)}
                    onClick={() => handleQuickStarPick(star)}
                    aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50/80 transition-colors hover:border-[#C6A15B] hover:bg-[#FFF9F1]"
                  >
                    <Star
                      className={`h-5 w-5 transition-colors ${
                        active ? 'fill-[#C6A15B] text-[#C6A15B]' : 'text-slate-300'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </div>
          {quickStarNotice && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900" role="status">
              <span>{quickStarNotice}</span>
              <Link
                to={user ? '/account/orders' : '/account'}
                className="font-bold text-[#64152F] underline underline-offset-2"
              >
                {user ? 'View My Orders →' : 'Sign In →'}
              </Link>
            </div>
          )}
        </div>

        {/* Customer's own existing/pending review notice */}
        {eligibleItems.some((i) => i.review) && (
          <div className="mt-4 space-y-2">
            {eligibleItems
              .filter((i) => i.review)
              .map((item) => (
                <div
                  key={item.order_item_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6A15B]/35 bg-white px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#310A18]">
                      Your review for Order #{item.order_number} (Size {item.size}):
                    </span>{' '}
                    <span className="capitalize font-semibold text-amber-700">{item.review?.status}</span>
                    {item.review?.status === 'rejected' && item.review.rejection_reason && (
                      <span className="ml-2 text-rose-600">— {item.review.rejection_reason}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditor(item)}
                    className="font-semibold text-[#64152F] underline"
                  >
                    Edit review
                  </button>
                </div>
              ))}
          </div>
        )}

        {formMsg && (
          <p
            role="status"
            className={`mt-4 rounded-xl border px-4 py-3 text-xs font-medium ${
              formMsg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {formMsg.text}
          </p>
        )}

        {/* Eligible Buyer Composer */}
        {composerOpen && activeEligible && (
          <form
            onSubmit={handleSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-[#64152F]/25 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-xl text-[#310A18]">
                {activeEligible.review ? 'Update Your Verified Review' : 'Write a Verified Review'}
              </h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close review editor"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {eligibleItems.length > 1 && (
              <label className="block text-xs font-semibold text-slate-700">
                Delivered Order Item
                <select
                  value={activeEligible.order_item_id}
                  onChange={(e) => {
                    const found = eligibleItems.find((i) => i.order_item_id === e.target.value);
                    if (found) openEditor(found);
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm"
                >
                  {eligibleItems.map((i) => (
                    <option key={i.order_item_id} value={i.order_item_id}>
                      Order #{i.order_number} · Size {i.size}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-700">Rating *</p>
              <div className="mt-1.5 flex items-center gap-1.5" role="radiogroup" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`${n} star${n === 1 ? '' : 's'}`}
                    aria-checked={rating === n}
                    role="radio"
                    onClick={() => setRating(n)}
                    className="rounded p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`h-6 w-6 ${n <= rating ? 'fill-[#C6A15B] text-[#C6A15B]' : 'text-slate-300'}`}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Headline (optional)
              <input
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Soft fabric & peaceful print"
                className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Your review
              <textarea
                rows={3}
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share fit, fabric feel, print quality, and delivery experience…"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm"
              />
            </label>

            <div>
              <p className="text-xs font-semibold text-slate-700">Photos (optional, up to 4)</p>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => {
                  void handlePhotoUpload(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="mt-2 flex flex-wrap items-center gap-2.5">
                {photoPaths.map((p, idx) => (
                  <div key={p} className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate-200">
                    <img src={reviewPhotoUrl(p)} alt={`Review upload ${idx + 1}`} className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotoPaths((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove photo ${idx + 1}`}
                      className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {photoPaths.length < 4 && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex h-16 items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-medium text-slate-600 hover:border-[#64152F] hover:text-[#64152F]"
                  >
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    {uploadingPhoto ? 'Uploading…' : 'Add photo'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="min-h-[40px] rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
              >
                {submitting ? 'Submitting…' : 'Submit Verified Review'}
              </button>
            </div>
          </form>
        )}

        {/* Filter & Sort Controls */}
        {summary.count > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['all', 'All Reviews'],
                  ['photos', 'With Photos'],
                  [5, '5 ★'],
                  [4, '4 ★'],
                  [3, '3 ★'],
                  [2, '2 ★'],
                  [1, '1 ★'],
                ] as [ReviewStarFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={String(id)}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                    filter === id
                      ? 'border-[#64152F] bg-[#64152F] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#C6A15B]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span>Sort:</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as ReviewSortOption)}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800"
              >
                <option value="newest">Most Recent</option>
                <option value="highest">Highest Rating</option>
                <option value="lowest">Lowest Rating</option>
              </select>
            </label>
          </div>
        )}

        {/* Review Cards */}
        {visibleReviews.length > 0 && (
          <ul className="mt-5 space-y-4">
            {visibleReviews.map((r) => (
              <li key={r.id} className="rounded-2xl border border-[#C6A15B]/25 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5 text-[#C6A15B]" aria-label={`${r.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${n <= r.rating ? 'fill-[#C6A15B] text-[#C6A15B]' : 'text-slate-200'}`}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      {r.title && <h3 className="font-semibold text-sm text-slate-900">{r.title}</h3>}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{r.reviewer_name}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Verified Buyer
                      </span>
                      <span>· {new Date(r.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                    </p>
                  </div>
                </div>

                {r.body && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">{r.body}</p>}

                {r.photo_paths?.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.photo_paths.map((p, idx) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setLightboxUrl(reviewPhotoUrl(p))}
                        className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 hover:border-[#64152F]"
                      >
                        <img
                          src={reviewPhotoUrl(p)}
                          alt={`Customer photo ${idx + 1}`}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {r.admin_reply && (
                  <div className="mt-4 rounded-xl border-l-2 border-[#64152F] bg-[#FFF9F1] px-4 py-3 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-[#64152F]">
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> Reply from SHREEJI
                    </p>
                    <p className="mt-1 text-slate-700">{r.admin_reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {summary.count > 0 && visibleReviews.length === 0 && (
          <p className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">
            No reviews match the selected filter.
          </p>
        )}

        {lightboxUrl && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
            onClick={() => setLightboxUrl(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Review photo zoom"
          >
            <img
              src={lightboxUrl}
              alt="Customer review upload"
              className="max-h-[85vh] max-w-full rounded-xl bg-white object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}
      </div>
    </section>
  );
}
