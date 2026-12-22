import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import {
  SubscriptionsApiService,
  PlanInfo,
  AbonnementStatut,
  PaiementHistorique,
} from '../../core/services/subscriptions-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-abonnement',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './abonnement.component.html',
  styleUrls: ['./abonnement.component.scss'],
})
export class AbonnementComponent implements OnInit {
  private readonly api = inject(SubscriptionsApiService);
  private readonly location = inject(Location);
  readonly ts = inject(TranslationService);

  /** Étiquette de locale Intl dérivée de la langue courante. */
  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  goBack(): void {
    this.location.back();
  }

  plans = signal<PlanInfo[]>([]);
  statut = signal<AbonnementStatut | null>(null);
  historique = signal<PaiementHistorique[]>([]);
  loading = signal(true);
  paying = signal(false);
  error = signal<string | null>(null);

  isActif = computed(() => this.statut()?.statut === 'active');
  joursRestants = computed(() => {
    const fin = this.statut()?.dateFin;
    if (!fin) return null;
    const diff = new Date(fin).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / 86_400_000));
  });

  async ngOnInit() {
    try {
      const [plans, statut, historique] = await Promise.all([
        this.api.plans(),
        this.api.statut(),
        this.api.historique(),
      ]);
      this.plans.set(plans);
      this.statut.set(statut);
      this.historique.set(historique);
    } catch {
      this.error.set(this.ts.t('abonnement.erreurChargement'));
    } finally {
      this.loading.set(false);
    }
  }

  async souscrire(planId: string) {
    this.paying.set(true);
    this.error.set(null);
    try {
      const result = await this.api.initierPaiement(planId);
      window.location.href = result.paymentUrl;
    } catch {
      this.error.set(this.ts.t('abonnement.erreurPaiement'));
      this.paying.set(false);
    }
  }

  formatDate(d?: string): string {
    if (!d) return '—';
    return new Date(d).toLocaleDateString(this.locale(), {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  }

  formatNombre(m: number): string {
    return m.toLocaleString(this.locale());
  }

  formatMontant(m?: number): string {
    if (m == null) return '—';
    return this.formatNombre(m) + ' XOF';
  }

  statutLabel(s: string): string {
    const key = `abonnement.statuts.${s}`;
    const label = this.ts.t(key);
    return label === key ? s : label;
  }
}
