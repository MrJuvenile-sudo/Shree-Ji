import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { buildWhatsAppChatUrl } from '@/lib/whatsapp';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyAdmin } from '@/components/EmptyAdmin';
import { friendlyError, formatMoney, type AdminMobileNumberRow } from '@/lib/adminShared';

type SourceFilter = 'all' | 'orders' | 'pos' | 'signup' | 'design_request' | 'manual';

const SOURCE_LABELS: Record<string, string> = {
  order: 'Online Order',
  pos: 'POS Counter',
  signup: 'Account Signup',
  profile: 'Profile',
  address: 'Saved Address',
  design_request: 'Design Request',
  manual: 'Manual',
};

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function MobileNumbersAdmin({
  rows,
  canDelete,
  onRefresh,
}: {
  rows: AdminMobileNumberRow[];
  canDelete: boolean;
  onRefresh: () => void;
}) {
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<AdminMobileNumberRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminMobileNumberRow | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const q = query.trim().toLowerCase();

  const counts = useMemo(() => {
    let orders = 0;
    let pos = 0;
    let signup = 0;
    let design = 0;
    let manual = 0;
    let revenue = 0;
    for (const r of rows) {
      const sList = r.sources ?? [r.source];
      if (sList.includes('order') || r.orders_count > 0) orders += 1;
      if (sList.includes('pos')) pos += 1;
      if (sList.includes('signup') || sList.includes('profile') || r.user_id) signup += 1;
      if (sList.includes('design_request')) design += 1;
      if (sList.includes('manual') || r.source === 'manual') manual += 1;
      revenue += Number(r.total_spent || 0);
    }
    return { total: rows.length, orders, pos, signup, design, manual, revenue };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const sList = r.sources ?? [r.source];
      if (sourceFilter === 'orders' && !sList.includes('order') && r.orders_count === 0) return false;
      if (sourceFilter === 'pos' && !sList.includes('pos')) return false;
      if (sourceFilter === 'signup' && !sList.includes('signup') && !sList.includes('profile') && !r.user_id) return false;
      if (sourceFilter === 'design_request' && !sList.includes('design_request')) return false;
      if (sourceFilter === 'manual' && !sList.includes('manual') && r.source !== 'manual') return false;
      if (!q) return true;
      return (
        r.phone.toLowerCase().includes(q) ||
        r.phone_normalized.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.state.toLowerCase().includes(q) ||
        r.pincode.toLowerCase().includes(q) ||
        r.last_order_number.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [rows, sourceFilter, q]);

  const copyPhone = async (row: AdminMobileNumberRow) => {
    try {
      await navigator.clipboard.writeText(row.phone);
      setCopiedId(row.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const exportCsv = () => {
    const headers = [
      'Phone',
      'Full Name',
      'Email',
      'City',
      'State',
      'Pincode',
      'Address',
      'Channels',
      'Orders Count',
      'Total Spent (INR)',
      'Last Order #',
      'WhatsApp Opt-In',
      'Notes',
      'Last Active',
    ];
    const lines = filtered.map((r) => [
      r.phone,
      r.full_name,
      r.email,
      r.city,
      r.state,
      r.pincode,
      r.address_line,
      (r.sources?.length ? r.sources : [r.source]).map((s) => SOURCE_LABELS[s] ?? s).join(' | '),
      r.orders_count,
      r.total_spent,
      r.last_order_number,
      r.whatsapp_opt_in ? 'Yes' : 'No',
      r.notes,
      new Date(r.last_seen_at).toLocaleString('en-IN'),
    ]);
    const csv = '\uFEFF' + [headers, ...lines].map((line) => line.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shreeji-mobile-numbers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const executeDelete = async (target: AdminMobileNumberRow) => {
    const { error } = await supabase.rpc('admin_delete_mobile_number', { p_id: target.id });
    if (error) {
      setBanner({ tone: 'error', text: friendlyError(error) });
      return;
    }
    setBanner({ tone: 'success', text: `Removed ${target.phone} from directory.` });
    onRefresh();
  };

  return (
    <section className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-400">
            <Phone className="h-3.5 w-3.5 text-[#64152F]" aria-hidden="true" /> Total Mobile Numbers
          </p>
          <p className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-slate-900">{counts.total}</p>
          <p className="mt-0.5 text-[0.68rem] text-slate-500">Auto-captured &amp; deduplicated</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-400">
            <ShoppingBag className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> Ordered Customers
          </p>
          <p className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-slate-900">{counts.orders}</p>
          <p className="mt-0.5 text-[0.68rem] text-slate-500">Total spend {formatMoney(counts.revenue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-400">
            <UserCheck className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" /> Registered Accounts
          </p>
          <p className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-slate-900">{counts.signup}</p>
          <p className="mt-0.5 text-[0.68rem] text-slate-500">Signups &amp; saved profiles</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-wider text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-gold-600" aria-hidden="true" /> Custom Design Leads
          </p>
          <p className="mt-1.5 font-heading text-2xl font-bold tabular-nums text-slate-900">{counts.design}</p>
          <p className="mt-0.5 text-[0.68rem] text-slate-500">POS walk-ins: {counts.pos}</p>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter contacts by channel">
          {(
            [
              { id: 'all', label: `All (${counts.total})` },
              { id: 'orders', label: `Orders (${counts.orders})` },
              { id: 'pos', label: `POS (${counts.pos})` },
              { id: 'signup', label: `Signups (${counts.signup})` },
              { id: 'design_request', label: `Design Requests (${counts.design})` },
              { id: 'manual', label: `Manual (${counts.manual})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setSourceFilter(pill.id)}
              className={`min-h-[34px] rounded-full border px-3 text-xs font-semibold transition-colors ${
                sourceFilter === pill.id
                  ? 'border-[#64152F] bg-[#64152F] text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mobile, name, email, city, order #…"
              aria-label="Search mobile numbers"
              className="h-9 w-56 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 sm:w-64"
            />
          </div>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-[#64152F] hover:text-[#64152F] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingRow(null);
              setModalOpen(true);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#64152F] px-3.5 text-xs font-bold text-white hover:bg-[#4C0F23]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Mobile No.
          </button>
        </div>
      </div>

      {banner && (
        <p
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-xs font-semibold ${
            banner.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {banner.text}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyAdmin
          text={
            q
              ? `No mobile numbers match "${query}".`
              : 'No mobile numbers recorded yet. Numbers from new orders, signups, and design requests appear here automatically.'
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[0.68rem] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Mobile Number</th>
                    <th className="px-4 py-3">Customer &amp; Email</th>
                    <th className="px-4 py-3">Location / Address</th>
                    <th className="px-4 py-3">Channels</th>
                    <th className="px-4 py-3">Orders &amp; Spend</th>
                    <th className="px-4 py-3">Notes &amp; Activity</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => {
                    const waUrl = row.whatsapp_opt_in
                      ? buildWhatsAppChatUrl(row.phone, `Namaste ${row.full_name || 'Ji'}, reaching out from SHREEJI.`)
                      : '';
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-sm font-bold text-slate-900">{row.phone}</span>
                            <button
                              type="button"
                              onClick={() => void copyPhone(row)}
                              aria-label={`Copy ${row.phone}`}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {copiedId === row.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.65rem] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" /> WhatsApp
                            </a>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-slate-900">{row.full_name || 'Guest Customer'}</p>
                          {row.email && (
                            <p className="mt-0.5 flex items-center gap-1 text-slate-500">
                              <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="max-w-[200px] truncate">{row.email}</span>
                            </p>
                          )}
                        </td>

                        <td className="max-w-[220px] px-4 py-3 align-top text-slate-600">
                          {row.city || row.state || row.pincode ? (
                            <div>
                              <p className="font-medium text-slate-800">
                                {[row.city, row.state].filter(Boolean).join(', ')}
                                {row.pincode ? ` - ${row.pincode}` : ''}
                              </p>
                              {row.address_line && <p className="mt-0.5 truncate text-[0.68rem] text-slate-500">{row.address_line}</p>}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex max-w-[170px] flex-wrap gap-1">
                            {(row.sources?.length ? row.sources : [row.source]).map((src) => (
                              <span
                                key={src}
                                className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[0.62rem] font-semibold text-slate-700"
                              >
                                {SOURCE_LABELS[src] ?? src}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-slate-900">
                            {row.orders_count} order{row.orders_count === 1 ? '' : 's'}
                          </p>
                          <p className="text-slate-600">{formatMoney(row.total_spent)}</p>
                          {row.last_order_number && (
                            <p className="mt-0.5 font-mono text-[0.65rem] text-slate-500">#{row.last_order_number}</p>
                          )}
                        </td>

                        <td className="max-w-[200px] px-4 py-3 align-top">
                          <p className="text-slate-500">
                            {new Date(row.last_seen_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                          </p>
                          {row.notes && <p className="mt-0.5 line-clamp-2 text-[0.68rem] text-[#64152F]">{row.notes}</p>}
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRow(row);
                                setModalOpen(true);
                              }}
                              aria-label={`Edit ${row.phone}`}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[0.68rem] font-semibold text-slate-700 hover:border-[#64152F] hover:text-[#64152F]"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(row)}
                                aria-label={`Delete ${row.phone}`}
                                className="inline-flex min-h-[32px] items-center rounded-lg border border-rose-200 bg-white px-2 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="space-y-3 lg:hidden">
            {filtered.map((row) => {
              const waUrl = row.whatsapp_opt_in
                ? buildWhatsAppChatUrl(row.phone, `Namaste ${row.full_name || 'Ji'}, reaching out from SHREEJI.`)
                : '';
              return (
                <div key={row.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-base font-bold text-slate-900">{row.phone}</span>
                        <button
                          type="button"
                          onClick={() => void copyPhone(row)}
                          aria-label={`Copy ${row.phone}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100"
                        >
                          {copiedId === row.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      <p className="text-xs font-semibold text-slate-800">{row.full_name || 'Guest Customer'}</p>
                      {row.email && <p className="text-[0.68rem] text-slate-500">{row.email}</p>}
                    </div>
                    <div className="text-right text-xs">
                      <p className="font-bold text-slate-900">{formatMoney(row.total_spent)}</p>
                      <p className="text-[0.68rem] text-slate-500">
                        {row.orders_count} order{row.orders_count === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  {(row.city || row.pincode) && (
                    <p className="flex items-center gap-1 text-[0.68rem] text-slate-600">
                      <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                      {[row.address_line, row.city, row.state, row.pincode].filter(Boolean).join(', ')}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1">
                    {(row.sources?.length ? row.sources : [row.source]).map((src) => (
                      <span key={src} className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[0.6rem] font-semibold text-slate-700">
                        {SOURCE_LABELS[src] ?? src}
                      </span>
                    ))}
                  </div>

                  {row.notes && <p className="rounded bg-[#FFF9F1] px-2.5 py-1.5 text-[0.68rem] text-[#64152F]">{row.notes}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <span className="text-[0.65rem] text-slate-400">
                      Active {new Date(row.last_seen_at).toLocaleDateString('en-IN', { dateStyle: 'short' })}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[0.68rem] font-bold text-white"
                        >
                          <MessageCircle className="h-3 w-3" /> WhatsApp
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRow(row);
                          setModalOpen(true);
                        }}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[0.68rem] font-semibold text-slate-700"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          className="inline-flex min-h-[32px] items-center rounded-lg border border-rose-200 px-2 text-rose-600"
                          aria-label={`Delete ${row.phone}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <MobileContactModal
        open={modalOpen}
        editing={editingRow}
        onClose={() => {
          setModalOpen(false);
          setEditingRow(null);
        }}
        onSaved={(msg) => {
          setModalOpen(false);
          setEditingRow(null);
          setBanner({ tone: 'success', text: msg });
          onRefresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete mobile record?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.phone} (${deleteTarget.full_name || 'Guest'}) from the Mobile Numbers directory? Past orders remain untouched.`
            : ''
        }
        confirmLabel="Delete record"
        tone="danger"
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) await executeDelete(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </section>
  );
}

function MobileContactModal({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: AdminMobileNumberRow | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [notes, setNotes] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPhone(editing?.phone ?? '');
    setFullName(editing?.full_name ?? '');
    setEmail(editing?.email ?? '');
    setCity(editing?.city ?? '');
    setStateName(editing?.state ?? '');
    setPincode(editing?.pincode ?? '');
    setAddressLine(editing?.address_line ?? '');
    setNotes(editing?.notes ?? '');
    setWhatsappOptIn(editing?.whatsapp_opt_in ?? true);
    setError(null);
  }, [open, editing]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_upsert_mobile_number', {
      p_id: editing?.id ?? null,
      p_phone: phone.trim(),
      p_full_name: fullName.trim(),
      p_email: email.trim(),
      p_city: city.trim(),
      p_state: stateName.trim(),
      p_pincode: pincode.trim(),
      p_address_line: addressLine.trim(),
      p_notes: notes.trim(),
      p_whatsapp_opt_in: whatsappOptIn,
    });
    setBusy(false);
    if (rpcError) {
      setError(friendlyError(rpcError));
      return;
    }
    onSaved(editing ? `Updated ${phone.trim()} details.` : `Saved ${phone.trim()} to directory.`);
  };

  const node = (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5" role="presentation">
      <div className="fixed inset-0 bg-[#310A18]/65 backdrop-blur-sm" onClick={() => !busy && onClose()} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editing ? `Edit ${editing.phone}` : 'Add Mobile Number'}
        className="relative z-10 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gold-400/45 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 bg-[#64152F] px-5 py-4 text-white">
          <h2 className="font-heading text-lg font-bold">
            {editing ? `Edit Contact · ${editing.phone}` : 'Add Mobile Number'}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)} className="space-y-3 p-5 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="font-semibold text-slate-700">
              Mobile Number *
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700">
              Customer Name
              <input
                value={fullName}
                maxLength={120}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700 sm:col-span-2">
              Email
              <input
                type="email"
                value={email}
                maxLength={180}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="customer@example.com"
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700">
              City
              <input
                value={city}
                maxLength={80}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700">
              State
              <input
                value={stateName}
                maxLength={80}
                onChange={(e) => setStateName(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700">
              Pincode
              <input
                value={pincode}
                maxLength={16}
                onChange={(e) => setPincode(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700">
              Street Address
              <input
                value={addressLine}
                maxLength={240}
                onChange={(e) => setAddressLine(e.target.value)}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
              />
            </label>
            <label className="font-semibold text-slate-700 sm:col-span-2">
              Admin Notes
              <textarea
                rows={2}
                maxLength={600}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="VIP size preference, WhatsApp follow-up, etc."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="accent-[#64152F]"
            />
            WhatsApp follow-up enabled
          </label>

          {error && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[38px] rounded-lg border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] rounded-lg bg-[#64152F] px-5 font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save Contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
