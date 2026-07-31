import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  PaiementsMobileApiService,
  StatutCinetpay,
} from '../../core/services/paiements-mobile-api.service';
import { AuthService } from '../../core/auth/auth.service';

const LABELS: Record<StatutCinetpay, { titre: string; icone: string; couleur: string }> = {
  success: { titre: 'Paiement confirmé !', icone: '✅', couleur: '#2e7d32' },
  pending: { titre: 'Paiement en attente de validation…', icone: '⏳', couleur: '#f57f17' },
  failed: { titre: 'Paiement refusé', icone: '❌', couleur: '#c62828' },
  cancelled: { titre: 'Paiement annulé', icone: '🚫', couleur: '#777' },
  expired: { titre: 'Transaction expirée', icone: '⌛', couleur: '#777' },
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
        <h1 [style.color]="couleur()">{{ titre() }}</h1>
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
          <button class="btn" (click)="reverifier()" [disabled]="verification()">
            {{ verification() ? 'Vérification…' : 'Rafraîchir le statut' }}
          </button>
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
        background: #fff;
        border-radius: 16px;
        padding: 2.5rem 2rem;
        text-align: center;
        border-top: 6px solid #ddd;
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
        color: #666;
        font-size: 0.9rem;
        margin-bottom: 1rem;
      }
      code {
        background: #f5f5f5;
        padding: 0.2rem 0.4rem;
        border-radius: 4px;
      }
      .hint {
        color: #555;
        line-height: 1.5;
        margin-bottom: 1.5rem;
      }
      .btn {
        display: inline-block;
        margin: 0.4rem;
        padding: 0.7rem 1.4rem;
        border-radius: 8px;
        border: 1px solid #ddd;
        background: #fff;
        cursor: pointer;
        text-decoration: none;
        color: #333;
        font-weight: 500;
        &.btn-primary {
          background: #1565c0;
          color: #fff;
          border-color: #1565c0;
        }
        &:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
      }
    `,
  ],
})
export class PaiementRetourComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(PaiementsMobileApiService);
  private auth = inject(AuthService);

  transactionId = signal<string>('');
  statut = signal<StatutCinetpay>('pending');
  verification = signal(false);

  titre = () => LABELS[this.statut()].titre;
  icone = () => LABELS[this.statut()].icone;
  couleur = () => LABELS[this.statut()].couleur;
  retourPaiementsLink = () => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? `/${slug}/logiciel/mes-paiements` : '/mes-paiements';
  };

  ngOnInit(): void {
    const tid = this.route.snapshot.queryParamMap.get('transaction_id') ?? '';
    this.transactionId.set(tid);
    if (tid) this.reverifier();
  }

  reverifier(): void {
    const tid = this.transactionId();
    if (!tid) return;
    this.verification.set(true);
    this.api.verifierRetour(tid).subscribe({
      next: (res) => {
        this.statut.set(res.statut);
        this.verification.set(false);
      },
      error: () => this.verification.set(false),
    });
  }
}
