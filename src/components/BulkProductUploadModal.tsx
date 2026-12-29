import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createMediaUrl } from '@/lib/content';
import { uploadProductImage } from '@/lib/products';
import type { AdminCategoryRow } from '@/lib/adminShared';
import {
  BULK_SIZES,
  buildSampleBulkCsv,
  createEmptyBulkRow,
  createSingleBulkRow,
  parseCsvToBulkRows,
  validateBulkRow,
  type BulkProductRow,
} from '@/lib/bulkProducts';

export function BulkProductUploadModal({
  open,
  categories,
  onClose,
  onImported,
}: {
  open: boolean;
  categories: AdminCategoryRow[];
  onClose: () => void;
  onImported: () => void;
}) {
  const defaultCatId = categories[0]?.id ?? '';
  const [rows, setRows] = useState<BulkProductRow[]>(() => [
    createEmptyBulkRow(defaultCatId),
    createEmptyBulkRow(defaultCatId),
  ]);
  const [globalStockFill, setGlobalStockFill] = useState('15');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [uploadingRowKey, setUploadingRowKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setRows((prev) =>
      prev.length > 0
        ? prev.map((r) => ({ ...r, categoryId: r.categoryId || defaultCatId }))
        : [createEmptyBulkRow(defaultCatId), createEmptyBulkRow(defaultCatId)]
    );
  }, [open, defaultCatId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, importing, onClose]);

  if (!open) return null;

  const updateRow = (rowKey: string, patch: Partial<BulkProductRow>) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowKey === rowKey
          ? {
              ...r,
              ...patch,
              uploadState: r.uploadState === 'success' ? 'success' : 'idle',
              uploadMessage: undefined,
            }
          : r
      )
    );
  };

  const addRows = (count: number) => {
    setRows((prev) => [...prev, ...Array.from({ length: count }, () => createEmptyBulkRow(defaultCatId))]);
  };

  const duplicateRow = (row: BulkProductRow) => {
    const copy: BulkProductRow = {
      ...row,
      rowKey: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: row.name ? `${row.name} (Copy)` : '',
      stock: { ...row.stock },
      images: [...row.images],
      uploadState: 'idle',
      uploadMessage: undefined,
    };
    setRows((prev) => [...prev, copy]);
  };

  const removeRow = (rowKey: string) => {
    setRows((prev) => (prev.length <= 1 ? [createEmptyBulkRow(defaultCatId)] : prev.filter((r) => r.rowKey !== rowKey)));
  };

  const downloadSampleCsv = () => {
    const csv = buildSampleBulkCsv(categories);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'shreeji-bulk-products-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBanner({
      tone: 'info',
      text: 'Sample CSV downloaded. Edit in Excel or Google Sheets, then upload below (or type directly into the table).',
    });
  };

  const handleCsvFile = async (file: File) => {
    setBanner(null);
    const text = await file.text();
    const parsed = parseCsvToBulkRows(text, categories);
    if (parsed.length === 0) {
      setBanner({
        tone: 'error',
        text: 'No product rows were found in that CSV. Download the sample template to verify headers.',
      });
      return;
    }
    setRows(parsed.slice(0, 60));
    const readyCount = parsed.slice(0, 60).filter((r) => validateBulkRow(r).length === 0).length;
    setBanner({
      tone: 'info',
      text: `Loaded ${Math.min(parsed.length, 60)} rows (${readyCount} ready to upload). You can edit any cell or attach photos before importing.`,
    });
  };

  const handleRowPhotoUpload = async (row: BulkProductRow, files: FileList) => {
    const incoming = Array.from(files).slice(0, 8 - row.images.length);
    if (incoming.length === 0) return;
    setUploadingRowKey(row.rowKey);
    const nextImages = [...row.images];
    for (const file of incoming) {
      try {
        const res = await uploadProductImage(file, row.name || 'bulk-product');
        nextImages.push({ storage_path: res.path, alt_text: res.alt });
      } catch (e) {
        setBanner({ tone: 'error', text: e instanceof Error ? e.message : 'Photo upload failed.' });
        break;
      }
    }
    updateRow(row.rowKey, { images: nextImages });
    setUploadingRowKey(null);
  };

  const applyStockToAll = () => {
    const clean = globalStockFill.replace(/[^0-9]/g, '');
    if (clean === '') return;
    setRows((prev) =>
      prev.map((r) =>
        r.uploadState === 'success'
          ? r
          : { ...r, stock: { S: clean, M: clean, L: clean, XL: clean } }
      )
    );
  };

  const setAllPublish = (publish: boolean) => {
    setRows((prev) => prev.map((r) => (r.uploadState === 'success' ? r : { ...r, publish })));
  };

  const pendingReadyRows = rows.filter(
    (r) => r.uploadState !== 'success' && validateBulkRow(r).length === 0
  );

  const runBatchImport = async () => {
    if (pendingReadyRows.length === 0) {
      setBanner({
        tone: 'error',
        text: 'Fix the highlighted missing fields on at least one product row before importing.',
      });
      return;
    }
    setImporting(true);
    setBanner(null);
    let succeeded = 0;
    let failed = 0;
    const total = pendingReadyRows.length;

    for (let i = 0; i < pendingReadyRows.length; i += 1) {
      const target = pendingReadyRows[i];
      setProgress({ current: i + 1, total });
      setRows((prev) =>
        prev.map((r) => (r.rowKey === target.rowKey ? { ...r, uploadState: 'uploading', uploadMessage: undefined } : r))
      );

      const res = await createSingleBulkRow(target);
      if (res.ok) {
        succeeded += 1;
        setRows((prev) =>
          prev.map((r) =>
            r.rowKey === target.rowKey
              ? { ...r, uploadState: 'success', uploadMessage: target.publish ? 'Published' : 'Saved Draft' }
              : r
          )
        );
      } else {
        failed += 1;
        setRows((prev) =>
          prev.map((r) =>
            r.rowKey === target.rowKey
              ? { ...r, uploadState: 'error', uploadMessage: res.error || 'Failed to upload' }
              : r
          )
        );
      }
    }

    setImporting(false);
    setProgress(null);
    if (succeeded > 0) onImported();
    setBanner({
      tone: failed === 0 ? 'success' : 'error',
      text:
        failed === 0
          ? `Successfully uploaded ${succeeded} product${succeeded === 1 ? '' : 's'} to your Catalogue!`
          : `Uploaded ${succeeded} product${succeeded === 1 ? '' : 's'}; ${failed} failed — review the error badges below and retry.`,
    });
  };

  const modal = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-5" role="presentation">
      <div
        className="fixed inset-0 bg-[#310A18]/65 backdrop-blur-sm"
        onClick={() => !importing && onClose()}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bulk Product Upload"
        className="relative z-10 flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#C6A15B]/45 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#C6A15B]/25 bg-[#64152F] px-5 py-4 text-white">
          <div>
            <p className="flex items-center gap-1.5 text-[0.65rem] font-bold uppercase tracking-widest text-[#C6A15B]">
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" /> Fast Multi-Product Importer
            </p>
            <h2 className="mt-0.5 font-heading text-lg font-bold sm:text-xl">Bulk Upload Products</h2>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            aria-label="Close bulk upload modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 text-white/90 hover:bg-white/10 disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-[#64152F] hover:text-[#64152F]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download CSV Template
            </button>
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#64152F]/40 bg-[#FFF9F1] px-3 text-xs font-bold text-[#64152F] hover:bg-[#64152F] hover:text-white">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import .CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                disabled={importing}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleCsvFile(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              disabled={importing}
              onClick={() => addRows(1)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Row
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => addRows(5)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              +5 Rows
            </button>
          </div>

          {/* Quick Bulk Fill Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
              <span className="text-[0.68rem] font-medium text-slate-500">All Stock:</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={globalStockFill}
                onChange={(e) => setGlobalStockFill(e.target.value)}
                aria-label="Default stock for all rows"
                className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-xs"
              />
              <button
                type="button"
                disabled={importing}
                onClick={applyStockToAll}
                className="rounded bg-slate-800 px-2 py-1 text-[0.65rem] font-bold text-white hover:bg-slate-700"
              >
                Apply
              </button>
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={() => setAllPublish(true)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[0.68rem] font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              Publish All
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => setAllPublish(false)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[0.68rem] font-semibold text-slate-600 hover:bg-slate-100"
            >
              All Drafts
            </button>
          </div>
        </div>

        {banner && (
          <div
            role="status"
            className={`mx-5 mt-3 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
              banner.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : banner.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* Rows List */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          {rows.map((row, idx) => {
            const issues = validateBulkRow(row);
            const isSuccess = row.uploadState === 'success';
            const isUploading = row.uploadState === 'uploading';
            const isError = row.uploadState === 'error';

            return (
              <div
                key={row.rowKey}
                className={`rounded-xl border p-3.5 transition-colors ${
                  isSuccess
                    ? 'border-emerald-300 bg-emerald-50/40'
                    : isError
                      ? 'border-rose-300 bg-rose-50/50'
                      : issues.length === 0
                        ? 'border-slate-200 bg-white'
                        : 'border-amber-200 bg-amber-50/20'
                }`}
              >
                {/* Row header */}
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[0.68rem] font-bold text-white">
                      {idx + 1}
                    </span>
                    {isSuccess ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[0.65rem] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" /> {row.uploadMessage ?? 'Uploaded'}
                      </span>
                    ) : isUploading ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[0.65rem] font-bold text-indigo-800">
                        <Loader2 className="h-3 w-3 animate-spin" /> Uploading…
                      </span>
                    ) : isError ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[0.65rem] font-bold text-rose-700">
                        <AlertCircle className="h-3 w-3" /> {row.uploadMessage}
                      </span>
                    ) : issues.length === 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[0.65rem] font-semibold text-emerald-700">
                        Ready to upload
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[0.65rem] font-medium text-amber-900">
                        Needs: {issues.join(', ')}
                      </span>
                    )}
                  </div>

                  {!isSuccess && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => duplicateRow(row)}
                        title="Duplicate row"
                        className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[0.68rem] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" /> Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => removeRow(row.rowKey)}
                        aria-label={`Remove row ${idx + 1}`}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded border border-rose-200 bg-white px-2 text-[0.68rem] font-medium text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Row fields */}
                <fieldset disabled={importing || isSuccess} className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
                  {/* Photo upload slot */}
                  <div className="flex items-center gap-2 lg:col-span-2">
                    {row.images[0] ? (
                      <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <img
                          src={createMediaUrl(row.images[0].storage_path)}
                          alt={row.name || 'Preview'}
                          className="h-full w-full object-cover"
                        />
                        {row.images.length > 1 && (
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[0.55rem] font-bold text-white">
                            +{row.images.length - 1}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-[0.6rem] text-slate-400">
                        Photo
                      </div>
                    )}
                    <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[0.68rem] font-semibold text-slate-700 hover:bg-slate-100">
                      <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{uploadingRowKey === row.rowKey ? '…' : 'Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="sr-only"
                        disabled={importing || isSuccess || uploadingRowKey === row.rowKey}
                        onChange={(e) => {
                          if (e.target.files) void handleRowPhotoUpload(row, e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {/* Product Name */}
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-3">
                    Product Name *
                    <input
                      value={row.name}
                      maxLength={120}
                      onChange={(e) => updateRow(row.rowKey, { name: e.target.value })}
                      placeholder="e.g. Radha Rani Ivory Tee"
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                    />
                  </label>

                  {/* Category */}
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-2">
                    Category *
                    <select
                      value={row.categoryId}
                      onChange={(e) => updateRow(row.rowKey, { categoryId: e.target.value })}
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                    >
                      <option value="">Choose…</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Selling Price & MRP */}
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-1">
                    Price (₹) *
                    <input
                      type="number"
                      min={1}
                      value={row.price}
                      onChange={(e) => updateRow(row.rowKey, { price: e.target.value })}
                      placeholder="799"
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                    />
                  </label>
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-1">
                    MRP (₹)
                    <input
                      type="number"
                      min={0}
                      value={row.mrp}
                      onChange={(e) => updateRow(row.rowKey, { mrp: e.target.value })}
                      placeholder="999"
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                    />
                  </label>

                  {/* Stock S M L XL */}
                  <div className="lg:col-span-3">
                    <span className="block text-[0.68rem] font-semibold text-slate-600">Stock (S / M / L / XL) *</span>
                    <div className="mt-0.5 grid grid-cols-4 gap-1">
                      {BULK_SIZES.map((sz) => (
                        <input
                          key={sz}
                          type="number"
                          min={0}
                          max={10000}
                          aria-label={`Row ${idx + 1} ${sz} stock`}
                          placeholder={sz}
                          value={row.stock[sz]}
                          onChange={(e) =>
                            updateRow(row.rowKey, { stock: { ...row.stock, [sz]: e.target.value } })
                          }
                          className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-1.5 text-center text-xs text-slate-900"
                        />
                      ))}
                    </div>
                  </div>

                  {/* Second sub-row: Colours, Audience, Theme Line, Specs, Flags */}
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-2">
                    Colours (comma separated)
                    <input
                      value={row.colours}
                      onChange={(e) => updateRow(row.rowKey, { colours: e.target.value })}
                      placeholder="White, Ivory"
                      className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                    />
                  </label>
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-2">
                    Audience
                    <select
                      value={row.audience}
                      onChange={(e) => updateRow(row.rowKey, { audience: e.target.value as 'unisex' | 'men' | 'women' })}
                      className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900"
                    >
                      <option value="unisex">Unisex</option>
                      <option value="men">Men</option>
                      <option value="women">Women</option>
                    </select>
                  </label>
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-3">
                    Theme Line
                    <input
                      value={row.themeLine}
                      maxLength={120}
                      onChange={(e) => updateRow(row.rowKey, { themeLine: e.target.value })}
                      placeholder="Short subtitle on product card"
                      className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                    />
                  </label>
                  <label className="text-[0.68rem] font-semibold text-slate-600 lg:col-span-2">
                    Fabric
                    <input
                      value={row.fabric}
                      maxLength={120}
                      onChange={(e) => updateRow(row.rowKey, { fabric: e.target.value })}
                      placeholder="Combed Cotton"
                      className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-3 pt-2 lg:col-span-3 lg:pt-4">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={row.vrindavan}
                        onChange={(e) => updateRow(row.rowKey, { vrindavan: e.target.checked })}
                        className="accent-[#64152F]"
                      />
                      Vrindavan
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                      <input
                        type="checkbox"
                        checked={row.publish}
                        onChange={(e) => updateRow(row.rowKey, { publish: e.target.checked })}
                        className="accent-emerald-700"
                      />
                      Publish Live
                    </label>
                  </div>
                </fieldset>
              </div>
            );
          })}
        </div>

        {/* Footer action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="text-xs text-slate-600">
            {progress ? (
              <span className="font-semibold text-[#64152F]">
                Uploading {progress.current} of {progress.total} products…
              </span>
            ) : (
              <span>
                <strong>{pendingReadyRows.length}</strong> ready to upload ·{' '}
                {rows.filter((r) => r.uploadState === 'success').length} uploaded
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Close
            </button>
            <button
              type="button"
              disabled={importing || pendingReadyRows.length === 0}
              onClick={() => void runBatchImport()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-50"
            >
              {importing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Uploading…
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Upload {pendingReadyRows.length} Ready Product
                  {pendingReadyRows.length === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
