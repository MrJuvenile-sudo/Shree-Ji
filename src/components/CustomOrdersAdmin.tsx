import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Receipt, Search, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  CUSTOM_STATUS_LABELS,
  createCustomArtworkUrl,
  type CustomStatus,
} from '@/lib/customOrders';
import { EmptyAdmin } from '@/components/EmptyAdmin';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { friendlyError, formatMoney } from '@/lib/adminShared';
import { fetchProducts, productImageUrl, type Product } from '@/lib/products';

type AdminRole = 'owner' | 'manager' | 'order_staff';

interface CustomOrderRow {
  id: string;
  custom_number: string;
  customer_token: string;
  design_request_id: string | null;
  full_name: string;
  email: string;
  phone: string;
  base_product_id: string | null;
  size: string;
  placement: string;
  artwork_description: string;
  artwork_path: string | null;
  artwork_approved: boolean;
  customer_note: string;
  admin_note: string;
  status: CustomStatus;
  quoted_total: number | null;
  advance_amount: number | null;
  advance_paid: boolean;
  advance_reference: string | null;
  balance_paid: boolean;
  balance_reference: string | null;
  created_at: string;
}

interface DesignRequestLite {
  id: string;
  product_id: string | null;
  size: string;
  placement: string;
  message: string;
  email: string;
  phone: string;
  status: string;
  created_at: string;
}

const MOVES: Partial<Record<CustomStatus, CustomStatus[]>> = {
  quotation: ['quoted', 'cancelled', 'on_hold'],
  quoted: ['quotation', 'cancelled', 'on_hold'],
  advance_verification: ['artwork_approval', 'cancelled', 'on_hold'],
  artwork_approval: ['in_production', 'cancelled', 'on_hold'],
  in_production: ['quality_check', 'on_hold', 'cancelled'],
  quality_check: ['awaiting_balance', 'in_production', 'on_hold'],
  awaiting_balance: ['balance_verification', 'cancelled', 'on_hold'],
  balance_verification: ['packed', 'cancelled', 'on_hold'],
  packed: ['shipped'],
  shipped: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
  delivered: ['refunded'],
  on_hold: ['quotation', 'quoted', 'artwork_approval', 'in_production', 'quality_check', 'awaiting_balance', 'cancelled'],
};

const CLOSED_STATUSES: CustomStatus[] = ['delivered', 'refunded', 'cancelled'];
const FILTERS: { key: 'open' | 'payments' | 'production' | 'closed'; label: string; match: (status: CustomStatus) => boolean }[] = [
  { key: 'open', label: 'All open', match: (s) => !CLOSED_STATUSES.includes(s) },
  { key: 'payments', label: 'Payment checks', match: (s) => s === 'advance_verification' || s === 'balance_verification' },
  { key: 'production', label: 'In production', match: (s) => ['artwork_approval', 'in_production', 'quality_check'].includes(s) },
  { key: 'closed', label: 'Closed', match: (s) => CLOSED_STATUSES.includes(s) },
];

/* Odoo-style counter: product grid feeds the ticket on the right; every existing
   sale is a ticket in the Orders list. Delete is owner-only with double confirm. */
export default function CustomOrdersAdmin({ role }: { role: AdminRole }) {
  const [orders, setOrders] = useState<CustomOrderRow[] | null>(null);
  const [requests, setRequests] = useState<DesignRequestLite[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [productSearch, setProductSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [filter, setFilter] = useState<'open' | 'payments' | 'production' | 'closed'>('open');
  const [draftProduct, setDraftProduct] = useState<Product | null>(null);
  const [draftQty, setDraftQty] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const canEdit = role === 'owner' || role === 'manager';

  const load = useCallback(async () => {
    const [ordersResult, requestsResult, productsResult] = await Promise.all([
      supabase
        .from('custom_orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('design_requests')
        .select('id, product_id, size, placement, message, email, phone, status, created_at')
        .in('status', ['new', 'reviewing'])
        .order('created_at', { ascending: false })
        .limit(50),
      fetchProducts({ limit: 48, inStockOnly: true }).catch(() => []),
    ]);
    if (ordersResult.error || requestsResult.error) {
      setLoadError(true);
      return;
    }
    setOrders((ordersResult.data ?? []) as CustomOrderRow[]);
    setRequests((requestsResult.data ?? []) as DesignRequestLite[]);
    setProducts(productsResult as Product[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, productSearch]);

  const filteredOrders = useMemo(() => {
    const active = orders ?? [];
    const byFilter = FILTERS.find((f) => f.key === filter)!.match;
    const q = orderSearch.trim().toLowerCase();
    return active
      .filter((order) => byFilter(order.status))
      .filter((order) =>
        !q ||
        order.custom_number.toLowerCase().includes(q) ||
        order.full_name.toLowerCase().includes(q) ||
        (order.phone ?? '').includes(q) ||
        (order.email ?? '').toLowerCase().includes(q)
      );
  }, [orders, filter, orderSearch]);

  const selected = orders?.find((order) => order.id === selectedId) ?? null;

  const closeTicket = () => {
    setSelectedId(null);
    setDraftProduct(null);
    setDraftQty(1);
  };

  if (loadError) return <EmptyAdmin text="The counter could not be loaded. Use Refresh and try again." />;

  const openCount = orders?.filter((order) => !CLOSED_STATUSES.includes(order.status)).length ?? 0;
  const waitingCount = orders?.filter((order) => order.status === 'advance_verification' || order.status === 'balance_verification').length ?? 0;
  const todayCount = orders?.filter((order) => new Date(order.created_at).toDateString() === new Date().toDateString()).length ?? 0;

  return (
    <div className="space-y-5">
      {/* Counter toolbar */}
      <section className="overflow-hidden border border-indigo-900/20 bg-indigo-900 text-ivory-100 shadow-[0_16px_40px_rgba(23,38,75,0.14)]">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <div>
              <p className="eyebrow text-gold-300">SHREEJI counter</p>
              <h2 className="font-heading text-3xl">Point of Sale</h2>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <ToolbarStat label="Open" value={openCount} />
            <ToolbarStat label="Payment checks" value={waitingCount} />
            <ToolbarStat label="Today" value={todayCount} />
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* Left: products + tickets list */}
        <div className="min-w-0 space-y-5">
          <section className="border border-gold-400/30 bg-ivory-100 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow text-gold-600">Products</p>
                <h3 className="mt-1 font-heading text-2xl text-indigo-900">Tap a piece to open a ticket</h3>
              </div>
              <label className="relative">
                <span className="sr-only">Search products</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-400" aria-hidden="true" />
                <input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search products…"
                  className="min-h-[42px] w-52 border border-indigo-700/20 bg-cream-200 pl-9 pr-3 text-sm text-indigo-900 sm:w-64"
                />
              </label>
            </div>
            {products === null || products.length === 0 ? (
              <p className="mt-4 text-sm text-indigo-500">
                No published in-stock products yet — add stock in the Catalogue, or start a ticket from a design request below.
              </p>
            ) : filteredProducts.length === 0 ? (
              <p className="mt-4 text-sm text-indigo-500">No products match “{productSearch}”.</p>
            ) : (
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {filteredProducts.map((product) => (
                  <li key={product.id}>
                    <button
                      onClick={() => { setSelectedId(null); setDraftProduct(product); setDraftQty(1); }}
                      className="group w-full border border-gold-400/30 bg-cream-200 text-left transition-shadow hover:shadow-[0_10px_24px_rgba(100,21,47,0.12)]"
                    >
                      <span className="block aspect-square overflow-hidden bg-cream-300">
                        <img
                          src={productImageUrl(product.image_url)}
                          alt={product.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                      </span>
                      <span className="block p-2.5">
                        <span className="block truncate text-xs font-medium text-indigo-800">{product.name}</span>
                        <span className="mt-0.5 block text-xs text-gold-600">{formatMoney(product.sale_price ?? product.price)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="border border-gold-400/30 bg-ivory-100 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="eyebrow text-gold-600">Orders</p>
              <label className="relative">
                <span className="sr-only">Search orders</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-400" aria-hidden="true" />
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Number, name, phone…"
                  className="min-h-[42px] w-52 border border-indigo-700/20 bg-cream-200 pl-9 pr-3 text-sm text-indigo-900 sm:w-64"
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`min-h-[36px] border px-3 text-xs font-medium transition-colors ${
                    filter === f.key
                      ? 'border-indigo-800 bg-indigo-800 text-ivory-100'
                      : 'border-indigo-700/20 bg-cream-200 text-indigo-600 hover:bg-cream-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {orders === null ? (
              <p className="mt-4 text-sm text-indigo-500">Loading tickets…</p>
            ) : filteredOrders.length === 0 ? (
              <p className="mt-4 text-sm text-indigo-500">No tickets in this view.</p>
            ) : (
              <ul className="mt-4 divide-y divide-gold-400/20 border border-gold-400/25">
                {filteredOrders.map((order) => (
                  <li key={order.id}>
                    <button
                      onClick={() => { setDraftProduct(null); setSelectedId(order.id); }}
                      className={`flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        selectedId === order.id ? 'bg-indigo-800 text-ivory-100' : 'hover:bg-cream-300'
                      }`}
                    >
                      <span className="min-w-0">
                        <span className={`block text-xs uppercase tracking-widest2 ${selectedId === order.id ? 'text-gold-300' : 'text-gold-600'}`}>{order.custom_number}</span>
                        <span className={`mt-0.5 block truncate text-sm font-medium ${selectedId === order.id ? 'text-ivory-100' : 'text-indigo-900'}`}>{order.full_name}</span>
                        <span className={`block text-[0.68rem] ${selectedId === order.id ? 'text-ivory-200/70' : 'text-indigo-500'}`}>
                          {CUSTOM_STATUS_LABELS[order.status]} · {new Date(order.created_at).toLocaleDateString('en-IN', { dateStyle: 'short' })}
                        </span>
                      </span>
                      <span className={`text-sm font-medium ${selectedId === order.id ? 'text-gold-300' : 'text-indigo-800'}`}>
                        {order.quoted_total !== null ? formatMoney(order.quoted_total) : 'Not quoted'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right: the ticket */}
        <aside className="xl:sticky xl:top-6 xl:h-fit">
          <div className="overflow-hidden border border-indigo-900/25 bg-indigo-900 text-ivory-100 shadow-[0_16px_40px_rgba(23,38,75,0.18)]">
            <div className="flex items-center justify-between border-b border-ivory-100/10 px-5 py-4">
              <p className="eyebrow text-gold-300">{selected ? 'Ticket' : draftProduct ? 'New ticket' : 'Counter'}</p>
              {(selected || draftProduct) && (
                <button onClick={closeTicket} aria-label="Close ticket" className="flex h-9 w-9 items-center justify-center text-ivory-200/70 hover:text-gold-300">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {selected ? (
              <OrderTicket key={selected.id} order={selected} canEdit={canEdit} isOwner={role === 'owner'} onChanged={() => load()} onClose={closeTicket} />
            ) : draftProduct ? (
              <NewTicket
                product={draftProduct}
                quantity={draftQty}
                onQuantity={setDraftQty}
                requests={requests}
                onCreated={(id) => { setDraftProduct(null); setDraftQty(1); setSelectedId(id); load(); }}
                onCancel={closeTicket}
              />
            ) : (
              <div className="px-5 py-8 text-sm leading-relaxed text-ivory-200/70">
                <p className="flex items-center gap-2 text-gold-300"><Receipt className="h-4 w-4" aria-hidden="true" /> How the counter works</p>
                <ol className="mt-4 space-y-3">
                  <li className="flex gap-3"><CounterStep n={1} /><span>Tap a product on the left to open a new ticket.</span></li>
                  <li className="flex gap-3"><CounterStep n={2} /><span>Fill in the customer, then create the sale — the database prices it and opens payment.</span></li>
                  <li className="flex gap-3"><CounterStep n={3} /><span>Open any ticket to quote, verify manual payments and move production forward.</span></li>
                </ol>
                <p className="mt-5 border-t border-ivory-100/10 pt-4 text-xs text-ivory-200/50">
                  Payment verification, production gates and dispatch rules stay enforced by the database — the counter only guides the flow.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function CounterStep({ n }: { n: number }) {
  return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-400 text-xs font-semibold text-indigo-900">{n}</span>;
}

function ToolbarStat({ label, value }: { label: string; value: number }) {
  return (
    <span className="border border-ivory-100/15 px-3 py-2">
      <span className="block text-[0.6rem] uppercase tracking-widest2 text-ivory-200/60">{label}</span>
      <strong className="mt-0.5 block font-heading text-xl text-ivory-100">{value}</strong>
    </span>
  );
}

/* ---------- New ticket (create a sale from a tapped product) ---------- */

function NewTicket({ product, quantity, onQuantity, requests, onCreated, onCancel }: {
  product: Product;
  quantity: number;
  onQuantity: (next: number) => void;
  requests: DesignRequestLite[];
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const [requestId, setRequestId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [size, setSize] = useState('');
  const [placement, setPlacement] = useState('front');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fillFromRequest = (id: string) => {
    setRequestId(id);
    const request = requests.find((r) => r.id === id);
    if (!request) return;
    setFullName((prev) => prev || 'Customer');
    setEmail(request.email ?? '');
    setPhone(request.phone ?? '');
    setSize(request.size ?? '');
    setPlacement(request.placement || 'front');
    setDescription(request.message ?? '');
  };

  const unitPrice = product.sale_price ?? product.price;
  const subtotal = unitPrice * quantity;

  const create = async () => {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('admin_create_custom_order', {
      p_design_request_id: requestId || null,
      p_full_name: fullName.trim(),
      p_email: email.trim() || null,
      p_phone: phone.trim().replace(/[^0-9]/g, '') || null,
      p_base_product_id: product.id,
      p_size: size.trim() || null,
      p_placement: placement,
      p_artwork_description: [description.trim(), quantity > 1 ? `Quantity: ${quantity}` : null].filter(Boolean).join(' — ') || null,
    });
    setBusy(false);
    if (rpcError || !data) {
      setError('Could not open the ticket. Check the customer name and contact details.');
      return;
    }
    const newId = Array.isArray(data) ? (data[0]?.id as string | undefined) : ((data as { id?: string })?.id);
    if (requestId) {
      await supabase.rpc('admin_update_design_request', {
        p_request_id: requestId,
        p_status: 'approved',
        p_internal_note: 'Converted to a counter order.',
      });
    }
    onCreated(newId ?? '');
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); create(); }}
      className="px-5 py-5"
    >
      <div className="flex gap-3 border border-gold-300/25 bg-ivory-100/5 p-3">
        <img src={productImageUrl(product.image_url)} alt="" aria-hidden="true" className="h-16 w-16 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ivory-100">{product.name}</p>
          <p className="mt-0.5 text-xs text-gold-300">{formatMoney(unitPrice)} each</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[0.65rem] uppercase tracking-widest2 text-ivory-200/60">Qty</span>
            <button type="button" onClick={() => onQuantity(Math.max(1, quantity - 1))} aria-label="Decrease quantity" className="flex h-7 w-7 items-center justify-center border border-ivory-100/25 text-ivory-100 hover:border-gold-300">−</button>
            <span className="w-6 text-center text-sm text-ivory-100">{quantity}</span>
            <button type="button" onClick={() => onQuantity(Math.min(20, quantity + 1))} aria-label="Increase quantity" className="flex h-7 w-7 items-center justify-center border border-ivory-100/25 text-ivory-100 hover:border-gold-300">+</button>
          </div>
        </div>
        <p className="font-heading text-lg text-gold-300">{formatMoney(subtotal)}</p>
      </div>

      {requests.length > 0 && (
        <label className="mt-4 block text-xs font-medium text-ivory-200/80">
          Start from a design request (optional)
          <select
            value={requestId}
            onChange={(e) => fillFromRequest(e.target.value)}
            className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100"
          >
            <option value="" className="text-indigo-900">Start from scratch</option>
            {requests.map((r) => (
              <option key={r.id} value={r.id} className="text-indigo-900">
                {(r.email || r.phone || 'Request')} · {new Date(r.created_at).toLocaleDateString('en-IN', { dateStyle: 'short' })}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="mt-4 space-y-3">
        <TicketField label="Customer name" required value={fullName} onChange={setFullName} maxLength={80} />
        <TicketField label="Email (optional)" type="email" value={email} onChange={setEmail} />
        <TicketField label="Phone (digits)" value={phone} onChange={(v) => setPhone(v.replace(/[^0-9]/g, ''))} inputMode="numeric" />
        <div className="grid grid-cols-2 gap-3">
          <TicketField label="Size" value={size} onChange={setSize} maxLength={20} placeholder="e.g. M" />
          <label className="block text-xs font-medium text-ivory-200/80">
            Placement
            <select value={placement} onChange={(e) => setPlacement(e.target.value)} className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100">
              <option value="front" className="text-indigo-900">Front</option>
              <option value="back" className="text-indigo-900">Back</option>
              <option value="front_and_back" className="text-indigo-900">Front and back</option>
            </select>
          </label>
        </div>
        <label className="block text-xs font-medium text-ivory-200/80">
          Artwork description (frozen snapshot of the idea)
          <textarea
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full border border-ivory-100/20 bg-ivory-100/10 px-3 py-2 text-sm text-ivory-100"
          />
        </label>
      </div>

      <div className="mt-4 flex justify-between border-t border-ivory-100/10 pt-4 text-sm">
        <span className="text-ivory-200/70">Ticket total</span>
        <strong className="font-heading text-xl text-gold-300">{formatMoney(subtotal)}</strong>
      </div>

      <button type="submit" disabled={busy || fullName.trim().length < 2} className="btn-gold mt-4 w-full justify-center">
        <Plus className="h-4 w-4" aria-hidden="true" /> {busy ? 'Opening…' : 'Open ticket'}
      </button>
      <button type="button" onClick={onCancel} className="mt-2 w-full border border-ivory-100/25 py-2.5 text-xs text-ivory-200/80 hover:border-gold-300">Discard</button>
      {error && <p className="mt-3 text-xs text-gold-300" role="alert">{error}</p>}
    </form>
  );
}

function TicketField({ label, value, onChange, type = 'text', required = false, maxLength, placeholder, inputMode }: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  type?: string;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  inputMode?: 'numeric' | 'text';
}) {
  return (
    <label className="block text-xs font-medium text-ivory-200/80">
      {label}
      <input
        type={type}
        required={required}
        minLength={required ? 2 : undefined}
        maxLength={maxLength}
        placeholder={placeholder}
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100 placeholder:text-ivory-200/40"
      />
    </label>
  );
}

/* ---------- Existing ticket (order detail with quote/verify/status/delete) ---------- */

function OrderTicket({ order, canEdit, isOwner, onChanged, onClose }: {
  order: CustomOrderRow;
  canEdit: boolean;
  isOwner: boolean;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<CustomStatus>(order.status);
  const [note, setNote] = useState('');
  const [quote, setQuote] = useState(order.quoted_total === null ? '' : String(order.quoted_total));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [artworkUrl, setArtworkUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
    onRun: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus(order.status);
    setQuote(order.quoted_total === null ? '' : String(order.quoted_total));
    if (order.artwork_path) {
      createCustomArtworkUrl(order.artwork_path).then((url) => {
        if (!cancelled) setArtworkUrl(url);
      });
    } else {
      setArtworkUrl(null);
    }
    return () => { cancelled = true; };
  }, [order]);

  const act = async (fn: () => Promise<{ error: { message: string } | null }>, successMessage: string) => {
    setBusy(true);
    setMessage(null);
    setError(null);
    const { error: rpcError } = await fn();
    setBusy(false);
    if (rpcError) setError(friendlyError());
    else { setMessage(successMessage); onChanged(); }
  };

  const saveQuote = () => act(
    async () => await supabase.rpc('admin_quote_custom_order', { p_custom_order_id: order.id, p_quoted_total: Number(quote) }),
    'Quotation saved — share the payment link with the customer.'
  );

  const verify = (kind: 'advance' | 'balance', approve: boolean) => {
    const description = approve
      ? kind === 'advance'
        ? `Confirm the advance payment for ${order.custom_number}? Production can then begin.`
        : `Confirm the balance payment for ${order.custom_number}? Dispatch can then begin.`
      : `Reject this ${kind} reference for ${order.custom_number}? The customer can pay again.`;
    setConfirmState({
      title: approve ? `Approve ${kind} payment?` : `Reject ${kind} payment?`,
      description,
      confirmLabel: approve ? 'Approve Payment' : 'Reject Reference',
      tone: approve ? 'primary' : 'danger',
      onRun: async () => {
        await act(
          async () => await supabase.rpc('admin_verify_custom_payment', { p_custom_order_id: order.id, p_kind: kind, p_approve: approve }),
          approve ? 'Payment verified.' : 'Payment rejected — the customer can pay again.'
        );
        setConfirmState(null);
      },
    });
  };

  const move = () => act(
    async () => await supabase.rpc('admin_update_custom_status', { p_custom_order_id: order.id, p_status: status, p_note: note }),
    'Status updated.'
  );

  const deleteOrder = () => {
    setConfirmState({
      title: `Permanently delete ${order.custom_number}?`,
      description: `Removes ${order.custom_number} for ${order.full_name}, including payment references and history. Cancelled or refunded sales should usually be kept.`,
      confirmLabel: 'Delete Forever',
      tone: 'danger',
      onRun: async () => {
        await act(
          async () => await supabase.rpc('admin_delete_custom_order', { p_custom_order_id: order.id }),
          'Order deleted.'
        );
        setConfirmState(null);
        onClose();
      },
    });
  };

  const uploadArtwork = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Use a JPG, PNG or WebP file under 5 MB.');
      return;
    }
    setUploading(true);
    setError(null);
    const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'png';
    const path = `custom/${order.id}-${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from('custom-artwork').upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (uploadError) {
      setUploading(false);
      setError('Upload failed. Please try again.');
      return;
    }
    const { error: rpcError } = await supabase.rpc('admin_set_custom_artwork', {
      p_custom_order_id: order.id,
      p_storage_path: path,
    });
    setUploading(false);
    if (rpcError) setError(friendlyError());
    else { setMessage('Artwork shared with the customer.'); onChanged(); }
  };

  const nextMoves = MOVES[order.status] ?? [];
  const balanceAmount = order.quoted_total !== null && order.advance_amount !== null ? order.quoted_total - order.advance_amount : null;

  return (
    <div className="px-5 py-5">
      <div>
        <p className="text-[0.68rem] uppercase tracking-widest2 text-gold-300">{order.custom_number}</p>
        <h3 className="mt-1 font-heading text-2xl text-ivory-100">{order.full_name}</h3>
        <p className="mt-1 text-xs text-ivory-200/60">
          {order.email || 'No email'} · {order.phone || 'No phone'} · {new Date(order.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
        </p>
      </div>

      <p className="mt-3 text-xs text-ivory-200/70">
        {order.size ? `Size ${order.size} · ` : ''}{order.placement.replace(/_/g, ' ')}
      </p>
      {order.artwork_description && (
        <p className="mt-2 border-l-2 border-gold-400 pl-3 text-xs leading-relaxed text-ivory-200/80">{order.artwork_description}</p>
      )}
      {order.customer_note && (
        <p className="mt-2 text-xs text-gold-300">Customer note: {order.customer_note}</p>
      )}

      <div className="mt-4 border border-gold-300/25 bg-ivory-100/5 p-3 text-xs">
        <p className="flex justify-between py-1"><span className="text-ivory-200/70">Quoted</span><strong className="text-ivory-100">{order.quoted_total !== null ? formatMoney(order.quoted_total) : '—'}</strong></p>
        <p className="flex justify-between py-1"><span className="text-ivory-200/70">Advance</span><strong className={order.advance_paid ? 'text-green-300' : 'text-ivory-100'}>{order.advance_amount !== null ? formatMoney(order.advance_amount) : '—'}{order.quoted_total !== null ? ` · ${order.advance_paid ? 'paid' : 'due'}` : ''}</strong></p>
        <p className="flex justify-between py-1"><span className="text-ivory-200/70">Balance</span><strong className={order.balance_paid ? 'text-green-300' : 'text-ivory-100'}>{order.quoted_total !== null ? formatMoney(Math.max(0, order.quoted_total - (order.advance_amount ?? 0))) : '—'} · {order.balance_paid ? 'paid' : 'due'}</strong></p>
      </div>

      {order.status === 'advance_verification' && order.advance_reference && (
        <VerifyBlock kindLabel="advance" reference={order.advance_reference} amount={order.advance_amount} busy={busy} onDecision={(approve) => verify('advance', approve)} />
      )}
      {order.status === 'balance_verification' && order.balance_reference && (
        <VerifyBlock kindLabel="balance" reference={order.balance_reference} amount={balanceAmount} busy={busy} onDecision={(approve) => verify('balance', approve)} />
      )}

      {canEdit && order.status === 'quotation' && (
        <div className="mt-4 border-t border-ivory-100/10 pt-4">
          <label className="block text-xs font-medium text-ivory-200/80">
            Quote total (₹) — advance is set to 50%
            <input
              type="number"
              min="1"
              required
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100"
            />
          </label>
          <button onClick={saveQuote} disabled={busy || !quote} className="btn-gold mt-3 w-full justify-center">Save quotation</button>
        </div>
      )}

      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ivory-100/10 pt-4">
          <label className="cursor-pointer border border-ivory-100/25 px-3 py-2 text-xs text-ivory-200/80 hover:border-gold-300">
            {uploading ? 'Uploading…' : order.artwork_path ? 'Replace artwork' : 'Share artwork'}
            <Upload className="ml-2 inline h-3.5 w-3.5" aria-hidden="true" />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={uploading || busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadArtwork(file);
                e.target.value = '';
              }}
            />
          </label>
          {artworkUrl && (
            <a href={artworkUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium uppercase tracking-widest2 text-gold-300 hover:text-ivory-100">
              View artwork
            </a>
          )}
        </div>
      )}

      {canEdit && nextMoves.length > 0 && (
        <div className="mt-4 border-t border-ivory-100/10 pt-4">
          <label className="block text-xs font-medium text-ivory-200/80">
            Move to
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CustomStatus)}
              className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100"
            >
              <option value={order.status} className="text-indigo-900">{CUSTOM_STATUS_LABELS[order.status]} (current)</option>
              {nextMoves.map((next) => (
                <option key={next} value={next} className="text-indigo-900">{CUSTOM_STATUS_LABELS[next]}</option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-xs font-medium text-ivory-200/80">
            Customer-facing note
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Optional"
              className="mt-1 min-h-[42px] w-full border border-ivory-100/20 bg-ivory-100/10 px-3 text-sm text-ivory-100 placeholder:text-ivory-200/40"
            />
          </label>
          <button onClick={move} disabled={busy || status === order.status} className="btn-gold mt-3 w-full justify-center">Update status</button>
        </div>
      )}

      <CopyTokenLink token={order.customer_token} />

      {isOwner && (
        <button
          onClick={deleteOrder}
          disabled={busy}
          className="mt-4 flex w-full items-center justify-center gap-2 border border-rust-300/50 py-2.5 text-xs font-medium text-rust-300 transition-colors hover:bg-rust-500/10"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete order permanently
        </button>
      )}

      {message && <p className="mt-3 text-xs text-green-300" role="status">{message}</p>}
      {error && <p className="mt-2 text-xs text-rust-300" role="alert">{error}</p>}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone ?? 'primary'}
        busy={busy}
        onConfirm={() => confirmState ? confirmState.onRun() : undefined}
        onClose={() => !busy && setConfirmState(null)}
      />
    </div>
  );
}

function VerifyBlock({ kindLabel, reference, amount, busy, onDecision }: {
  kindLabel: 'advance' | 'balance';
  reference: string;
  amount: number | null;
  busy: boolean;
  onDecision: (approve: boolean) => void;
}) {
  return (
    <div className="mt-4 border border-gold-300/40 bg-gold-400/10 p-3">
      <p className="text-xs text-ivory-200/80">
        {kindLabel === 'advance' ? 'Advance' : 'Balance'} {amount !== null ? `(${formatMoney(amount)})` : ''} reference from the customer: <span className="font-medium tracking-wider text-gold-300">{reference}</span>
      </p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => onDecision(true)} disabled={busy} className="btn-gold flex-1 justify-center text-xs">Approve payment</button>
        <button onClick={() => onDecision(false)} disabled={busy} className="flex-1 border border-ivory-100/30 py-2 text-xs text-ivory-200/80 hover:border-rust-300 hover:text-rust-300">Reject</button>
      </div>
    </div>
  );
}

function CopyTokenLink({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/custom-order?order=${token}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button onClick={copy} className="mt-3 text-[0.65rem] font-medium uppercase tracking-widest2 text-ivory-200/60 hover:text-gold-300">
      {copied ? 'Customer link copied' : 'Copy customer tracking link'}
    </button>
  );
}
