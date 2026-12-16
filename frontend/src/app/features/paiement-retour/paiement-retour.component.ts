import { Component, OnInit, inject, signal } from '@angular/core';
import { createRequestScope } from '../../shared/utils/request-scope';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  PaiementsMobileApiService,
  StatutCinetpay,
} from '../../core/services/paiements-mobile-api.service';
import { AuthService } from '../../core/auth/auth.service';

type EtatRetour = StatutCinetpay | 'missing' | 'unavailable' | 'checking';
const LABELS: Record<EtatRetour, { titre: string; icone: string; couleur: string }> = {
  missing: {
    titre: 'Référence de paiement manquante',
    icone: '⚠️',
    couleur: 'var(--dark-muted, #555)',
  },
  unavailable: {
    titre: 'Vérification indisponible',
    icone: '⚠️',
    couleur: 'var(--dark-muted, #555)',
  },
  checking: { titre: 'Vérification du paiement…', icone: '⏳', couleur: 'var(--dark-muted, #555)' },
  success: { titre: 'Paiement confirmé !', icone: '✅', couleur: 'var(--dark-success, #2e7d32)' },
  pending: {
    titre: 'Paiement en attente de validation…',
    icone: '⏳',
    couleur: 'var(--dark-warning, #f57f17)',
  },
  failed: { titre: 'Paiement refusé', icone: '❌', couleur: 'var(--dark-danger, #c62828)' },
  cancelled: { titre: 'Paiement annulé', icone: '🚫', couleur: 'var(--dark-muted, #777)' },
  expired: { titre: 'Transaction expirée', icone: '⌛', couleur: 'var(--dark-muted, #777)' },
};

@Component({
  selector: 'app-paiement-retour',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="retour">
      <header class="np-appbar">
        <div class="np-appbar__row">
          <a [routerLink]="retourPaiementsLink()" class="np-appbar__back">Retour</a>
          <h1 class="np-appbar__title">Paiement</h1>
          <span class="np-appbar__spacer" aria-hidden="true"></span>
        </div>
      </header>

      <div class="card" [style.border-color]="couleur()">
        <div class="icone">{{ icone() }}</div>
        <h1 aria-live="polite" [style.color]="couleur()">{{ titre() }}</h1>
        @if (transactionId()) {
          <p class="ref">
            Référence : <code>{{ transactionId() }}</code>
          </p>
        }
        @if (statut() === 'pending') {
          <p class="hint">
            Votre opérateur Mobile Money confirme le paiement sous quelques instants. Vous pouvez
            fermer cette page, votre compte sera mis à jour automatiquement.
          </p>
        } @else if (statut() === 'unavailable' || statut() === 'missing') {
          <p class="hint">Consultez votre historique avant de lancer un autre paiement.</p>
          <a class="btn" [routerLink]="retourPaiementsLink()">Mes paiements</a>
        }
        @if (statut() === 'pending' || statut() === 'unavailable') {
          <button type="button" class="btn" (click)="reverifier()">Rafraîchir le statut</button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .retour {
        max-width: 600px;
        margin: 0 auto;
        padding: 0 1.5rem 1.5rem;
      }
      .np-appbar {
        margin: 0 -1.5rem 1.5rem;
      }
      .card {
        background: var(--dark-surface, #fff);
        border-radius: 16px;
        padding: 2.5rem 2rem;
        text-align: center;
        border-top: 6px solid var(--dark-border, #ddd);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
      }
      .icone {
        font-size: 4rem;
        margin-bottom: 1rem;
      }
      h1 {
        font-size: 1.5rem;
        margin: 0 0 1rem;
      }
      .ref {
        color: var(--dark-muted, #666);
        font-size: 0.9rem;
        margin-bottom: 1rem;
      }
      code {
        overflow-wrap: anywhere;
        background: var(--dark-raised, #f5f5f5);
        padding: 0.2rem 0.4rem;
        border-radius: 4px;
      }
      .hint {
        color: var(--dark-text, #555);
        line-height: 1.5;
        margin-bottom: 1.5rem;
      }
      .btn {
        display: inline-flex;
        align-items: center;
        min-height: 44px;
        margin: 0.4rem;
        padding: 0.7rem 1.4rem;
        border-radius: 8px;
        border: 1px solid var(--dark-border, #ddd);
        background: var(--dark-surface, #fff);
        cursor: pointer;
        text-decoration: none;
        color: var(--dark-text, #333);
        font-weight: 500;
      }
    `,
  ],
})
export class PaiementRetourComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(PaiementsMobileApiService);
  private auth = inject(AuthService);

  transactionId = signal<string>('');
  statut = signal<EtatRetour>('missing');
  private readonly reads = createRequestScope();

  titre = () => LABELS[this.statut()].titre;
  icone = () => LABELS[this.statut()].icone;
  couleur = () => LABELS[this.statut()].couleur;
  retourPaiementsLink = () => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? `/${slug}/logiciel/mes-paiements` : '/mes-paiements';
  };

  ngOnInit(): void {
    this.transactionId.set(this.route.snapshot.queryParamMap.get('transaction_id')?.trim() ?? '');
    this.reverifier();
  }

  reverifier(): void {
    const tid = this.transactionId();
    if (!tid || this.statut() === 'checking') return;
    this.statut.set('checking');
    this.api
      .verifierRetour(tid)
      .pipe(this.reads.untilCancelled())
      .subscribe({
        next: (res) => {
          const status = res?.statut;
          this.statut.set(
            ['pending', 'success', 'failed', 'cancelled', 'expired'].includes(status)
              ? status
              : 'unavailable',
          );
        },
        error: () => this.statut.set('unavailable'),
      });
  }
}
