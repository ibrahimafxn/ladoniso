import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

@Component({
  selector: 'app-pwa-install-prompt',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (visible()) {
      <section class="pwa-install" role="dialog" aria-live="polite" aria-label="Installer Doniso">
        <div class="pwa-install__copy">
          <strong>Installer l'application de l'école</strong>
          @if (isIos()) {
            <span>Dans Safari, touchez Partager puis "Sur l'écran d'accueil".</span>
          } @else {
            <span>Ajoutez Doniso à l'écran d'accueil pour recevoir les alertes parents.</span>
          }
        </div>
        <div class="pwa-install__actions">
          <button type="button" class="pwa-install__dismiss" (click)="dismiss()">Plus tard</button>
          @if (canInstall()) {
            <button type="button" class="pwa-install__primary" (click)="install()">
              Installer
            </button>
          }
        </div>
      </section>
    }
  `,
  styles: [
    `
      .pwa-install {
        position: fixed;
        right: 1rem;
        bottom: 1rem;
        left: auto;
        z-index: 1100;
        width: min(360px, calc(100vw - 2rem));
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.9rem;
        padding: 0.9rem;
        border: 1px solid color-mix(in srgb, var(--color-border) 72%, transparent);
        border-radius: 8px;
        background: color-mix(in srgb, var(--color-surface) 94%, transparent);
        box-shadow: 0 18px 48px rgba(15, 23, 42, 0.18);
        -webkit-backdrop-filter: blur(18px);
        backdrop-filter: blur(18px);
      }

      .pwa-install__copy {
        min-width: 0;
        display: grid;
        gap: 0.1rem;
      }

      .pwa-install__copy strong {
        color: var(--color-text);
        font-size: 0.9rem;
        line-height: 1.25;
      }

      .pwa-install__copy span {
        color: var(--color-text-light);
        font-size: 0.74rem;
        line-height: 1.35;
      }

      .pwa-install__actions {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        flex-shrink: 0;
      }

      .pwa-install__dismiss,
      .pwa-install__primary {
        min-height: 38px;
        padding: 0.45rem 0.7rem;
        border-radius: 8px;
        font-size: 0.78rem;
        font-weight: 700;
      }

      .pwa-install__dismiss {
        border: 1px solid var(--color-border);
        background: transparent;
        color: var(--color-text-light);
      }

      .pwa-install__primary {
        border: 1px solid var(--color-primary);
        background: var(--color-primary);
        color: #fff;
      }

      @media (max-width: 768px) {
        .pwa-install {
          right: 0.75rem;
          bottom: calc(var(--mobile-bottom-nav-height) + 0.85rem + env(safe-area-inset-bottom));
          left: 0.75rem;
          width: auto;
        }

        .pwa-install__actions {
          gap: 0.35rem;
        }
      }
    `,
  ],
})
export class PwaInstallPromptComponent {
  private readonly dismissedKey = 'doniso-pwa-install-dismissed';
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly pwaBranding = inject(PwaBrandingService);
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private readonly promptAvailable = signal(false);
  private readonly currentUrl = signal('');
  private readonly dismissed = signal(false);
  readonly visible = computed(
    () =>
      this.isParentAppRoute() &&
      this.hasSchoolManifest() &&
      !this.hasInstalledPwa() &&
      !this.dismissed() &&
      (this.promptAvailable() || this.needsManualInstallHint()),
  );
  readonly canInstall = computed(() => this.promptAvailable());
  readonly isIos = computed(() => this.isIosDevice());

  constructor() {
    if (typeof window === 'undefined') return;

    this.dismissed.set(this.wasDismissed());
    this.currentUrl.set(this.router.url);
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.currentUrl.set(event.urlAfterRedirects));

    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();

      if (this.hasInstalledPwa() || this.wasDismissed() || !this.hasSchoolManifest()) {
        this.hide();
        return;
      }

      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.promptAvailable.set(true);
    });

    window.addEventListener('appinstalled', () => {
      this.markInstalled();
      this.hide();
    });
  }

  async install(): Promise<void> {
    if (!this.deferredPrompt) return;

    const prompt = this.deferredPrompt;
    this.deferredPrompt = null;
    this.promptAvailable.set(false);
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') {
      this.markInstalled();
    }
  }

  dismiss(): void {
    this.hide();
    this.dismissed.set(true);
    try {
      window.localStorage.setItem(this.dismissedKey, '1');
    } catch {
      // Storage can be disabled in private browsing.
    }
  }

  private hide(): void {
    this.deferredPrompt = null;
    this.promptAvailable.set(false);
  }

  private isParentAppRoute(): boolean {
    const path = this.currentUrl().split('?')[0].split('#')[0];
    return this.auth.isAuthenticated() && this.auth.hasRole('PARENT') && !path.startsWith('/login');
  }

  private needsManualInstallHint(): boolean {
    return this.isIosDevice();
  }

  private hasSchoolManifest(): boolean {
    return this.pwaBranding.isSchoolManifestActive(this.schoolIdFromRoute());
  }

  private hasInstalledPwa(): boolean {
    const user = this.auth.currentUser();
    return this.pwaBranding.hasInstalledPwaForSchool(user?.ecoleId, user?.ecoleSlug);
  }

  private markInstalled(): void {
    const user = this.auth.currentUser();
    this.pwaBranding.markPwaInstalledForSchool(user?.ecoleId, user?.ecoleSlug);
  }

  private schoolIdFromRoute(): string | null {
    const path = this.currentUrl().split('?')[0].split('#')[0];
    const match = path.match(/^\/login\/ecole\/([^/]+)$/);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  }

  private isIosDevice(): boolean {
    const ua = window.navigator.userAgent.toLowerCase();
    return /iphone|ipad|ipod/.test(ua);
  }

  private wasDismissed(): boolean {
    try {
      return window.localStorage.getItem(this.dismissedKey) === '1';
    } catch {
      return false;
    }
  }
}
