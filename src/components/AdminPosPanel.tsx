import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Minus, Plus, Printer, Search, ShoppingBag, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatMoney, friendlyError } from '@/lib/adminShared';
import { triggerOwnerNotificationDispatch } from '@/lib/whatsapp';
import type { AdminOrderRow } from '@/components/AdminOrdersAndSettings';

interface PosVariant {
  id: string;
  size: string;
  sku: string;
  stock: number;
}

export interface PosProductRow {
  id: string;
  name: string;
  slug: string;
  price: number;
  sale_price: number | null;
  status: string;
  image_url?: string | null;
  product_variants?: PosVariant[] | null;
}

interface CartTicketLine {
  variantId: string;
  productName: string;
  size: string;
  sku: string;
  unitPrice: number;
  maxStock: number;
  quantity: number;
}

export function AdminPosPanel({
  products,
  orders,
  onCompleted,
}: {
  products: PosProductRow[];
  orders: AdminOrderRow[];
  onCompleted: () => void;
}) {
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<CartTicketLine[]>([]);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card'>('cash');
  const [reference, setReference] = useState('');
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<{
    order_id: string;
    order_number: string;
    total: number;
  } | null>(null);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => p.status !== 'archived' && (p.product_variants ?? []).some((v) => v.stock > 0))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.product_variants ?? []).some((v) => v.sku.toLowerCase().includes(q))
      );
  }, [products, search]);

  const posOrders = useMemo(
    () => orders.filter((o) => o.payment_method === 'pos' || o.order_number.startsWith('SHREEJI-POS-')).slice(0, 8),
    [orders]
  );

  const addVariant = (product: PosProductRow, variant: PosVariant) => {
    if (variant.stock <= 0) return;
    setError(null);
    setCompletedOrder(null);
    const price = product.sale_price && product.sale_price < product.price ? product.sale_price : product.price;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.variantId === variant.id);
      if (idx >= 0) {
        const cur = prev[idx];
        if (cur.quantity >= variant.stock) return prev;
        return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          variantId: variant.id,
          productName: product.name,
          size: variant.size,
          sku: variant.sku,
          unitPrice: price,
          maxStock: variant.stock,
          quantity: 1,
        },
      ];
    });
  };

  const updateQty = (variantId: string, delta: number) => {
    setLines((prev) =>
      prev
        .map((l) =>
          l.variantId === variantId
            ? { ...l, quantity: Math.max(0, Math.min(l.maxStock, l.quantity + delta)) }
            : l
        )
        .filter((l) => l.quantity > 0)
    );
  };

  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const discNum = Math.min(subtotal, Math.max(0, Math.round(Number(discount) || 0)));
  const total = Math.max(0, subtotal - discNum);

  const completeSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      setError('Tap a product size on the left to add it to the POS ticket.');
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('admin_create_pos_order', {
      p_items: lines.map((l) => ({ variant_id: l.variantId, quantity: l.quantity })),
      p_customer_name: customerName.trim() || 'Walk-in Customer',
      p_customer_phone: customerPhone.trim(),
      p_customer_email: '',
      p_payment_mode: paymentMode,
      p_reference: reference.trim(),
      p_discount: discNum,
      p_note: note.trim(),
    });
    setBusy(false);
    if (rpcError || !data) {
      setError(rpcError?.message || friendlyError(rpcError));
      return;
    }
    const res = data as { order_id: string; order_number: string; total: number };
    triggerOwnerNotificationDispatch();
    setCompletedOrder(res);
    setLines([]);
    setDiscount('');
    setReference('');
    setNote('');
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    onCompleted();
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.9fr]">
        {/* Left: Live Catalogue Stock Picker */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-lg font-bold text-slate-900">Counter Point of Sale (POS)</h2>
              <p className="text-xs text-slate-500">Shares live store stock &amp; writes directly into unified Orders &amp; Invoices.</p>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item or SKU…"
                className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {visibleProducts.map((product) => {
              const effPrice = product.sale_price && product.sale_price < product.price ? product.sale_price : product.price;
              return (
                <div key={product.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{product.name}</p>
                      <p className="text-xs font-bold text-[#64152F]">{formatMoney(effPrice)}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {(product.product_variants ?? []).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        disabled={v.stock <= 0}
                        onClick={() => addVariant(product, v)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          v.stock > 0
                            ? 'border-slate-300 bg-white text-slate-800 hover:border-[#64152F] hover:bg-[#64152F] hover:text-white'
                            : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                        }`}
                      >
                        {v.size} ({v.stock})
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {visibleProducts.length === 0 && (
              <p className="sm:col-span-2 py-8 text-center text-xs text-slate-500">
                No in-stock products match your search.
              </p>
            )}
          </div>
        </section>

        {/* Right: Current POS Counter Ticket */}
        <form onSubmit={completeSale} className="rounded-xl border border-[#C6A15B]/45 bg-ivory-100 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-gold-400/25 pb-3">
            <h3 className="flex items-center gap-1.5 font-heading text-lg font-bold text-indigo-900">
              <ShoppingBag className="h-4 w-4 text-[#64152F]" aria-hidden="true" /> Counter Bill
            </h3>
            {lines.length > 0 && (
              <button
                type="button"
                onClick={() => setLines([])}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Clear Ticket
              </button>
            )}
          </div>

          {completedOrder && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900" role="status">
              <p className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                POS Sale Recorded: {completedOrder.order_number} ({formatMoney(completedOrder.total)})
              </p>
              <Link
                to={`/invoice/${completedOrder.order_id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1 font-bold text-white hover:bg-emerald-800"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print Tax Invoice
              </Link>
            </div>
          )}

          {lines.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gold-400/40 bg-white/70 px-3 py-6 text-center text-xs text-slate-500">
              Select product sizes from the catalogue panel to build a counter bill.
            </p>
          ) : (
            <ul className="divide-y divide-gold-400/20 rounded-lg border border-gold-400/30 bg-white px-3">
              {lines.map((l) => (
                <li key={l.variantId} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{l.productName}</p>
                    <p className="text-[0.68rem] text-slate-500">Size {l.size} · {formatMoney(l.unitPrice)}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => updateQty(l.variantId, -1)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 hover:bg-slate-100" aria-label="Decrease">
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-bold tabular-nums">{l.quantity}</span>
                    <button type="button" onClick={() => updateQty(l.variantId, 1)} className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 hover:bg-slate-100" aria-label="Increase">
                      <Plus className="h-3 w-3" />
                    </button>
                    <button type="button" onClick={() => updateQty(l.variantId, -l.quantity)} className="ml-1 text-rose-600" aria-label="Remove line">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-700">
              Customer Name
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Phone (optional)
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="10-digit mobile" className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Payment Mode
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as 'cash' | 'upi' | 'card')} className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs">
                <option value="cash">Cash</option>
                <option value="upi">UPI (Counter QR)</option>
                <option value="card">Card</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Discount (₹, optional)
              <input type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs" />
            </label>
          </div>

          {paymentMode !== 'cash' && (
            <label className="block text-xs font-semibold text-slate-700">
              UTR / Auth Reference (optional)
              <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. 12-digit UTR or card ref" className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-mono" />
            </label>
          )}
          <label className="block text-xs font-semibold text-slate-700">
            Counter Note (optional)
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Temple counter pickup" className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs" />
          </label>

          <div className="space-y-1 border-t border-gold-400/30 pt-3 text-xs text-slate-700">
            <div className="flex justify-between"><span>Subtotal</span><span className="font-semibold tabular-nums">{formatMoney(subtotal)}</span></div>
            {discNum > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{formatMoney(discNum)}</span></div>}
            <div className="flex justify-between pt-1 text-base font-bold text-indigo-900">
              <span>Payable Total</span>
              <span className="tabular-nums">{formatMoney(total)}</span>
            </div>
          </div>

          {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{error}</p>}

          <button
            type="submit"
            disabled={busy || lines.length === 0}
            className="min-h-[42px] w-full rounded-lg bg-[#64152F] text-xs font-bold text-white shadow-sm hover:bg-[#4C0F23] disabled:opacity-50"
          >
            {busy ? 'Completing Sale…' : `Complete Sale & Deduct Stock (${formatMoney(total)})`}
          </button>
        </form>
      </div>

      {/* Recent Counter POS Sales */}
      {posOrders.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-heading text-base font-bold text-slate-900">Recent POS Counter Sales</h3>
          <div className="mt-3 divide-y divide-slate-100">
            {posOrders.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">{o.order_number}</span>
                  <span className="ml-2 text-slate-500">{o.full_name} · {o.payment_reference}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold tabular-nums text-slate-900">{formatMoney(o.total)}</span>
                  <Link
                    to={`/invoice/${o.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 font-semibold text-[#64152F] hover:bg-slate-50"
                  >
                    <Printer className="h-3 w-3" aria-hidden="true" /> Invoice
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
