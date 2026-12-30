const HOME_CACHE_PREFIX = 'shreeji.home.v1.';

export function readHomeCache<T>(key: string, maxAgeMs = 1000 * 60 * 60 * 24): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${HOME_CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; data?: T } | null;
    if (!parsed || typeof parsed !== 'object' || parsed.data === undefined) return null;
    if (typeof parsed.ts === 'number' && Date.now() - parsed.ts > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeHomeCache<T>(key: string, data: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      `${HOME_CACHE_PREFIX}${key}`,
      JSON.stringify({ ts: Date.now(), data })
    );
  } catch {
    // ignore quota or private mode storage errors
  }
}

export function preloadHeroImage(url: string | null | undefined): void {
  try {
    if (!url || typeof document === 'undefined') return;
    const existing = document.querySelectorAll('link[rel="preload"][as="image"]');
    for (const el of Array.from(existing)) {
      if (el.getAttribute('href') === url) return;
    }
    const link = document.createElement('link');
    link.rel = 'preload';
    link.setAttribute('as', 'image');
    link.href = url;
    link.setAttribute('fetchpriority', 'high');
    document.head.appendChild(link);
  } catch {
    // non-critical: image preload must never block rendering
  }
}

export function warmStorageConnection(): void {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (url) {
      const origin = new URL(url).origin;
      if (typeof document !== 'undefined' && !document.querySelector(`link[href^="${origin}"]`)) {
        const link = document.createElement('link');
        link.rel = 'preconnect';
        link.href = origin;
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }
    }
    const cachedMedia = readHomeCache<Record<string, { storage_path?: string }>>('media');
    preloadHeroImage(cachedMedia?.home_hero?.storage_path);
  } catch {
    // non-critical: connection warming must never block the app
  }
}
