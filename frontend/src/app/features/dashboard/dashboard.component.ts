import { SchoolModulesService } from '../../core/services/school-modules.service';
import { Component, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DashboardApiService, VueEnsemble } from '../../core/services/dashboard-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import {
  AnneeScolaireConfig,
  AnneesScolairesResponse,
  SchoolsApiService,
} from '../../core/services/schools-api.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { MeteoEcoleComponent } from '../meteo-ecole/meteo-ecole.component';
import { SectionsApiService, type Section } from '../../core/services/sections-api.service';
import {
  estNiveauMali,
  filtrerSectionsNiveauxProposes,
  filtrerSectionsVisibles,
} from '../../shared/utils/sections-visibles';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, MeteoEcoleComponent],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit {
  readonly schoolModules = inject(SchoolModulesService);
  private dashboardApi = inject(DashboardApiService);
  private destroyRef = inject(DestroyRef);
  private overviewRequest: Subscription | null = null;
  private presencesApi = inject(PresencesApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private schoolsApi = inject(SchoolsApiService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  periode = signal(currentSchoolYearForContext(this.auth.currentUser()));
  readonly anneesScolaires = signal<AnneeScolaireConfig[]>([]);
  readonly anneeScolaireActive = signal(this.periode());
  readonly schoolYearsLoading = signal(false);
  readonly schoolYearError = signal<string | null>(null);
  readonly canManageSchoolYear = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );
  readonly activeSchoolYearConfig = computed(
    () => this.anneesScolaires().find((annee) => annee.code === this.anneeScolaireActive()) ?? null,
  );
  readonly activeSchoolYearStatus = computed(() => {
    const statut = this.activeSchoolYearConfig()?.statut;
    if (statut === 'cloturee') return 'Clôturée';
    if (statut === 'archivee') return 'Archivée';
    if (statut === 'preparation') return 'En préparation';
    return 'Active';
  });

  data = signal<VueEnsemble | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  readonly sectionsPage = signal<Section[]>([]);
  readonly sectionsPageLoading = signal(false);
  readonly sectionsPageError = signal<string | null>(null);
  readonly nombreClassesSections = computed(() =>
    this.sectionsPageError() ? null : this.sectionsPage().length,
  );
  readonly sectionsDashboard = computed(() => {
    const idsVisibles = new Set(this.sectionsPage().map((section) => section._id));
    return (this.data()?.elevesParSection ?? []).filter((section) =>
      idsVisibles.has(section.sectionId),
    );
  });

  // Graphique barres présences 7 jours — les samedis et dimanches (pas
  // d'école) ne sont pas pris en compte dans la tendance.
  private static isWeekend(dateStr: string): boolean {
    const jour = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    return jour === 0 || jour === 6;
  }

  presences7joursOuvres = computed(() =>
    (this.data()?.presences7jours ?? []).filter((d) => !DashboardComponent.isWeekend(d.date)),
  );

  /**
   * Hauteur de barre = taux de présence du jour (déjà normalisé 0-100 par le
   * backend). Bug corrigé : la hauteur était auparavant calculée comme
   * `present / total` où `total` compte TOUS les statuts (présent + absent +
   * justifié + cantine, ≈ effectif total, quasi constant d'un jour à
   * l'autre) — les barres restaient donc toutes autour de 20-25%, écrasant
   * la vraie variation du taux de présence (ex. 88 % → 98 %) et rendant la
   * tendance illisible.
   */
  barHeight(jour: { tauxPresence: number }): number {
    return Math.max(0, Math.min(100, jour.tauxPresence));
  }

  // Donut SVG acquis
  donutSegments = computed(() => {
    const p = this.data()?.acquis.parNiveau ?? {};
    const total = Object.values(p).reduce((s, v) => s + v, 0);
    if (total === 0) return [];
    const colors: Record<string, string> = {
      acquis: '#10b981',
      en_cours: '#f59e0b',
      non_evalue: '#94a3b8',
    };
    const labels: Record<string, string> = {
      acquis: this.ts.t('dashboard.niveauAcquis'),
      en_cours: this.ts.t('dashboard.niveauEnCours'),
      non_evalue: this.ts.t('dashboard.niveauNonEvalue'),
    };
    let offset = 0;
    return Object.entries(p).map(([key, count]) => {
      const pct = (count / total) * 100;
      const seg = {
        key,
        label: labels[key] ?? key,
        count,
        pct: Math.round(pct),
        color: colors[key] ?? '#bbb',
        offset,
      };
      offset += pct;
      return seg;
    });
  });

  typeLabel(type: string): string {
    const known = [
      'ACTIVITE',
      'SORTIE',
      'REUNION',
      'RAPPEL',
      'CONGE',
      'INTERVENANT',
      'RYTHME',
      'AUTRE',
    ];
    return known.includes(type) ? this.ts.t(`eventTypes.${type}`) : type;
  }

  typeColor(type: string): string {
    const map: Record<string, string> = {
      SORTIE: '#1565c0',
      REUNION: '#6a1b9a',
      CONGE: '#e53935',
      ACTIVITE: '#2e7d32',
      RAPPEL: '#fb8c00',
      INTERVENANT: '#00838f',
      RYTHME: '#546e7a',
      AUTRE: '#757575',
    };
    return map[type] ?? '#757575';
  }

  niveauColor(niveau: string): string {
    const map: Record<string, string> = {
      TPS: '#7b1fa2',
      PS: '#1565c0',
      MS: '#2e7d32',
      GS: '#e65100',
    };
    return map[niveau] ?? '#546e7a';
  }

  dayLabel(dateStr: string): string {
    const d = new Date(dateStr);
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
  }

  // Alertes absences
  alertes = signal<{ eleveId: string; absences: number; nom: string }[]>([]);
  elevesMap = new Map<string, Eleve>();

  ngOnInit(): void {
    // Le serveur connaît l'année active : inutile de retarder les compteurs derrière sa configuration.
    this.loadVueEnsemble(true);
    this.loadSectionsPage();
    if (this.canManageSchoolYear()) {
      this.loadSchoolYears(false);
    } else {
      this.anneeActive
        .resolve()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((code) => {
          this.periode.set(code);
        });
    }
    this.loadAlertes();
  }

  private loadSectionsPage(): void {
    this.sectionsPageLoading.set(true);
    this.sectionsPageError.set(null);
    forkJoin({
      sections: this.sectionsApi.getByEcole(this.ecoleId),
      contexte: this.sectionsApi.preparation(),
      ecole: this.schoolsApi.getMonEcole(),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.sectionsPageLoading.set(false)),
      )
      .subscribe({
        next: ({ sections, contexte, ecole }) => {
          const cursusMalien =
            ecole.pays.trim().toUpperCase() === 'ML' ||
            sections.some((section) => estNiveauMali(section.niveau));
          const sectionsVisibles = filtrerSectionsVisibles(
            sections,
            contexte.cycles,
            cursusMalien,
          );
          this.sectionsPage.set(
            filtrerSectionsNiveauxProposes(
              sectionsVisibles,
              contexte.niveauxProposes,
            ),
          );
        },
        error: () => {
          this.sectionsPageError.set('Impossible de charger les classes de la page Sections.');
        },
      });
  }

  loadSchoolYears(reloadOverview = true): void {
    if (!this.canManageSchoolYear()) return;
    this.schoolYearsLoading.set(true);
    this.schoolYearError.set(null);
    this.schoolsApi
      .getAnneesScolaires()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.schoolYearsLoading.set(false)),
      )
      .subscribe({
        next: (config) => {
          this.applySchoolYearsConfig(config);
          this.periode.set(config.anneeScolaireActive || this.periode());
          if (reloadOverview) this.loadVueEnsemble();
        },
        error: () => {
          this.schoolYearError.set("Impossible de charger la configuration de l'année scolaire.");
          if (reloadOverview) this.loadVueEnsemble();
        },
      });
  }

  loadAlertes(): void {
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      alertes: this.presencesApi.getAlertes(this.ecoleId, 3, 14),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ eleves, alertes }) => {
          this.elevesMap = new Map(eleves.map((e) => [e._id, e]));
          this.alertes.set(
            alertes.map((alerte) => {
              const eleve = this.elevesMap.get(alerte.eleveId);
              return { ...alerte, nom: eleve ? `${eleve.prenom} ${eleve.nom}` : alerte.eleveId };
            }),
          );
        },
        error: () => {
          /* Les alertes secondaires ne bloquent pas le tableau de bord. */
        },
      });
  }

  loadVueEnsemble(useActiveSchoolYear = false): void {
    this.overviewRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.overviewRequest = this.dashboardApi
      .getVueEnsemble(this.ecoleId, useActiveSchoolYear ? undefined : this.periode())
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (d) => this.data.set(d),
        error: () => this.error.set(this.ts.t('dashboard.errChargement')),
      });
  }

  private applySchoolYearsConfig(config: AnneesScolairesResponse): void {
    this.anneeScolaireActive.set(config.anneeScolaireActive || this.periode());
    this.anneesScolaires.set(config.anneesScolaires ?? []);
  }
}
