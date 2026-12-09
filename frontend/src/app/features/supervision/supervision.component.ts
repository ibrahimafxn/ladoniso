import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import {
  AdminApiService,
  AdminDashboard,
  SnpeOperationCode,
  SnpeOperationStatus,
  SnpeReadiness,
  SupervisionSchool,
} from '../../core/services/admin-api.service';
import {
  AdminSubscriptionsApiService,
  AdminSubscriptionsOverview,
  PlanAbonnement,
} from '../../core/services/admin-subscriptions-api.service';
import {
  SCHOOL_THEME_PRESETS,
  SchoolsApiService,
  SchoolThemePreset,
} from '../../core/services/schools-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { formatDateNumerique } from '../../shared/utils/date-format';

type SupervisionTab =
  | 'multi-ecoles'
  | 'inspection'
  | 'drena'
  | 'abonnements'
  | 'conformite'
  | 'sante-technique';
type SchoolFilter = 'all' | 'active' | 'trial' | 'suspended';

interface GrantForm {
  plan: PlanAbonnement;
  dureeJours: number;
  montant: number | null;
}

interface ZoneAggregate {
  zone: string;
  ecoles: number;
  actives: number;
  trial: number;
  suspendues: number;
  eleves: number;
  utilisateurs: number;
  sansAgrement: number;
  sansIepp: number;
  adminInactif: number;
  types: string[];
  schools: SupervisionSchool[];
}

interface ThemePresetOption {
  id: SchoolThemePreset;
  label: string;
  detail: string;
  swatchClass: string;
}

@Component({
  selector: 'app-supervision',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ActionButtonDirective],
  templateUrl: './supervision.component.html',
  styleUrls: ['./supervision.component.scss'],
})
export class SupervisionComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private adminApi = inject(AdminApiService);
  private schoolsApi = inject(SchoolsApiService);
  private subscriptionsApi = inject(AdminSubscriptionsApiService);

  readonly activeTab = signal<SupervisionTab>('multi-ecoles');
  readonly schoolFilter = signal<SchoolFilter>('all');
  readonly search = signal('');

  readonly dashboard = signal<AdminDashboard | null>(null);
  readonly schools = signal<SupervisionSchool[]>([]);
  readonly snpeReadiness = signal<SnpeReadiness | null>(null);
  readonly loading = signal(false);
  readonly actionLoadingId = signal<string | null>(null);
  readonly brandingLoadingId = signal<string | null>(null);
  readonly snpeOperationLoading = signal<SnpeOperationCode | null>(null);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);

  readonly subscriptionsOverview = signal<AdminSubscriptionsOverview | null>(null);
  readonly grantFormOpenId = signal<string | null>(null);
  readonly grantForm = signal<GrantForm>({ plan: 'standard', dureeJours: 30, montant: null });
  readonly subscriptionActionId = signal<string | null>(null);
  readonly themePresets: ThemePresetOption[] = [
    {
      id: 'standard-doniso',
      label: 'DONISO Standard',
      detail: 'Vert institutionnel, ivoire et orange.',
      swatchClass: 'theme-swatch--standard',
    },
    {
      id: 'premium-noir-or',
      label: 'Premium Noir & Or',
      detail: 'Noir profond, jaune or et rouge d’accent.',
      swatchClass: 'theme-swatch--premium',
    },
  ];

  readonly filteredSchools = computed(() => {
    const query = this.search().trim().toLowerCase();
    const filter = this.schoolFilter();
    return this.schools().filter((school) => {
      const statusOk = filter === 'all' || school.statut === filter;
      if (!statusOk) return false;
      if (!query) return true;
      return [
        school.nom,
        school.ville,
        school.adminEmail,
        school.typeEtablissement,
        school.numeroAgrement ?? '',
        school.codeIepp ?? '',
      ].some((value) => value.toLowerCase().includes(query));
    });
  });

  readonly zones = computed<ZoneAggregate[]>(() => {
    const map = new Map<string, ZoneAggregate>();

    for (const school of this.filteredSchools()) {
      const key = school.ville?.trim() || this.ts.t('supervision.zoneNonRenseignee');
      const current = map.get(key) ?? {
        zone: key,
        ecoles: 0,
        actives: 0,
        trial: 0,
        suspendues: 0,
        eleves: 0,
        utilisateurs: 0,
        sansAgrement: 0,
        sansIepp: 0,
        adminInactif: 0,
        types: [],
        schools: [],
      };

      current.ecoles += 1;
      current.eleves += school.nbEleves;
      current.utilisateurs += school.nbUtilisateurs;
      current.schools.push(school);
      if (!current.types.includes(school.typeEtablissement))
        current.types.push(school.typeEtablissement);
      if (!school.numeroAgrement) current.sansAgrement += 1;
      if (!school.codeIepp) current.sansIepp += 1;
      if (school.adminCompteActif === false) current.adminInactif += 1;
      if (school.statut === 'active') current.actives += 1;
      if (school.statut === 'trial') current.trial += 1;
      if (school.statut === 'suspended') current.suspendues += 1;

      map.set(key, current);
    }

    return Array.from(map.values()).sort(
      (a, b) => b.eleves - a.eleves || a.zone.localeCompare(b.zone),
    );
  });

  readonly totalZones = computed(() => this.zones().length);
  readonly totalSchoolsFiltered = computed(() => this.filteredSchools().length);

  /** Alertes plateforme actionnables (calculées côté serveur). */
  readonly alertes = computed(() => this.dashboard()?.alertes ?? []);

  /** Tendance de création d'écoles sur les 8 dernières semaines. */
  readonly tendance = computed(() => this.dashboard()?.tendances?.ecolesParSemaine ?? []);
  readonly tendanceMax = computed(() =>
    Math.max(1, ...this.tendance().map((point) => point.count)),
  );
  readonly tendanceTotal = computed(() =>
    this.tendance().reduce((sum, point) => sum + point.count, 0),
  );

  /** Hauteur (%) d'une barre de sparkline pour la tendance. */
  sparkHeight(count: number): number {
    return Math.round((count / this.tendanceMax()) * 100);
  }

  /** Classe CSS d'une alerte selon sa gravité. */
  alerteClass(niveau: 'danger' | 'warning' | 'info'): string {
    return `alerte--${niveau}`;
  }

  readonly inspectionAlerts = computed(() =>
    this.zones().filter(
      (zone) => zone.sansAgrement > 0 || zone.sansIepp > 0 || zone.adminInactif > 0,
    ),
  );

  readonly drenaRanking = computed(() =>
    this.zones().map((zone) => ({
      ...zone,
      scoreQualite:
        zone.ecoles === 0
          ? 0
          : Math.round(
              ((zone.ecoles * 3 - zone.sansAgrement - zone.sansIepp - zone.adminInactif) /
                (zone.ecoles * 3)) *
                100,
            ),
    })),
  );

  ngOnInit(): void {
    this.loadSupervision();
  }

  loadSupervision(): void {
    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    forkJoin({
      dashboard: this.adminApi.getDashboard(),
      schools: this.adminApi.getEcoles(),
      subscriptions: this.subscriptionsApi.getOverview().pipe(catchError(() => of(null))),
      snpe: this.adminApi.getSnpeReadiness().pipe(catchError(() => of(null))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ dashboard, schools, subscriptions, snpe }) => {
          this.dashboard.set(dashboard);
          this.schools.set(schools);
          this.subscriptionsOverview.set(subscriptions);
          this.snpeReadiness.set(snpe);
        },
        error: () => this.error.set('Impossible de charger la supervision institutionnelle.'),
      });
  }

  private reloadSubscriptions(): void {
    this.subscriptionsApi.getOverview().subscribe({
      next: (overview) => this.subscriptionsOverview.set(overview),
      error: () => this.error.set('Impossible de recharger les abonnements.'),
    });
  }

  setTab(tab: SupervisionTab): void {
    this.activeTab.set(tab);
  }

  // ── Pilotage abonnements (module premium) ────────────────────────────────

  toggleGrantForm(ecoleId: string): void {
    if (this.grantFormOpenId() === ecoleId) {
      this.grantFormOpenId.set(null);
      return;
    }
    this.grantFormOpenId.set(ecoleId);
    this.grantForm.set({ plan: 'standard', dureeJours: 30, montant: null });
  }

  updateGrantForm<K extends keyof GrantForm>(key: K, value: GrantForm[K]): void {
    this.grantForm.update((form) => ({ ...form, [key]: value }));
  }

  submitGrant(ecoleId: string, nom: string): void {
    const form = this.grantForm();
    if (!form.dureeJours || form.dureeJours < 1) {
      this.error.set(this.ts.t('supervision.dureeInvalide'));
      return;
    }

    this.subscriptionActionId.set(ecoleId);
    this.error.set(null);
    this.success.set(null);

    this.subscriptionsApi
      .grant(ecoleId, {
        plan: form.plan,
        dureeJours: form.dureeJours,
        montant: form.montant ?? undefined,
      })
      .pipe(finalize(() => this.subscriptionActionId.set(null)))
      .subscribe({
        next: () => {
          this.success.set(`Abonnement ${form.plan} accordé à ${nom}.`);
          this.grantFormOpenId.set(null);
          this.reloadSubscriptions();
        },
        error: () => this.error.set(`Impossible d'accorder un abonnement à ${nom}.`),
      });
  }

  cancelSubscription(ecoleId: string, nom: string): void {
    this.subscriptionActionId.set(ecoleId);
    this.error.set(null);
    this.success.set(null);

    this.subscriptionsApi
      .cancel(ecoleId)
      .pipe(finalize(() => this.subscriptionActionId.set(null)))
      .subscribe({
        next: () => {
          this.success.set(`Abonnement annulé pour ${nom}.`);
          this.reloadSubscriptions();
        },
        error: () => this.error.set(`Impossible d'annuler l'abonnement de ${nom}.`),
      });
  }

  isSubscriptionBusy(ecoleId: string): boolean {
    return this.subscriptionActionId() === ecoleId;
  }

  planLabel(plan: PlanAbonnement | string): string {
    return plan === 'premium' ? 'Premium' : 'Standard';
  }

  subscriptionStatusLabel(statut: string): string {
    const key = `supervision.statutsAbonnement.${statut}`;
    const label = this.ts.t(key);
    return label === key ? statut : label;
  }

  subscriptionStatusClass(statut: string): string {
    const classes: Record<string, string> = {
      active: 'status-active',
      pending: 'status-trial',
      expired: 'status-suspended',
      cancelled: 'status-suspended',
    };
    return classes[statut] ?? '';
  }

  formatFcfa(value: number): string {
    return `${value.toLocaleString('fr-FR')} FCFA`;
  }

  operationTone(operation: SnpeOperationStatus): string {
    if (operation.statut === 'ok') return 'quality-good';
    if (operation.statut === 'stale') return 'quality-warn';
    return 'quality-risk';
  }

  operationDate(operation: SnpeOperationStatus): string {
    return formatDateNumerique(operation.date);
  }

  applicationHealthTone(statut: 'ok' | 'stale' | 'missing'): string {
    if (statut === 'ok') return 'quality-good';
    if (statut === 'stale') return 'quality-warn';
    return 'quality-risk';
  }

  formatDateTime(iso: string | null): string {
    return iso ? new Date(iso).toLocaleString('fr-FR') : '—';
  }

  consentementTone(taux: number): string {
    if (taux >= 90) return 'quality-good';
    if (taux >= 70) return 'quality-warn';
    return 'quality-risk';
  }

  operationSourceLabel(operation: SnpeOperationStatus): string {
    if (!operation.source) return 'Preuve absente';
    if (operation.source.startsWith('BACKUP')) return 'Journal de sauvegarde';
    if (operation.source.startsWith('RESTORE')) return 'Journal de restauration';
    if (operation.source.includes('TENANT')) return "Journal d'isolation";
    if (operation.source.includes('PAI') || operation.source.includes('HEALTH')) {
      return 'Journal PAI';
    }
    return 'Configuration exploitation';
  }

  operationFreshnessLabel(operation: SnpeOperationStatus): string {
    if (operation.ageDays === null) return `Attendu sous ${operation.maxAgeDays} jours`;
    return `${operation.ageDays} j / seuil ${operation.maxAgeDays} j`;
  }

  recordSnpeOperation(operation: SnpeOperationCode, label: string): void {
    if (this.snpeOperationLoading()) return;
    const note = window.prompt(`Note de preuve pour ${label} :`, '');
    if (note === null) return;

    this.snpeOperationLoading.set(operation);
    this.error.set(null);
    this.success.set(null);
    this.adminApi
      .recordSnpeOperation({
        operation,
        note: note.trim() || undefined,
        executedAt: new Date().toISOString(),
      })
      .pipe(finalize(() => this.snpeOperationLoading.set(null)))
      .subscribe({
        next: (snpe) => {
          this.snpeReadiness.set(snpe);
          this.success.set(`Preuve SNPE enregistrée : ${label}.`);
        },
        error: () => this.error.set(`Impossible d'enregistrer la preuve SNPE : ${label}.`),
      });
  }

  exportSnpeHealthCsv(): void {
    const snpe = this.snpeReadiness();
    if (!snpe) {
      this.error.set("Impossible d'exporter la santé SNPE : données indisponibles.");
      return;
    }

    const audit = snpe.santeApplication.audit;
    const operationRows = [
      ['Purge annuelle PAI', snpe.operations.purgePaiAnnuelle],
      ['Isolation multi-tenant', snpe.operations.isolationMultiTenant],
      ['Sauvegardes', snpe.operations.sauvegardes],
      ['Test de restauration', snpe.operations.restauration],
    ] as const;
    const rows: string[][] = [
      ['Section', 'Indicateur', 'Statut', 'Score ou total', 'Details', 'Derniere trace'],
      [
        'Synthese',
        'Sante applicative SNPE',
        snpe.santeApplication.statut,
        `${snpe.santeApplication.score}%`,
        `Fenetre ${snpe.santeApplication.periodeJours} jours`,
        this.formatDateTime(snpe.santeApplication.generatedAt),
      ],
      ...snpe.santeApplication.controles.map((control) => [
        'Controle applicatif',
        control.label,
        control.statut,
        `${control.score}%`,
        control.details,
        '',
      ]),
      [
        'Audit',
        'Audit plateforme',
        '',
        String(audit.adminAuditTotal30j),
        `${audit.adminAuditChained30j} entree(s) chainee(s)`,
        this.formatDateTime(audit.latestAdminAuditAt),
      ],
      [
        'Audit',
        "Journal d'acces tenant",
        '',
        String(audit.journalAccesTotal30j),
        `${audit.journalAccesChained30j} entree(s) chainee(s), ${audit.journalAccesLegacy30j} legacy`,
        this.formatDateTime(audit.latestJournalAt),
      ],
      [
        'Audit',
        'Actions DISI sensibles',
        '',
        String(audit.journalDisi30j),
        'Retention longue des actions sensibles',
        this.formatDateTime(audit.latestJournalAt),
      ],
      [
        'Audit',
        'Incarnations super-admin',
        '',
        String(audit.journalImpersonations30j),
        'Tracabilite des acces support',
        this.formatDateTime(audit.latestJournalAt),
      ],
      ...operationRows.map(([label, operation]) => [
        'Exploitation',
        label,
        operation.statut,
        operation.ageDays === null ? '' : `${operation.ageDays} j`,
        `${this.operationSourceLabel(operation)} - ${this.operationFreshnessLabel(operation)}`,
        this.formatDateTime(operation.date),
      ]),
    ];

    const csv = rows.map((row) => row.map((cell) => this.csvCell(cell)).join(';')).join('\n');
    this.downloadText(
      `sante-applicative-snpe-${this.exportDateStamp()}.csv`,
      `\uFEFF${csv}`,
      'text/csv;charset=utf-8;',
    );
    this.success.set('Export CSV santé SNPE généré.');
  }

  printSnpeHealth(): void {
    if (!this.snpeReadiness()) {
      this.error.set("Impossible d'imprimer la santé SNPE : données indisponibles.");
      return;
    }

    this.activeTab.set('sante-technique');
    setTimeout(() => window.print(), 100);
  }

  private csvCell(value: string | number | null | undefined): string {
    const normalized = String(value ?? '')
      .replace(/\r?\n|\r/g, ' ')
      .trim();
    return `"${normalized.replace(/"/g, '""')}"`;
  }

  private downloadText(filename: string, content: string, type: string): void {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  private exportDateStamp(): string {
    return new Date().toISOString().slice(0, 10);
  }

  setFilter(filter: SchoolFilter): void {
    this.schoolFilter.set(filter);
  }

  setSearch(value: string): void {
    this.search.set(value);
  }

  activateSchool(school: SupervisionSchool): void {
    this.actionLoadingId.set(school._id);
    this.success.set(null);
    this.error.set(null);

    this.adminApi
      .activateSchool(school._id)
      .pipe(finalize(() => this.actionLoadingId.set(null)))
      .subscribe({
        next: () => {
          this.schools.update((list) =>
            list.map((item) => (item._id === school._id ? { ...item, statut: 'active' } : item)),
          );
          this.dashboard.update((dash) =>
            dash
              ? {
                  ...dash,
                  ecoles: {
                    ...dash.ecoles,
                    actives: dash.ecoles.actives + (school.statut === 'active' ? 0 : 1),
                    trial: dash.ecoles.trial - (school.statut === 'trial' ? 1 : 0),
                    suspendues: dash.ecoles.suspendues - (school.statut === 'suspended' ? 1 : 0),
                  },
                }
              : dash,
          );
          this.success.set(`École activée: ${school.nom}`);
        },
        error: () => this.error.set(`Impossible d'activer ${school.nom}.`),
      });
  }

  suspendSchool(school: SupervisionSchool): void {
    this.actionLoadingId.set(school._id);
    this.success.set(null);
    this.error.set(null);

    this.adminApi
      .suspendSchool(school._id)
      .pipe(finalize(() => this.actionLoadingId.set(null)))
      .subscribe({
        next: () => {
          this.schools.update((list) =>
            list.map((item) => (item._id === school._id ? { ...item, statut: 'suspended' } : item)),
          );
          this.dashboard.update((dash) =>
            dash
              ? {
                  ...dash,
                  ecoles: {
                    ...dash.ecoles,
                    suspendues: dash.ecoles.suspendues + (school.statut === 'suspended' ? 0 : 1),
                    actives: dash.ecoles.actives - (school.statut === 'active' ? 1 : 0),
                    trial: dash.ecoles.trial - (school.statut === 'trial' ? 1 : 0),
                  },
                }
              : dash,
          );
          this.success.set(`École suspendue: ${school.nom}`);
        },
        error: () => this.error.set(`Impossible de suspendre ${school.nom}.`),
      });
  }

  uploadSchoolLogo(school: SupervisionSchool, event: Event): void {
    this.uploadSchoolBranding(school, event, 'logo');
  }

  uploadSchoolLoginVisual(school: SupervisionSchool, event: Event): void {
    this.uploadSchoolBranding(school, event, 'login-visual');
  }

  currentThemePreset(school: SupervisionSchool): SchoolThemePreset {
    const preset = school.theme?.preset;
    return SCHOOL_THEME_PRESETS.includes(preset as SchoolThemePreset)
      ? (preset as SchoolThemePreset)
      : 'standard-doniso';
  }

  allowedThemePresets(school: SupervisionSchool): SchoolThemePreset[] {
    const allowed = school.allowedThemePresets?.filter((preset) =>
      SCHOOL_THEME_PRESETS.includes(preset),
    );
    return allowed?.length ? allowed : [...SCHOOL_THEME_PRESETS];
  }

  isThemePresetAllowed(school: SupervisionSchool, preset: SchoolThemePreset): boolean {
    return this.allowedThemePresets(school).includes(preset);
  }

  isThemeBusy(schoolId: string): boolean {
    return this.brandingLoadingId() === `${schoolId}:theme`;
  }

  setDefaultTheme(school: SupervisionSchool, preset: SchoolThemePreset): void {
    if (this.currentThemePreset(school) === preset || this.isThemeBusy(school._id)) return;
    if (!this.isThemePresetAllowed(school, preset)) {
      this.error.set('Activez ce style avant de le choisir par défaut.');
      return;
    }
    this.updateSchoolTheme(school, this.allowedThemePresets(school), preset);
  }

  toggleThemePreset(
    school: SupervisionSchool,
    preset: SchoolThemePreset,
    enabled: boolean,
  ): void {
    if (this.isThemeBusy(school._id)) return;
    const currentAllowed = this.allowedThemePresets(school);
    const nextAllowed = enabled
      ? [...new Set([...currentAllowed, preset])]
      : currentAllowed.filter((item) => item !== preset);

    if (nextAllowed.length === 0) {
      this.error.set('Au moins un style doit rester activé pour cette école.');
      return;
    }

    const currentPreset = this.currentThemePreset(school);
    const nextPreset = nextAllowed.includes(currentPreset) ? currentPreset : nextAllowed[0];
    this.updateSchoolTheme(school, nextAllowed, nextPreset);
  }

  private updateSchoolTheme(
    school: SupervisionSchool,
    allowedThemePresets: SchoolThemePreset[],
    preset: SchoolThemePreset,
  ): void {
    this.brandingLoadingId.set(`${school._id}:theme`);
    this.success.set(null);
    this.error.set(null);

    this.schoolsApi
      .updateSchool(school._id, {
        allowedThemePresets,
        theme: { preset },
      })
      .pipe(finalize(() => this.brandingLoadingId.set(null)))
      .subscribe({
        next: (updated) => {
          this.schools.update((list) =>
            list.map((item) => (item._id === school._id ? { ...item, ...updated } : item)),
          );
          this.success.set(`Style mis à jour: ${school.nom}`);
        },
        error: (err) => {
          const message = err?.error?.message;
          this.error.set(
            Array.isArray(message)
              ? message.join(' · ')
              : (message ?? `Impossible de mettre à jour le style de ${school.nom}.`),
          );
        },
      });
  }

  private uploadSchoolBranding(
    school: SupervisionSchool,
    event: Event,
    kind: 'logo' | 'login-visual',
  ): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;

    this.brandingLoadingId.set(`${school._id}:${kind}`);
    this.success.set(null);
    this.error.set(null);

    const request =
      kind === 'logo'
        ? this.schoolsApi.uploadSchoolLogo(school._id, file)
        : this.schoolsApi.uploadSchoolLoginVisual(school._id, file);

    request
      .pipe(
        finalize(() => {
          this.brandingLoadingId.set(null);
          if (input) input.value = '';
        }),
      )
      .subscribe({
        next: ({ school: updated }) => {
          this.schools.update((list) =>
            list.map((item) => (item._id === school._id ? { ...item, ...updated } : item)),
          );
          this.success.set(
            kind === 'logo'
              ? `Logo mis à jour: ${school.nom}`
              : `Visuel login mis à jour: ${school.nom}`,
          );
        },
        error: () => this.error.set(`Impossible de mettre à jour le branding de ${school.nom}.`),
      });
  }

  schoolStatusLabel(status: string): string {
    const key = `parametresEcole.statuts.${status}`;
    const label = this.ts.t(key);
    return label === key ? status : label;
  }

  schoolStatusClass(status: string): string {
    const classes: Record<string, string> = {
      active: 'status-active',
      trial: 'status-trial',
      suspended: 'status-suspended',
    };
    return classes[status] ?? '';
  }

  typeLabel(type: string): string {
    const key = `parametresEcole.types.${type}`;
    const label = this.ts.t(key);
    return label === key ? type : label;
  }

  qualityTone(score: number): string {
    if (score >= 80) return 'quality-good';
    if (score >= 55) return 'quality-warn';
    return 'quality-risk';
  }

  isBusy(id: string): boolean {
    return this.actionLoadingId() === id;
  }

  isBrandingBusy(schoolId: string, kind: 'logo' | 'login-visual'): boolean {
    return this.brandingLoadingId() === `${schoolId}:${kind}`;
  }
}
