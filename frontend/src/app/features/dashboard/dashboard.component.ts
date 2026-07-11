import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { DashboardApiService, VueEnsemble } from '../../core/services/dashboard-api.service';
import { InscriptionsApiService } from '../../core/services/inscriptions-api.service';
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
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { MeteoEcoleComponent } from '../meteo-ecole/meteo-ecole.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, DatePipe, MeteoEcoleComponent],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit {
  private dashboardApi = inject(DashboardApiService);
  private inscriptionsApi = inject(InscriptionsApiService);
  private presencesApi = inject(PresencesApiService);
  private elevesApi = inject(ElevesApiService);
  private schoolsApi = inject(SchoolsApiService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  periode = signal(currentSchoolYearForContext(this.auth.currentUser()));
  readonly anneesScolaires = signal<AnneeScolaireConfig[]>([]);
  readonly anneeScolaireActive = signal(this.periode());
  readonly schoolYearsLoading = signal(false);
  readonly schoolYearsSaving = signal(false);
  readonly schoolYearError = signal<string | null>(null);
  readonly canManageSchoolYear = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );
  readonly activeSchoolYearConfig = computed(
    () =>
      this.anneesScolaires().find((annee) => annee.code === this.anneeScolaireActive()) ?? null,
  );
  readonly nextSchoolYear = computed(() => this.shiftSchoolYear(this.anneeScolaireActive(), 1));
  readonly activeSchoolYearStatus = computed(() => {
    const statut = this.activeSchoolYearConfig()?.statut;
    if (statut === 'cloturee') return 'Clôturée';
    if (statut === 'archivee') return 'Archivée';
    if (statut === 'preparation') return 'En préparation';
    return 'Active';
  });
  readonly canCloseActiveSchoolYear = computed(
    () =>
      this.canManageSchoolYear() &&
      !this.schoolYearsSaving() &&
      !this.schoolYearsLoading() &&
      !!this.activeSchoolYearConfig() &&
      this.activeSchoolYearConfig()?.statut !== 'cloturee' &&
      this.activeSchoolYearConfig()?.statut !== 'archivee',
  );

  readonly today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  data = signal<VueEnsemble | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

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
    if (this.canManageSchoolYear()) {
      this.loadSchoolYears();
    } else {
      this.loadVueEnsemble();
    }
    this.loadAlertes();
  }

  loadSchoolYears(): void {
    if (!this.canManageSchoolYear()) return;
    this.schoolYearsLoading.set(true);
    this.schoolYearError.set(null);
    this.schoolsApi
      .getAnneesScolaires()
      .pipe(finalize(() => this.schoolYearsLoading.set(false)))
      .subscribe({
        next: (config) => {
          this.applySchoolYearsConfig(config);
          this.periode.set(config.anneeScolaireActive || this.periode());
          this.loadVueEnsemble();
        },
        error: () => {
          this.schoolYearError.set("Impossible de charger la configuration de l'année scolaire.");
          this.loadVueEnsemble();
        },
      });
  }

  /**
   * Clôture l'année scolaire courante via le protocole complet du backend :
   * archivage des classes, désaffectation des élèves puis bascule de la
   * configuration (statuts + année active suivante) — en une seule action
   * atomique côté serveur, au lieu d'un simple changement de statuts local.
   */
  async cloturerAnneeCourante(): Promise<void> {
    if (!this.canCloseActiveSchoolYear()) return;
    const current = this.anneeScolaireActive();
    const next = this.nextSchoolYear();
    const ok = await this.confirm.confirm({
      title: `Clôturer ${current}`,
      message:
        `Cette action archive les classes de ${current}, désaffecte les élèves ` +
        `(en attente de réinscription), verrouille l'année et active ${next}. ` +
        `Confirmer la clôture ?`,
      confirmLabel: 'Clôturer l’année',
      type: 'danger',
    });
    if (!ok) return;

    this.schoolYearsSaving.set(true);
    this.schoolYearError.set(null);
    this.inscriptionsApi
      .cloturerAnnee(current)
      .pipe(finalize(() => this.schoolYearsSaving.set(false)))
      .subscribe({
        next: (rapport) => {
          this.applySchoolYearsConfig(rapport);
          this.periode.set(rapport.anneeScolaireActive);
          this.toast.success(
            `Année ${rapport.anneeCloturee} clôturée : ${rapport.sectionsArchivees} classe(s) archivée(s), ` +
              `${rapport.elevesDesaffectes} élève(s) désaffecté(s). ${rapport.anneeActivee} est active.`,
          );
          this.loadVueEnsemble();
        },
        error: (err) => {
          const msg = err?.error?.message ?? "Impossible de clôturer l'année scolaire.";
          const message = Array.isArray(msg) ? msg.join(' • ') : msg;
          this.schoolYearError.set(message);
          this.toast.error(message);
        },
      });
  }

  loadAlertes(): void {
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (eleves) => {
        this.elevesMap = new Map(eleves.map((e) => [e._id, e]));
        this.presencesApi.getAlertes(this.ecoleId, 3, 14).subscribe({
          next: (list) => {
            this.alertes.set(
              list.map((a) => {
                const e = this.elevesMap.get(a.eleveId);
                return { ...a, nom: e ? `${e.prenom} ${e.nom}` : a.eleveId };
              }),
            );
          },
        });
      },
    });
  }

  loadVueEnsemble(): void {
    this.loading.set(true);
    this.error.set(null);
    this.dashboardApi
      .getVueEnsemble(this.ecoleId, this.periode())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (d) => this.data.set(d),
        error: () => this.error.set(this.ts.t('dashboard.errChargement')),
      });
  }

  private applySchoolYearsConfig(config: AnneesScolairesResponse): void {
    this.anneeScolaireActive.set(config.anneeScolaireActive || this.periode());
    this.anneesScolaires.set(config.anneesScolaires ?? []);
  }

  private shiftSchoolYear(code: string, delta: number): string {
    const [start, end] = code.split('-').map(Number);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return code;
    return `${start + delta}-${end + delta}`;
  }
}
