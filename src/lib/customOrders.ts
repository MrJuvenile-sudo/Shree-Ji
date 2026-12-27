import { supabase } from '@/lib/supabase';

export type CustomStatus =
  | 'quotation'
  | 'quoted'
  | 'advance_verification'
  | 'artwork_approval'
  | 'in_production'
  | 'quality_check'
  | 'awaiting_balance'
  | 'balance_verification'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'on_hold';

export interface CustomOrderEvent {
  status: string;
  note: string;
  created_at: string;
}

export interface CustomOrder {
  custom_number: string;
  status: CustomStatus;
  full_name: string;
  size: string;
  placement: string;
  artwork_description: string;
  artwork_path: string | null;
  artwork_approved: boolean;
  customer_note: string;
  admin_note: string;
  quoted_total: number | null;
  advance_amount: number | null;
  advance_paid: boolean;
  balance_paid: boolean;
  created_at: string;
  updated_at: string;
  events: CustomOrderEvent[];
}

export const CUSTOM_STATUS_LABELS: Record<CustomStatus, string> = {
  quotation: 'Quotation being prepared',
  quoted: 'Quotation ready — advance due',
  advance_verification: 'Advance payment verification',
  artwork_approval: 'Waiting for your artwork approval',
  in_production: 'In production',
  quality_check: 'Quality check',
  awaiting_balance: 'Balance payment due',
  balance_verification: 'Balance payment verification',
  packed: 'Packed',
  shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  on_hold: 'On hold',
};

export function parseCustomOrder(payload: unknown): CustomOrder | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const status = record.status;
  if (typeof status !== 'string' || !(status in CUSTOM_STATUS_LABELS)) return null;
  const events = Array.isArray(record.events) ? record.events : [];
  return {
    custom_number: typeof record.custom_number === 'string' ? record.custom_number : '',
    status: status as CustomStatus,
    full_name: typeof record.full_name === 'string' ? record.full_name : '',
    size: typeof record.size === 'string' ? record.size : '',
    placement: typeof record.placement === 'string' ? record.placement : '',
    artwork_description: typeof record.artwork_description === 'string' ? record.artwork_description : '',
    artwork_path: typeof record.artwork_path === 'string' ? record.artwork_path : null,
    artwork_approved: record.artwork_approved === true,
    customer_note: typeof record.customer_note === 'string' ? record.customer_note : '',
    admin_note: typeof record.admin_note === 'string' ? record.admin_note : '',
    quoted_total: typeof record.quoted_total === 'number' ? record.quoted_total : null,
    advance_amount: typeof record.advance_amount === 'number' ? record.advance_amount : null,
    advance_paid: record.advance_paid === true,
    balance_paid: record.balance_paid === true,
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : '',
    events: events
      .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object')
      .map((e) => ({
        status: typeof e.status === 'string' ? e.status : '',
        note: typeof e.note === 'string' ? e.note : '',
        created_at: typeof e.created_at === 'string' ? e.created_at : '',
      })),
  };
}

export async function fetchCustomOrderByToken(token: string): Promise<CustomOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data, error } = await supabase.rpc('custom_get_by_token', { p_token: token });
  if (error) throw new Error('Could not load your custom order.');
  return parseCustomOrder(data);
}

export async function submitCustomPayment(
  token: string,
  kind: 'advance' | 'balance',
  reference: string
): Promise<CustomOrder | null> {
  const { data, error } = await supabase.rpc('custom_submit_payment', {
    p_token: token,
    p_kind: kind,
    p_reference: reference.trim(),
  });
  if (error) throw new Error(
    error.message.includes('already been used')
      ? 'That reference was already used for another payment. Check the digits.'
      : error.message.includes('12-digit')
        ? 'Enter the 12-digit reference exactly as shown in your payment app.'
        : 'That reference was not accepted. Please try again or contact us.'
  );
  return parseCustomOrder(data);
}

export async function decideCustomArtwork(
  token: string,
  accept: boolean,
  note: string
): Promise<CustomOrder | null> {
  const { data, error } = await supabase.rpc('custom_approve_artwork', {
    p_token: token,
    p_accept: accept,
    p_note: note.trim() || null,
  });
  if (error) throw new Error('Could not save your artwork decision. Please try again.');
  return parseCustomOrder(data);
}

export async function createCustomArtworkUrl(storagePath: string): Promise<string> {
  const { data } = await supabase.storage
    .from('custom-artwork')
    .createSignedUrl(storagePath, 3600);
  return data?.signedUrl ?? '';
}
