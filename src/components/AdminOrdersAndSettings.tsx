import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronDown,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatMoney, friendlyError } from '@/lib/adminShared';
import { productImageUrl } from '@/lib/products';
import {
  isUploadedQrValid,
  isValidUpiVpa,
  isValidWhatsAppNumber,
  updateBusinessSettings,
  updateCriticalPaymentSettings,
  useBusinessSettings,
  type BusinessSettings,
} from '@/lib/settings';
import {
  normalizeOrderStatus,
  normalizePaymentStatus,
  type CanonicalOrderStatus,
  type CanonicalPaymentStatus,
} from '@/lib/orderLookup';
import {
  buildAdminCancelledMessage,
  buildAdminConfirmedMessage,
  buildAdminDispatchedMessage,
  buildAdminPaymentNotVerifiedMessage,
  buildWhatsAppChatUrl,
} from '@/lib/whatsapp';
import { createMediaUrl } from '@/lib/content';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyAdmin } from '@/components/EmptyAdmin';
import { UpiQrCard } from '@/components/UpiQr';

export interface AdminOrderItemRow {
  id: string;
  name: string;
  size: string;
  sku: string;
  image_url: string;
  price: number;
  quantity: number;
}

export interface AdminShipmentEventRow {
  id: string;
  status: string;
  note: string;
  occurred_at: string;
}

export interface AdminOrderRow {
  id: string;
  guest_token?: string;
  order_number: string;
  full_name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  subtotal: number;
  discount: number;
  shipping: number;
  cod_fee?: number;
  total: number;
  coupon_code: string | null;
  status: string;
  payment_status: string;
  payment_method: string;
  payment_reference: string | null;
  payment_rejection_reason?: string | null;
  shown_upi_vpa?: string | null;
  shown_upi_payee?: string | null;
  expires_at?: string | null;
  stock_reserved?: boolean;
  stock_released?: boolean;
  is_test?: boolean;
  courier_name: string;
  tracking_number: string;
  created_at: string;
  updated_at: string;
  order_items?: AdminOrderItemRow[];
  shipment_events?: AdminShipmentEventRow[];
}

const ORDER_FILTER_TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'packed', label: 'Packed' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'closed', label: 'Cancelled / Returned' },
] as const;

const METHOD_FILTER_TABS = [
  { id: 'all', label: 'All Methods' },
  { id: 'upi', label: 'UPI' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'cod', label: 'COD' },
  { id: 'pos', label: 'POS Counter' },
] as const;

type OrderFilterId = (typeof ORDER_FILTER_TABS)[number]['id'];
type OrderMethodFilterId = (typeof METHOD_FILTER_TABS)[number]['id'];

function orderMatchesFilter(order: AdminOrderRow, filter: OrderFilterId): boolean {
  const s = normalizeOrderStatus(order.status);
  if (filter === 'all') return true;
  if (filter === 'closed') return s === 'cancelled' || s === 'returned';
  return s === filter;
}

function orderMatchesMethod(order: AdminOrderRow, method: OrderMethodFilterId): boolean {
  if (method === 'all') return true;
  const m = (order.payment_method || 'upi').toLowerCase();
  if (method === 'pos') return m === 'pos' || order.order_number.startsWith('SHREEJI-POS-');
  return m === method;
}

const STATUS_BADGE: Record<CanonicalOrderStatus, string> = {
  pending: 'bg-amber-50 text-amber-800',
  confirmed: 'bg-indigo-50 text-indigo-800',
  packed: 'bg-sky-50 text-sky-800',
  shipped: 'bg-blue-50 text-blue-800',
  delivered: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-rose-50 text-rose-700',
  returned: 'bg-purple-50 text-purple-800',
};

const PAY_BADGE: Record<CanonicalPaymentStatus, string> = {
  unpaid: 'bg-slate-100 text-slate-700',
  pending_verification: 'bg-amber-50 text-amber-800',
  paid: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  refund_due: 'bg-purple-50 text-purple-800',
  refunded: 'bg-slate-200 text-slate-700',
};

const PAY_LABEL: Record<CanonicalPaymentStatus, string> = {
  unpaid: 'Unpaid',
  pending_verification: 'Pending Verification',
  paid: 'Paid',
  rejected: 'Rejected',
  refund_due: 'Refund Due',
  refunded: 'Refunded',
};

interface DialogConfig {
  action: string;
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  requireReason: boolean;
  showReason: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  extra?: Record<string, unknown>;
}

export function AdminOrdersPanel({
  orders,
  onRefresh,
  canDelete,
  focusedOrderId,
}: {
  orders: AdminOrderRow[];
  onRefresh: () => void;
  canDelete: boolean;
  focusedOrderId?: string | null;
}) {
  const [filter, setFilter] = useState<OrderFilterId>('all');
  const [methodFilter, setMethodFilter] = useState<OrderMethodFilterId>('all');
  const [query, setQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(focusedOrderId ?? null);
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (focusedOrderId) {
      setFilter('all');
      setMethodFilter('all');
      setSelectedOrderId(focusedOrderId);
    }
  }, [focusedOrderId]);

  const visible = orders.filter((order) => {
    if (!orderMatchesFilter(order, filter)) return false;
    if (!orderMatchesMethod(order, methodFilter)) return false;
    if (!q) return true;
    return (
      order.order_number.toLowerCase().includes(q) ||
      order.full_name.toLowerCase().includes(q) ||
      (order.email ?? '').toLowerCase().includes(q) ||
      (order.phone ?? '').toLowerCase().includes(q) ||
      (order.city ?? '').toLowerCase().includes(q) ||
      (order.payment_reference ?? '').toLowerCase().includes(q) ||
      (order.tracking_number ?? '').toLowerCase().includes(q) ||
      (order.courier_name ?? '').toLowerCase().includes(q)
    );
  });

  const pendingCount = orders.filter((o) => normalizeOrderStatus(o.status) === 'pending').length;
  const whatsappQueueCount = orders.filter((o) => o.payment_method === 'whatsapp' && normalizeOrderStatus(o.status) === 'pending').length;
  const verifyCount = orders.filter(
    (o) => normalizePaymentStatus(o.payment_status, o.payment_reference) === 'pending_verification'
  ).length;
  const paidRevenue = orders
    .filter((o) => normalizePaymentStatus(o.payment_status, o.payment_reference) === 'paid')
    .reduce((sum, o) => sum + o.total, 0);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) ?? null;

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            setFilter('pending');
            setMethodFilter('upi');
          }}
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-left shadow-sm transition-colors hover:border-amber-400"
        >
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-amber-800">Payments to Verify</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-amber-950">{verifyCount}</p>
          <p className="mt-0.5 text-xs text-amber-800">{pendingCount} pending order(s)</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFilter('pending');
            setMethodFilter('whatsapp');
          }}
          className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-left shadow-sm transition-colors hover:border-emerald-400"
        >
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-emerald-800">WhatsApp Queue</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-emerald-950">{whatsappQueueCount}</p>
          <p className="mt-0.5 text-xs text-emerald-700">Stock reserves on confirm</p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFilter('packed');
            setMethodFilter('all');
          }}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-[#64152F]/40"
        >
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-500">All Open</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900">
            {orders.filter((o) => !['delivered', 'cancelled', 'returned'].includes(normalizeOrderStatus(o.status))).length}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setFilter('all');
            setMethodFilter('all');
          }}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-[#64152F]/40"
        >
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-500">Verified Revenue</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-slate-900">{formatMoney(paidRevenue)}</p>
        </button>
      </div>

      {/* Status + Payment Method Tabs & Search */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto" role="group" aria-label="Filter orders by status">
            {ORDER_FILTER_TABS.map((item) => {
              const count = orders.filter((order) => orderMatchesFilter(order, item.id)).length;
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  aria-pressed={active}
                  className={`min-h-[34px] shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#64152F] bg-[#64152F] text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {item.label} ({count})
                </button>
              );
            })}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order #, phone, UTR…"
              aria-label="Filter orders"
              className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#64152F] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-2.5" role="group" aria-label="Filter orders by payment method">
          {METHOD_FILTER_TABS.map((m) => {
            const count = orders.filter((o) => orderMatchesMethod(o, m.id)).length;
            const active = methodFilter === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMethodFilter(m.id)}
                aria-pressed={active}
                className={`min-h-[30px] shrink-0 rounded-full border px-3 text-[0.7rem] font-semibold transition-colors ${
                  active
                    ? 'border-gold-600 bg-gold-400/25 text-[#310A18]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {m.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5">
        {visible.map((order) => (
          <AdminOrderRowCard
            key={order.id}
            order={order}
            selected={selectedOrderId === order.id}
            onSelect={() => setSelectedOrderId(order.id)}
          />
        ))}
      </div>

      {visible.length === 0 && (
        <EmptyAdmin text={q ? 'No orders match your search.' : 'No orders match this filter right now.'} />
      )}

      {selectedOrder && (
        <OrderSidePanel
          order={selectedOrder}
          onClose={() => setSelectedOrderId(null)}
          onSaved={onRefresh}
          canDelete={canDelete}
        />
      )}
    </section>
  );
}

function AdminOrderRowCard({
  order,
  selected,
  onSelect,
}: {
  order: AdminOrderRow;
  selected: boolean;
  onSelect: () => void;
}) {
  const normStatus = normalizeOrderStatus(order.status);
  const normPay = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const m = (order.payment_method || 'upi').toLowerCase();
  const methodLabel = m === 'cod' ? 'COD' : m === 'whatsapp' ? 'WhatsApp' : m === 'pos' ? 'POS' : 'UPI';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 text-left shadow-sm transition-all sm:px-5 ${
        selected ? 'border-[#64152F] ring-2 ring-[#64152F]/20' : 'border-slate-200 hover:border-[#64152F]/40'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-slate-900 sm:text-sm">{order.order_number}</span>
          {order.is_test && (
            <span className="rounded bg-purple-100 px-2 py-0.5 text-[0.62rem] font-bold uppercase text-purple-800">
              Test
            </span>
          )}
          <span className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide ${STATUS_BADGE[normStatus]}`}>
            {normStatus}
          </span>
          <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[0.62rem] font-semibold uppercase text-slate-600">
            {methodLabel}
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide ${PAY_BADGE[normPay]}`}>
            {PAY_LABEL[normPay]}
          </span>
        </div>
        <p className="mt-1.5 truncate text-sm font-semibold text-slate-900">
          {order.full_name}
          <span className="ml-2 text-xs font-normal text-slate-500">
            · {order.phone} · {order.city || 'India'} ·{' '}
            {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
            {order.payment_reference ? ` · UTR ${order.payment_reference}` : ''}
          </span>
        </p>
      </div>
      <div className="flex items-center gap-3">
        <p className="font-heading text-lg font-bold tabular-nums text-slate-900 sm:text-xl">
          {formatMoney(order.total)}
        </p>
        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-[#64152F]">
          Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

type SidePanelStep = 'items' | 'payment' | 'shipping' | 'history';

function OrderSidePanel({
  order,
  onClose,
  onSaved,
  canDelete,
}: {
  order: AdminOrderRow;
  onClose: () => void;
  onSaved: () => void;
  canDelete: boolean;
}) {
  const { settings } = useBusinessSettings();
  const [step, setStep] = useState<SidePanelStep>('items');
  const [courierName, setCourierName] = useState(order.courier_name ?? '');
  const [trackingNumber, setTrackingNumber] = useState(order.tracking_number ?? '');
  const [manualRef, setManualRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<DialogConfig | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setCourierName(order.courier_name ?? '');
    setTrackingNumber(order.tracking_number ?? '');
    setSavedBanner(null);
    setActionError(null);
  }, [order.id, order.courier_name, order.tracking_number]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialog && !deleteDialogOpen) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, dialog, deleteDialogOpen]);

  const normStatus = normalizeOrderStatus(order.status);
  const normPay = normalizePaymentStatus(order.payment_status, order.payment_reference);
  const m = (order.payment_method || 'upi').toLowerCase();
  const isUpi = m === 'upi';
  const isCod = m === 'cod';
  const isWa = m === 'whatsapp';
  const methodLabel = isCod ? 'COD' : isWa ? 'WhatsApp' : m === 'pos' ? 'POS Counter' : 'UPI';

  const openActionDialog = (cfg: DialogConfig) => {
    setDialogError(null);
    setActionError(null);
    setSavedBanner(null);
    setDialog(cfg);
  };

  const runTransition = async (reason: string) => {
    if (!dialog) return;
    setBusy(true);
    setDialogError(null);
    const { error } = await supabase.rpc('transition_order', {
      p_order_id: order.id,
      p_action: dialog.action,
      p_reason: reason,
      p_extra: dialog.extra ?? {},
    });
    setBusy(false);
    if (error) {
      setDialogError(error.message || friendlyError(error));
      return;
    }
    setDialog(null);
    setSavedBanner('Updated across orders, payments, stock & customer tracking.');
    onSaved();
  };

  const saveTracking = async () => {
    setBusy(true);
    setActionError(null);
    setSavedBanner(null);
    const { error } = await supabase.rpc('admin_update_order_tracking', {
      p_order_id: order.id,
      p_courier_name: courierName.trim(),
      p_tracking_number: trackingNumber.trim(),
    });
    setBusy(false);
    if (error) {
      setActionError(friendlyError(error));
      return;
    }
    setSavedBanner('Courier tracking saved & synced.');
    onSaved();
  };

  const confirmDelete = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('admin_delete_order', { p_order_id: order.id });
    setBusy(false);
    if (error) {
      setDialogError(friendlyError(error));
      return;
    }
    setDeleteDialogOpen(false);
    onSaved();
    onClose();
  };

  const sortedEvents = [...(order.shipment_events ?? [])].sort(
    (a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
  );

  const customerPhone = order.phone ?? '';
  const waConfirmedUrl = buildWhatsAppChatUrl(
    customerPhone,
    buildAdminConfirmedMessage(order.order_number, order.full_name, order.guest_token, settings)
  );
  const waDispatchedUrl = buildWhatsAppChatUrl(
    customerPhone,
    buildAdminDispatchedMessage(
      order.order_number,
      order.full_name,
      courierName.trim() || order.courier_name,
      trackingNumber.trim() || order.tracking_number,
      order.guest_token,
      settings
    )
  );
  const waCancelledUrl = buildWhatsAppChatUrl(
    customerPhone,
    buildAdminCancelledMessage(
      order.order_number,
      order.full_name,
      order.payment_rejection_reason || 'Order cancelled as requested',
      normPay === 'refund_due',
      settings
    )
  );
  const waNotVerifiedUrl = buildWhatsAppChatUrl(
    customerPhone,
    buildAdminPaymentNotVerifiedMessage(
      order.order_number,
      order.full_name,
      order.payment_rejection_reason || 'UTR could not be matched with bank statement',
      order.guest_token,
      settings
    )
  );

  const canVerifyUpi =
    isUpi &&
    (normPay === 'pending_verification' || (normPay === 'unpaid' && Boolean(order.payment_reference))) &&
    normStatus !== 'cancelled' &&
    normStatus !== 'returned';

  // Single clearest "Next Valid Action" based on current state
  const nextPrimaryAction: { label: string; hint: string; config: DialogConfig } | null = (() => {
    if (normPay === 'refund_due') {
      return {
        label: 'Mark Refund Completed',
        hint: 'Record refund transfer reference once money has been returned.',
        config: {
          action: 'mark_refunded',
          title: `Mark Refund Completed for ${order.order_number}?`,
          description: 'Marks Refund Due as Refunded once money has been returned.',
          confirmLabel: 'Mark Refunded',
          tone: 'primary',
          requireReason: true,
          showReason: true,
          reasonLabel: 'Refund reference / note',
          reasonPlaceholder: 'e.g. UPI refund txn ID or bank ref…',
        },
      };
    }
    if (canVerifyUpi) {
      return {
        label: 'Verify & Confirm UPI Payment',
        hint: `Check ${formatMoney(order.total)} (UTR ${order.payment_reference ?? '—'}) in ${order.shown_upi_vpa || settings.upi_vpa || 'bank'}.`,
        config: {
          action: 'approve_payment',
          title: `Approve UPI Payment for ${order.order_number}?`,
          description: `Verify you received ${formatMoney(order.total)} (UTR ${order.payment_reference ?? 'N/A'}) into ${order.shown_upi_vpa || settings.upi_vpa || 'SHREEJI UPI'}.`,
          confirmLabel: 'Approve & Confirm',
          tone: 'primary',
          requireReason: false,
          showReason: true,
          reasonLabel: 'Verification note (optional)',
        },
      };
    }
    if (normStatus === 'pending') {
      return {
        label: isWa ? 'Confirm WhatsApp Order & Reserve Stock' : 'Confirm Order',
        hint: isWa ? 'Reserves size stock and notifies timeline as Confirmed.' : 'Move order into packing.',
        config: {
          action: 'confirm_order',
          title: `Confirm ${order.order_number}?`,
          description: isWa
            ? 'Confirming reserves inventory from catalogue stock and moves order to Confirmed.'
            : 'Confirm this order for packing.',
          confirmLabel: 'Confirm Order',
          tone: 'primary',
          requireReason: false,
          showReason: true,
          reasonLabel: 'Note (optional)',
        },
      };
    }
    if (normStatus === 'confirmed') {
      return {
        label: 'Mark Packed',
        hint: 'Parcel packed and ready for courier pickup.',
        config: {
          action: 'pack',
          title: `Mark ${order.order_number} as Packed?`,
          description: 'Marks parcel packed and prevents online self-cancellation.',
          confirmLabel: 'Mark Packed',
          tone: 'primary',
          requireReason: false,
          showReason: true,
          reasonLabel: 'Packing note (optional)',
        },
      };
    }
    if (normStatus === 'packed') {
      return {
        label: 'Mark Shipped',
        hint: trackingNumber.trim() ? `AWB ${trackingNumber.trim()}` : 'Add courier & tracking number in Shipping tab first or now.',
        config: {
          action: 'ship',
          title: `Mark ${order.order_number} as Shipped?`,
          description: 'Updates status to Shipped and saves courier/AWB details.',
          confirmLabel: 'Mark Shipped',
          tone: 'primary',
          requireReason: false,
          showReason: true,
          reasonLabel: 'Dispatch note (optional)',
          extra: {
            courier_name: courierName.trim(),
            tracking_number: trackingNumber.trim(),
          },
        },
      };
    }
    if (normStatus === 'shipped') {
      return {
        label: 'Mark Delivered',
        hint: isCod && normPay !== 'paid' ? 'Deliver parcel & collect COD cash if received.' : 'Close order as Delivered.',
        config: {
          action: 'deliver',
          title: `Mark ${order.order_number} as Delivered?`,
          description: isCod && normPay !== 'paid'
            ? 'Marks parcel delivered (COD cash collected separately via Mark COD Cash Paid unless paid).'
            : 'Marks parcel delivered to customer.',
          confirmLabel: 'Mark Delivered',
          tone: 'primary',
          requireReason: false,
          showReason: true,
        },
      };
    }
    if (isCod && normPay !== 'paid' && normStatus === 'delivered') {
      return {
        label: 'Mark COD Cash Received',
        hint: `Record ${formatMoney(order.total)} collected from courier/customer.`,
        config: {
          action: 'mark_cod_paid',
          title: `Mark COD Cash Received for ${order.order_number}?`,
          description: `Records ${formatMoney(order.total)} as Paid.`,
          confirmLabel: 'Mark as Paid',
          tone: 'primary',
          requireReason: false,
          showReason: true,
          reasonLabel: 'Receipt / note (optional)',
        },
      };
    }
    return null;
  })();

  return (
    <div className="fixed inset-0 z-70 flex justify-end" role="presentation">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Manage order ${order.order_number}`}
        className="relative z-10 flex h-full w-full max-w-xl flex-col bg-slate-50 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-base font-bold text-slate-900">{order.order_number}</h3>
              <span className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase ${STATUS_BADGE[normStatus]}`}>
                {normStatus}
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase ${PAY_BADGE[normPay]}`}>
                {PAY_LABEL[normPay]}
              </span>
              <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[0.62rem] font-semibold uppercase text-slate-600">
                {methodLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {order.full_name} · {formatMoney(order.total)} · {new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order side panel"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Next Valid Action Banner */}
        {nextPrimaryAction && (
          <div className="border-b border-gold-400/35 bg-[#FFF9F1] px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[0.62rem] font-bold uppercase tracking-wider text-gold-700">Next Valid Action</p>
                <p className="text-xs text-indigo-800">{nextPrimaryAction.hint}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => openActionDialog(nextPrimaryAction.config)}
                className="min-h-[38px] shrink-0 rounded-lg bg-[#64152F] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#4C0F23] disabled:opacity-50"
              >
                {nextPrimaryAction.label}
              </button>
            </div>
          </div>
        )}

        {/* 4 Side-Panel Step Tabs: Items, Payment, Shipping, History */}
        <div className="grid grid-cols-4 border-b border-slate-200 bg-white px-2 text-xs font-semibold">
          {(
            [
              { id: 'items', label: '1. Items' },
              { id: 'payment', label: '2. Payment' },
              { id: 'shipping', label: '3. Shipping' },
              { id: 'history', label: '4. History' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStep(t.id)}
              aria-current={step === t.id ? 'step' : undefined}
              className={`border-b-2 py-2.5 text-center transition-colors ${
                step === t.id
                  ? 'border-[#64152F] text-[#64152F]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Step Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {savedBanner && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">{savedBanner}</p>}
          {actionError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700" role="alert">{actionError}</p>}

          {step === 'items' && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Customer &amp; Delivery</p>
                  <Link
                    to={`/invoice/${order.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#64152F] hover:underline"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Open Tax Invoice
                  </Link>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{order.full_name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {order.phone || '—'} {order.email ? `· ${order.email}` : ''}
                </p>
                <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-600">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <span>
                    {order.line1}
                    {order.line2 ? `, ${order.line2}` : ''}, {order.city}, {order.state} — {order.pincode}
                  </span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">
                  Items ({order.order_items?.length ?? 0})
                </p>
                <ul className="mt-2.5 divide-y divide-slate-100">
                  {(order.order_items ?? []).map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2.5 py-2.5 text-xs">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {item.image_url && (
                          <img src={productImageUrl(item.image_url)} alt="" className="h-10 w-9 shrink-0 rounded border border-slate-200 object-cover" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{item.name}</p>
                          <p className="text-[0.68rem] text-slate-500">Size {item.size} × {item.quantity}{item.sku ? ` · ${item.sku}` : ''}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-slate-900">{formatMoney(item.price * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(order.subtotal)}</span></div>
                  {order.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>-{formatMoney(order.discount)}</span></div>}
                  <div className="flex justify-between"><span>Shipping</span><span>{order.shipping === 0 ? 'Free' : formatMoney(order.shipping)}</span></div>
                  {(order.cod_fee ?? 0) > 0 && <div className="flex justify-between"><span>COD Charge</span><span>{formatMoney(Number(order.cod_fee))}</span></div>}
                  <div className="flex justify-between pt-1 text-sm font-bold text-slate-900"><span>Total</span><span>{formatMoney(order.total)}</span></div>
                </div>
              </div>
            </>
          )}

          {step === 'payment' && (
            <div className="space-y-4">
              {isUpi && (order.shown_upi_vpa || order.shown_upi_payee) && (
                <div className="rounded-xl border border-[#C6A15B]/40 bg-[#FFF9F1] p-4 text-xs text-[#310A18]">
                  <p className="font-bold uppercase tracking-wider text-[0.62rem] text-gold-700">Account Shown at Checkout</p>
                  <p className="mt-1">UPI ID: <strong className="font-mono">{order.shown_upi_vpa || '—'}</strong></p>
                  <p>Payee: <strong>{order.shown_upi_payee || '—'}</strong></p>
                  {order.payment_reference && (
                    <p className="mt-1">Submitted UTR: <strong className="font-mono">{order.payment_reference}</strong></p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Payment Actions</p>
                <div className="flex flex-wrap gap-2">
                  {canVerifyUpi && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          openActionDialog({
                            action: 'approve_payment',
                            title: `Approve UPI Payment for ${order.order_number}?`,
                            description: `Verify ${formatMoney(order.total)} (UTR ${order.payment_reference ?? 'N/A'}) was credited.`,
                            confirmLabel: 'Approve & Confirm',
                            tone: 'primary',
                            requireReason: false,
                            showReason: true,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-3.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve Payment
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          openActionDialog({
                            action: 'reject_payment',
                            title: `Reject UPI Reference for ${order.order_number}?`,
                            description: 'Customer sees the reason and can submit a corrected UTR.',
                            confirmLabel: 'Reject Payment',
                            tone: 'danger',
                            requireReason: true,
                            showReason: true,
                            reasonLabel: 'Rejection reason',
                          })
                        }
                        className="inline-flex min-h-[36px] items-center rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Reject UTR
                      </button>
                    </>
                  )}
                  {(isCod || isWa) && normPay !== 'paid' && normStatus !== 'cancelled' && normStatus !== 'returned' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        openActionDialog({
                          action: isCod ? 'mark_cod_paid' : 'record_manual_payment',
                          title: isCod ? `Mark COD Cash Received?` : `Record Manual Payment?`,
                          description: `Marks ${formatMoney(order.total)} as Paid.`,
                          confirmLabel: 'Mark as Paid',
                          tone: 'primary',
                          requireReason: false,
                          showReason: true,
                          extra: manualRef.trim() ? { reference: manualRef.trim() } : {},
                        })
                      }
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      {isCod ? 'Mark COD Cash Paid' : 'Record Manual Payment'}
                    </button>
                  )}
                  {!['cancelled', 'delivered', 'returned'].includes(normStatus) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        openActionDialog({
                          action: 'cancel',
                          title: `Cancel Order ${order.order_number}?`,
                          description: normPay === 'paid' ? 'Restores stock and marks Refund Due.' : 'Cancels order and restores reserved stock.',
                          confirmLabel: 'Cancel & Restock',
                          tone: 'danger',
                          requireReason: true,
                          showReason: true,
                          reasonLabel: 'Cancellation reason',
                        })
                      }
                      className="inline-flex min-h-[36px] items-center rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Cancel &amp; Restock
                    </button>
                  )}
                </div>

                {isWa && normPay !== 'paid' && (
                  <input
                    value={manualRef}
                    onChange={(e) => setManualRef(e.target.value)}
                    placeholder="Optional UTR / receipt reference for manual record"
                    className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
                  />
                )}

                {customerPhone && waNotVerifiedUrl && (
                  <a href={waNotVerifiedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900">
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" /> Send Payment Not Verified WhatsApp <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          )}

          {step === 'shipping' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Courier &amp; Tracking</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Courier Partner
                    <input value={courierName} onChange={(e) => setCourierName(e.target.value)} placeholder="Delhivery / BlueDart" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Tracking / AWB #
                    <input value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} placeholder="AWB123456" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs" />
                  </label>
                </div>
                <button type="button" disabled={busy} onClick={() => void saveTracking()} className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                  Save Tracking Number
                </button>
              </div>

              {(normStatus === 'shipped' || normStatus === 'delivered') && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Returns / RTO</p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      openActionDialog({
                        action: normStatus === 'shipped' ? 'mark_rto' : 'return',
                        title: `Mark ${order.order_number} as Returned / RTO?`,
                        description: 'Releases stock back into inventory once and creates Refund Due if paid.',
                        confirmLabel: 'Mark Returned / RTO',
                        tone: 'danger',
                        requireReason: true,
                        showReason: true,
                        reasonLabel: 'Return / RTO reason',
                      })
                    }
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-purple-200 bg-purple-50 px-3.5 text-xs font-semibold text-purple-800 hover:bg-purple-100"
                  >
                    Mark Returned / RTO
                  </button>
                </div>
              )}

              {customerPhone && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <p className="text-[0.65rem] font-bold uppercase tracking-wider text-emerald-800">1-Click Customer WhatsApp Messages</p>
                  <div className="flex flex-wrap gap-2">
                    {waConfirmedUrl && <a href={waConfirmedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-800">Confirmed <ExternalLink className="h-3 w-3" /></a>}
                    {waDispatchedUrl && <a href={waDispatchedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-800">Dispatched <ExternalLink className="h-3 w-3" /></a>}
                    {waCancelledUrl && <a href={waCancelledUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-800">Cancelled <ExternalLink className="h-3 w-3" /></a>}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'history' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">
                  Stock &amp; Audit Status
                </p>
                <p className="mt-1 text-xs text-slate-700">
                  Inventory reserved: <strong>{order.stock_reserved ? 'Yes' : 'Not yet'}</strong> · Released back: <strong>{order.stock_released ? 'Yes' : 'No'}</strong>
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Timeline ({sortedEvents.length})</p>
                <ul className="mt-2.5 space-y-2">
                  {sortedEvents.map((ev) => (
                    <li key={ev.id} className="border-l-2 border-gold-400 pl-3 text-xs text-slate-700">
                      <p className="font-semibold capitalize text-slate-900">{ev.status.replace(/_/g, ' ')}</p>
                      {ev.note && <p className="text-slate-600">{ev.note}</p>}
                      <p className="mt-0.5 text-[0.65rem] text-slate-400">{new Date(ev.occurred_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                    </li>
                  ))}
                  {sortedEvents.length === 0 && <li className="text-xs italic text-slate-400">No timeline entries yet.</li>}
                </ul>
              </div>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setDialogError(null);
                    setDeleteDialogOpen(true);
                  }}
                  disabled={busy}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete Order Record
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title ?? ''}
        description={dialog?.description}
        confirmLabel={dialog?.confirmLabel}
        tone={dialog?.tone ?? 'primary'}
        requireReason={dialog?.requireReason ?? false}
        showReason={dialog?.showReason ?? false}
        reasonLabel={dialog?.reasonLabel}
        reasonPlaceholder={dialog?.reasonPlaceholder}
        busy={busy}
        errorMessage={dialogError}
        onConfirm={runTransition}
        onClose={() => !busy && setDialog(null)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title={`Permanently delete ${order.order_number}?`}
        description="Removes the order, items, payment ledger row, and timeline permanently."
        confirmLabel="Delete Permanently"
        tone="danger"
        busy={busy}
        errorMessage={dialogError}
        onConfirm={() => confirmDelete()}
        onClose={() => !busy && setDeleteDialogOpen(false)}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Admin Payments & Refunds Panel (#5)                                         */
/* -------------------------------------------------------------------------- */

interface AdminPaymentLedgerRow {
  id: string;
  order_id: string;
  amount: number;
  status: string;
  payment_method?: string;
  upi_reference?: string;
  shown_upi_vpa?: string;
  shown_upi_payee?: string;
  reason?: string;
  refund_reference?: string;
  created_at: string;
  orders: {
    order_number: string;
    full_name: string;
    email: string;
    payment_method: string;
    payment_status: string;
    payment_reference: string | null;
    shown_upi_vpa?: string | null;
    status: string;
  } | null;
}

const PAYMENT_TABS: { id: 'all' | CanonicalPaymentStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending_verification', label: 'Pending Verification' },
  { id: 'paid', label: 'Paid' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'refund_due', label: 'Refund Due' },
  { id: 'refunded', label: 'Refunded' },
];

export function AdminPaymentsPanel({
  canEdit,
  isSuperAdmin,
  onOpenOrders,
}: {
  canEdit: boolean;
  isSuperAdmin: boolean;
  onOpenOrders: () => void;
}) {
  const [ledger, setLedger] = useState<AdminPaymentLedgerRow[]>([]);
  const [ledgerError, setLedgerError] = useState(false);
  const [filter, setFilter] = useState<'all' | CanonicalPaymentStatus>('all');
  const [query, setQuery] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [refundRow, setRefundRow] = useState<AdminPaymentLedgerRow | null>(null);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const loadLedger = useCallback(async () => {
    setLedgerError(false);
    const { data, error } = await supabase
      .from('payments')
      .select(
        'id, order_id, amount, status, payment_method, upi_reference, shown_upi_vpa, shown_upi_payee, reason, refund_reference, created_at, orders(order_number, full_name, email, payment_method, payment_status, payment_reference, shown_upi_vpa, status)'
      )
      .order('created_at', { ascending: false })
      .limit(150);
    if (error) {
      setLedgerError(true);
      return;
    }
    const rows = (data ?? []) as unknown as (Omit<AdminPaymentLedgerRow, 'orders'> & {
      orders: AdminPaymentLedgerRow['orders'] | AdminPaymentLedgerRow['orders'][];
    })[];
    setLedger(
      rows.map((r) => ({
        ...r,
        orders: Array.isArray(r.orders) ? r.orders[0] ?? null : r.orders ?? null,
      }))
    );
  }, []);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const effectiveStatus = (row: AdminPaymentLedgerRow): CanonicalPaymentStatus =>
    normalizePaymentStatus(row.orders?.payment_status ?? row.status, row.orders?.payment_reference ?? row.upi_reference);

  const paidTotal = ledger
    .filter((r) => effectiveStatus(r) === 'paid')
    .reduce((sum, r) => sum + r.amount, 0);
  const verifyPending = ledger.filter((r) => effectiveStatus(r) === 'pending_verification');
  const refundDue = ledger.filter((r) => effectiveStatus(r) === 'refund_due');

  const q = query.trim().toLowerCase();
  const visible = ledger.filter((row) => {
    const s = effectiveStatus(row);
    if (filter !== 'all' && s !== filter) return false;
    if (!q) return true;
    return (
      (row.orders?.order_number ?? '').toLowerCase().includes(q) ||
      (row.orders?.full_name ?? '').toLowerCase().includes(q) ||
      (row.orders?.payment_reference ?? row.upi_reference ?? '').toLowerCase().includes(q) ||
      (row.shown_upi_vpa ?? '').toLowerCase().includes(q)
    );
  });

  const handleMarkRefunded = async (reason: string) => {
    if (!refundRow) return;
    setRefundBusy(true);
    setRefundError(null);
    const { error } = await supabase.rpc('transition_order', {
      p_order_id: refundRow.order_id,
      p_action: 'mark_refunded',
      p_reason: reason,
      p_extra: { refund_reference: reason },
    });
    setRefundBusy(false);
    if (error) {
      setRefundError(error.message || friendlyError(error));
      return;
    }
    setRefundRow(null);
    void loadLedger();
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-emerald-800">Verified Payments</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-emerald-950">{formatMoney(paidTotal)}</p>
          <p className="mt-0.5 text-xs text-emerald-700">{ledger.filter((r) => effectiveStatus(r) === 'paid').length} paid order(s)</p>
        </div>
        <button
          type="button"
          onClick={onOpenOrders}
          className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-left shadow-sm transition-colors hover:border-amber-400"
        >
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-amber-800">Pending Verification</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-amber-950">
            {formatMoney(verifyPending.reduce((s, r) => s + r.amount, 0))}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-800">
            {verifyPending.length} awaiting check in Orders <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </p>
        </button>
        <div className="rounded-xl border border-purple-200 bg-purple-50/60 p-4 shadow-sm">
          <p className="text-[0.65rem] font-bold uppercase tracking-wider text-purple-800">Refunds Due</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-purple-950">
            {formatMoney(refundDue.reduce((s, r) => s + r.amount, 0))}
          </p>
          <p className="mt-0.5 text-xs text-purple-800">{refundDue.length} pending refund(s)</p>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          aria-expanded={showSettings}
          className="flex w-full flex-wrap items-center justify-between gap-3 p-5 text-left transition-colors hover:bg-slate-50/70"
        >
          <span>
            <span className="block text-[0.65rem] font-bold uppercase tracking-wider text-slate-400">Unified Business &amp; Payment Settings</span>
            <span className="mt-0.5 block font-heading text-lg font-bold text-slate-900">UPI, Verified Merchant, QR, COD, Shipping &amp; Expiry</span>
            <span className="mt-0.5 block text-xs text-slate-500">Super Admin password required to change UPI ID or WhatsApp number.</span>
          </span>
          <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700">
            {showSettings ? 'Hide Settings' : 'Edit Settings'}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSettings ? 'rotate-180' : ''}`} aria-hidden="true" />
          </span>
        </button>
        {showSettings && (
          <div className="border-t border-slate-100 bg-slate-50/50 p-5 sm:p-6">
            <BusinessSettingsPanel canEdit={canEdit} isSuperAdmin={isSuperAdmin} />
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-heading text-lg font-bold text-slate-900">Payments &amp; Refunds Ledger</h2>
            <p className="text-xs text-slate-500">Every transaction and shown bank UPI snapshot</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {PAYMENT_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors ${
                    filter === t.id
                      ? 'border-[#64152F] bg-[#64152F] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order #, UTR, UPI…"
              aria-label="Search payments"
              className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 sm:w-52"
            />
          </div>
        </div>
        {ledgerError && (
          <p className="m-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">
            Could not load payment ledger.
          </p>
        )}
        <div className="divide-y divide-slate-100">
          {visible.map((row) => {
            const st = effectiveStatus(row);
            const o = row.orders;
            const ref = o?.payment_reference ?? row.upi_reference ?? '';
            const shownVpa = row.shown_upi_vpa || o?.shown_upi_vpa || '';
            return (
              <div key={row.id} className="grid gap-2 px-4 py-3.5 text-sm hover:bg-slate-50/70 sm:px-5 lg:grid-cols-[1.3fr_0.7fr_0.8fr_1.4fr_0.9fr_auto] lg:items-center lg:gap-3">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-bold text-slate-900">{o?.order_number ?? 'Order removed'}</p>
                  <p className="truncate text-xs text-slate-500">{o?.full_name ?? '—'}</p>
                </div>
                <span className="font-bold tabular-nums text-slate-900">{formatMoney(row.amount)}</span>
                <span className="text-xs font-semibold uppercase text-slate-600">{(o?.payment_method ?? row.payment_method ?? 'upi').replace(/_/g, ' ')}</span>
                <div className="min-w-0 text-xs text-slate-600">
                  <p className="truncate font-mono">{ref || '—'}</p>
                  {shownVpa && <p className="truncate text-[0.68rem] text-slate-400">Bank: {shownVpa}</p>}
                  {row.refund_reference && <p className="truncate text-[0.68rem] text-purple-700">Refund Ref: {row.refund_reference}</p>}
                </div>
                <span>
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-[0.68rem] font-semibold ${PAY_BADGE[st]}`}>
                    {PAY_LABEL[st]}
                  </span>
                </span>
                <div>
                  {st === 'refund_due' && canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefundError(null);
                        setRefundRow(row);
                      }}
                      className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-800"
                    >
                      Mark Refunded
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {visible.length === 0 && (
            <p className="px-4 py-10 text-center text-sm text-slate-500">No payments match this filter.</p>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(refundRow)}
        title={`Mark ${refundRow?.orders?.order_number ?? ''} Refunded?`}
        description="Confirm that you have transferred the refund back to the customer."
        confirmLabel="Mark Refunded"
        requireReason
        reasonLabel="Refund transaction ID / reference"
        reasonPlaceholder="e.g. UPI refund UTR 402199887766…"
        busy={refundBusy}
        errorMessage={refundError}
        onConfirm={handleMarkRefunded}
        onClose={() => !refundBusy && setRefundRow(null)}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Unified Business Settings Panel (#10)                                       */
/* -------------------------------------------------------------------------- */

export function BusinessSettingsPanel({
  canEdit,
  isSuperAdmin,
}: {
  canEdit: boolean;
  isSuperAdmin: boolean;
}) {
  const { settings, loading, refresh } = useBusinessSettings();
  const [draft, setDraft] = useState<BusinessSettings>(settings);
  const [pinMode, setPinMode] = useState<'all_except_blocked' | 'only_allowed'>('all_except_blocked');
  const [allowedPinsInput, setAllowedPinsInput] = useState('');
  const [blockedPinsInput, setBlockedPinsInput] = useState('');
  const [codBlockedPinsInput, setCodBlockedPinsInput] = useState('');
  const [surchargesInput, setSurchargesInput] = useState('');
  const [busyGeneral, setBusyGeneral] = useState(false);
  const [generalMsg, setGeneralMsg] = useState<string | null>(null);
  const [generalErr, setGeneralErr] = useState<string | null>(null);

  const [criticalPwdOpen, setCriticalPwdOpen] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [busyCritical, setBusyCritical] = useState(false);
  const [criticalMsg, setCriticalMsg] = useState<string | null>(null);
  const [criticalErr, setCriticalErr] = useState<string | null>(null);
  const [qrUploading, setQrUploading] = useState(false);
  const qrInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(settings);
    setPinMode(settings.pincode_rules.mode === 'only_allowed' ? 'only_allowed' : 'all_except_blocked');
    setAllowedPinsInput((settings.pincode_rules.allowed_pincodes ?? []).join(', '));
    setBlockedPinsInput((settings.pincode_rules.blocked_pincodes ?? []).join(', '));
    setCodBlockedPinsInput((settings.pincode_rules.cod_blocked_pincodes ?? []).join(', '));
    setSurchargesInput(
      (settings.pincode_rules.surcharges ?? []).map((r) => `${r.prefix_or_pin}:${r.fee}`).join(', ')
    );
  }, [settings]);

  const patch = (u: Partial<BusinessSettings>) => setDraft((prev) => ({ ...prev, ...u }));

  const vpaValid = !draft.upi_vpa.trim() || isValidUpiVpa(draft.upi_vpa);
  const waValid = !draft.whatsapp_number.trim() || isValidWhatsAppNumber(draft.whatsapp_number);
  const vpaChanged = draft.upi_vpa.trim() !== settings.upi_vpa.trim();
  const qrMatchesCurrentVpa = isUploadedQrValid(draft);

  const saveGeneral = async () => {
    setBusyGeneral(true);
    setGeneralMsg(null);
    setGeneralErr(null);
    try {
      const parsePins = (raw: string) =>
        raw
          .split(/[,\s]+/)
          .map((p) => p.trim())
          .filter((p) => /^[1-9][0-9]{5}$/.test(p));
      const allowed = parsePins(allowedPinsInput);
      const blocked = parsePins(blockedPinsInput);
      const codBlockedPins = parsePins(codBlockedPinsInput);
      const surcharges = surchargesInput
        .split(/[,\n]+/)
        .map((part) => {
          const [pref, feeRaw] = part.split(':').map((s) => s.trim());
          return { prefix_or_pin: pref ?? '', fee: Math.max(0, Number(feeRaw) || 0) };
        })
        .filter((r) => /^[1-9][0-9]{0,5}$/.test(r.prefix_or_pin) && r.fee > 0);

      await updateBusinessSettings({
        upi_enabled: draft.upi_enabled,
        whatsapp_enabled: draft.whatsapp_enabled,
        whatsapp_message_header: draft.whatsapp_message_header.trim() || '*॥ श्री राधारमणो विजयते ॥*',
        cod_enabled: draft.cod_enabled,
        cod_min_total: draft.cod_min_total,
        cod_max_total: draft.cod_max_total,
        cod_fee: draft.cod_fee,
        cod_note: draft.cod_note,
        shipping_fee: draft.shipping_fee,
        free_shipping_threshold: draft.free_shipping_threshold,
        pincode_rules: {
          mode: pinMode,
          allowed_pincodes: allowed,
          blocked_pincodes: blocked,
          cod_blocked_pincodes: codBlockedPins,
          surcharges,
        },
        payment_expiry_minutes: draft.payment_expiry_minutes,
        payment_instructions: draft.payment_instructions,
        support_email: draft.support_email,
        support_phone: draft.support_phone,
        business_name: draft.business_name,
        business_address: draft.business_address,
        grievance_officer_name: draft.grievance_officer_name,
        grievance_officer_contact: draft.grievance_officer_contact,
        gstin: draft.gstin,
        about_story_title: draft.about_story_title,
        about_story_body: draft.about_story_body,
        about_craft_title: draft.about_craft_title,
        about_craft_body: draft.about_craft_body,
        default_product_description: draft.default_product_description,
      });
      setGeneralMsg('Saved — checkout, cart, footer, invoices & policies updated immediately.');
      await refresh();
    } catch (e) {
      setGeneralErr(e instanceof Error ? e.message : 'Could not save settings.');
    } finally {
      setBusyGeneral(false);
    }
  };

  const uploadQrImage = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setCriticalErr('Upload a JPG, PNG, or WebP QR image under 3 MB.');
      return;
    }
    if (!isValidUpiVpa(draft.upi_vpa)) {
      setCriticalErr('Enter a valid UPI ID first so the uploaded QR can be bound to that UPI ID.');
      return;
    }
    setQrUploading(true);
    setCriticalErr(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const path = `payment-qr/upi-qr-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('site-media').upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    setQrUploading(false);
    if (error) {
      setCriticalErr('Could not upload QR image.');
      return;
    }
    patch({ upi_qr_path: path, upi_qr_vpa: draft.upi_vpa.trim() });
  };

  const submitCriticalWithPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) {
      setCriticalErr('Enter your Super Admin password.');
      return;
    }
    setBusyCritical(true);
    setCriticalErr(null);
    try {
      const { emailAlertSent } = await updateCriticalPaymentSettings({
        password: passwordInput,
        upi_vpa: draft.upi_vpa.trim(),
        upi_payee_name: draft.upi_payee_name.trim(),
        upi_qr_path: draft.upi_qr_path.trim(),
        upi_qr_vpa: draft.upi_qr_vpa.trim(),
        upi_verified_merchant: vpaChanged ? false : draft.upi_verified_merchant,
        whatsapp_number: draft.whatsapp_number.replace(/[^0-9]/g, ''),
      });
      setCriticalPwdOpen(false);
      setPasswordInput('');
      setCriticalMsg(
        `Critical payment settings updated, audit-logged${emailAlertSent ? ' & security email sent' : ''}.${vpaChanged ? ' Verified Merchant was reset OFF — re-verify when confirmed.' : ''}`
      );
      await refresh();
    } catch (err) {
      setCriticalErr(err instanceof Error ? err.message : 'Password verification or save failed.');
    } finally {
      setBusyCritical(false);
    }
  };

  const testWhatsAppPreviewUrl = useMemo(() => {
    if (!waValid || !draft.whatsapp_number.trim()) return '';
    return buildWhatsAppChatUrl(
      draft.whatsapp_number,
      `${draft.whatsapp_message_header || '*॥ श्री राधारमणो विजयते ॥*'}\n*SHREEJI | Settings Test*\n\nTest preview from Admin Business Settings.`
    );
  }, [draft.whatsapp_number, draft.whatsapp_message_header, waValid]);

  if (loading) return <p className="text-xs text-slate-500">Loading settings…</p>;

  return (
    <div className="space-y-6">
      {/* Super Admin Critical UPI & WhatsApp Section (#10) */}
      <section className="rounded-xl border border-[#C6A15B]/45 bg-[#FFF9F1] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C6A15B]/30 pb-3">
          <div>
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-[#64152F]">Super Admin Protected</p>
            <h3 className="font-heading text-lg font-bold text-[#310A18]">UPI Bank Account &amp; Official WhatsApp Number</h3>
            <p className="text-xs text-slate-600">Changing these requires Super Admin password re-entry, logs old → new values, and alerts via email.</p>
          </div>
          {!isSuperAdmin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Super Admin Only
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              UPI ID (VPA)
              <input
                value={draft.upi_vpa}
                disabled={!isSuperAdmin}
                onChange={(e) => {
                  const val = e.target.value;
                  patch({
                    upi_vpa: val,
                    ...(val.trim() !== settings.upi_vpa.trim() ? { upi_verified_merchant: false } : {}),
                  });
                }}
                placeholder="name@bank"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 disabled:opacity-60"
              />
              {!vpaValid && <span className="mt-1 block text-[0.7rem] text-rose-600">Enter valid UPI ID (e.g. store@okhdfcbank)</span>}
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              UPI Payee Name
              <input
                value={draft.upi_payee_name}
                disabled={!isSuperAdmin}
                onChange={(e) => patch({ upi_payee_name: e.target.value })}
                placeholder="SHREEJI"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 disabled:opacity-60"
              />
            </label>

            <label className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={draft.upi_verified_merchant}
                disabled={!isSuperAdmin || vpaChanged}
                onChange={(e) => patch({ upi_verified_merchant: e.target.checked })}
                className="accent-[#64152F]"
              />
              <span className="flex items-center gap-1">
                <BadgeCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Verified Merchant UPI (enables GPay / PhonePe / Paytm intent buttons)
              </span>
            </label>
            {vpaChanged && (
              <p className="text-[0.7rem] text-amber-800">UPI ID changed — Verified Merchant automatically switches off until confirmed again after saving.</p>
            )}

            <label className="block text-xs font-semibold text-slate-700">
              WhatsApp Number (with country code, e.g. 919876543210)
              <input
                value={draft.whatsapp_number}
                disabled={!isSuperAdmin}
                inputMode="numeric"
                onChange={(e) => patch({ whatsapp_number: e.target.value.replace(/[^0-9]/g, '').slice(0, 15) })}
                placeholder="919876543210"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 disabled:opacity-60"
              />
              {!waValid && <span className="mt-1 block text-[0.7rem] text-rose-600">Enter 10–15 digits</span>}
            </label>

            <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
              <p className="text-xs font-semibold text-slate-700">Optional Uploaded Static UPI QR</p>
              <input
                ref={qrInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadQrImage(f);
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!isSuperAdmin || qrUploading}
                  onClick={() => qrInputRef.current?.click()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {qrUploading ? 'Uploading…' : 'Upload QR Image'}
                </button>
                {draft.upi_qr_path && (
                  <button
                    type="button"
                    disabled={!isSuperAdmin}
                    onClick={() => patch({ upi_qr_path: '', upi_qr_vpa: '' })}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Remove QR
                  </button>
                )}
              </div>
              {draft.upi_qr_path && !qrMatchesCurrentVpa && (
                <p className="flex items-center gap-1 text-[0.7rem] text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Uploaded QR was bound to {draft.upi_qr_vpa || 'another UPI ID'} and is disabled because it does not match current UPI ID.
                </p>
              )}
              {qrMatchesCurrentVpa && (
                <p className="text-[0.7rem] text-emerald-700">Uploaded QR matches {draft.upi_vpa}.</p>
              )}
            </div>
          </div>

          {/* Live Test Preview Before Saving (#10) */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[0.65rem] font-bold uppercase tracking-wider text-slate-500">
              Live Preview Before Saving
            </p>
            {isValidUpiVpa(draft.upi_vpa) ? (
              <UpiQrCard
                vpa={draft.upi_vpa}
                payee={draft.upi_payee_name || draft.business_name}
                amount={1}
                note="SHREEJI Test ₹1"
              />
            ) : (
              <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">Enter a valid UPI ID to preview test QR.</p>
            )}
            {qrMatchesCurrentVpa && draft.upi_qr_path && (
              <img src={createMediaUrl(draft.upi_qr_path)} alt="Uploaded QR preview" className="h-24 w-24 rounded border object-contain" />
            )}
            {testWhatsAppPreviewUrl && (
              <a
                href={testWhatsAppPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Test WhatsApp Link ({draft.whatsapp_number})
              </a>
            )}
          </div>
        </div>

        {isSuperAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!vpaValid || !waValid}
              onClick={() => {
                setCriticalErr(null);
                setCriticalMsg(null);
                setPasswordInput('');
                setCriticalPwdOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Save UPI &amp; WhatsApp (Password Required)
            </button>
            {criticalMsg && <p className="text-xs font-semibold text-emerald-700" role="status">{criticalMsg}</p>}
            {criticalErr && !criticalPwdOpen && <p className="text-xs font-semibold text-rose-600" role="alert">{criticalErr}</p>}
          </div>
        )}
      </section>

      {/* General Checkout, Shipping, COD & Legal Settings */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h3 className="font-heading text-base font-bold text-slate-900">Payment Methods &amp; Expiry</h3>
          <div className="flex flex-wrap gap-4 text-xs font-medium text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={draft.upi_enabled} disabled={!canEdit} onChange={(e) => patch({ upi_enabled: e.target.checked })} className="accent-[#64152F]" /> Enable UPI</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={draft.whatsapp_enabled} disabled={!canEdit} onChange={(e) => patch({ whatsapp_enabled: e.target.checked })} className="accent-[#64152F]" /> Enable WhatsApp Orders</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={draft.cod_enabled} disabled={!canEdit} onChange={(e) => patch({ cod_enabled: e.target.checked })} className="accent-[#64152F]" /> Enable COD</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Unpaid UPI Expiry (minutes)
              <input type="number" min={5} max={10080} disabled={!canEdit} value={draft.payment_expiry_minutes} onChange={(e) => patch({ payment_expiry_minutes: Number(e.target.value) || 30 })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              WhatsApp Message Header
              <input disabled={!canEdit} maxLength={160} value={draft.whatsapp_message_header} onChange={(e) => patch({ whatsapp_message_header: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            Checkout Payment Instructions
            <input disabled={!canEdit} maxLength={500} value={draft.payment_instructions} onChange={(e) => patch({ payment_instructions: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h3 className="font-heading text-base font-bold text-slate-900">Shipping &amp; COD Rules</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Shipping Charge (₹)
              <input type="number" min={0} disabled={!canEdit} value={draft.shipping_fee} onChange={(e) => patch({ shipping_fee: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Free Shipping Limit (₹, 0 = always free)
              <input type="number" min={0} disabled={!canEdit} value={draft.free_shipping_threshold} onChange={(e) => patch({ free_shipping_threshold: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              COD Minimum Order (₹, optional)
              <input type="number" min={0} disabled={!canEdit} value={draft.cod_min_total ?? ''} onChange={(e) => patch({ cod_min_total: e.target.value === '' ? null : Number(e.target.value) })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              COD Max Order (₹, optional)
              <input type="number" min={0} disabled={!canEdit} value={draft.cod_max_total ?? ''} onChange={(e) => patch({ cod_max_total: e.target.value === '' ? null : Number(e.target.value) })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              COD Charge / Fee (₹)
              <input type="number" min={0} disabled={!canEdit} value={draft.cod_fee} onChange={(e) => patch({ cod_fee: Math.max(0, Number(e.target.value) || 0) })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Pincode Delivery Mode
              <select
                disabled={!canEdit}
                value={pinMode}
                onChange={(e) => setPinMode(e.target.value as 'all_except_blocked' | 'only_allowed')}
                className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs"
              >
                <option value="all_except_blocked">Pan-India (all except blocked)</option>
                <option value="only_allowed">Allowlisted pincodes only</option>
              </select>
            </label>
            {pinMode === 'only_allowed' && (
              <label className="text-xs font-semibold text-slate-600">
                Allowed Pincodes (comma-separated)
                <input disabled={!canEdit} value={allowedPinsInput} onChange={(e) => setAllowedPinsInput(e.target.value)} placeholder="e.g. 281121, 482001" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
              </label>
            )}
            <label className="text-xs font-semibold text-slate-600">
              Blocked Pincodes (comma-separated)
              <input disabled={!canEdit} value={blockedPinsInput} onChange={(e) => setBlockedPinsInput(e.target.value)} placeholder="e.g. 790001, 194101" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              COD-Blocked Pincodes (comma-separated)
              <input disabled={!canEdit} value={codBlockedPinsInput} onChange={(e) => setCodBlockedPinsInput(e.target.value)} placeholder="e.g. 795001, 190001" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Remote Pincode Surcharges (prefix:fee, comma-separated)
              <input disabled={!canEdit} value={surchargesInput} onChange={(e) => setSurchargesInput(e.target.value)} placeholder="e.g. 79:100, 194:120, 744101:150" className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            COD Note (optional)
            <input disabled={!canEdit} maxLength={300} value={draft.cod_note} onChange={(e) => patch({ cod_note: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-heading text-base font-bold text-slate-900">Business, Support, Grievance Officer &amp; GSTIN</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-semibold text-slate-600">
            Support Email
            <input disabled={!canEdit} value={draft.support_email} onChange={(e) => patch({ support_email: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Support Phone
            <input disabled={!canEdit} value={draft.support_phone} onChange={(e) => patch({ support_phone: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Business Name
            <input disabled={!canEdit} value={draft.business_name} onChange={(e) => patch({ business_name: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            Registered Business Address
            <input disabled={!canEdit} value={draft.business_address} onChange={(e) => patch({ business_address: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            GSTIN (optional)
            <input disabled={!canEdit} maxLength={20} value={draft.gstin} onChange={(e) => patch({ gstin: e.target.value.toUpperCase() })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs uppercase" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Grievance Officer Name
            <input disabled={!canEdit} value={draft.grievance_officer_name} onChange={(e) => patch({ grievance_officer_name: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            Grievance Officer Contact / Address
            <input disabled={!canEdit} value={draft.grievance_officer_contact} onChange={(e) => patch({ grievance_officer_contact: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
            Default Product Description (used when a product has no custom description)
            <textarea rows={2} disabled={!canEdit} maxLength={1500} value={draft.default_product_description} onChange={(e) => patch({ default_product_description: e.target.value })} placeholder="e.g. Combed cotton devotional garment crafted for everyday wear." className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            About Page — Our Story Heading
            <input disabled={!canEdit} maxLength={160} value={draft.about_story_title} onChange={(e) => patch({ about_story_title: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            About Page — Our Craft Heading
            <input disabled={!canEdit} maxLength={160} value={draft.about_craft_title} onChange={(e) => patch({ about_craft_title: e.target.value })} className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
            About Page — Our Story Paragraphs (blank line separates paragraphs)
            <textarea rows={4} disabled={!canEdit} maxLength={3000} value={draft.about_story_body} onChange={(e) => patch({ about_story_body: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-3">
            About Page — Our Craft Description
            <textarea rows={2} disabled={!canEdit} maxLength={1500} value={draft.about_craft_body} onChange={(e) => patch({ about_craft_body: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs" />
          </label>
        </div>
        {canEdit && (
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busyGeneral}
              onClick={() => void saveGeneral()}
              className="inline-flex min-h-[40px] items-center rounded-lg bg-[#64152F] px-5 text-xs font-bold text-white hover:bg-[#4C0F23] disabled:opacity-60"
            >
              {busyGeneral ? 'Saving…' : 'Save Business Settings'}
            </button>
            {generalMsg && <p className="text-xs font-semibold text-emerald-700" role="status">{generalMsg}</p>}
            {generalErr && <p className="text-xs font-semibold text-rose-600" role="alert">{generalErr}</p>}
          </div>
        )}
      </section>

      {/* Password Re-entry Dialog for Super Admin Critical Settings */}
      {criticalPwdOpen && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4" role="presentation">
          <div className="fixed inset-0 bg-[#310A18]/60 backdrop-blur-sm" onClick={() => !busyCritical && setCriticalPwdOpen(false)} aria-hidden="true" />
          <div role="dialog" aria-modal="true" aria-labelledby="pwd-dialog-title" className="relative z-10 w-full max-w-md rounded-2xl border border-[#C6A15B]/45 bg-[#FFF9F1] p-6 shadow-2xl">
            <h3 id="pwd-dialog-title" className="font-heading text-xl font-bold text-[#64152F]">
              Confirm Super Admin Password
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Re-enter your password to update UPI ID ({draft.upi_vpa || 'empty'}) and WhatsApp number ({draft.whatsapp_number || 'empty'}). Old &amp; new values are logged and alerted by email.
            </p>
            <form onSubmit={(e) => void submitCriticalWithPassword(e)} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold text-[#64152F]">
                Super Admin Password
                <input
                  type="password"
                  required
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-lg border border-[#C6A15B]/45 bg-white px-3 text-sm text-slate-900"
                />
              </label>
              {criticalErr && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">
                  {criticalErr}
                </p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={busyCritical} onClick={() => setCriticalPwdOpen(false)} className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={busyCritical} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#64152F] px-4 text-xs font-bold text-white disabled:opacity-60">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {busyCritical ? 'Verifying…' : 'Verify & Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
