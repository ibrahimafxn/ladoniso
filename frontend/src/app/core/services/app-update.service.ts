import { Injectable, inject } from '@angular/core';
import { SwUpdate, VersionEvent } from '@angular/service-worker';

const VERSION_RELOAD_KEY = 'doniso:pwa:last-reloaded-version';
const UNRECOVERABLE_RELOAD_KEY = 'doniso:pwa:last-unrecoverable-reload-at';
const CHECK_THROTTLE_MS = 30_000;
const UNRECOVERABLE_RELOAD_GUARD_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class AppUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private started = false;
  private lastCheckAt = 0;

  private readonly onOnline = () => {
    void this.checkForUpdate('network-online');
  };

  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void this.checkForUpdate('tab-visible');
    }
  };

  /**
   * Initialise le cycle de mise à jour PWA.
   *
   * On ne vide pas les tokens ni les données métier locales : Angular prépare
   * d'abord une version complète et cohérente, puis l'application est rechargée.
   */
  init(): void {
    if (this.started || !this.swUpdate.isEnabled || typeof window === 'undefined') {
      return;
    }

    this.started = true;

    this.swUpdate.versionUpdates.subscribe((event) => this.handleVersionEvent(event));

    this.swUpdate.unrecoverable.subscribe((event) => {
      console.error('[DONISO:PWA] Version locale irrécupérable.', event.reason);
      this.reloadAfterUnrecoverableState();
    });

    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then(() => this.checkForUpdate('startup'))
        .catch((error) => {
          console.warn('[DONISO:PWA] Service worker non prêt.', error);
        });
    }
  }

  private handleVersionEvent(event: VersionEvent): void {
    switch (event.type) {
      case 'VERSION_DETECTED':
        console.info('[DONISO:PWA] Nouvelle version détectée :', event.version.hash);
        break;

      case 'VERSION_READY':
        console.info(
          '[DONISO:PWA] Nouvelle version prête.',
          'actuelle =',
          event.currentVersion.hash,
          'nouvelle =',
          event.latestVersion.hash,
        );
        this.reloadForVersion(event.latestVersion.hash);
        break;

      case 'VERSION_INSTALLATION_FAILED':
        console.error(
          '[DONISO:PWA] Échec installation de la nouvelle version.',
          event.version.hash,
          event.error,
        );
        break;

      case 'NO_NEW_VERSION_DETECTED':
        break;
    }
  }

  private async checkForUpdate(reason: string): Promise<void> {
    if (!this.swUpdate.isEnabled || !navigator.onLine) return;

    const now = Date.now();
    if (now - this.lastCheckAt < CHECK_THROTTLE_MS) return;
    this.lastCheckAt = now;

    try {
      const updateFound = await this.swUpdate.checkForUpdate();
      if (updateFound) {
        console.info(`[DONISO:PWA] Mise à jour trouvée (${reason}).`);
      }
    } catch (error) {
      // La vérification de version ne doit jamais casser connexion/navigation.
      console.warn(`[DONISO:PWA] Vérification impossible (${reason}).`, error);
    }
  }

  private reloadForVersion(versionHash: string): void {
    try {
      const alreadyReloaded = sessionStorage.getItem(VERSION_RELOAD_KEY);
      if (alreadyReloaded === versionHash) {
        console.warn(
          '[DONISO:PWA] Reload déjà effectué pour cette version ; boucle évitée.',
          versionHash,
        );
        return;
      }
      sessionStorage.setItem(VERSION_RELOAD_KEY, versionHash);
    } catch {
      // sessionStorage peut être indisponible dans certains contextes privés.
    }

    // VERSION_READY = le nouveau shell Angular est complet.
    // Un reload est plus sûr que activateUpdate() seul : pas de mélange de chunks.
    window.location.reload();
  }

  private reloadAfterUnrecoverableState(): void {
    const now = Date.now();

    try {
      const lastReload = Number(
        sessionStorage.getItem(UNRECOVERABLE_RELOAD_KEY) ?? '0',
      );

      if (
        Number.isFinite(lastReload) &&
        now - lastReload < UNRECOVERABLE_RELOAD_GUARD_MS
      ) {
        console.error(
          '[DONISO:PWA] Nouveau reload irrécupérable bloqué pour éviter une boucle.',
        );
        return;
      }

      sessionStorage.setItem(UNRECOVERABLE_RELOAD_KEY, String(now));
    } catch {
      // Best effort uniquement.
    }

    window.location.reload();
  }
}
