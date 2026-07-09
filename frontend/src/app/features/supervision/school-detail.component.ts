import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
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
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './school-detail.component.html',
  styleUrls: ['./school-detail.component.scss'],
})
export class SchoolDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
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
  readonly impersonating = signal(false);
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

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    const id = this.schoolId();
    if (!id) {
      this.error.set('Établissement introuvable.');
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    forkJoin({
      school: this.schoolsApi.getSchool(id),
      kpis: this.adminApi.getSchoolKpis(id, this.anneeScol()),
      logs: this.logsApi.getSchoolLogs(id, { page: this.logPage(), limit: 25 }),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ school, kpis, logs }) => {
          this.school.set(school);
          this.kpis.set(kpis);
          this.logs.set(logs);
          this.syncDraft(school);
        },
        error: () => {
          this.error.set('Impossible de charger la fiche établissement.');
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
    this.adminApi.getSchoolKpis(id, this.anneeScol()).subscribe({
      next: (kpis) => this.kpis.set(kpis),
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
      this.error.set(
        error instanceof Error ? error.message : 'Impossible de récupérer la position GPS.',
      );
    } finally {
      this.geoLocating.set(false);
    }
  }

  async saveSchool(): Promise<void> {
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
          this.success.set('Établissement mis à jour.');
          this.toast.success('Établissement mis à jour.');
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

    this.impersonating.set(true);
    this.error.set(null);

    this.adminApi
      .impersonateSchool(school._id)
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

  async activateSchool(): Promise<void> {
    const school = this.school();
    if (!school) return;
    const ok = await this.confirm.confirm({
      title: 'Activer l’établissement',
      message: `Activer ${school.nom} ?`,
      confirmLabel: 'Activer',
    });
    if (!ok) return;
    this.toggleSchoolStatus('activate');
  }

  async suspendSchool(): Promise<void> {
    const school = this.school();
    if (!school) return;
    const ok = await this.confirm.confirm({
      title: 'Suspendre l’établissement',
      message: `Suspendre ${school.nom} ?`,
      confirmLabel: 'Suspendre',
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
          action === 'activate' ? 'Établissement activé.' : 'Établissement suspendu.',
        );
      },
      error: () => this.toast.error('Impossible de changer le statut.'),
    });
  }

  formatFcfa(value: number): string {
    return `${value.toLocaleString('fr-FR')} FCFA`;
  }

  formatPercentage(value: number | null): string {
    return value === null ? '—' : `${value}%`;
  }

  typeLabel(type: TypeEtablissement | string): string {
    const labels: Record<string, string> = {
      prescolaire: 'Préscolaire',
      maternelle: 'Maternelle',
      maternelle_primaire: 'Maternelle + primaire',
      primaire: 'Primaire',
      college: 'Collège',
      lycee: 'Lycée',
      mixte: 'Mixte',
    };
    return labels[type] ?? type;
  }

  managementLabel(type?: string | null): string {
    const labels: Record<string, string> = {
      prive_laic: 'Privé laïc',
      prive_catholique: 'Privé catholique',
      prive_protestant: 'Privé protestant',
      prive_musulman: 'Privé musulman',
      public: 'Public',
      communautaire: 'Communautaire',
    };
    return type ? (labels[type] ?? type) : 'Non renseigné';
  }

  statusLabel(status?: string): string {
    const labels: Record<string, string> = {
      active: 'Actif',
      trial: 'Prévalidation',
      suspended: 'Suspendu',
    };
    return status ? (labels[status] ?? status) : 'Non renseigné';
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
    const labels: Record<StatutGeolocalisation, string> = {
      non_renseignee: 'Non renseignée',
      a_verifier: 'À vérifier',
      a_valider: 'À valider',
      validee: 'Validée',
    };
    return status ? labels[status] : labels.non_renseignee;
  }

  actionLabel(action: LogAction): string {
    const labels: Record<string, string> = {
      CREATE_ELEVE: 'Création élève',
      UPDATE_ELEVE: 'Modification élève',
      DELETE_ELEVE: 'Suppression élève',
      CREATE_SECTION: 'Création section',
      UPDATE_SECTION: 'Modification section',
      DELETE_SECTION: 'Suppression section',
      CREATE_PRESENCE: 'Création présence',
      UPDATE_PRESENCE: 'Modification présence',
      DELETE_PRESENCE: 'Suppression présence',
      CREATE_UTILISATEUR: 'Création utilisateur',
      UPDATE_UTILISATEUR: 'Modification utilisateur',
      DELETE_UTILISATEUR: 'Suppression utilisateur',
      CREATE_INSCRIPTION: 'Création inscription',
      DELETE_INSCRIPTION: 'Suppression inscription',
      CREATE_MESSAGE: 'Création message',
      DELETE_MESSAGE: 'Suppression message',
      CREATE_AGENDA: 'Création agenda',
      UPDATE_AGENDA: 'Modification agenda',
      DELETE_AGENDA: 'Suppression agenda',
      CREATE_ACQUIS: 'Création acquis',
      UPDATE_ACQUIS: 'Modification acquis',
      CREATE_PORTFOLIO: 'Création portfolio',
      DELETE_PORTFOLIO: 'Suppression portfolio',
      CREATE_GALERIE: 'Création galerie',
      DELETE_GALERIE: 'Suppression galerie',
      CREATE_EMPLOI_DU_TEMPS: 'Création emploi du temps',
      UPDATE_EMPLOI_DU_TEMPS: 'Modification emploi du temps',
      DELETE_EMPLOI_DU_TEMPS: 'Suppression emploi du temps',
    };
    return labels[action] ?? action;
  }

  schoolLogo(): string | null {
    return this.school()?.logoUrl ?? null;
  }

  schoolStatusTone(): string {
    const status = this.school()?.statut;
    return this.statusClass(status);
  }
}
