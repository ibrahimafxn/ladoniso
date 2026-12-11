import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import {
  PushNotifications,
  Token,
  ActionPerformed,
  PushNotificationSchema,
} from '@capacitor/push-notifications';
import { environment } from '../../../environments/environment';
import { TokenStorageService } from '../auth/token-storage.service';

const NATIVE_FCM_TOKEN_KEY = 'doniso-native-fcm-token';
const WEB_PUSH_ENDPOINT_KEY = 'doniso-web-push-endpoint';

/**
 * Routes de destination au tap d'une notification push (native ou web).
 * Aligné sur `deepLinkFor()` côté backend (push.service.ts) pour que
 * le tap et le clic dans la liste in-app mènent au même écran.
 */
const NOTIFICATION_ROUTES: Record<string, string> = {
  NOUVEAU_MESSAGE: '/messages',
  PRESENCE_ENREGISTREE: '/parent/dashboard',
  ABSENCE_ENREGISTREE: '/parent/dashboard',
  RETARD_ENREGISTRE: '/parent/dashboard',
  SORTIE_ENREGISTREE: '/parent/dashboard',
  JUSTIFICATION_DEMANDEE: '/parent/dashboard',
  PHOTO_AJOUTEE: '/journal-de-vie',
  PHOTO_GALERIE_AJOUTEE: '/galerie',
  EVENEMENT_AJOUTE: '/agenda',
  DEVOIR_AJOUTE: '/parent/aide-maison',
  NOUVEAU_ACQUIS: '/parent/aide-maison',
  BULLETIN_PUBLIE: '/bulletins',
  PAIEMENT_ECHEANCE: '/mes-paiements',
  PAIEMENT_CONFIRME: '/mes-paiements',
  APPEL_NON_FAIT: '/presences',
  VALIDATION_REQUISE: '/sante',
  DOSSIER_DEPOSE: '/inscriptions',
  DOSSIER_MODIFIE_FAMILLE: '/inscriptions',
  DOSSIER_INSCRIT: '/parent/dashboard',
  CONSENTEMENT_EXPIRE: '/consentements',
  EXPORT_DISPONIBLE: '/profil',
  ALERTE_DECROCHAGE: '/alerte-decrochage',
  SIGE_SYNC_ECHEC: '/connecteur-sige',
  RAPPORT_DISPONIBLE: '/pilotage-national',
  INCIDENT_SECURITE: '/notifications',
  INCIDENT_TECHNIQUE: '/notifications',
  ECOLE_SILENCIEUSE: '/notifications',
  ACCES_SENSIBLE: '/notifications',
  ALERTE_ACCES: '/notifications',
};

export function pushNotificationRoute(type?: string, ressourceId?: string): string {
  if ((type === 'DOSSIER_DEPOSE' || type === 'DOSSIER_MODIFIE_FAMILLE') && ressourceId) {
    return `/inscriptions/${encodeURIComponent(ressourceId)}`;
  }
  return type ? (NOTIFICATION_ROUTES[type] ?? '/notifications') : '/notifications';
}

@Injectable({ providedIn: 'root' })
export class PushNotificationsService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private swPush = inject(SwPush);
  private tokenStorage = inject(TokenStorageService);
  private webPushBase = `${environment.apiUrl}/push`;
  private webListenersReady = false;
  private nativeListenersReady = false;
  private syncedUserId: string | null = null;

  async init(): Promise<void> {
    if (!environment.pushNotificationsEnabled) return;

    // L'App root existe aussi sur les écrans de connexion. On prépare les
    // listeners Web mais on ne rattache jamais un appareil sans session JWT.
    if (!Capacitor.isNativePlatform()) this.initWebPushListeners();
    if (!this.tokenStorage.getAccessToken()) return;

    if (Capacitor.isNativePlatform()) {
      await this.initNativePush();
      return;
    }

    if (this.canUseWebPush() && Notification.permission === 'granted') {
      await this.registerWebPush();
    }
  }

  /**
   * Synchronise le device une seule fois par identité authentifiée. Un simple
   * refresh JWT du même utilisateur ne réenregistre donc pas inutilement le
   * push, alors qu'un nouveau compte sur le même appareil le revendique.
   */
  async syncForUser(userId: string): Promise<void> {
    if (!userId || this.syncedUserId === userId) return;
    await this.init();
    this.syncedUserId = userId;
  }

  async activateWebPush(): Promise<{ ok: boolean; message: string }> {
    if (!environment.pushNotificationsEnabled) {
      return { ok: false, message: 'Les notifications push ne sont pas activées.' };
    }
    if (!this.tokenStorage.getAccessToken()) {
      return { ok: false, message: 'Connectez-vous pour activer les notifications.' };
    }
    if (Capacitor.isNativePlatform()) {
      await this.initNativePush();
      return { ok: true, message: 'Notifications natives activées.' };
    }
    if (!this.canUseWebPush()) {
      return {
        ok: false,
        message: 'Ce navigateur ne supporte pas les notifications PWA sur cet appareil.',
      };
    }
    if (Notification.permission === 'denied') {
      return {
        ok: false,
        message:
          'Autorisation refusée. Réactivez les notifications dans les paramètres du téléphone.',
      };
    }
    this.initWebPushListeners();
    await this.registerWebPush();
    return { ok: true, message: 'Notifications PWA activées sur cet appareil.' };
  }

  async deactivateWebPush(): Promise<void> {
    await this.releaseCurrentDevice();
  }

  /**
   * Détache l'appareil du compte courant avant que le JWT soit effacé.
   * Le nettoyage serveur est lancé immédiatement ; l'unsubscribe local reste
   * exécuté même si le réseau est indisponible, de sorte qu'un utilisateur
   * déconnecté ne continue pas à voir les pushes de l'ancien compte.
   */
  async releaseCurrentDevice(): Promise<void> {
    this.syncedUserId = null;
    if (Capacitor.isNativePlatform()) {
      await this.releaseNativePush();
      return;
    }
    await this.releaseWebPush();
  }

  webPushPermission(): NotificationPermission | 'unsupported' {
    if (Capacitor.isNativePlatform()) return 'unsupported';
    if (typeof Notification === 'undefined' || !this.swPush.isEnabled) return 'unsupported';
    return Notification.permission;
  }

  private async initNativePush(): Promise<void> {
    if (!Capacitor.isNativePlatform() || !environment.pushNotificationsEnabled) return;

    try {
      const { receive } = await PushNotifications.checkPermissions();

      let permission = receive;
      if (permission === 'prompt') {
        const requested = await PushNotifications.requestPermissions();
        permission = requested.receive;
      }
      if (permission !== 'granted') return;

      // Les listeners doivent exister AVANT register(), sinon un plugin natif
      // très rapide peut émettre `registration` avant que le callback soit posé.
      if (!this.nativeListenersReady) {
        await PushNotifications.addListener('registration', (token: Token) => {
          this.registerToken(token.value);
        });

        await PushNotifications.addListener('registrationError', (err) => {
          console.error('[Push] Registration error:', err);
        });

        await PushNotifications.addListener(
          'pushNotificationReceived',
          (notification: PushNotificationSchema) => {
            console.log('[Push] Received in foreground:', notification);
          },
        );

        await PushNotifications.addListener(
          'pushNotificationActionPerformed',
          (action: ActionPerformed) => {
            const type = action.notification.data?.['type'] as string | undefined;
            const route = pushNotificationRoute(
              type,
              action.notification.data?.['ressourceId'] as string | undefined,
            );
            void this.router.navigateByUrl(route);
          },
        );
        this.nativeListenersReady = true;
      }

      await PushNotifications.register();
    } catch (error) {
      console.warn('[Push] Disabled or unavailable:', error);
    }
  }

  private canUseWebPush(): boolean {
    return (
      typeof Notification !== 'undefined' && typeof window !== 'undefined' && this.swPush.isEnabled
    );
  }

  private initWebPushListeners(): void {
    if (this.webListenersReady || !this.swPush.isEnabled) return;
    this.webListenersReady = true;
    this.swPush.notificationClicks.subscribe(({ notification }) => {
      const data = notification.data as
        | { deepLink?: string; type?: string; ressourceId?: string }
        | undefined;
      const route = data?.deepLink || pushNotificationRoute(data?.type, data?.ressourceId);
      void this.router.navigateByUrl(route || '/notifications');
    });
  }

  private async registerWebPush(): Promise<void> {
    const capabilities = await firstValueFrom(
      this.http.get<{ configured: boolean; publicKey: string | null }>(
        `${this.webPushBase}/vapid-public-key`,
      ),
    );
    if (!capabilities.configured || !capabilities.publicKey) {
      throw new Error('Web Push non configuré côté serveur.');
    }

    const subscription = await this.swPush.requestSubscription({
      serverPublicKey: capabilities.publicKey,
    });
    const serialized = subscription.toJSON() as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
      throw new Error('Subscription Web Push incomplète.');
    }

    await firstValueFrom(
      this.http.post(`${this.webPushBase}/subscriptions`, {
        endpoint: serialized.endpoint,
        keys: {
          p256dh: serialized.keys.p256dh,
          auth: serialized.keys.auth,
        },
        permission: Notification.permission,
        platform: this.webPlatform(),
        userAgent: navigator.userAgent.slice(0, 160),
      }),
    );
    this.writeStorage(WEB_PUSH_ENDPOINT_KEY, serialized.endpoint);
  }

  private webPlatform(): string {
    const standalone = window.matchMedia('(display-mode: standalone)').matches;
    const ua = navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) return standalone ? 'ios-pwa' : 'web';
    if (/android/.test(ua)) return standalone ? 'android-web' : 'web';
    return 'desktop';
  }

  private registerToken(fcmToken: string): void {
    const platform = Capacitor.getPlatform();
    this.writeStorage(NATIVE_FCM_TOKEN_KEY, fcmToken);
    this.http
      .post(`${environment.apiUrl}/devices/push-token`, { fcmToken, platform })
      .subscribe({ error: (e) => console.error('[Push] Token registration failed:', e) });
  }

  private async releaseNativePush(): Promise<void> {
    const fcmToken = this.readStorage(NATIVE_FCM_TOKEN_KEY);
    const serverCleanup = fcmToken
      ? firstValueFrom(
          this.http.delete(`${environment.apiUrl}/devices/push-token`, {
            body: { fcmToken },
          }),
        ).catch(() => null)
      : Promise.resolve(null);

    // Le DELETE HttpClient est souscrit ci-dessus pendant que le JWT est encore
    // présent dans l'interceptor. Le nettoyage natif peut ensuite se poursuivre.
    await Promise.allSettled([
      serverCleanup,
      PushNotifications.removeAllListeners(),
      PushNotifications.unregister(),
    ]);
    this.nativeListenersReady = false;
    this.removeStorage(NATIVE_FCM_TOKEN_KEY);
  }

  private async releaseWebPush(): Promise<void> {
    const endpoint = this.readStorage(WEB_PUSH_ENDPOINT_KEY);
    const serverCleanup = endpoint
      ? firstValueFrom(
          this.http.delete(`${this.webPushBase}/subscriptions`, {
            body: { endpoint },
          }),
        ).catch(() => null)
      : Promise.resolve(null);

    let subscription: PushSubscription | null = null;
    if (this.swPush.isEnabled) {
      subscription = await firstValueFrom(this.swPush.subscription).catch(() => null);
    }
    await Promise.allSettled([serverCleanup, subscription?.unsubscribe() ?? Promise.resolve(true)]);
    this.removeStorage(WEB_PUSH_ENDPOINT_KEY);
  }

  // Compatibilité avec les appels historiques du module paramètres.
  async removeToken(): Promise<void> {
    await this.releaseCurrentDevice();
  }

  private readStorage(key: string): string | null {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  }

  private writeStorage(key: string, value: string): void {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  }

  private removeStorage(key: string): void {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  }
}
