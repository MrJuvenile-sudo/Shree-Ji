import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '@/lib/supabase';

export const NATIVE_OAUTH_REDIRECT = 'com.shreeji.store://auth/callback';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function signInWithGoogleUniversal(): Promise<void> {
  if (!isNativeApp()) {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/account` },
    });
    if (error) throw error;
    return;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: NATIVE_OAUTH_REDIRECT,
      skipBrowserRedirect: true,
    },
  });
  if (error) throw error;
  if (data?.url) {
    await Browser.open({ url: data.url, presentationStyle: 'popover' });
  }
}

export function initCapacitorListeners(onSignedInRedirect?: (path: string) => void): () => void {
  if (!isNativeApp()) return () => undefined;

  let backHandle: { remove: () => Promise<void> } | null = null;
  let urlHandle: { remove: () => Promise<void> } | null = null;

  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack && window.location.pathname !== '/') {
      window.history.back();
    } else {
      void App.exitApp();
    }
  }).then((h) => {
    backHandle = h;
  });

  void App.addListener('appUrlOpen', async ({ url }) => {
    if (!url || !url.startsWith('com.shreeji.store://')) return;
    await Browser.close().catch(() => undefined);

    try {
      const parsed = new URL(url);
      const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
      const hashParams = new URLSearchParams(hash);
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const code = parsed.searchParams.get('code');

      if (accessToken && refreshToken) {
        await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        onSignedInRedirect?.('/account');
      } else if (code) {
        await supabase.auth.exchangeCodeForSession(code);
        onSignedInRedirect?.('/account');
      }
    } catch {
      // ignore malformed callback URLs
    }
  }).then((h) => {
    urlHandle = h;
  });

  return () => {
    void backHandle?.remove();
    void urlHandle?.remove();
  };
}
