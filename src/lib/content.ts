import { supabase } from '@/lib/supabase';

export type VerseSlot = 'hero_verse' | 'story_verse' | 'vrindavan_verse' | 'divine_names';

export interface Verse {
  id: string;
  slot: VerseSlot;
  sanskrit_text: string;
  translation: string | null;
  source_text: string;
  transliteration: string | null;
  is_published: boolean;
  sort_order: number;
}

export type MediaSlot =
  | 'home_hero'
  | 'collection_tshirts'
  | 'collection_oversized'
  | 'collection_hoodies'
  | 'collection_bags'
  | 'style_traditional'
  | 'style_minimal'
  | 'style_streetwear'
  | 'vrindavan_banner'
  | 'story_image';

export interface MediaAsset {
  slot_key: MediaSlot;
  storage_path: string;
  alt_text: string;
}

export const VERSE_SLOT_LABELS: Record<Exclude<VerseSlot, 'divine_names'>, string> = {
  hero_verse: 'Hero verse (homepage top)',
  story_verse: 'Story section verse',
  vrindavan_verse: 'Vrindavan section verse',
};

export interface DivineName {
  id: string;
  sanskrit_text: string;
  translation: string | null;
  source_text: string | null;
  is_published: boolean;
  sort_order: number;
}

export async function fetchPublishedDivineNames(): Promise<DivineName[]> {
  const { data, error } = await supabase
    .from('devotional_content')
    .select('id, sanskrit_text, translation, source_text, is_published, sort_order')
    .eq('slot', 'divine_names')
    .eq('is_published', true)
    .order('sort_order');
  if (error) throw new Error('Could not load divine names.');
  return (data ?? []) as DivineName[];
}

export async function fetchAllDivineNames(): Promise<DivineName[]> {
  const { data, error } = await supabase
    .from('devotional_content')
    .select('id, sanskrit_text, translation, source_text, is_published, sort_order')
    .eq('slot', 'divine_names')
    .order('sort_order');
  if (error) throw new Error('Could not load divine names.');
  return (data ?? []) as DivineName[];
}

export const MEDIA_SLOT_LABELS: Record<MediaSlot, string> = {
  home_hero: 'Homepage hero backdrop',
  collection_tshirts: 'Collection card — T-Shirts',
  collection_oversized: 'Collection card — Oversized',
  collection_hoodies: 'Collection card — Hoodies',
  collection_bags: 'Collection card — Bags',
  style_traditional: 'Style card — Traditional art',
  style_minimal: 'Style card — Minimal typography',
  style_streetwear: 'Style card — Streetwear',
  vrindavan_banner: 'Vrindavan section banner',
  story_image: 'Story section image',
};

function toMediaAsset(row: { slot_key: string; storage_path: string; alt_text: string }): MediaAsset {
  return { slot_key: row.slot_key as MediaSlot, storage_path: row.storage_path, alt_text: row.alt_text };
}

export type HomeVerseSlot = 'hero_verse' | 'story_verse' | 'vrindavan_verse';

export async function fetchPublishedVerses(): Promise<Record<HomeVerseSlot, Verse | null>> {
  const { data, error } = await supabase
    .from('devotional_content')
    .select('id, slot, sanskrit_text, translation, source_text, transliteration, is_published, sort_order')
    .eq('is_published', true)
    .order('sort_order');
  if (error) throw new Error('Could not load devotional content.');
  const result: Record<HomeVerseSlot, Verse | null> = {
    hero_verse: null,
    story_verse: null,
    vrindavan_verse: null,
  };
  for (const row of (data ?? []) as Verse[]) {
    const slot = row.slot as HomeVerseSlot;
    if (!result[slot]) result[slot] = row;
  }
  return result;
}

export async function fetchActiveMedia(): Promise<Partial<Record<MediaSlot, MediaAsset>>> {
  const { data, error } = await supabase
    .from('media_assets')
    .select('slot_key, storage_path, alt_text')
    .eq('is_active', true);
  if (error) throw new Error('Could not load site images.');
  const result: Partial<Record<MediaSlot, MediaAsset>> = {};
  for (const row of data ?? []) result[toMediaAsset(row).slot_key] = toMediaAsset(row);
  return result;
}

export function createMediaUrl(storagePath: string): string {
  const { data } = supabase.storage.from('site-media').getPublicUrl(storagePath);
  return data?.publicUrl ?? '';
}

export async function uploadMediaFile(file: File, slotKey: MediaSlot): Promise<string> {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'jpg';
  const path = `slots/${slotKey}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('site-media').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error('Upload failed. Please try again.');
  return path;
}

export const DESIGN_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const DESIGN_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export function designImageError(file: File): string | null {
  if (!DESIGN_IMAGE_TYPES.includes(file.type)) return 'Please choose a JPG, PNG or WebP image.';
  if (file.size > DESIGN_IMAGE_MAX_BYTES) return 'That image is larger than 5 MB. Please choose a smaller file.';
  return null;
}

export async function uploadDesignImage(file: File): Promise<string> {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : 'jpg';
  const path = `requests/dr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('design-requests').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error('The image could not be uploaded. Please try again.');
  return path;
}

export async function uploadDesignPreviewBlob(blob: Blob): Promise<string> {
  const path = `requests/preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  const { error } = await supabase.storage.from('design-requests').upload(path, blob, {
    contentType: 'image/png',
    upsert: false,
  });
  if (error) throw new Error('The garment preview could not be saved. Please try again.');
  return path;
}

export async function createDesignImageUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('design-requests')
    .createSignedUrl(storagePath, 60 * 60);
  if (error || !data) return '';
  return data.signedUrl;
}
