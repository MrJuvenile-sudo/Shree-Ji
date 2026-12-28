import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shreeji.store',
  appName: 'SHREEJI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      '*.supabase.co',
      'shreeji-alpha.vercel.app',
    ],
  },
  android: {
    backgroundColor: '#64152F',
    allowMixedContent: false,
  },
};

export default config;
