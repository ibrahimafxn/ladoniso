import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { estEcoleIvoirienne } from '../../shared/utils/entete-officielle';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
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
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

@Component({
  selector: 'app-pilotage',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, ModuleBannerComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './pilotage.component.html',
  styleUrls: ['./pilotage.component.scss'],
})
export class PilotageComponent implements OnInit {
  readonly ts = inject(TranslationService);

  private schoolsApi = inject(SchoolsApiService);
  private statmenApi = inject(StatmenApiService);
  private auth = inject(AuthService);
  readonly profilCI = () => estEcoleIvoirienne(this.auth.currentUser());
  private anneeActive = inject(AnneeScolaireActiveService);

  // Repli le temps de résoudre l'année active réelle de l'école (voir ngOnInit).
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

    // `anneeScol` démarre sur le repli (voir déclaration) : on lance l'aperçu
    // STATMEN tout de suite avec cette valeur, en parallèle de `getMonEcole`
    // plutôt que d'attendre sa résolution — et on corrige/recharge en
    // arrière-plan si l'année réellement active diverge du repli.
    const anneeUtilisee = this.anneeScol();

    let pending = 2;
    const done = () => {
      pending -= 1;
      if (pending === 0) this.loading.set(false);
    };

    this.schoolsApi.getMonEcole().subscribe({
      next: (school) => {
        this.school.set(school);
        const anneeReelle = this.anneeActive.resolveFromProfil(school);
        if (anneeReelle !== anneeUtilisee) {
          this.anneeScol.set(anneeReelle);
          this.chargerStatmen(anneeReelle);
        }
        done();
      },
      error: () => {
        this.error.set(this.ts.t('schoolDetail.errChargement'));
        done();
      },
    });

    this.chargerStatmen(anneeUtilisee, done);
  }

  private chargerStatmen(annee: string, onDone?: () => void): void {
    this.statmenApi.preview(annee).subscribe({
      next: (preview) => {
        // Deux requêtes peuvent être en vol en parallèle (repli, puis
        // correction dès que l'année réelle est connue) : si la réponse au
        // repli arrive APRÈS celle de la correction, elle ne doit pas
        // écraser un état déjà à jour pour une autre année.
        if (this.anneeScol() === annee) this.statmen.set(preview);
        onDone?.();
      },
      error: () => {
        this.error.set("Impossible de charger l'aperçu STATMEN.");
        onDone?.();
      },
    });
  }

  reloadWithCurrentYear(): void {
    this.anneeActive.resolve().subscribe((code) => {
      this.anneeScol.set(code);
      this.loadConsole();
    });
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
