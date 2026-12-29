import { useCallback, useEffect, useState } from 'react';
import { Check, MessageSquare, RefreshCw, ShieldCheck, Star, X } from 'lucide-react';
import {
  adminListReviews,
  adminModerateReview,
  adminToggleGlobalReviews,
  adminToggleProductReviews,
  reviewPhotoUrl,
  type AdminReviewRow,
} from '@/lib/reviews';
import { useBusinessSettings } from '@/lib/settings';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyAdmin } from '@/components/EmptyAdmin';

export interface ReviewProductLite {
  id: string;
  name: string;
  slug: string;
  reviews_enabled?: boolean;
}

export function ReviewsAdminPanel({
  products,
  canToggle,
  onRefreshCatalogue,
}: {
  products: ReviewProductLite[];
  canToggle: boolean;
  onRefreshCatalogue: () => void;
}) {
  const { settings, refresh: refreshSettings } = useBusinessSettings();
  const [reviews, setReviews] = useState<AdminReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminReviewRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminListReviews();
      setReviews(list);
      const map: Record<string, string> = {};
      for (const r of list) map[r.id] = r.admin_reply ?? '';
      setReplyDrafts(map);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleGlobal = async () => {
    setErr(null);
    setMsg(null);
    try {
      const next = await adminToggleGlobalReviews(!settings.reviews_enabled);
      await refreshSettings();
      setMsg(next ? 'Storefront reviews enabled globally.' : 'Storefront reviews paused globally.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to toggle global reviews.');
    }
  };

  const toggleProduct = async (productId: string, current: boolean) => {
    setErr(null);
    setMsg(null);
    try {
      await adminToggleProductReviews(productId, !current);
      onRefreshCatalogue();
      setMsg('Product review visibility updated.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update product setting.');
    }
  };

  const moderate = async (
    review: AdminReviewRow,
    status: 'approved' | 'rejected' | 'pending',
    rejectionReason?: string
  ) => {
    setBusyId(review.id);
    setErr(null);
    setMsg(null);
    try {
      await adminModerateReview({
        reviewId: review.id,
        status,
        adminReply: replyDrafts[review.id] ?? review.admin_reply,
        rejectionReason,
      });
      setMsg(`Review ${status}.`);
      setRejectTarget(null);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update review.');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = reviews.filter((r) => (filter === 'all' ? true : r.status === filter));
  const counts = {
    all: reviews.length,
    pending: reviews.filter((r) => r.status === 'pending').length,
    approved: reviews.filter((r) => r.status === 'approved').length,
    rejected: reviews.filter((r) => r.status === 'rejected').length,
  };

  return (
    <div className="space-y-6">
      {/* Global + Per-Product Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-heading text-xl font-bold text-slate-900">Verified Buyer Reviews</h2>
            <p className="mt-1 text-xs text-slate-500">
              Only signed-in customers with Delivered order items can submit reviews (one per item, editable). Approve, reject, reply, or switch reviews off globally or per product.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {canToggle && (
              <button
                type="button"
                onClick={() => void toggleGlobal()}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg border px-4 text-xs font-bold transition-colors ${
                  settings.reviews_enabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {settings.reviews_enabled ? 'Reviews Enabled Globally' : 'Reviews Paused Globally'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {canToggle && products.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-[0.68rem] font-bold uppercase tracking-wider text-slate-400">
              Per-Product Review Switch
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {products.map((p) => {
                const on = p.reviews_enabled !== false;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void toggleProduct(p.id, on)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      on
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-100 text-slate-500 line-through'
                    }`}
                  >
                    {p.name}: {on ? 'ON' : 'OFF'}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {msg && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {err}
        </p>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`min-h-[36px] rounded-full border px-3.5 text-xs font-semibold capitalize transition-colors ${
              filter === key
                ? 'border-[#64152F] bg-[#64152F] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-[#64152F]'
            }`}
          >
            {key} ({counts[key]})
          </button>
        ))}
      </div>

      {/* Review Moderation Cards */}
      {filtered.length === 0 ? (
        <EmptyAdmin text={filter === 'pending' ? 'No reviews waiting for moderation.' : 'No reviews in this tab.'} />
      ) : (
        <div className="space-y-4">
          {filtered.map((r) => (
            <article key={r.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-0.5 text-[#C6A15B]">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${n <= r.rating ? 'fill-[#C6A15B] text-[#C6A15B]' : 'text-slate-200'}`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="font-heading text-lg font-bold text-slate-900">{r.product_name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-bold uppercase ${
                        r.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : r.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    By <strong className="text-slate-700">{r.reviewer_name}</strong> · Order #{r.order_number} ·{' '}
                    {new Date(r.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {r.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void moderate(r, 'approved')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve
                    </button>
                  )}
                  {r.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => setRejectTarget(r)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                    </button>
                  )}
                </div>
              </div>

              {r.title && <p className="mt-3 text-sm font-semibold text-slate-900">{r.title}</p>}
              {r.body && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{r.body}</p>}

              {r.photo_paths?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.photo_paths.map((p, i) => (
                    <a
                      key={p}
                      href={reviewPhotoUrl(p)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block h-16 w-16 overflow-hidden rounded-lg border border-slate-200"
                    >
                      <img src={reviewPhotoUrl(p)} alt={`Upload ${i + 1}`} className="h-full w-full object-cover" />
                    </a>
                  ))}
                </div>
              )}

              {r.status === 'rejected' && r.rejection_reason && (
                <p className="mt-2 text-xs font-medium text-rose-600">Rejection reason: {r.rejection_reason}</p>
              )}

              <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                <label className="flex flex-1 items-center gap-2 text-xs text-slate-600">
                  <MessageSquare className="h-4 w-4 shrink-0 text-[#64152F]" aria-hidden="true" />
                  <input
                    value={replyDrafts[r.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    maxLength={1000}
                    placeholder="Write an official SHREEJI reply…"
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                  />
                </label>
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void moderate(r, r.status === 'pending' ? 'approved' : r.status)}
                  className="inline-flex min-h-[38px] shrink-0 items-center rounded-lg border border-[#64152F] px-3.5 text-xs font-bold text-[#64152F] hover:bg-[#FFF9F1] disabled:opacity-60"
                >
                  Save Reply{r.status === 'pending' ? ' & Approve' : ''}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject review?"
        description="Provide a short reason so the buyer knows why their review was not published."
        confirmLabel="Reject Review"
        tone="danger"
        requireReason
        reasonLabel="Rejection reason"
        reasonPlaceholder="e.g. Unrelated photo or spam"
        busy={Boolean(rejectTarget && busyId === rejectTarget.id)}
        onConfirm={async (reason) => {
          if (rejectTarget) await moderate(rejectTarget, 'rejected', reason);
        }}
        onClose={() => !busyId && setRejectTarget(null)}
      />
    </div>
  );
}
