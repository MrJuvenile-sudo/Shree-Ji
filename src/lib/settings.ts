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

export interface SectionVisibility {
  hero_section?: boolean;
  collections_section?: boolean;
  edit_section?: boolean;
  campaigns_section?: boolean;
  style_section?: boolean;
  customize_section?: boolean;
  trending_vrindavan?: boolean;
  story_section?: boolean;
  divine_names_section?: boolean;
  why_section?: boolean;
  newsletter_section?: boolean;
  footer_social?: boolean;
}

export interface PincodeSurchargeRule {
  prefix_or_pin: string;
  fee: number;
}

export interface PincodeRules {
  mode?: 'all_except_blocked' | 'only_allowed';
  allowed_pincodes?: string[];
  blocked_pincodes?: string[];
  cod_blocked_pincodes?: string[];
  surcharges?: PincodeSurchargeRule[];
}

export interface BusinessSettings {
  upi_enabled: boolean;
  upi_vpa: string;
  upi_payee_name: string;
  upi_qr_path: string;
  upi_qr_vpa: string;
  upi_verified_merchant: boolean;
  whatsapp_enabled: boolean;
  whatsapp_number: string;
  whatsapp_message_header: string;
  cod_enabled: boolean;
  cod_min_total: number | null;
  cod_max_total: number | null;
  cod_fee: number;
  cod_note: string;
  shipping_fee: number;
  free_shipping_threshold: number;
  pincode_rules: PincodeRules;
  payment_expiry_minutes: number;
  payment_instructions: string;
  support_email: string;
  support_phone: string;
  business_name: string;
  business_address: string;
  grievance_officer_name: string;
  grievance_officer_contact: string;
  gstin: string;
  reviews_enabled: boolean;
  about_story_title: string;
  about_story_body: string;
  about_craft_title: string;
  about_craft_body: string;
  default_product_description: string;
  social_links: SocialLinks;
  announcements: AnnouncementItem[];
  footer_tagline: string;
  section_visibility: SectionVisibility;
  notifications: Record<string, unknown>;
}

/** Legacy compatibility views preserved while reading from unified BusinessSettings */
export interface SiteSettings {
  announcements: AnnouncementItem[];
  social: SocialLinks;
  contact: {
    email?: string;
    customer_care?: string;
    grievance_name?: string;
    grievance_details?: string;
    business_name_address?: string;
  };
  tagline: string;
  visibility: Record<string, boolean>;
}

export interface PaymentSettings {
  upi_enabled: boolean;
  upi_vpa: string;
  upi_payee_name: string;
  upi_qr_path: string;
  upi_qr_vpa: string;
  upi_verified_merchant: boolean;
  whatsapp_enabled: boolean;
  whatsapp_number: string;
  whatsapp_message_header: string;
  cod_enabled: boolean;
  cod_min_total: number | null;
  cod_max_total: number | null;
  cod_fee: number;
  cod_note: string;
  shipping_fee: number;
  free_shipping_threshold: number;
  payment_expiry_minutes: number;
  payment_instructions: string;
}

export const VISIBILITY_LABELS: Record<keyof SectionVisibility, string> = {
  hero_section: 'Hero banner (top)',
  collections_section: 'Collections section',
  edit_section: '“The Edit” featured products',
  campaigns_section: 'Festivals & Offers banners',
  style_section: 'Style cards',
  customize_section: '“Design Your Own” banner',
  trending_vrindavan: 'Trending in Vrindavan',
  story_section: 'Story behind every design',
  divine_names_section: 'Naam smaran / Divine names',
  why_section: 'Homepage “Why SHREEJI” section',
  newsletter_section: 'Newsletter signup',
  footer_social: 'Social icons in header & footer',
};

export const EMPTY_BUSINESS_SETTINGS: BusinessSettings = {
  upi_enabled: false,
  upi_vpa: '',
  upi_payee_name: 'SHREEJI',
  upi_qr_path: '',
  upi_qr_vpa: '',
  upi_verified_merchant: false,
  whatsapp_enabled: false,
  whatsapp_number: '',
  whatsapp_message_header: '*॥ श्री राधारमणो विजयते ॥*',
  cod_enabled: false,
  cod_min_total: null,
  cod_max_total: null,
  cod_fee: 0,
  cod_note: '',
  shipping_fee: 79,
  free_shipping_threshold: 999,
  pincode_rules: {
    mode: 'all_except_blocked',
    allowed_pincodes: [],
    blocked_pincodes: [],
    cod_blocked_pincodes: [],
    surcharges: [],
  },
  payment_expiry_minutes: 30,
  payment_instructions: '',
  support_email: '',
  support_phone: '',
  business_name: 'SHREEJI',
  business_address: '',
  grievance_officer_name: '',
  grievance_officer_contact: '',
  gstin: '',
  reviews_enabled: true,
  about_story_title: 'Bhakti in every thread. Grace in every design.',
  about_story_body:
    "SHREEJI began with a simple feeling: the peace of standing before Radha Rani in Vrindavan, and the wish to carry that feeling into everyday life — quietly, elegantly, and without noise.\n\nWe design devotional fashion for people who wear their bhakti not as a costume, but as a part of who they are. Every print begins with meaning. Every fabric is chosen with care. Nothing is loud; everything is heartfelt.\n\nFrom Vrindavan's timeless grace to modern everyday silhouettes, each garment is crafted to honour devotion with comfort, dignity, and quiet beauty.",
  about_craft_title: 'Made with Care',
  about_craft_body:
    'Every garment is crafted from combed cotton with fade-resistant devotional prints and careful quality checks on every stitch.',
  default_product_description: '',
  social_links: {},
  announcements: [],
  footer_tagline: '',
  section_visibility: {},
  notifications: {},
};

const SETTINGS_EVENT = 'shreeji:settings-updated';
let cachedBusinessSettings: BusinessSettings | null = null;
let inflightSettings: Promise<BusinessSettings> | null = null;

export function isValidUpiVpa(vpa: string): boolean {
  const clean = vpa.trim();
  if (!clean) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,61}[a-zA-Z0-9]@[a-zA-Z0-9]{2,64}$/.test(clean);
}

export function normalizeIndianPhoneDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `91${digits}`;
  return digits;
}

export function isValidWhatsAppNumber(num: string): boolean {
  const digits = num.replace(/[^0-9]/g, '');
  return /^[0-9]{10,15}$/.test(digits);
}

export function isUploadedQrValid(settings: Pick<BusinessSettings, 'upi_qr_path' | 'upi_qr_vpa' | 'upi_vpa'>): boolean {
  if (!settings.upi_qr_path.trim() || !settings.upi_vpa.trim() || !settings.upi_qr_vpa.trim()) {
    return false;
  }
  return settings.upi_qr_vpa.trim().toLowerCase() === settings.upi_vpa.trim().toLowerCase();
}

function asObj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function parseBusinessRow(row: Record<string, unknown>): BusinessSettings {
  const socialObj = asObj(row.social_links);
  const rawAnn = Array.isArray(row.announcements) ? row.announcements : [];
  const announcements: AnnouncementItem[] = rawAnn
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object')
    .map((entry) => ({
      text: typeof entry.text === 'string' ? entry.text : '',
      to: typeof entry.to === 'string' && entry.to.trim() ? entry.to.trim() : null,
    }))
    .filter((a) => a.text.trim().length > 0);

  const visObj = asObj(row.section_visibility);
  const visibility: SectionVisibility = {};
  for (const [k, v] of Object.entries(visObj)) {
    if (typeof v === 'boolean') (visibility as Record<string, boolean>)[k] = v;
  }

  const pinsObj = asObj(row.pincode_rules);
  const pinMode = pinsObj.mode === 'only_allowed' ? 'only_allowed' : 'all_except_blocked';
  const cleanPins = (arr: unknown) =>
    Array.isArray(arr)
      ? arr.filter((x): x is string => typeof x === 'string' && /^[1-9][0-9]{5}$/.test(x.trim()))
      : [];
  const allowedPincodes = cleanPins(pinsObj.allowed_pincodes);
  const blockedPincodes = cleanPins(pinsObj.blocked_pincodes);
  const codBlockedPincodes = cleanPins(pinsObj.cod_blocked_pincodes);
  const surcharges: PincodeSurchargeRule[] = Array.isArray(pinsObj.surcharges)
    ? pinsObj.surcharges
        .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
        .map((r) => ({
          prefix_or_pin: typeof r.prefix_or_pin === 'string' ? r.prefix_or_pin.trim() : '',
          fee: typeof r.fee === 'number' && r.fee >= 0 ? Math.round(r.fee) : 0,
        }))
        .filter((r) => /^[1-9][0-9]{0,5}$/.test(r.prefix_or_pin) && r.fee > 0)
    : [];

  return {
    upi_enabled: row.upi_enabled === true,
    upi_vpa: typeof row.upi_vpa === 'string' ? row.upi_vpa : '',
    upi_payee_name: typeof row.upi_payee_name === 'string' && row.upi_payee_name.trim() ? row.upi_payee_name : 'SHREEJI',
    upi_qr_path: typeof row.upi_qr_path === 'string' ? row.upi_qr_path : '',
    upi_qr_vpa: typeof row.upi_qr_vpa === 'string' ? row.upi_qr_vpa : '',
    upi_verified_merchant: row.upi_verified_merchant === true,
    whatsapp_enabled: row.whatsapp_enabled === true,
    whatsapp_number: typeof row.whatsapp_number === 'string' ? row.whatsapp_number : '',
    whatsapp_message_header:
      typeof row.whatsapp_message_header === 'string' && row.whatsapp_message_header.trim()
        ? row.whatsapp_message_header
        : '*॥ श्री राधारमणो विजयते ॥*',
    cod_enabled: row.cod_enabled === true,
    cod_min_total: typeof row.cod_min_total === 'number' ? row.cod_min_total : null,
    cod_max_total: typeof row.cod_max_total === 'number' ? row.cod_max_total : null,
    cod_fee: typeof row.cod_fee === 'number' ? row.cod_fee : 0,
    cod_note: typeof row.cod_note === 'string' ? row.cod_note : '',
    shipping_fee: typeof row.shipping_fee === 'number' ? row.shipping_fee : 79,
    free_shipping_threshold: typeof row.free_shipping_threshold === 'number' ? row.free_shipping_threshold : 999,
    pincode_rules: {
      mode: pinMode,
      allowed_pincodes: allowedPincodes,
      blocked_pincodes: blockedPincodes,
      cod_blocked_pincodes: codBlockedPincodes,
      surcharges,
    },
    payment_expiry_minutes: typeof row.payment_expiry_minutes === 'number' ? row.payment_expiry_minutes : 30,
    payment_instructions: typeof row.payment_instructions === 'string' ? row.payment_instructions : '',
    support_email: typeof row.support_email === 'string' ? row.support_email : '',
    support_phone: typeof row.support_phone === 'string' ? row.support_phone : '',
    business_name: typeof row.business_name === 'string' && row.business_name.trim() ? row.business_name : 'SHREEJI',
    business_address: typeof row.business_address === 'string' ? row.business_address : '',
    grievance_officer_name: typeof row.grievance_officer_name === 'string' ? row.grievance_officer_name : '',
    grievance_officer_contact: typeof row.grievance_officer_contact === 'string' ? row.grievance_officer_contact : '',
    gstin: typeof row.gstin === 'string' ? row.gstin : '',
    reviews_enabled: row.reviews_enabled !== false,
    about_story_title:
      typeof row.about_story_title === 'string' && row.about_story_title.trim()
        ? row.about_story_title
        : EMPTY_BUSINESS_SETTINGS.about_story_title,
    about_story_body:
      typeof row.about_story_body === 'string' && row.about_story_body.trim()
        ? row.about_story_body
        : EMPTY_BUSINESS_SETTINGS.about_story_body,
    about_craft_title:
      typeof row.about_craft_title === 'string' && row.about_craft_title.trim()
        ? row.about_craft_title
        : EMPTY_BUSINESS_SETTINGS.about_craft_title,
    about_craft_body:
      typeof row.about_craft_body === 'string' && row.about_craft_body.trim()
        ? row.about_craft_body
        : EMPTY_BUSINESS_SETTINGS.about_craft_body,
    default_product_description:
      typeof row.default_product_description === 'string' ? row.default_product_description : '',
    social_links: {
      instagram: typeof socialObj.instagram === 'string' ? socialObj.instagram.trim() : '',
      facebook: typeof socialObj.facebook === 'string' ? socialObj.facebook.trim() : '',
      youtube: typeof socialObj.youtube === 'string' ? socialObj.youtube.trim() : '',
      whatsapp: typeof socialObj.whatsapp === 'string' ? socialObj.whatsapp.trim() : '',
    },
    announcements,
    footer_tagline: typeof row.footer_tagline === 'string' ? row.footer_tagline : '',
    section_visibility: visibility,
    notifications: asObj(row.notifications),
  };
}

function fromLegacyTables(
  siteRows: { key: string; value: unknown }[],
  paymentRow: Record<string, unknown> | null
): BusinessSettings {
  const byKey = new Map<string, unknown>();
  for (const r of siteRows) byKey.set(r.key, r.value);
  const contact = asObj(byKey.get('contact'));
  const social = asObj(byKey.get('social_links'));
  const rawAnn = Array.isArray(byKey.get('announcements')) ? (byKey.get('announcements') as unknown[]) : [];
  const rawTag = byKey.get('footer_tagline');
  const pay = paymentRow ?? {};

  return parseBusinessRow({
    ...pay,
    social_links: social,
    announcements: rawAnn,
    footer_tagline: typeof rawTag === 'string' ? rawTag : '',
    section_visibility: byKey.get('section_visibility'),
    notifications: byKey.get('notifications'),
    support_email: contact.email ?? '',
    support_phone: contact.customer_care ?? '',
    grievance_officer_name: contact.grievance_name ?? '',
    grievance_officer_contact: contact.grievance_details ?? '',
    business_address: contact.business_name_address ?? '',
  });
}

export function toSiteSettingsView(b: BusinessSettings): SiteSettings {
  return {
    announcements: b.announcements,
    social: b.social_links,
    contact: {
      email: b.support_email,
      customer_care: b.support_phone,
      grievance_name: b.grievance_officer_name,
      grievance_details: b.grievance_officer_contact,
      business_name_address: b.business_address,
    },
    tagline: b.footer_tagline,
    visibility: Object.fromEntries(
      Object.entries(b.section_visibility).filter(([, v]) => typeof v === 'boolean') as [string, boolean][]
    ),
  };
}

export function toPaymentSettingsView(b: BusinessSettings): PaymentSettings {
  return {
    upi_enabled: b.upi_enabled,
    upi_vpa: b.upi_vpa,
    upi_payee_name: b.upi_payee_name,
    upi_qr_path: b.upi_qr_path,
    upi_qr_vpa: b.upi_qr_vpa,
    upi_verified_merchant: b.upi_verified_merchant,
    whatsapp_enabled: b.whatsapp_enabled,
    whatsapp_number: b.whatsapp_number,
    whatsapp_message_header: b.whatsapp_message_header,
    cod_enabled: b.cod_enabled,
    cod_min_total: b.cod_min_total,
    cod_max_total: b.cod_max_total,
    cod_fee: b.cod_fee,
    cod_note: b.cod_note,
    shipping_fee: b.shipping_fee,
    free_shipping_threshold: b.free_shipping_threshold,
    payment_expiry_minutes: b.payment_expiry_minutes,
    payment_instructions: b.payment_instructions,
  };
}

export function invalidateSettingsCache(next?: BusinessSettings | null) {
  cachedBusinessSettings = next ?? null;
  inflightSettings = null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT));
  }
}

export async function fetchBusinessSettings(forceRefresh = false): Promise<BusinessSettings> {
  if (!forceRefresh && cachedBusinessSettings) return cachedBusinessSettings;
  if (!forceRefresh && inflightSettings) return inflightSettings;

  inflightSettings = (async () => {
    const primary = await supabase
      .from('business_settings')
      .select('*')
      .eq('id', true)
      .maybeSingle();

    if (!primary.error && primary.data) {
      const parsed = parseBusinessRow(primary.data as Record<string, unknown>);
      cachedBusinessSettings = parsed;
      return parsed;
    }

    // Fallback during transition before migration is applied on preview/live
    const [siteRes, payRes] = await Promise.all([
      supabase.from('site_settings').select('key, value'),
      supabase.from('payment_settings').select('*').eq('id', true).maybeSingle(),
    ]);
    const fallback = fromLegacyTables(
      (siteRes.data ?? []) as { key: string; value: unknown }[],
      (payRes.data as Record<string, unknown> | null) ?? null
    );
    cachedBusinessSettings = fallback;
    return fallback;
  })();

  try {
    return await inflightSettings;
  } finally {
    inflightSettings = null;
  }
}

export function useBusinessSettings(): {
  settings: BusinessSettings;
  loading: boolean;
  refresh: () => Promise<void>;
} {
  const [settings, setSettings] = useState<BusinessSettings>(
    () => cachedBusinessSettings ?? EMPTY_BUSINESS_SETTINGS
  );
  const [loading, setLoading] = useState<boolean>(() => !cachedBusinessSettings);

  const refresh = async () => {
    const fresh = await fetchBusinessSettings(true);
    setSettings(fresh);
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    fetchBusinessSettings(!cachedBusinessSettings)
      .then((fresh) => {
        if (!cancelled) {
          setSettings(fresh);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    const onUpdated = () => {
      fetchBusinessSettings(true)
        .then((fresh) => {
          if (!cancelled) {
            setSettings(fresh);
            setLoading(false);
          }
        })
        .catch(() => undefined);
    };

    window.addEventListener(SETTINGS_EVENT, onUpdated);

    const channel = supabase
      .channel('shreeji-business-settings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'business_settings' },
        () => onUpdated()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'site_settings' },
        () => onUpdated()
      )
      .subscribe();

    return () => {
      cancelled = true;
      window.removeEventListener(SETTINGS_EVENT, onUpdated);
      void supabase.removeChannel(channel);
    };
  }, []);

  return { settings, loading, refresh };
}

export async function fetchSiteSettings(forceRefresh = false): Promise<SiteSettings> {
  return toSiteSettingsView(await fetchBusinessSettings(forceRefresh));
}

export async function updateSiteSettings(patch: Record<string, unknown>): Promise<void> {
  const mapped: Record<string, unknown> = {};
  if ('announcements' in patch) mapped.announcements = patch.announcements;
  if ('social_links' in patch) mapped.social_links = patch.social_links;
  if ('footer_tagline' in patch) mapped.footer_tagline = patch.footer_tagline;
  if ('section_visibility' in patch) mapped.section_visibility = patch.section_visibility;
  if ('notifications' in patch) mapped.notifications = patch.notifications;
  if ('contact' in patch && patch.contact && typeof patch.contact === 'object') {
    const c = patch.contact as Record<string, unknown>;
    if ('email' in c) mapped.support_email = c.email;
    if ('customer_care' in c) mapped.support_phone = c.customer_care;
    if ('grievance_name' in c) mapped.grievance_officer_name = c.grievance_name;
    if ('grievance_details' in c) mapped.grievance_officer_contact = c.grievance_details;
    if ('business_name_address' in c) mapped.business_address = c.business_name_address;
  }
  await updateBusinessSettings(mapped);
}

export function useSiteSettings(): SiteSettings | null {
  const { settings, loading } = useBusinessSettings();
  if (loading && !cachedBusinessSettings) return null;
  return toSiteSettingsView(settings);
}

export async function fetchPaymentSettings(forceRefresh = false): Promise<PaymentSettings> {
  return toPaymentSettingsView(await fetchBusinessSettings(forceRefresh));
}

export function usePaymentSettings(): PaymentSettings | null {
  const { settings, loading } = useBusinessSettings();
  if (loading && !cachedBusinessSettings) return null;
  return toPaymentSettingsView(settings);
}

export async function updateBusinessSettings(patch: Partial<BusinessSettings>): Promise<BusinessSettings> {
  const { data, error } = await supabase.rpc('admin_update_business_settings', {
    p_patch: patch,
  });
  if (error) throw new Error(error.message || 'Could not update business settings');
  const next = data ? parseBusinessRow(data as Record<string, unknown>) : await fetchBusinessSettings(true);
  invalidateSettingsCache(next);
  return next;
}

export async function updateCriticalPaymentSettings(payload: {
  password: string;
  upi_vpa?: string;
  upi_payee_name?: string;
  upi_qr_path?: string;
  upi_qr_vpa?: string;
  upi_verified_merchant?: boolean;
  whatsapp_number?: string;
}): Promise<{ settings: BusinessSettings; emailAlertSent: boolean }> {
  const session = await supabase.auth.getSession();
  const jwt = session.data.session?.access_token;
  if (!jwt) throw new Error('Sign in again to confirm critical settings.');

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/critical-settings`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  const body = (await res.json().catch(() => null)) as {
    error?: string;
    settings?: Record<string, unknown>;
    email_alert_sent?: boolean;
  } | null;

  if (!res.ok || !body?.settings) {
    throw new Error(body?.error || 'Could not verify password or update critical payment settings.');
  }

  const next = parseBusinessRow(body.settings);
  invalidateSettingsCache(next);
  return { settings: next, emailAlertSent: Boolean(body.email_alert_sent) };
}
