import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  Drena,
  DrenaAvecIepps,
  Iepp,
  ReferentielTerritorialApiService,
} from '../../core/services/referentiel-territorial-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Gestion du référentiel territorial MENA → DRENA → IEPP.
 * Réservé au SUPER_ADMIN (concepteur).
 */
@Component({
  selector: 'app-referentiel-territorial',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './referentiel-territorial.component.html',
  styleUrls: ['./referentiel-territorial.component.scss'],
})
export class ReferentielTerritorialComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private api = inject(ReferentielTerritorialApiService);

  arborescence = signal<DrenaAvecIepps[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  /** DRENA dépliée dans l'accordéon. */
  drenaOuverte = signal<string | null>(null);

  // Formulaire nouvelle DRENA
  showDrenaForm = signal(false);
  drenaCode = signal('');
  drenaNom = signal('');
  drenaVille = signal('');
  drenaTerritoire = signal('');

  // Formulaire nouvel IEPP (rattaché à la DRENA ouverte)
  showIeppForm = signal<string | null>(null); // _id de la DRENA cible
  ieppCode = signal('');
  ieppNom = signal('');

  saving = signal(false);

  totalIepp = computed(() => this.arborescence().reduce((s, d) => s + d.iepps.length, 0));

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getArborescence()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (a) => this.arborescence.set(a),
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('referentielTerritorial.errChargement')),
      });
  }

  toggleDrena(id: string): void {
    this.drenaOuverte.set(this.drenaOuverte() === id ? null : id);
  }

  // ── DRENA ──────────────────────────────────────────────────────────────────
  creerDrena(): void {
    const code = this.drenaCode().trim();
    const nom = this.drenaNom().trim();
    if (!code || !nom) {
      this.error.set(this.ts.t('referentielTerritorial.errDrenaObligatoire'));
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api
      .createDrena({
        code,
        nom,
        villeSiege: this.drenaVille().trim() || null,
        territoireAdministratif: this.drenaTerritoire().trim() || null,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set(
            `${this.ts.t('referentielTerritorial.drenaCreee1')} « ${nom} » ${this.ts.t('referentielTerritorial.drenaCreee2')}`,
          );
          this.drenaCode.set('');
          this.drenaNom.set('');
          this.drenaVille.set('');
          this.drenaTerritoire.set('');
          this.showDrenaForm.set(false);
          this.charger();
        },
        error: (err) =>
          this.error.set(
            err?.error?.message ?? this.ts.t('referentielTerritorial.errCreationDrena'),
          ),
      });
  }

  supprimerDrena(d: Drena): void {
    if (!confirm(`${this.ts.t('referentielTerritorial.confirmSupprDrena')} « ${d.nom} » ?`)) return;
    this.api.deleteDrena(d._id).subscribe({
      next: () => {
        this.success.set(this.ts.t('referentielTerritorial.drenaSupprimee'));
        this.charger();
      },
      error: (err) =>
        this.error.set(err?.error?.message ?? this.ts.t('referentielTerritorial.errSuppression')),
    });
  }

  // ── IEPP ───────────────────────────────────────────────────────────────────
  ouvrirIeppForm(drenaId: string): void {
    this.showIeppForm.set(drenaId);
    this.ieppCode.set('');
    this.ieppNom.set('');
  }

  creerIepp(drenaId: string): void {
    const code = this.ieppCode().trim();
    const nom = this.ieppNom().trim();
    if (!code || !nom) {
      this.error.set(this.ts.t('referentielTerritorial.errIeppObligatoire'));
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.api
      .createIepp({ code, nom, drenaId })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set(`IEPP « ${nom} » ${this.ts.t('referentielTerritorial.ieppCree')}`);
          this.showIeppForm.set(null);
          this.charger();
        },
        error: (err) =>
          this.error.set(
            err?.error?.message ?? this.ts.t('referentielTerritorial.errCreationIepp'),
          ),
      });
  }

  supprimerIepp(i: Iepp): void {
    if (!confirm(`${this.ts.t('referentielTerritorial.confirmSupprIepp')} « ${i.nom} » ?`)) return;
    this.api.deleteIepp(i._id).subscribe({
      next: () => {
        this.success.set(this.ts.t('referentielTerritorial.ieppSupprime'));
        this.charger();
      },
      error: (err) =>
        this.error.set(err?.error?.message ?? this.ts.t('referentielTerritorial.errSuppression')),
    });
  }
}
