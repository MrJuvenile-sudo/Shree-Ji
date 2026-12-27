import { supabase } from '@/lib/supabase';

export type HomepageSlot =
  | 'hero'
  | 'collections_section'
  | 'collection_cards'
  | 'edit_section'
  | 'style_cards'
  | 'customize_section'
  | 'vrindavan_section'
  | 'vrindavan_page'
  | 'why_section'
  | 'newsletter';

export interface HeroContent {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
}

export interface SectionHeadingContent {
  eyebrow?: string;
  title?: string;
  description?: string;
}

export interface CollectionCardContent {
  label: string;
  desc: string;
}

export interface EditSectionContent extends SectionHeadingContent {
  show_description?: boolean;
}

export interface StyleCardContent {
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
}

export interface CustomizeSectionContent extends SectionHeadingContent {
  preview_line_1?: string;
  preview_line_2?: string;
}

export interface VrindavanSectionContent extends SectionHeadingContent {
  body?: string;
  cta?: string;
}

export interface VrindavanPageContent {
  title?: string;
  intro?: string;
}

export interface WhyCardContent {
  title: string;
  body: string;
}

export interface NewsletterContent extends SectionHeadingContent {
  consent_note?: string;
}

export type HomepageContentValue =
  | HeroContent
  | SectionHeadingContent
  | EditSectionContent
  | CustomizeSectionContent
  | VrindavanSectionContent
  | VrindavanPageContent
  | NewsletterContent;

type HomepageRow = { slot: string; value: unknown };

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function asCards(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((c) => asRecord(c))
    .filter((c): c is Record<string, unknown> => c !== null);
}

export interface HomepageContent {
  hero: HeroContent;
  collectionsSection: SectionHeadingContent;
  collectionCards: CollectionCardContent[];
  editSection: EditSectionContent;
  styleSection: SectionHeadingContent;
  styleCards: StyleCardContent[];
  customizeSection: CustomizeSectionContent;
  vrindavanSection: VrindavanSectionContent;
  vrindavanPage: VrindavanPageContent;
  whySection: SectionHeadingContent;
  whyCards: WhyCardContent[];
  newsletter: NewsletterContent;
}

const DEFAULT_COLLECTION_CARDS: CollectionCardContent[] = [
  { label: 'T-Shirts', desc: 'Everyday devotion, softly spoken' },
  { label: 'Oversized T-Shirts', desc: 'Easy fit, deeper meaning' },
  { label: 'Hoodies', desc: 'Warmth for aarti mornings' },
  { label: 'Bags', desc: 'Carry bhakti with you' },
];

const DEFAULT_STYLE_CARDS: StyleCardContent[] = [
  { eyebrow: '01 · Traditional Devotional Art', title: 'Stories in every line.', body: 'Radha Rani, Shri Krishna, temple arches and the visual poetry of Braj.', cta: 'Shop Traditional' },
  { eyebrow: '02 · Minimal Typography', title: 'Quiet words. Deep feeling.', body: 'A modern devotional wardrobe for the days you want your faith to speak softly.', cta: 'Shop Minimal' },
  { eyebrow: '03 · Modern Streetwear', title: 'Bhakti, but make it yours.', body: 'Bold silhouettes, expressive back prints and the spirit of a new generation.', cta: 'Design Your Own' },
];

const DEFAULT_WHY_CARDS: WhyCardContent[] = [
  { title: 'Premium Combed Cotton', body: 'Breathable combed cotton, 220+ GSM, and fade-proof prints.' },
  { title: 'Sacred Braj Artwork', body: 'Original Braj & Vrindavan-inspired devotional artwork.' },
  { title: 'Fast Pan-India Dispatch', body: 'Tracked Pan-India delivery within 4–7 business days.' },
  { title: 'Direct Human Support', body: 'Dedicated assistance via WhatsApp & Email.' },
];

export const DEFAULT_HOMEPAGE_CONTENT: HomepageContent = {
  hero: {},
  collectionsSection: {},
  collectionCards: DEFAULT_COLLECTION_CARDS,
  editSection: {},
  styleSection: {},
  styleCards: DEFAULT_STYLE_CARDS,
  customizeSection: {},
  vrindavanSection: {},
  vrindavanPage: {},
  whySection: {},
  whyCards: DEFAULT_WHY_CARDS,
  newsletter: {},
};

export function parseHomepageContent(rows: HomepageRow[]): HomepageContent {
  const result: HomepageContent = { ...DEFAULT_HOMEPAGE_CONTENT };
  for (const row of rows) {
    const rec = asRecord(row.value);
    if (!rec) continue;
    switch (row.slot) {
      case 'hero': {
        const next: HeroContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          subtitle: asText(rec.subtitle),
        };
        if (next.eyebrow || next.title || next.subtitle) result.hero = next;
        break;
      }
      case 'collections_section': {
        const next: SectionHeadingContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
        };
        if (next.eyebrow || next.title || next.description) result.collectionsSection = next;
        break;
      }
      case 'why_section': {
        const next: SectionHeadingContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
        };
        const cards = asCards(rec.cards)
          .map((c) => ({ title: asText(c.title) ?? '', body: asText(c.body) ?? '' }))
          .filter((c) => c.title.length > 0 && c.body.length > 0);
        if (cards.length === 4) result.whyCards = cards;
        if (next.eyebrow || next.title || next.description) result.whySection = next;
        break;
      }
      case 'collection_cards': {
        const cards = asCards(rec.cards)
          .map((c) => ({ label: asText(c.label) ?? '', desc: asText(c.desc) ?? '' }))
          .filter((c) => c.label.length > 0);
        if (cards.length > 0) result.collectionCards = cards;
        break;
      }
      case 'edit_section': {
        const next: EditSectionContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
        };
        if (next.eyebrow || next.title || next.description) result.editSection = next;
        break;
      }
      case 'style_cards': {
        const nextHeading: SectionHeadingContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
        };
        if (nextHeading.eyebrow || nextHeading.title || nextHeading.description) result.styleSection = nextHeading;
        const cards = asCards(rec.cards)
          .map((c) => ({
            eyebrow: asText(c.eyebrow) ?? '',
            title: asText(c.title) ?? '',
            body: asText(c.body) ?? '',
            cta: asText(c.cta) ?? 'Explore',
          }))
          .filter((c) => c.eyebrow.length > 0 && c.title.length > 0);
        if (cards.length === 3) result.styleCards = cards;
        break;
      }
      case 'customize_section': {
        const next: CustomizeSectionContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
          preview_line_1: asText(rec.preview_line_1),
          preview_line_2: asText(rec.preview_line_2),
        };
        if (Object.values(next).some(Boolean)) result.customizeSection = next;
        break;
      }
      case 'vrindavan_section': {
        const next: VrindavanSectionContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
          body: asText(rec.body),
          cta: asText(rec.cta),
        };
        if (Object.values(next).some(Boolean)) result.vrindavanSection = next;
        break;
      }
      case 'vrindavan_page': {
        const next: VrindavanPageContent = {
          title: asText(rec.title),
          intro: asText(rec.intro),
        };
        if (next.title || next.intro) result.vrindavanPage = next;
        break;
      }
      case 'newsletter': {
        const next: NewsletterContent = {
          eyebrow: asText(rec.eyebrow),
          title: asText(rec.title),
          description: asText(rec.description),
          consent_note: asText(rec.consent_note),
        };
        if (Object.values(next).some(Boolean)) result.newsletter = next;
        break;
      }
      default:
        break;
    }
  }
  return result;
}

export async function fetchHomepageContent(): Promise<HomepageContent> {
  const { data, error } = await supabase.from('homepage_content').select('slot, value');
  if (error) throw new Error('Could not load homepage content.');
  return parseHomepageContent((data ?? []) as HomepageRow[]);
}

export async function fetchHomepageContentAdmin(): Promise<Record<HomepageSlot, unknown>> {
  const { data, error } = await supabase.from('homepage_content').select('slot, value');
  if (error) throw new Error('Could not load homepage content.');
  const result = {} as Record<HomepageSlot, unknown>;
  for (const row of (data ?? []) as HomepageRow[]) {
    if (typeof row.slot === 'string') result[row.slot as HomepageSlot] = row.value;
  }
  return result;
}

export async function updateHomepageContent(slot: HomepageSlot, value: unknown): Promise<void> {
  const { error } = await supabase.rpc('admin_update_homepage_content', {
    p_slot: slot,
    p_value: value ?? {},
  });
  if (error) throw new Error('Could not save this section.');
}
