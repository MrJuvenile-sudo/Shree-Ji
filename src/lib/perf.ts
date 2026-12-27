export function warmStorageConnection(): void {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (!url) return;
    const origin = new URL(url).origin;
    if (typeof document !== 'undefined' && !document.querySelector(`link[href^="${origin}"]`)) {
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = origin;
      link.crossOrigin = 'anonymous';
      document.head.appendChild(link);
    }
  } catch {
    // non-critical: connection warming must never block the app
  }
}
