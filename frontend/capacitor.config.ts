import type { CapacitorConfig } from '@capacitor/cli';

const androidLocal = process.env['DONISO_ANDROID_LOCAL'] === 'true';

const config: CapacitorConfig = {
  appId: 'ci.doniso.app',
  appName: 'Ladonisô',
  webDir: 'dist/frontend/browser',
  server: {
    androidScheme: 'https',
    cleartext: androidLocal,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
    StatusBar: {
      style: 'default',
      backgroundColor: '#0d9488',
    },
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#0d9488',
      androidSplashResourceName: 'splash',
      showSpinner: false,
    },
  },
  android: {
    allowMixedContent: androidLocal,
    buildOptions: {
      keystorePath: 'doniso.keystore',
      keystoreAlias: 'doniso',
    },
  },
  ios: {
    contentInset: 'automatic',
  },
};

export default config;
