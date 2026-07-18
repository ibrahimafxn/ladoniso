import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import {
  SchoolsApiService,
  SchoolProfile,
  TypeEtablissement,
} from '../../core/services/schools-api.service';
import {
  StatmenApiService,
  StatmenPreview,
  StatmenLigneLocal,
} from '../../core/services/statmen-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-pilotage',
  standalone: true,
  imports: [CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './pilotage.component.html',
  styleUrls: ['./pilotage.component.scss'],
})
export class PilotageComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private schoolsApi = inject(SchoolsApiService);
  private statmenApi = inject(StatmenApiService);
  private auth = inject(AuthService);

  readonly anneeScol = signal(currentSchoolYearForContext(this.auth.currentUser()));

  readonly school = signal<SchoolProfile | null>(null);
  readonly statmen = signal<StatmenPreview | null>(null);
  readonly loading = signal(false);
  readonly exporting = signal(false);
  readonly exportingSigeLocaux = signal(false);
  readonly error = signal<string | null>(null);
  readonly exportError = signal<string | null>(null);
  readonly exportSuccess = signal<string | null>(null);

  readonly scoreTone = computed(() => {
    const score = this.statmen()?.completionRate.score ?? 0;
    if (score >= 80) return 'good';
    if (score >= 50) return 'warn';
    return 'risk';
  });

  readonly effectifTotal = computed(() => this.statmen()?.effectifs.totalEleves ?? 0);
  readonly personnelTotal = computed(() => this.statmen()?.personnel.totalEnseignants ?? 0);
  readonly locauxTotal = computed(() => this.statmen()?.locaux.totalLocaux ?? 0);

  readonly degradedLocaux = computed(() =>
    (this.statmen()?.locaux.lignes ?? []).filter((local) => local.etat === 'degrade'),
  );

  ngOnInit(): void {
    this.loadConsole();
  }

  loadConsole(): void {
    this.loading.set(true);
    this.error.set(null);
    this.exportError.set(null);
    this.exportSuccess.set(null);

    let pending = 2;
    const done = () => {
      pending -= 1;
      if (pending === 0) this.loading.set(false);
    };

    this.schoolsApi.getMonEcole().subscribe({
      next: (school) => {
        this.school.set(school);
        done();
      },
      error: () => {
        this.error.set(this.ts.t('schoolDetail.errChargement'));
        done();
      },
    });

    this.statmenApi.preview(this.anneeScol()).subscribe({
      next: (preview) => {
        this.statmen.set(preview);
        done();
      },
      error: () => {
        this.error.set("Impossible de charger l'aperçu STATMEN.");
        done();
      },
    });
  }

  reloadWithCurrentYear(): void {
    this.anneeScol.set(currentSchoolYearForContext(this.auth.currentUser()));
    this.loadConsole();
  }

  previousSchoolYear(): void {
    const value = this.anneeScol();
    const [from, to] = value.split('-').map(Number);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    this.anneeScol.set(`${from - 1}-${to - 1}`);
    this.loadConsole();
  }

  nextSchoolYear(): void {
    const value = this.anneeScol();
    const [from, to] = value.split('-').map(Number);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return;
    this.anneeScol.set(`${from + 1}-${to + 1}`);
    this.loadConsole();
  }

  exportStatmen(): void {
    this.exporting.set(true);
    this.exportError.set(null);
    this.exportSuccess.set(null);

    this.statmenApi
      .export(this.anneeScol())
      .pipe(finalize(() => this.exporting.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `STATMEN_${this.anneeScol()}.xlsx`;
          a.click();
          URL.revokeObjectURL(url);
          this.exportSuccess.set(this.ts.t('pilotage.exportStatmenOk'));
        },
        error: () => this.exportError.set("Impossible d'exporter le fichier STATMEN."),
      });
  }

  exportSigeLocaux(): void {
    this.exportingSigeLocaux.set(true);
    this.exportError.set(null);
    this.exportSuccess.set(null);

    this.statmenApi
      .exportSigeLocaux(this.anneeScol())
      .pipe(finalize(() => this.exportingSigeLocaux.set(false)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `SIGE_Locaux_Infrastructures_${this.anneeScol()}.xlsx`;
          a.click();
          URL.revokeObjectURL(url);
          this.exportSuccess.set(this.ts.t('pilotage.exportSigeOk'));
        },
        error: () =>
          this.exportError.set("Impossible d'exporter le fichier SIGE Locaux & Infrastructures."),
      });
  }

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  schoolTypeLabel(type?: TypeEtablissement | string): string {
    return type ? this.tOr(`parametresEcole.types.${type}`, type) : this.ts.t('sante.nonRenseigne');
  }

  managementTypeLabel(type?: string | null): string {
    return type
      ? this.tOr(`parametresEcole.gestions.${type}`, type)
      : this.ts.t('sante.nonRenseigne');
  }

  schoolStatusLabel(status?: string): string {
    return status
      ? this.tOr(`parametresEcole.statuts.${status}`, status)
      : this.ts.t('sante.nonRenseigne');
  }

  schoolStatusClass(status?: string): string {
    const map: Record<string, string> = {
      trial: 'status-trial',
      active: 'status-active',
      suspended: 'status-suspended',
    };
    return status ? (map[status] ?? '') : '';
  }

  localTypeLabel(type: string): string {
    return this.tOr(`locaux.types.${type}`, type);
  }

  localStateLabel(state: string): string {
    return this.tOr(`locaux.etats.${state}`, state);
  }

  localStateClass(state: string): string {
    const map: Record<string, string> = {
      bon: 'state-good',
      acceptable: 'state-warn',
      degrade: 'state-risk',
    };
    return map[state] ?? '';
  }

  hasEquipment(local: StatmenLigneLocal): boolean {
    return local.equipements.length > 0;
  }
}
