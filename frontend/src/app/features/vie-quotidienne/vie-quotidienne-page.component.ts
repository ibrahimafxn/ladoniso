import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { VieQuotidienneComponent } from './vie-quotidienne.component';

@Component({
  selector: 'app-vie-quotidienne-page',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, VieQuotidienneComponent],
  template: `
    <div class="page-container np-page vqp-page">
      <header dnModuleBar caption="Vie quotidienne" (back)="goBack()"></header>

      <div class="np-large-title">
        <h1 data-banner-title>Le point sur la journée</h1>
        <p>Renseignez repas, sieste et humeur pour chaque élève</p>
      </div>

      <div class="vqp-body">
        @if (loading()) {
          <p class="np-loading">Chargement…</p>
        } @else if (eleves().length === 0) {
          <div class="np-empty">
            <div class="np-empty__icon">📭</div>
            <p><strong>Aucun élève dans votre classe.</strong></p>
            <p>Les élèves apparaissent une fois assignés à votre section.</p>
          </div>
        } @else {
          <div class="vqp-grid">
            @for (eleve of eleves(); track eleve._id) {
              <section class="np-section">
                <div class="np-section__header vqp-eleve-header">
                  <span
                    class="vqp-eleve-avatar"
                    [class.vqp-eleve-avatar--fille]="eleve.genre === 'Fille'"
                  >
                    {{ initiales(eleve) }}
                  </span>
                  <span class="vqp-eleve-name">{{ eleve.prenom }} {{ eleve.nom }}</span>
                </div>
                <app-vie-quotidienne [eleveId]="eleve._id" [elevePrenom]="eleve.prenom" />
              </section>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .vqp-page {
        background: var(--color-surface);
      }

      .vqp-body {
        padding: 0.25rem 0 2rem;
      }

      .vqp-grid {
        display: grid;
        gap: 1rem;
      }

      .vqp-eleve-header {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        text-transform: none !important;
        letter-spacing: 0;
        padding-left: 1rem;
        padding-right: 1rem;
      }

      .vqp-eleve-avatar {
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: linear-gradient(135deg, var(--ios-blue), var(--ios-indigo));
        color: #fff;
        font-weight: 800;
        font-size: 0.82rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .vqp-eleve-avatar--fille {
        background: linear-gradient(135deg, var(--ios-pink), var(--ios-purple));
      }

      .vqp-eleve-name {
        font-size: 0.95rem;
        font-weight: 700;
        color: var(--ios-label);
        text-transform: none;
      }

      @media (min-width: 720px) {
        .vqp-grid {
          grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
        }
      }
    `,
  ],
})
export class VieQuotidiennePageComponent implements OnInit {
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  eleves = signal<Eleve[]>([]);
  loading = signal(true);

  ngOnInit(): void {
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (list) => {
        this.eleves.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }
}
