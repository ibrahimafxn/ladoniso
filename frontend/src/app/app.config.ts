import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  LOCALE_ID,
  isDevMode,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { jwtInterceptor } from './core/interceptors/jwt.interceptor';
import { loadingInterceptor } from './core/interceptors/loading.interceptor';
import { offlineInterceptor } from './core/interceptors/offline.interceptor';
import { isNativePlatform } from './shared/utils/capacitor-platform';

registerLocaleData(localeFr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([loadingInterceptor, offlineInterceptor, jwtInterceptor])),
    { provide: LOCALE_ID, useValue: 'fr' },
    provideServiceWorker('doniso-sw.js', {
      enabled: !isDevMode() && !isNativePlatform(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
