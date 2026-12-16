import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { isNativePlatform } from './app/shared/utils/capacitor-platform';

async function resetNativeWebCache(): Promise<void> {
  if (!isNativePlatform()) return;

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }

    if ('caches' in window) {
      const cacheKeys = await caches.keys();
      await Promise.all(cacheKeys.map((key) => caches.delete(key)));
    }
  } catch (error) {
    console.warn('[startup] Unable to clear native web cache:', error);
  }
}

bootstrapApplication(App, appConfig).catch((err) => console.error(err));
// Les WebViews ne chargent pas de service worker : nettoyage non critique en parallèle.
void resetNativeWebCache();
