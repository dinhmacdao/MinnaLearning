import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nihongo.study',
  appName: 'Nihongo Study',
  webDir: 'dist',
  android: {
    backgroundColor: '#10141c',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
