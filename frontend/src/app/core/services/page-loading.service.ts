import { Injectable, computed, signal, untracked } from '@angular/core';

const MIN_VISIBLE_MS = 320;
const HIDE_DELAY_MS = 220;
const SHOW_DELAY_MS = 160;

@Injectable({ providedIn: 'root' })
export class PageLoadingService {
  private readonly activeRequests = signal(0);
  private readonly totalRequests = signal(0);
  private readonly completedRequests = signal(0);
  private readonly progressValue = signal(0);
  private readonly visibleValue = signal(false);
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private hideTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private showTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private cycleStartedAt = 0;

  readonly visible = this.visibleValue.asReadonly();
  readonly progress = computed(() => Math.round(this.progressValue()));
  readonly activeCount = this.activeRequests.asReadonly();
  readonly message = computed(() => {
    const progress = this.progress();
    if (progress >= 100) return 'Affichage de la page';
    if (progress >= 76) return 'Finalisation';
    if (progress >= 42) return 'Chargement des données';
    return 'Préparation';
  });

  /**
   * Ouvre un jalon de chargement et rend de quoi le refermer.
   *
   * TOUT passe par `untracked`, et ce n'est pas une précaution de style.
   * `loadingInterceptor` appelle cette méthode au moment où la requête part,
   * donc dans le contexte de qui l'a déclenchée. Quand c'est un `effect()`,
   * le compteur lu ici devient une dépendance de cet effet, que l'incrément
   * juste après fait aussitôt changer : l'effet se relance, repart en
   * requête, relit le compteur… La boucle ne se voit pas en console — elle
   * consomme le processus de rendu (près de 3 Go en une quinzaine de
   * secondes, mesuré sur la fiche d'un dossier déjà inscrit) jusqu'à ce que
   * le navigateur tue l'onglet.
   *
   * Le compteur d'un indicateur de progression n'a aucune raison d'être une
   * dépendance de qui que ce soit : seul le gabarit de la barre le lit.
   */
  start(): () => void {
    return untracked(() => {
      if (this.activeRequests() === 0) {
        this.startCycle();
      }

      this.activeRequests.update((count) => count + 1);
      this.totalRequests.update((count) => count + 1);
      this.syncProgressWithRequests();

      let closed = false;
      return () =>
        untracked(() => {
          if (closed) return;
          closed = true;
          this.completedRequests.update((count) => count + 1);
          this.activeRequests.update((count) => Math.max(0, count - 1));
          this.syncProgressWithRequests();

          if (this.activeRequests() === 0) {
            this.completeCycle();
          }
        });
    });
  }

  private startCycle(): void {
    this.clearHideTimeout();
    this.clearShowTimeout();
    this.clearInterval();
    this.cycleStartedAt = Date.now();
    this.totalRequests.set(0);
    this.completedRequests.set(0);
    this.progressValue.set(6);
    this.visibleValue.set(false);
    this.showTimeoutId = setTimeout(() => {
      this.visibleValue.set(true);
      this.showTimeoutId = null;
    }, SHOW_DELAY_MS);

    this.intervalId = setInterval(() => {
      if (this.activeRequests() === 0) return;
      this.progressValue.update((progress) => {
        const next = progress + Math.max(1, (88 - progress) * 0.08);
        return Math.min(88, next);
      });
    }, 180);
  }

  private syncProgressWithRequests(): void {
    const total = this.totalRequests();
    if (total === 0) return;
    const completedRatio = this.completedRequests() / total;
    const target = Math.min(94, 10 + completedRatio * 78);
    this.progressValue.update((progress) => Math.max(progress, target));
  }

  private completeCycle(): void {
    this.clearInterval();
    this.clearShowTimeout();
    this.progressValue.set(100);

    if (!this.visibleValue()) {
      this.progressValue.set(0);
      this.totalRequests.set(0);
      this.completedRequests.set(0);
      return;
    }

    const elapsed = Date.now() - this.cycleStartedAt;
    const delay = Math.max(HIDE_DELAY_MS, MIN_VISIBLE_MS - elapsed);
    this.hideTimeoutId = setTimeout(() => {
      this.visibleValue.set(false);
      this.progressValue.set(0);
      this.totalRequests.set(0);
      this.completedRequests.set(0);
      this.hideTimeoutId = null;
    }, delay);
  }

  private clearInterval(): void {
    if (!this.intervalId) return;
    clearInterval(this.intervalId);
    this.intervalId = null;
  }

  private clearHideTimeout(): void {
    if (!this.hideTimeoutId) return;
    clearTimeout(this.hideTimeoutId);
    this.hideTimeoutId = null;
  }

  private clearShowTimeout(): void {
    if (!this.showTimeoutId) return;
    clearTimeout(this.showTimeoutId);
    this.showTimeoutId = null;
  }
}
