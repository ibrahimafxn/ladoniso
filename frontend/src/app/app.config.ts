import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
  LOCALE_ID,
  isDevMode,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { sharedReadInterceptor } from './core/interceptors/shared-read.interceptor';
import { jwtInterceptor } from './core/interceptors/jwt.interceptor';
import { offlineInterceptor } from './core/interceptors/offline.interceptor';
import { isNativePlatform } from './shared/utils/capacitor-platform';
import { AppUpdateService } from './core/services/app-update.service';

registerLocaleData(localeFr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(
      withInterceptors([offlineInterceptor, jwtInterceptor, sharedReadInterceptor]),
    ),
    { provide: LOCALE_ID, useValue: 'fr' },
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { dateFormat: 'dd-MM-yyyy' } },
    provideServiceWorker('doniso-sw.js', {
      enabled: !isDevMode() && !isNativePlatform(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => inject(AppUpdateService).init()),
  ],
};
