import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  EwsApiService,
  EwsEcole,
  EvaluationRisque,
  NiveauRisque,
  CycleEleve,
} from '../../core/services/ews-api.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Système d'alerte précoce du décrochage (EWS — US-IA-11).
 * Vue direction : repérage des élèves à risque (tous cycles), facteurs
 * contributifs explicables, et export du signalement DOB Connect (secondaire).
 *
 * L'EWS est une AIDE À LA DÉCISION : aucune décision automatisée n'est prise
 * sur un élève — la direction valide et déclenche l'accompagnement.
 */
@Component({
  selector: 'app-ews',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './ews.component.html',
  styleUrls: ['./ews.component.scss'],
})
export class EwsComponent implements OnInit {
  readonly ts = inject(TranslationService);

  private api = inject(EwsApiService);

  anneeScol = signal(currentSchoolYear());
  data = signal<EwsEcole | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  exporting = signal(false);

  /** Filtres d'affichage. */
  filtreRisque = signal<NiveauRisque | 'tous'>('tous');
  filtreCycle = signal<CycleEleve | 'tous'>('tous');

  cycleLabel(c: string): string {
    return this.ts.t(`parametresEcole.types.${c === 'maternelle' ? 'prescolaire' : c}`);
  }

  risqueLabel(r: NiveauRisque): string {
    return this.ts.t(`ews.risques.${r}`);
  }

  /** Cycles présents dans les données (pour le filtre). */
  cyclesDisponibles = computed<CycleEleve[]>(() =>
    (this.data()?.resume.parCycle ?? []).map((c) => c.cycle),
  );

  /** Élèves filtrés (le backend les renvoie déjà triés par score décroissant). */
  elevesFiltres = computed<EvaluationRisque[]>(() => {
    const eleves = this.data()?.eleves ?? [];
    const fr = this.filtreRisque();
    const fc = this.filtreCycle();
    return eleves.filter(
      (e) => (fr === 'tous' || e.niveauRisque === fr) && (fc === 'tous' || e.cycle === fc),
    );
  });

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .evaluerEcole(this.anneeScol())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.data.set(d),
        error: (err: { error?: { message?: string } }) => {
          this.data.set(null);
          this.error.set(err?.error?.message ?? this.ts.t('ews.erreur'));
        },
      });
  }

  exporterDobConnect(): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.api
      .dobConnect(this.anneeScol())
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (payload) => this.telecharger(payload),
        error: () => this.error.set(this.ts.t('ews.erreurExport')),
      });
  }

  private telecharger(payload: unknown): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dob-connect-${this.anneeScol()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  cycleNom(c: CycleEleve): string {
    return c ? this.cycleLabel(c) : '—';
  }

  /** Classe CSS du badge de risque. */
  risqueClasse(n: NiveauRisque): string {
    return `risk-${n}`;
  }
}
