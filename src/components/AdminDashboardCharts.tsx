import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  MessageCircle,
  Package,
  PackageX,
  Palette,
  Star,
} from 'lucide-react';
import { formatMoney } from '@/lib/adminShared';
import { normalizeOrderStatus, normalizePaymentStatus } from '@/lib/orderLookup';
import { buildWhatsAppChatUrl } from '@/lib/whatsapp';
import type { AdminOrderRow } from '@/components/AdminOrdersAndSettings';

export interface DashboardProductLite {
  id: string;
  name: string;
  is_published: boolean;
  status: string;
  product_variants?: { id: string; size: string; sku: string; stock: number }[] | null;
}

export interface DashboardStockAlert {
  productId: string;
  productName: string;
  variantId: string;
  size: string;
  sku: string;
  stock: number;
}

interface Props {
  orders: AdminOrderRow[];
  products: DashboardProductLite[];
  stockAlerts: DashboardStockAlert[];
  pendingRequestsCount: number;
  pendingReviewsCount: number;
  effectiveOwnerWhatsapp: string;
  stockWhatsAppMessage: string;
  canManageCatalogue: boolean;
  onNavigate: (
    tab: 'orders' | 'payments' | 'catalogue' | 'reviews' | 'requests' | 'custom',
    opts?: { orderId?: string; productId?: string; stockFilter?: 'all' | 'out' | 'low' }
  ) => void;
}

export function AdminDashboardCharts({
  orders,
  products,
  stockAlerts,
  pendingRequestsCount,
  pendingReviewsCount,
  effectiveOwnerWhatsapp,
  stockWhatsAppMessage,
  canManageCatalogue,
  onNavigate,
}: Props) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const todayOrdersPaid = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.created_at.slice(0, 10) === todayStr &&
          normalizePaymentStatus(o.payment_status, o.payment_reference) === 'paid'
      ),
    [orders, todayStr]
  );
  const todaysVerifiedSales = todayOrdersPaid.reduce((s, o) => s + o.total, 0);

  const openOrders = useMemo(
    () =>
      orders.filter(
        (o) => !['delivered', 'cancelled', 'returned'].includes(normalizeOrderStatus(o.status))
      ),
    [orders]
  );

  const paymentsToVerify = useMemo(
    () =>
      orders.filter(
        (o) => normalizePaymentStatus(o.payment_status, o.payment_reference) === 'pending_verification'
      ),
    [orders]
  );

  const outOfStockCount = stockAlerts.filter((v) => v.stock === 0).length;
  const lowStockCount = stockAlerts.filter((v) => v.stock > 0).length;

  // Needs Attention list (plain words, 1 action each)
  const attentionItems = useMemo(() => {
    const items: {
      id: string;
      tone: 'urgent' | 'warn' | 'info';
      title: string;
      subtitle: string;
      cta: string;
      onClick: () => void;
    }[] = [];

    paymentsToVerify.slice(0, 3).forEach((o) => {
      items.push({
        id: `pay-${o.id}`,
        tone: 'urgent',
        title: `Verify UPI payment for ${o.order_number}`,
        subtitle: `${o.full_name} · ${formatMoney(o.total)} · UTR ${o.payment_reference ?? 'submitted'}`,
        cta: 'Check Payment',
        onClick: () => onNavigate('orders', { orderId: o.id }),
      });
    });

    orders
      .filter((o) => o.payment_method === 'whatsapp' && normalizeOrderStatus(o.status) === 'pending')
      .slice(0, 2)
      .forEach((o) => {
        items.push({
          id: `wa-${o.id}`,
          tone: 'warn',
          title: `Confirm WhatsApp order ${o.order_number}`,
          subtitle: `${o.full_name} · ${formatMoney(o.total)} · stock reserves on confirm`,
          cta: 'Confirm Order',
          onClick: () => onNavigate('orders', { orderId: o.id }),
        });
      });

    if (outOfStockCount > 0 && canManageCatalogue) {
      items.push({
        id: 'oos-alert',
        tone: 'urgent',
        title: `${outOfStockCount} product size${outOfStockCount === 1 ? '' : 's'} out of stock`,
        subtitle: 'Customers cannot buy empty sizes until restocked.',
        cta: 'Restock Sizes',
        onClick: () => onNavigate('catalogue', { stockFilter: 'out' }),
      });
    } else if (lowStockCount > 0 && canManageCatalogue) {
      items.push({
        id: 'low-alert',
        tone: 'warn',
        title: `${lowStockCount} product size${lowStockCount === 1 ? '' : 's'} running low`,
        subtitle: '10 or fewer left in inventory.',
        cta: 'View Low Stock',
        onClick: () => onNavigate('catalogue', { stockFilter: 'low' }),
      });
    }

    if (pendingRequestsCount > 0) {
      items.push({
        id: 'design-reqs',
        tone: 'info',
        title: `${pendingRequestsCount} custom design request${pendingRequestsCount === 1 ? '' : 's'}`,
        subtitle: 'Review customer studio previews and send a 50% advance quote.',
        cta: 'Review Requests',
        onClick: () => onNavigate('requests'),
      });
    }

    if (pendingReviewsCount > 0) {
      items.push({
        id: 'reviews-pending',
        tone: 'info',
        title: `${pendingReviewsCount} buyer review${pendingReviewsCount === 1 ? '' : 's'} waiting`,
        subtitle: 'Approve or reply from the Reviews tab.',
        cta: 'Moderate Reviews',
        onClick: () => onNavigate('reviews'),
      });
    }

    return items;
  }, [
    paymentsToVerify,
    orders,
    outOfStockCount,
    lowStockCount,
    canManageCatalogue,
    pendingRequestsCount,
    pendingReviewsCount,
    onNavigate,
  ]);

  // 14-day sales line data
  const salesLine = useMemo(() => {
    const out: { date: string; label: string; revenue: number; count: number }[] = [];
    const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
    for (let offset = 13; offset >= 0; offset -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const iso = d.toISOString().slice(0, 10);
      const paid = orders.filter(
        (o) =>
          o.created_at.slice(0, 10) === iso &&
          normalizePaymentStatus(o.payment_status, o.payment_reference) === 'paid'
      );
      out.push({
        date: fmt.format(d),
        label: fmt.format(d).split(' ')[0],
        revenue: paid.reduce((sum, o) => sum + o.total, 0),
        count: paid.length,
      });
    }
    return out;
  }, [orders]);

  const peakSales = Math.max(100, ...salesLine.map((d) => d.revenue));
  const svgW = 520;
  const svgH = 140;
  const linePoints = salesLine
    .map((d, idx) => {
      const x = (idx / Math.max(1, salesLine.length - 1)) * (svgW - 24) + 12;
      const y = svgH - 18 - (d.revenue / peakSales) * (svgH - 34);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPoints = `12,${svgH - 18} ${linePoints} ${(svgW - 12).toFixed(1)},${svgH - 18}`;

  // Order status donut counts
  const statusSlices = useMemo(() => {
    const buckets: { key: string; label: string; color: string; count: number }[] = [
      { key: 'pending', label: 'Pending', color: '#D97706', count: 0 },
      { key: 'confirmed', label: 'Confirmed', color: '#64152F', count: 0 },
      { key: 'packed', label: 'Packed', color: '#0284C7', count: 0 },
      { key: 'shipped', label: 'Shipped', color: '#2563EB', count: 0 },
      { key: 'delivered', label: 'Delivered', color: '#059669', count: 0 },
      { key: 'closed', label: 'Cancelled / Returned', color: '#E11D48', count: 0 },
    ];
    for (const o of orders) {
      const s = normalizeOrderStatus(o.status);
      const idx = s === 'cancelled' || s === 'returned' ? 'closed' : s;
      const hit = buckets.find((b) => b.key === idx);
      if (hit) hit.count += 1;
    }
    return buckets;
  }, [orders]);

  // Payment method pie counts
  const methodSlices = useMemo(() => {
    const buckets = [
      { key: 'upi', label: 'UPI', color: '#64152F', count: 0, amount: 0 },
      { key: 'whatsapp', label: 'WhatsApp', color: '#059669', count: 0, amount: 0 },
      { key: 'cod', label: 'Cash on Delivery', color: '#C6A15B', count: 0, amount: 0 },
      { key: 'pos', label: 'POS Counter', color: '#1D4ED8', count: 0, amount: 0 },
    ];
    for (const o of orders) {
      const m = (o.payment_method || 'upi').toLowerCase();
      const target = buckets.find((b) => b.key === m) ?? buckets[0];
      target.count += 1;
      target.amount += o.total;
    }
    return buckets;
  }, [orders]);

  const statusTotal = statusSlices.reduce((s, b) => s + b.count, 0);
  const methodTotal = methodSlices.reduce((s, b) => s + b.count, 0);

  return (
    <div className="space-y-6">
      {/* 4 Primary KPI Cards: Today's Verified Sales, Open Orders, Payments to Verify, Low Stock */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:border-[#64152F]/40"
        >
          <IndianRupee className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <p className="mt-3 text-[0.7rem] font-bold uppercase tracking-wider text-slate-500">
            Today&apos;s Verified Sales
          </p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
            {formatMoney(todaysVerifiedSales)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {todayOrdersPaid.length} paid order{todayOrdersPaid.length === 1 ? '' : 's'} today
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:border-[#64152F]/40"
        >
          <Package className="h-5 w-5 text-[#64152F]" aria-hidden="true" />
          <p className="mt-3 text-[0.7rem] font-bold uppercase tracking-wider text-slate-500">
            Open Orders
          </p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
            {openOrders.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {orders.length} total recorded orders
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={`rounded-xl border p-5 text-left shadow-sm transition-all ${
            paymentsToVerify.length > 0
              ? 'border-amber-300 bg-amber-50/70 hover:border-amber-500'
              : 'border-slate-200 bg-white hover:border-[#64152F]/40'
          }`}
        >
          <Clock
            className={`h-5 w-5 ${paymentsToVerify.length > 0 ? 'text-amber-700' : 'text-slate-600'}`}
            aria-hidden="true"
          />
          <p className="mt-3 text-[0.7rem] font-bold uppercase tracking-wider text-slate-500">
            Payments to Verify
          </p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
            {paymentsToVerify.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {paymentsToVerify.length > 0 ? 'Tap to check UTR against bank' : 'All submitted UPI refs checked'}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            canManageCatalogue &&
            onNavigate('catalogue', { stockFilter: outOfStockCount > 0 ? 'out' : lowStockCount > 0 ? 'low' : 'all' })
          }
          className={`rounded-xl border p-5 text-left shadow-sm transition-all ${
            outOfStockCount > 0
              ? 'border-rose-300 bg-rose-50/70 hover:border-rose-500'
              : lowStockCount > 0
                ? 'border-amber-300 bg-amber-50/60 hover:border-amber-500'
                : 'border-slate-200 bg-white hover:border-[#64152F]/40'
          }`}
        >
          {outOfStockCount > 0 ? (
            <PackageX className="h-5 w-5 text-rose-600" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
          )}
          <p className="mt-3 text-[0.7rem] font-bold uppercase tracking-wider text-slate-500">
            Low Stock
          </p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">
            {outOfStockCount + lowStockCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {outOfStockCount} out · {lowStockCount} low (≤ 10 pcs)
          </p>
        </button>
      </div>

      {/* Needs Attention List + Quick Counter */}
      <section aria-label="Needs attention" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-slate-900">Needs Attention</h2>
            <p className="text-xs text-slate-500">Next clear action to keep orders and stock moving smoothly</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {effectiveOwnerWhatsapp && stockWhatsAppMessage && (
              <a
                href={buildWhatsAppChatUrl(effectiveOwnerWhatsapp, stockWhatsAppMessage)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Send Stock Alert on WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => onNavigate('custom')}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#64152F] px-3 text-xs font-bold text-white hover:bg-[#4C0F23]"
            >
              Open POS Counter <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {attentionItems.length === 0 ? (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Everything is up to date — no pending payments, stock emergencies, or waiting requests.</span>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {attentionItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                      item.tone === 'urgent' ? 'bg-rose-600' : item.tone === 'warn' ? 'bg-amber-500' : 'bg-blue-600'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500">{item.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={item.onClick}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-[#64152F] hover:text-[#64152F]"
                >
                  {item.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Sales Line + Order Status Donut + Payment Method Pie */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* 14-day Sales Line */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-1">
          <div className="flex items-baseline justify-between">
            <h2 className="font-heading text-base font-bold text-slate-900">14-Day Sales Line</h2>
            <span className="text-[0.7rem] text-slate-500">Verified paid orders</span>
          </div>
          <div className="mt-4">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-36 w-full overflow-visible" role="img" aria-label="14-day verified sales line chart">
              <defs>
                <linearGradient id="shreejiSalesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#64152F" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#64152F" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              <line x1="12" y1={svgH - 18} x2={svgW - 12} y2={svgH - 18} stroke="#E2E8F0" strokeWidth="1" />
              <polygon points={areaPoints} fill="url(#shreejiSalesGrad)" />
              <polyline fill="none" stroke="#64152F" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={linePoints} />
              {salesLine.map((d, idx) => {
                const x = (idx / Math.max(1, salesLine.length - 1)) * (svgW - 24) + 12;
                const y = svgH - 18 - (d.revenue / peakSales) * (svgH - 34);
                return (
                  <g key={d.date}>
                    <circle cx={x} cy={y} r={d.revenue > 0 ? 4 : 2} fill={d.revenue > 0 ? '#C6A15B' : '#CBD5E1'} stroke="#64152F" strokeWidth={d.revenue > 0 ? 1.5 : 0}>
                      <title>{`${d.date}: ${formatMoney(d.revenue)} (${d.count} paid)`}</title>
                    </circle>
                    {idx % 3 === 0 && (
                      <text x={x} y={svgH - 3} textAnchor="middle" fontSize="10" fill="#64748B">
                        {d.date}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Total 14-day paid: <strong className="text-slate-900">{formatMoney(salesLine.reduce((s, d) => s + d.revenue, 0))}</strong>
          </p>
        </section>

        {/* Order Status Donut */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-heading text-base font-bold text-slate-900">Order Status Donut</h2>
          <div className="mt-4 flex items-center gap-4">
            <DonutOrPieSvg slices={statusSlices} total={statusTotal} innerRadius={30} centerLabel={`${statusTotal}`} centerSub="orders" />
            <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
              {statusSlices.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate text-slate-700">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.label}
                  </span>
                  <strong className="tabular-nums text-slate-900">{s.count}</strong>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Payment Method Pie */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-heading text-base font-bold text-slate-900">Payment Method Pie</h2>
          <div className="mt-4 flex items-center gap-4">
            <DonutOrPieSvg slices={methodSlices} total={methodTotal} innerRadius={0} />
            <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
              {methodSlices.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 truncate text-slate-700">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
                    {s.label}
                  </span>
                  <span className="tabular-nums text-slate-900 font-semibold">{s.count}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Quick Store Snapshot */}
      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
        <button type="button" onClick={() => onNavigate('catalogue')} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-left hover:border-[#64152F]/35">
          <span>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Live Products</span>
            <span className="mt-0.5 block font-heading text-xl font-bold text-slate-900">
              {products.filter((p) => p.is_published).length} / {products.length}
            </span>
          </span>
          <Package className="h-5 w-5 text-[#64152F]" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onNavigate('reviews')} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-left hover:border-[#64152F]/35">
          <span>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Reviews Queue</span>
            <span className="mt-0.5 block font-heading text-xl font-bold text-slate-900">{pendingReviewsCount} pending</span>
          </span>
          <Star className="h-5 w-5 text-gold-600" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onNavigate('requests')} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-4 py-3 text-left hover:border-[#64152F]/35">
          <span>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Custom Requests</span>
            <span className="mt-0.5 block font-heading text-xl font-bold text-slate-900">{pendingRequestsCount} active</span>
          </span>
          <Palette className="h-5 w-5 text-indigo-700" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}

function DonutOrPieSvg({
  slices,
  total,
  innerRadius,
  centerLabel,
  centerSub,
}: {
  slices: { key: string; label: string; color: string; count: number }[];
  total: number;
  innerRadius: number;
  centerLabel?: string;
  centerSub?: string;
}) {
  const r = 46;
  const cx = 56;
  const cy = 56;

  if (total === 0) {
    return (
      <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0" role="img" aria-label="No data yet">
        <circle cx={cx} cy={cy} r={r} fill={innerRadius > 0 ? 'none' : '#E2E8F0'} stroke="#E2E8F0" strokeWidth={innerRadius > 0 ? 16 : 0} />
        <text x={cx} y={cy + 3} textAnchor="middle" fontSize="11" fill="#64748B">0</text>
      </svg>
    );
  }

  const active = slices.filter((s) => s.count > 0);
  if (active.length === 1) {
    const only = active[0];
    return (
      <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0" role="img" aria-label={`${only.label}: ${only.count}`}>
        {innerRadius > 0 ? (
          <>
            <circle cx={cx} cy={cy} r={(r + innerRadius) / 2} fill="none" stroke={only.color} strokeWidth={r - innerRadius} />
            {centerLabel && (
              <>
                <text x={cx} y={cy} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0F172A">{centerLabel}</text>
                {centerSub && <text x={cx} y={cy + 13} textAnchor="middle" fontSize="9" fill="#64748B">{centerSub}</text>}
              </>
            )}
          </>
        ) : (
          <circle cx={cx} cy={cy} r={r} fill={only.color} />
        )}
      </svg>
    );
  }

  let angle = -Math.PI / 2;
  const paths = active.map((slice) => {
    const sweep = (slice.count / total) * Math.PI * 2;
    const end = angle + sweep;
    const largeArc = sweep > Math.PI ? 1 : 0;

    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);

    let d = '';
    if (innerRadius > 0) {
      const ix1 = cx + innerRadius * Math.cos(end);
      const iy1 = cy + innerRadius * Math.sin(end);
      const ix2 = cx + innerRadius * Math.cos(angle);
      const iy2 = cy + innerRadius * Math.sin(angle);
      d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
    } else {
      d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    }
    angle = end;
    return { key: slice.key, label: slice.label, color: slice.color, count: slice.count, d };
  });

  return (
    <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0" role="img" aria-label="Distribution chart">
      {paths.map((p) => (
        <path key={p.key} d={p.d} fill={p.color}>
          <title>{`${p.label}: ${p.count}`}</title>
        </path>
      ))}
      {innerRadius > 0 && centerLabel && (
        <>
          <text x={cx} y={cy} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0F172A">{centerLabel}</text>
          {centerSub && <text x={cx} y={cy + 13} textAnchor="middle" fontSize="9" fill="#64748B">{centerSub}</text>}
        </>
      )}
    </svg>
  );
}
