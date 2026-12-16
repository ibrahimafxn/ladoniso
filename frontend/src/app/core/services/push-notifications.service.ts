import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom, Subject, timeout } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { PushNotifications, Token, ActionPerformed } from '@capacitor/push-notifications';
import { environment } from '../../../environments/environment';
import { TokenStorageService } from '../auth/token-storage.service';

export type PushDeviceStatus = NotificationPermission | 'unsupported' | 'pendingRemoval';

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
  NOUVEAU_ACQUIS: '/parent/dashboard',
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

  private readonly nativeRegistration = new Subject<boolean>();

  private deviceKey(userId: string): string {
    return 'doniso-push-disabled:' + userId;
  }

  async init(userId?: string): Promise<void> {
    if (!environment.pushNotificationsEnabled) return;

    // L'App root existe aussi sur les écrans de connexion. On prépare les
    // listeners Web mais on ne rattache jamais un appareil sans session JWT.
    if (!Capacitor.isNativePlatform()) this.initWebPushListeners();
    if (!userId || !this.tokenStorage.getAccessToken() || this.readStorage(this.deviceKey(userId)))
      return;

    if (Capacitor.isNativePlatform()) {
      await this.initNativePush(false);
      return;
    }

    if (this.canUseWebPush() && Notification.permission === 'granted') {
      try {
        await this.registerWebPush();
      } catch {
        // Le démarrage reste possible hors ligne. Une activation manuelle signale l'échec.
      }
    }
  }

  /**
   * Synchronise le device une seule fois par identité authentifiée. Un simple
   * refresh JWT du même utilisateur ne réenregistre donc pas inutilement le
   * push, alors qu'un nouveau compte sur le même appareil le revendique.
   */
  async syncForUser(userId: string): Promise<void> {
    if (!userId || this.syncedUserId === userId) return;
    await this.init(userId);
    this.syncedUserId = userId;
  }

  async activateWebPush(userId: string): Promise<{ ok: boolean; message: string }> {
    if (!environment.pushNotificationsEnabled) {
      return { ok: false, message: 'Les notifications push ne sont pas activées.' };
    }
    if (!userId || !this.tokenStorage.getAccessToken()) {
      return { ok: false, message: 'Connectez-vous pour activer les notifications.' };
    }
    if (Capacitor.isNativePlatform()) {
      if (!(await this.initNativePush(true))) {
        return { ok: false, message: 'Activation refusée ou indisponible sur cet appareil.' };
      }
      this.removeStorage(this.deviceKey(userId));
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
    this.removeStorage(this.deviceKey(userId));
    return { ok: true, message: 'Notifications PWA activées sur cet appareil.' };
  }

  async deactivateWebPush(userId: string): Promise<void> {
    // Une déconnexion détache seulement le compte. Seul un refus explicite persiste.
    this.writeStorage(this.deviceKey(userId), 'pendingRemoval');
    await this.releaseCurrentDevice();
    this.writeStorage(this.deviceKey(userId), 'disabled');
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

  async deviceStatus(userId: string): Promise<PushDeviceStatus> {
    if (!environment.pushNotificationsEnabled || !userId) return 'unsupported';
    const disabled = this.readStorage(this.deviceKey(userId));
    if (disabled === 'pendingRemoval') return 'pendingRemoval';
    if (Capacitor.isNativePlatform()) {
      const status = await PushNotifications.checkPermissions().catch(() => null);
      if (!status) return 'unsupported';
      if (status.receive === 'denied') return 'denied';
      return status.receive === 'granted' && !disabled && this.readStorage(NATIVE_FCM_TOKEN_KEY)
        ? 'granted'
        : 'default';
    }
    if (!this.canUseWebPush()) return 'unsupported';
    if (Notification.permission !== 'granted') return Notification.permission;
    if (disabled) return 'default';
    const subscription = await firstValueFrom(this.swPush.subscription).catch(() => null);
    return subscription && subscription.endpoint === this.readStorage(WEB_PUSH_ENDPOINT_KEY)
      ? 'granted'
      : 'default';
  }

  private async initNativePush(explicit: boolean): Promise<boolean> {
    try {
      const { receive } = await PushNotifications.checkPermissions();

      let permission = receive;
      if (explicit && (permission === 'prompt' || permission === 'prompt-with-rationale')) {
        const requested = await PushNotifications.requestPermissions();
        permission = requested.receive;
      }
      if (permission !== 'granted') return false;

      // Les listeners doivent exister AVANT register(), sinon un plugin natif
      // très rapide peut émettre `registration` avant que le callback soit posé.
      if (!this.nativeListenersReady) {
        await PushNotifications.addListener('registration', (token: Token) => {
          this.registerToken(token.value);
        });

        await PushNotifications.addListener('registrationError', (err) => {
          this.nativeRegistration.next(false);
          console.error('[Push] Registration error:', err);
        });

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

      // Le plugin confirme l'enregistrement par un événement, parfois avant la fin de register().
      const registered = explicit
        ? firstValueFrom(this.nativeRegistration.pipe(timeout(15000))).catch(() => false)
        : null;
      await PushNotifications.register();
      return registered ?? true;
    } catch (error) {
      this.nativeRegistration.next(false);
      console.warn('[Push] Disabled or unavailable:', error);
      return false;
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
    this.http.post(`${environment.apiUrl}/devices/push-token`, { fcmToken, platform }).subscribe({
      next: () => {
        this.writeStorage(NATIVE_FCM_TOKEN_KEY, fcmToken);
        this.nativeRegistration.next(true);
      },
      error: () => this.nativeRegistration.next(false),
    });
  }

  private async releaseNativePush(): Promise<void> {
    const fcmToken = this.readStorage(NATIVE_FCM_TOKEN_KEY);
    const serverCleanup = fcmToken
      ? firstValueFrom(
          this.http.delete(`${environment.apiUrl}/devices/push-token`, {
            body: { fcmToken },
          }),
        )
      : Promise.resolve(null);

    // Le DELETE HttpClient est souscrit ci-dessus pendant que le JWT est encore
    // présent dans l'interceptor. Le nettoyage natif peut ensuite se poursuivre.
    const results = await Promise.allSettled([
      serverCleanup,
      PushNotifications.removeAllListeners(),
      PushNotifications.unregister(),
    ]);
    this.nativeListenersReady = false;
    if (results.some((result) => result.status === 'rejected')) {
      throw new Error('Désactivation native incomplète.');
    }
    this.removeStorage(NATIVE_FCM_TOKEN_KEY);
  }

  private async releaseWebPush(): Promise<void> {
    const endpoint = this.readStorage(WEB_PUSH_ENDPOINT_KEY);
    const serverCleanup = endpoint
      ? firstValueFrom(
          this.http.delete(`${this.webPushBase}/subscriptions`, {
            body: { endpoint },
          }),
        )
      : Promise.resolve(null);

    const unsubscribe = async () => {
      if (!this.swPush.isEnabled) return;
      const subscription = await firstValueFrom(this.swPush.subscription);
      if (subscription && !(await subscription.unsubscribe())) {
        throw new Error('Abonnement encore actif.');
      }
    };
    const results = await Promise.allSettled([serverCleanup, unsubscribe()]);
    if (results.some((result) => result.status === 'rejected')) {
      throw new Error('Désactivation web incomplète.');
    }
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
