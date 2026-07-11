import { Component, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { SubscriptionsApiService } from '../../core/services/subscriptions-api.service';
import { TranslationService } from '../../core/services/translation.service';

const POLL_INTERVAL_MS = 2_500;
const POLL_MAX_ATTEMPTS = 6;

@Component({
  selector: 'app-abonnement-confirmation',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './abonnement-confirmation.component.html',
  styleUrls: ['./abonnement-confirmation.component.scss'],
})
export class AbonnementConfirmationComponent implements OnInit, OnDestroy {
  readonly ts = inject(TranslationService);
  private readonly router = inject(Router);
  private readonly api = inject(SubscriptionsApiService);

  statut = signal<'loading' | 'active' | 'pending' | 'error'>('loading');
  dateFin = signal<string | null>(null);
  pollAttempts = signal(0);

  private pollTimer?: ReturnType<typeof setTimeout>;

  async ngOnInit() {
    await this.poll();
  }

  ngOnDestroy(): void {
    clearTimeout(this.pollTimer);
  }

  private async poll(): Promise<void> {
    try {
      const sub = await this.api.statut();
      if (sub.statut === 'active') {
        this.dateFin.set(sub.dateFin ?? null);
        this.statut.set('active');
        return;
      }
      // Webhook pas encore traité — on repoll si quota pas atteint
      const attempt = this.pollAttempts() + 1;
      this.pollAttempts.set(attempt);
      if (attempt < POLL_MAX_ATTEMPTS) {
        this.pollTimer = setTimeout(() => this.poll(), POLL_INTERVAL_MS);
      } else {
        this.statut.set('pending');
      }
    } catch {
      this.statut.set('error');
    }
  }

  allerTableauDeBord() {
    this.router.navigate(['/dashboard']);
  }

  allerAbonnement() {
    this.router.navigate(['/abonnement']);
  }

  formatDate(d: string | null): string {
    if (!d) return '—';
    const locale = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
    return new Date(d).toLocaleDateString(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }
}
