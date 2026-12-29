import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  requireReason?: boolean;
  showReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  defaultReason?: string;
  busy?: boolean;
  errorMessage?: string | null;
  onConfirm: (reason: string) => void | Promise<void>;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Keep / Cancel',
  tone = 'primary',
  requireReason = false,
  showReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Enter a clear reason…',
  defaultReason = '',
  busy = false,
  errorMessage,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState(defaultReason);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason(defaultReason);
      setLocalError(null);
    }
  }, [open, defaultReason]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const showReasonField = showReason || requireReason;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = reason.trim();
    if (requireReason && !trimmed) {
      setLocalError('Please enter a reason to continue.');
      return;
    }
    setLocalError(null);
    await onConfirm(trimmed);
  };

  const dialogNode = (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="presentation">
      <div
        className="fixed inset-0 bg-[#310A18]/60 backdrop-blur-sm animate-fade-in"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#C6A15B]/45 bg-[#FFF9F1] shadow-2xl animate-fade-up"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#C6A15B]/25 bg-[#64152F] px-5 py-4 text-[#FFF9F1]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C6A15B]/20 text-[#C6A15B]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 id="confirm-dialog-title" className="font-heading text-lg font-semibold leading-snug">
              {title}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#FFF9F1]/80 hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {description && <p className="text-sm leading-relaxed text-[#310A18]/85">{description}</p>}

          {showReasonField && (
            <div>
              <label htmlFor="confirm-dialog-reason" className="mb-1.5 block text-xs font-semibold text-[#64152F]">
                {reasonLabel} {requireReason ? <span className="text-rose-600">*</span> : '(optional)'}
              </label>
              <textarea
                id="confirm-dialog-reason"
                rows={3}
                maxLength={400}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setLocalError(null);
                }}
                placeholder={reasonPlaceholder}
                autoFocus
                className="w-full rounded-lg border border-[#C6A15B]/45 bg-white px-3 py-2 text-sm text-[#310A18] placeholder:text-[#310A18]/40 focus:border-[#64152F] focus:outline-none focus:ring-2 focus:ring-[#64152F]/15"
              />
            </div>
          )}

          {(localError || errorMessage) && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
              {localError || errorMessage}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-[#64152F]/25 bg-white px-4 text-xs font-semibold text-[#64152F] hover:bg-[#FFF3E3] disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`min-h-[40px] rounded-lg px-4 text-xs font-bold text-white shadow-sm disabled:opacity-60 ${
                tone === 'danger'
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-[#64152F] hover:bg-[#4C0F23]'
              }`}
            >
              {busy ? 'Working…' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(dialogNode, document.body) : dialogNode;
}
