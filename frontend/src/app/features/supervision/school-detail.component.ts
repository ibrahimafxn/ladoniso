import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { schoolLogoFallback } from '../../shared/utils/school-logo-fallback';
import { SchoolBrandingComponent } from '../../shared/school-branding/school-branding.component';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ReferentielTerritorialApiService,
  DrenaAvecIepps,
} from '../../core/services/referentiel-territorial-api.service';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, of, finalize, forkJoin } from 'rxjs';
import { AdminApiService, SchoolKpis } from '../../core/services/admin-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { LogsApiService, JournalPage } from '../../core/services/logs-api.service';
import {
  SchoolsApiService,
  SchoolProfile,
  StatutGeolocalisation,
  TypeEtablissement,
  UpdateMonEcoleDto,
} from '../../core/services/schools-api.service';
import { ToastService } from '../../core/services/toast.service';
import { getBrowserCoordinates } from '../../shared/utils/browser-geolocation';
import { currentSchoolYear, schoolYearOptions } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type LogAction = string;

interface SchoolDraft extends UpdateMonEcoleDto {
  nom: string;
  ville: string;
  telephone: string;
  adresse: string;
  typeEtablissement: TypeEtablissement;
  typeGestion: string;
  numeroAgrement: string;
  codeIepp: string;
  regionDrena: string;
  latitude?: number;
  longitude?: number;
  statutGeolocalisation: StatutGeolocalisation;
  sourceGeolocalisation: string;
}

@Component({
  selector: 'app-school-detail',
  standalone: true,
  imports: [ListSort, SortHeader,
    ModuleBarComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    ActionButtonDirective,
    SchoolBrandingComponent,
  ],
  templateUrl: './school-detail.component.html',
  styleUrls: ['./school-detail.component.scss'],
})
export class SchoolDetailComponent implements OnInit {
  readonly brandingPending = signal(false);
  readonly ts = inject(TranslationService);
  readonly schoolLogoFallback = schoolLogoFallback;
  private territoriesApi = inject(ReferentielTerritorialApiService);
  readonly territories = signal<DrenaAvecIepps[]>([]);
  readonly selectedDrena = signal('');
  readonly selectedIepp = signal('');
  readonly iepps = computed(
    () => this.territories().find((t) => t._id === this.selectedDrena())?.iepps ?? [],
  );
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private adminApi = inject(AdminApiService);
  private schoolsApi = inject(SchoolsApiService);
  private logsApi = inject(LogsApiService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private auth = inject(AuthService);

  readonly schoolYears = schoolYearOptions();
  readonly school = signal<SchoolProfile | null>(null);
  readonly kpis = signal<SchoolKpis | null>(null);
  readonly logs = signal<JournalPage | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly actionLoading = signal(false);
  readonly showDeleteConfirmation = signal(false);
  readonly deleteConfirmationName = signal('');
  readonly impersonating = signal(false);
  readonly supportReadOnly = signal(true);
  readonly logLoading = signal(false);
  readonly geoLocating = signal(false);
  readonly geoMessage = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly logPage = signal(1);
  readonly anneeScol = signal(currentSchoolYear());
  readonly draft = signal<SchoolDraft>({
    nom: '',
    ville: '',
    telephone: '',
    adresse: '',
    typeEtablissement: 'prescolaire',
    typeGestion: 'prive_laic',
    numeroAgrement: '',
    codeIepp: '',
    regionDrena: '',
    statutGeolocalisation: 'non_renseignee',
    sourceGeolocalisation: '',
  });

  readonly schoolId = computed(() => this.route.snapshot.paramMap.get('id') ?? '');
  readonly logRows = computed(() => this.logs()?.items ?? []);
  readonly logPages = computed(() => this.logs()?.pages ?? 0);

  onBrandingUpdated(school: SchoolProfile): void {
    this.school.set(school);
  }

  ngOnInit(): void {
    this.territoriesApi.getArborescence().subscribe({
      next: (data) => this.territories.set(data),
      error: () => this.toast.error('Référentiel territorial indisponible.'),
    });
    this.loadAll();
  }

  loadAll(): void {
    const id = this.schoolId();
    if (!id) {
      this.error.set(this.ts.t('schoolDetail.introuvable'));
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    forkJoin({
      school: this.schoolsApi.getSchool(id),
      kpis: this.adminApi.getSchoolKpis(id).pipe(catchError(() => of(null))),
      logs: this.logsApi
        .getSchoolLogs(id, { page: this.logPage(), limit: 25 })
        .pipe(catchError(() => of(null))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ school, kpis, logs }) => {
          this.school.set(school);
          this.anneeScol.set(kpis?.anneeScol ?? school.anneeScolaireActive ?? currentSchoolYear());
          if (!kpis || !logs)
            this.error.set(
              'Certains KPI ou journaux sont indisponibles. La fiche école reste accessible.',
            );
          this.kpis.set(kpis);
          this.logs.set(logs);
          this.syncDraft(school);
        },
        error: () => {
          this.error.set(this.ts.t('schoolDetail.errChargement'));
          this.school.set(null);
          this.kpis.set(null);
          this.logs.set(null);
        },
      });
  }

  onSchoolYearChange(value: string): void {
    this.anneeScol.set(value);
    this.loadKpis();
  }

  previousLogPage(): void {
    if (this.logPage() <= 1) return;
    this.logPage.update((page) => page - 1);
    this.loadLogs();
  }

  nextLogPage(): void {
    if (this.logPage() >= this.logPages()) return;
    this.logPage.update((page) => page + 1);
    this.loadLogs();
  }

  private loadKpis(): void {
    const id = this.schoolId();
    if (!id) return;
    const year = this.anneeScol();
    this.adminApi.getSchoolKpis(id, year).subscribe({
      next: (kpis) => {
        if (this.anneeScol() === year) this.kpis.set(kpis);
      },
      error: () => this.toast.error('Impossible de charger les KPI.'),
    });
  }

  private loadLogs(): void {
    const id = this.schoolId();
    if (!id) return;
    this.logLoading.set(true);
    this.logsApi
      .getSchoolLogs(id, { page: this.logPage(), limit: 25 })
      .pipe(finalize(() => this.logLoading.set(false)))
      .subscribe({
        next: (logs) => this.logs.set(logs),
        error: () => this.toast.error('Impossible de charger les journaux.'),
      });
  }

  private syncDraft(school: SchoolProfile): void {
    this.selectedDrena.set(school.drenaId ?? '');
    this.selectedIepp.set(school.ieppId ?? '');
    this.draft.set({
      nom: school.nom ?? '',
      ville: school.ville ?? '',
      telephone: school.telephone ?? '',
      adresse: school.adresse ?? '',
      typeEtablissement: school.typeEtablissement,
      typeGestion: school.typeGestion ?? 'prive_laic',
      numeroAgrement: school.numeroAgrement ?? '',
      codeIepp: school.codeIepp ?? '',
      regionDrena: school.regionDrena ?? '',
      latitude: school.latitude ?? undefined,
      longitude: school.longitude ?? undefined,
      statutGeolocalisation: school.statutGeolocalisation ?? 'non_renseignee',
      sourceGeolocalisation: school.sourceGeolocalisation ?? '',
    });
  }

  updateDraft<K extends keyof SchoolDraft>(key: K, value: SchoolDraft[K]): void {
    this.draft.update((draft) => ({ ...draft, [key]: value }));
  }

  coordinateValue(value: string | number | null | undefined): number | undefined {
    if (value === null || value === undefined || value === '') return undefined;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }

  async utiliserPositionActuelle(): Promise<void> {
    this.geoLocating.set(true);
    this.geoMessage.set(null);
    this.error.set(null);
    try {
      const position = await getBrowserCoordinates();
      this.draft.update((draft) => ({
        ...draft,
        latitude: position.latitude,
        longitude: position.longitude,
        statutGeolocalisation: 'a_valider',
        sourceGeolocalisation: 'gps_navigateur_supervision',
      }));
      this.geoMessage.set(
        `Position détectée à ${position.accuracy} m près. Vérifiez puis enregistrez.`,
      );
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : this.ts.t('nouvelleEcole.erreurGps'));
    } finally {
      this.geoLocating.set(false);
    }
  }

  async saveSchool(): Promise<void> {
    if (this.brandingPending()) {
      this.error.set('Enregistrez ou annulez l’image sélectionnée avant d’enregistrer la fiche.');
      return;
    }
    const id = this.schoolId();
    const school = this.school();
    if (!id || !school) return;
    if ((this.draft().latitude === undefined) !== (this.draft().longitude === undefined)) {
      this.error.set('Renseignez la latitude et la longitude ensemble.');
      return;
    }

    const ok = await this.confirm.confirm({
      title: 'Enregistrer les modifications',
      message: `Mettre à jour la fiche de ${school.nom} ?`,
      confirmLabel: 'Enregistrer',
    });
    if (!ok) return;

    this.saving.set(true);
    this.success.set(null);
    this.error.set(null);

    const dto: UpdateMonEcoleDto = {
      drenaId: this.selectedDrena() || undefined,
      ieppId: this.selectedIepp() || undefined,
      nom: this.draft().nom.trim(),
      ville: this.draft().ville.trim(),
      telephone: this.draft().telephone.trim(),
      adresse: this.draft().adresse.trim(),
      typeEtablissement: this.draft().typeEtablissement,
      typeGestion: this.draft().typeGestion,
      numeroAgrement: this.draft().numeroAgrement.trim(),
      codeIepp: this.draft().codeIepp.trim(),
      regionDrena: this.draft().regionDrena.trim(),
      latitude: this.draft().latitude,
      longitude: this.draft().longitude,
      statutGeolocalisation: this.draft().statutGeolocalisation,
      sourceGeolocalisation: this.draft().sourceGeolocalisation.trim(),
    };

    this.schoolsApi
      .updateSchool(id, dto)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (updated) => {
          this.school.set(updated);
          this.syncDraft(updated);
          this.success.set(this.ts.t('schoolDetail.misAJour'));
          this.toast.success(this.ts.t('schoolDetail.misAJour'));
        },
        error: () => {
          this.error.set("Impossible d'enregistrer les modifications.");
          this.toast.error("Impossible d'enregistrer les modifications.");
        },
      });
  }

  /**
   * Incarne l'administrateur réel de l'établissement — aucune ressaisie de
   * mot de passe. Bascule la session courante puis redirige vers le
   * tableau de bord de l'école.
   */
  impersonateAsAdmin(): void {
    const school = this.school();
    if (!school) return;

    const motif = window
      .prompt(
        `Motif de l'accès à « ${school.nom} » (min. 10 caractères) :\n` +
          'Ex. « Ticket #42 — assistance saisie présences »',
      )
      ?.trim();
    if (!motif) return;
    if (motif.length < 10) {
      this.toast.error('Motif trop court : 10 caractères minimum.');
      return;
    }

    this.impersonating.set(true);
    this.error.set(null);

    this.adminApi
      .impersonateSchool(school._id, motif, this.supportReadOnly())
      .pipe(finalize(() => this.impersonating.set(false)))
      .subscribe({
        next: (res) => {
          this.auth.enterImpersonation(
            {
              access_token: res.access_token,
              refresh_token: res.refresh_token,
              expires_in: res.expires_in,
            },
            { schoolId: res.ecole.id, schoolName: res.ecole.nom },
          );
        },
        error: () => {
          this.toast.error(
            "Impossible d'accéder à cet établissement — aucun compte administrateur actif ?",
          );
        },
      });
  }

  async archiveSchool(): Promise<void> {
    const school = this.school();
    if (!school || this.actionLoading()) return;
    if (
      !(await this.confirm.confirm({
        title: school.archivedAt ? 'Restaurer l’école' : 'Archiver l’école',
        message: school.archivedAt
          ? 'Restaurer la fiche ? L’accès restera suspendu jusqu’à une réactivation explicite.'
          : `Archiver ${school.nom} ? Les accès seront coupés et les données conservées.`,
        confirmLabel: school.archivedAt ? 'Restaurer' : 'Archiver',
      }))
    )
      return;
    this.actionLoading.set(true);
    this.adminApi
      .archiveSchool(school._id, !!school.archivedAt)
      .pipe(finalize(() => this.actionLoading.set(false)))
      .subscribe({
        next: () => this.loadAll(),
        error: () =>
          this.toast.error('Opération refusée : vérifiez votre authentification récente.'),
      });
  }

  async deleteSchoolPermanently(): Promise<void> {
    const school = this.school();
    if (!school?.archivedAt || this.actionLoading() || this.deleteConfirmationName() !== school.nom)
      return;
    if (
      !(await this.confirm.confirm({
        title: 'Supprimer définitivement cette école',
        message: `Supprimer « ${school.nom} » et toutes ses données ?`,
        details: [
          'Cette action est irréversible.',
          'Les comptes, dossiers, données pédagogiques et fichiers associés seront supprimés.',
          'Les journaux globaux de supervision seront conservés.',
        ],
        confirmLabel: 'Supprimer définitivement',
        type: 'danger',
      }))
    )
      return;

    this.actionLoading.set(true);
    this.adminApi
      .deleteSchoolPermanently(school._id, this.deleteConfirmationName())
      .pipe(finalize(() => this.actionLoading.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl('/supervision'),
        error: (error: unknown) => {
          const message =
            error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
              ? error.error.message
              : 'Suppression incomplète. Relancez-la depuis cette fiche ; les éléments déjà supprimés ne seront pas recréés.';
          this.toast.error(message);
        },
      });
  }

  async resumePreparation(): Promise<void> {
    const id = this.schoolId();
    if (this.actionLoading()) return;
    this.actionLoading.set(true);
    this.adminApi
      .resumeProvisioning(id)
      .pipe(finalize(() => this.actionLoading.set(false)))
      .subscribe({
        next: () => this.loadAll(),
        error: () =>
          this.toast.error('Préparation indisponible : réessayez dans quelques instants.'),
      });
  }
  async sendInvitation(): Promise<void> {
    const school = this.school();
    if (!school || school.adminCompteActif || this.actionLoading()) return;
    if (
      !(await this.confirm.confirm({
        title: 'Inviter la direction',
        message: `Envoyer un nouveau lien d’activation à ${school.adminEmail} ?`,
        confirmLabel: 'Envoyer',
      }))
    )
      return;
    this.actionLoading.set(true);
    this.adminApi
      .inviteSchool(school._id)
      .pipe(finalize(() => this.actionLoading.set(false)))
      .subscribe({
        next: () => this.loadAll(),
        error: () => this.toast.error('Invitation non envoyée. Vérifiez le suivi sur cette fiche.'),
      });
  }

  async activateSchool(): Promise<void> {
    const school = this.school();
    if (!school) return;
    const ok = await this.confirm.confirm({
      title: this.ts.t('schoolDetail.confirmActiverTitre'),
      message: `${this.ts.t('supervision.activer')} ${school.nom} ?`,
      confirmLabel: this.ts.t('supervision.activer'),
    });
    if (!ok) return;
    this.toggleSchoolStatus('activate');
  }

  async suspendSchool(): Promise<void> {
    const school = this.school();
    if (!school) return;
    const ok = await this.confirm.confirm({
      title: this.ts.t('schoolDetail.confirmSuspendreTitre'),
      message: `${this.ts.t('supervision.suspendre')} ${school.nom} ?`,
      confirmLabel: this.ts.t('supervision.suspendre'),
      type: 'danger',
    });
    if (!ok) return;
    this.toggleSchoolStatus('suspend');
  }

  private toggleSchoolStatus(action: 'activate' | 'suspend'): void {
    const school = this.school();
    if (!school) return;

    this.actionLoading.set(true);
    const request =
      action === 'activate'
        ? this.adminApi.activateSchool(school._id)
        : this.adminApi.suspendSchool(school._id);

    request.pipe(finalize(() => this.actionLoading.set(false))).subscribe({
      next: (updated) => {
        this.school.set({ ...school, ...updated });
        this.syncDraft({ ...school, ...updated });
        this.success.set(
          action === 'activate'
            ? this.ts.t('schoolDetail.active')
            : this.ts.t('schoolDetail.suspendu'),
        );
      },
      error: () => this.toast.error(this.ts.t('schoolDetail.errStatut')),
    });
  }

  formatFcfa(value: number): string {
    return `${value.toLocaleString('fr-FR')} FCFA`;
  }

  formatPercentage(value: number | null): string {
    return value === null ? '—' : `${value}%`;
  }

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  typeLabel(type: TypeEtablissement | string): string {
    return this.tOr(`parametresEcole.types.${type}`, type);
  }

  managementLabel(type?: string | null): string {
    return type
      ? this.tOr(`parametresEcole.gestions.${type}`, type)
      : this.ts.t('sante.nonRenseigne');
  }

  statusLabel(status?: string): string {
    return status
      ? this.tOr(`parametresEcole.statuts.${status}`, status)
      : this.ts.t('sante.nonRenseigne');
  }

  statusClass(status?: string): string {
    const classes: Record<string, string> = {
      active: 'status-active',
      trial: 'status-trial',
      suspended: 'status-suspended',
    };
    return status ? (classes[status] ?? '') : '';
  }

  geolocationLabel(status?: StatutGeolocalisation): string {
    return this.ts.t(`parametresEcole.statutsGeo.${status ?? 'non_renseignee'}`);
  }

  actionLabel(action: LogAction): string {
    return this.tOr(`logActions.${action}`, action);
  }

  schoolLogo(): string | null {
    return this.school()?.logoUrl ?? null;
  }

  schoolStatusTone(): string {
    const status = this.school()?.statut;
    return this.statusClass(status);
  }
}
