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
  QualiteDonnees,
} from '../../core/services/ews-api.service';
import { currentSchoolYear, schoolYearOptions } from '../../shared/utils/school-year';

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
  imports: [CommonModule, FormsModule],
  templateUrl: './ews.component.html',
  styleUrls: ['./ews.component.scss'],
})
export class EwsComponent implements OnInit {
  private api = inject(EwsApiService);

  anneeScol = signal(currentSchoolYear());
  readonly anneesDisponibles = schoolYearOptions().slice(0, 2);
  data = signal<EwsEcole | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  exporting = signal(false);

  /** Filtres d'affichage. */
  filtreRisque = signal<NiveauRisque | 'tous'>('tous');
  filtreCycle = signal<CycleEleve | 'tous'>('tous');
  filtreQualite = signal<QualiteDonnees | 'toutes'>('toutes');

  readonly cycleLabel: Record<string, string> = {
    maternelle: 'Préscolaire',
    primaire: 'Primaire',
    college: 'Collège',
    lycee: 'Lycée',
  };
  readonly risqueLabel: Record<NiveauRisque, string> = {
    indetermine: 'Données insuffisantes',
    eleve: 'Risque élevé',
    surveille: 'À surveiller',
    aucun: 'Aucun',
  };
  readonly qualiteLabel: Record<QualiteDonnees, string> = {
    complete: 'Données complètes',
    partielle: 'Données partielles',
    insuffisante: 'Données insuffisantes',
  };

  /** Cycles présents dans les données (pour le filtre). */
  cyclesDisponibles = computed<CycleEleve[]>(() =>
    (this.data()?.resume.parCycle ?? []).map((c) => c.cycle),
  );

  /** Élèves filtrés (le backend les renvoie déjà triés par score décroissant). */
  elevesFiltres = computed<EvaluationRisque[]>(() => {
    const eleves = this.data()?.eleves ?? [];
    const fr = this.filtreRisque();
    const fc = this.filtreCycle();
    const fq = this.filtreQualite();
    return eleves.filter(
      (e) =>
        (fr === 'tous' || e.niveauRisque === fr) &&
        (fc === 'tous' || e.cycle === fc) &&
        (fq === 'toutes' || e.qualiteDonnees === fq),
    );
  });

  /** Les tuiles suivent exactement les filtres actifs. */
  kpisFiltres = computed(() => {
    const eleves = this.elevesFiltres();
    const countRisk = (niveau: NiveauRisque) =>
      eleves.filter((e) => e.niveauRisque === niveau).length;
    return {
      eleve: countRisk('eleve'),
      surveille: countRisk('surveille'),
      aucun: countRisk('aucun'),
      indetermine: countRisk('indetermine'),
      evalues: eleves.filter((e) => e.niveauRisque !== 'indetermine').length,
      population: eleves.length,
    };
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
          this.error.set(err?.error?.message ?? "Impossible de charger l'alerte précoce.");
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
        error: () => this.error.set('Export DOB Connect impossible.'),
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
    return c ? (this.cycleLabel[c] ?? c) : '—';
  }

  /** Classe CSS du badge de risque. */
  risqueClasse(n: NiveauRisque): string {
    return `risk-${n}`;
  }

  qualiteClasse(q: QualiteDonnees): string {
    return `quality-${q}`;
  }
}
