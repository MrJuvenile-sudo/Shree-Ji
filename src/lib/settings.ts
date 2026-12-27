import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface AnnouncementItem {
  text: string;
  to?: string | null;
}

export interface SocialLinks {
  instagram?: string;
  facebook?: string;
  youtube?: string;
  whatsapp?: string;
}

export interface ContactSettings {
  email?: string;
  customer_care?: string;
  grievance_name?: string;
  grievance_details?: string;
  business_name_address?: string;
}

export interface SiteSettings {
  announcements: AnnouncementItem[];
  social: SocialLinks;
  contact: ContactSettings;
  tagline: string;
  visibility: SectionVisibility;
}

export interface SectionVisibility {
  announcements: boolean;
  hero: boolean;
  collections_section: boolean;
  story_section: boolean;
  divine_names: boolean;
  trending_vrindavan: boolean;
  edit_section: boolean;
  style_cards: boolean;
  customize_section: boolean;
  why_section: boolean;
  newsletter: boolean;
  footer_social: boolean;
}

export const DEFAULT_VISIBILITY: SectionVisibility = {
  announcements: true,
  hero: true,
  collections_section: true,
  story_section: true,
  divine_names: true,
  trending_vrindavan: true,
  edit_section: true,
  style_cards: true,
  customize_section: true,
  why_section: true,
  newsletter: true,
  footer_social: true,
};

export const VISIBILITY_LABELS: Record<keyof SectionVisibility, string> = {
  announcements: 'Announcement bar (top of every page)',
  hero: 'Homepage hero banner',
  collections_section: 'Homepage “Start here” section',
  story_section: 'Homepage “Story behind every design” section',
  divine_names: 'Homepage “Naam smaran” strip',
  trending_vrindavan: 'Vrindavan menu trending products',
  edit_section: 'Homepage “The edit” product carousel',
  style_cards: 'Homepage style cards',
  customize_section: 'Homepage “Design your own” section',
  why_section: 'Homepage “Why SHREEJI” section',
  newsletter: 'Newsletter signup section',
  footer_social: 'Footer social media icons',
};

export const DEFAULT_SETTINGS: SiteSettings = {
  announcements: [],
  social: {},
  contact: {},
  tagline: '',
  visibility: { ...DEFAULT_VISIBILITY },
};

type SettingRow = { key: string; value: unknown };

export function parseSettings(rows: SettingRow[]): SiteSettings {
  const result: SiteSettings = { ...DEFAULT_SETTINGS };  for (const row of rows) {
    if (row.key === 'announcements' && Array.isArray(row.value)) {
      result.announcements = (row.value as AnnouncementItem[]).filter(
        (item) => item && typeof item.text === 'string'
      );
    } else if (row.key === 'social_links' && row.value && typeof row.value === 'object') {
      result.social = row.value as SocialLinks;
    } else if (row.key === 'contact' && row.value && typeof row.value === 'object') {
      result.contact = row.value as ContactSettings;
    } else if (row.key === 'footer_tagline' && typeof row.value === 'string') {
      result.tagline = row.value;
    } else if (row.key === 'section_visibility' && row.value && typeof row.value === 'object') {
      result.visibility = { ...DEFAULT_VISIBILITY, ...(row.value as Partial<SectionVisibility>) };
    }
  }
  return result;
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const { data, error } = await supabase
    .from('site_settings')
    .select('key, value');
  if (error) throw new Error('Could not load site settings.');
  return parseSettings((data ?? []) as SettingRow[]);
}

export function useSiteSettings(): SiteSettings | null {
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchSiteSettings()
      .then((next) => {
        if (!cancelled) setSettings(next);
      })
      .catch(() => {
        if (!cancelled) setSettings(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return settings;
}

export async function updateSiteSettings(payload: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc('admin_update_site_settings', { p_settings: payload });
  if (error) throw new Error('Could not save settings.');
}

export interface PaymentSettings {
  upi_enabled: boolean;
  upi_vpa: string;
  upi_payee_name: string;
  whatsapp_enabled: boolean;
  whatsapp_number: string;
  cod_enabled: boolean;
  cod_min_total: number | null;
  cod_note: string;
  payment_instructions: string;
}

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  upi_enabled: false,
  upi_vpa: '',
  upi_payee_name: '',
  whatsapp_enabled: false,
  whatsapp_number: '',
  cod_enabled: false,
  cod_min_total: null,
  cod_note: '',
  payment_instructions: '',
};

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function parsePaymentSettings(row: unknown): PaymentSettings {
  if (!row || typeof row !== 'object') return { ...DEFAULT_PAYMENT_SETTINGS };
  const record = row as Record<string, unknown>;
  return {
    upi_enabled: record.upi_enabled === true,
    upi_vpa: toText(record.upi_vpa),
    upi_payee_name: toText(record.upi_payee_name),
    whatsapp_enabled: record.whatsapp_enabled === true,
    whatsapp_number: toText(record.whatsapp_number),
    cod_enabled: record.cod_enabled === true,
    cod_min_total: toNumber(record.cod_min_total),
    cod_note: toText(record.cod_note),
    payment_instructions: toText(record.payment_instructions),
  };
}

export async function fetchPaymentSettings(): Promise<PaymentSettings> {
  const { data, error } = await supabase
    .from('payment_settings')
    .select('*');
  if (error) throw new Error('Could not load payment settings.');
  return parsePaymentSettings((data ?? [])[0]);
}

export function usePaymentSettings(): PaymentSettings | null {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchPaymentSettings()
      .then((next) => {
        if (!cancelled) setSettings(next);
      })
      .catch(() => {
        if (!cancelled) setSettings(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return settings;
}

export async function updatePaymentSettings(payload: PaymentSettings): Promise<void> {
  const { error } = await supabase.rpc('admin_update_payment_settings', { p_settings: payload });
  if (error) throw new Error('Could not save payment settings.');
}
