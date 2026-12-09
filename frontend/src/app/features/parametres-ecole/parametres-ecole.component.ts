import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, switchMap } from 'rxjs';
import {
  AnneeScolaireConfig,
  SCHOOL_THEME_PRESETS,
  SchoolsApiService,
  RegimeEtablissement,
  SchoolProfile,
  SchoolThemeConfig,
  SchoolThemePreset,
  StatutAnneeScolaire,
  TypeEtablissement,
  UpdateMonEcoleDto,
  ZoneImplantation,
} from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { InscriptionsApiService } from '../../core/services/inscriptions-api.service';
import { getBrowserCoordinates } from '../../shared/utils/browser-geolocation';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYear, isLadonisoContext } from '../../shared/utils/school-year';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { DEFAULT_APP_LOGO } from '../../core/branding/app-brand';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { placeholderTelephonePourPays } from '../../shared/utils/indicatifs-pays';

const TYPES: TypeEtablissement[] = [
  'prescolaire',
  'maternelle',
  'maternelle_primaire',
  'primaire',
  'college',
  'lycee',
  'mixte',
];

const GESTIONS: string[] = [
  'prive_laic',
  'prive_catholique',
  'prive_protestant',
  'prive_musulman',
  'public',
  'communautaire',
];

const REGIMES: RegimeEtablissement[] = ['externat', 'demi_pension', 'internat', 'mixte'];

const ZONES: ZoneImplantation[] = ['urbaine', 'periurbaine', 'rurale'];

const DEFAULT_TYPE_ETABLISSEMENT: TypeEtablissement = 'prescolaire';
const DEFAULT_TYPE_GESTION = 'prive_laic';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type SchoolThemePresetChoice = 'auto' | 'standard-doniso' | 'premium-noir-or';

const STANDARD_DONISO_THEME: SchoolThemeConfig = {
  preset: 'standard-doniso',
  primary: '#16603f',
  primaryDark: '#0f4b33',
  primaryLight: '#e8f1eb',
  secondary: '#3b7b2c',
  accent: '#f68f22',
  accentDark: '#c16010',
  accentLight: '#fff2e2',
  background: '#f7f1e7',
  surface: '#ffffff',
  surfaceAlt: '#fbf5ec',
  text: '#1d2a20',
  textMuted: '#5d6a5f',
  border: '#d7c8b2',
  navBackground: '#173b2e',
  navBackgroundStrong: '#0f2b22',
  navText: '#f7f1e8',
  navActiveText: '#fff7ed',
  success: '#1f8b5f',
  warning: '#f2b93c',
  danger: '#d1302f',
};

const PREMIUM_NOIR_OR_THEME: SchoolThemeConfig = {
  preset: 'premium-noir-or',
  primary: '#141414',
  primaryDark: '#050505',
  primaryLight: '#fff7cf',
  secondary: '#e30613',
  accent: '#ffd600',
  accentDark: '#f0ad00',
  accentLight: '#fff7cc',
  background: '#fffaf0',
  surface: '#ffffff',
  surfaceAlt: '#fff7dc',
  text: '#171717',
  textMuted: '#645f56',
  border: '#eadfbe',
  navBackground: '#111111',
  navBackgroundStrong: '#050505',
  navText: '#fffdf4',
  navActiveText: '#ffd600',
  success: '#00a651',
  warning: '#ffd600',
  danger: '#e30613',
};

type MenaRequirement =
  | 'nom'
  | 'typeEtablissement'
  | 'typeGestion'
  | 'officialCode'
  | 'numeroAgrement'
  | 'regionDrena'
  | 'codeIepp'
  | 'ville'
  | 'territory'
  | 'zoneImplantation'
  | 'regime'
  | 'dateOuverture'
  | 'gps'
  | 'officialContact'
  | 'directeurNom'
  | 'directionContact';

@Component({
  selector: 'app-parametres-ecole',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './parametres-ecole.component.html',
  styleUrls: ['./parametres-ecole.component.scss'],
})
export class ParametresEcoleComponent implements OnInit {
  private api = inject(SchoolsApiService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private inscriptionsApi = inject(InscriptionsApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private branding = inject(PwaBrandingService);
  private anneeActive = inject(AnneeScolaireActiveService);

  typeLabel(v: TypeEtablissement): string {
    return this.ts.t(`parametresEcole.types.${v}`);
  }

  gestionLabel(v: string): string {
    return this.ts.t(`parametresEcole.gestions.${v}`);
  }

  regimeLabel(v: RegimeEtablissement): string {
    return this.ts.t(`parametresEcole.regimes.${v}`);
  }

  zoneLabel(v: ZoneImplantation): string {
    return this.ts.t(`parametresEcole.zones.${v}`);
  }

  statutEcoleLabel(statut: string): string {
    const key = `parametresEcole.statuts.${statut}`;
    const label = this.ts.t(key);
    return label === key ? statut : label;
  }

  readonly types = TYPES;
  readonly gestions = GESTIONS;
  readonly regimes = REGIMES;
  readonly zones = ZONES;

  ecole = signal<SchoolProfile | null>(null);
  anneesScolaires = signal<AnneeScolaireConfig[]>([]);
  anneeScolaireActive = signal(currentSchoolYear());
  newSchoolYear = signal(this.nextSchoolYear(currentSchoolYear()));

  // Modèle formulaire — pré-rempli depuis l'API au chargement.
  form = signal<UpdateMonEcoleDto>({});

  readonly themePreset = signal<SchoolThemePresetChoice>('auto');
  readonly allowedThemePresets = computed<SchoolThemePreset[]>(() => {
    const allowed = this.ecole()?.allowedThemePresets?.filter((preset) =>
      SCHOOL_THEME_PRESETS.includes(preset),
    );
    return allowed?.length ? allowed : [...SCHOOL_THEME_PRESETS];
  });

  loading = signal(false);
  saving = signal(false);
  logoUploading = signal(false);
  visualUploading = signal(false);
  logoPreviewUrl = signal<string | null>(null);
  visualPreviewUrl = signal<string | null>(null);
  failedLogoUrl = signal<string | null>(null);
  failedVisualUrl = signal<string | null>(null);
  schoolYearsSaving = signal(false);
  closingSchoolYear = signal(false);
  geoLocating = signal(false);
  geoMessage = signal<string | null>(null);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  status = signal<string | null>(null);

  readonly completion = computed(() => {
    const checks = this.menaComplianceChecks();
    const completed = checks.filter((check) => check.valid).length;
    return Math.round((completed / checks.length) * 100);
  });

  readonly missingMenaFields = computed(() =>
    this.menaComplianceChecks()
      .filter((check) => !check.valid)
      .map((check) => check.label),
  );

  readonly complianceStatus = computed(() => {
    const score = this.completion();
    if (score === 100) return this.ts.t('parametresEcole.conformite.conforme');
    if (score >= 80) return this.ts.t('parametresEcole.conformite.presque');
    if (score >= 50) return this.ts.t('parametresEcole.conformite.aCompleter');
    return this.ts.t('parametresEcole.conformite.nonConforme');
  });
  readonly isLadonisoSchoolContext = computed(() => {
    const user = this.auth.currentUser();
    const school = this.ecole();
    return (
      this.branding.isLadonisoSchool(this.branding.currentBranding()) ||
      isLadonisoContext({
        ecoleSlug: user?.ecoleSlug,
        email: user?.email,
        nom: school?.nom,
      })
    );
  });
  readonly isMenaContext = computed(() => {
    const school = this.ecole();
    if (this.isLadonisoSchoolContext()) return false;
    return (school?.pays ?? 'CI').toUpperCase() === 'CI';
  });
  readonly officialPhonePlaceholder = computed(() =>
    placeholderTelephonePourPays(
      this.ecole()?.pays ?? (this.isLadonisoSchoolContext() ? 'Mali' : 'CI'),
    ),
  );
  readonly officialEmailPlaceholder = computed(() =>
    this.isLadonisoSchoolContext() ? 'contact@ecole.ml' : 'contact@ecole.ci',
  );
  readonly directionPhonePlaceholder = computed(() =>
    placeholderTelephonePourPays(
      this.ecole()?.pays ?? (this.isLadonisoSchoolContext() ? 'Mali' : 'CI'),
    ),
  );

  readonly activeSchoolYearConfig = computed(
    () => this.anneesScolaires().find((annee) => annee.code === this.anneeScolaireActive()) ?? null,
  );
  readonly canCloseActiveSchoolYear = computed(
    () =>
      !this.closingSchoolYear() &&
      !this.loading() &&
      !!this.activeSchoolYearConfig() &&
      this.activeSchoolYearConfig()?.statut !== 'cloturee' &&
      this.activeSchoolYearConfig()?.statut !== 'archivee',
  );

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.status.set(this.ts.t('parametresEcole.statusChargement'));
    this.api
      .getMonEcole()
      .pipe(
        finalize(() => {
          this.loading.set(false);
        }),
      )
      .subscribe({
        next: (data) => {
          this.ecole.set(data);
          this.syncForm(data);
          this.applyBrandingFromSchool(data);
          this.syncSchoolYears({
            anneeScolaireActive: data.anneeScolaireActive ?? currentSchoolYear(),
            anneesScolaires: data.anneesScolaires ?? [],
          });
          this.status.set(this.ts.t('parametresEcole.statusCharge'));
        },
        error: () => {
          this.status.set(null);
          this.error.set(this.ts.t('parametresEcole.erreurChargement'));
          this.toast.error(this.ts.t('parametresEcole.toastErreurChargement'));
        },
      });
  }

  setField<K extends keyof UpdateMonEcoleDto>(key: K, value: UpdateMonEcoleDto[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  choisirThemePreset(preset: SchoolThemePresetChoice): void {
    if (preset !== 'auto' && !this.allowedThemePresets().includes(preset)) {
      this.error.set('Ce style est désactivé par la supervision pour cette école.');
      return;
    }
    this.themePreset.set(preset);
    const theme =
      preset === 'premium-noir-or'
        ? { ...PREMIUM_NOIR_OR_THEME }
        : preset === 'standard-doniso'
          ? { ...STANDARD_DONISO_THEME }
          : null;

    this.form.update((current) => ({ ...current, theme }));
  }

  setNullableSelectField<K extends 'regime' | 'zoneImplantation'>(
    key: K,
    value: NonNullable<UpdateMonEcoleDto[K]> | '',
  ): void {
    this.form.update((f) => ({ ...f, [key]: value === '' ? null : value }));
  }

  coordinateValue(value: string): number | undefined {
    const parsed = Number(value);
    return value.trim() === '' || Number.isNaN(parsed) ? undefined : parsed;
  }

  async localiserEcole(): Promise<void> {
    this.geoLocating.set(true);
    this.geoMessage.set(null);
    this.error.set(null);
    try {
      const position = await getBrowserCoordinates();
      this.form.update((form) => ({
        ...form,
        latitude: position.latitude,
        longitude: position.longitude,
        statutGeolocalisation: 'a_valider',
        sourceGeolocalisation: 'gps_navigateur',
      }));
      this.geoMessage.set(
        `${this.ts.t('parametresEcole.geoDetectee1')} ${position.accuracy} ${this.ts.t('parametresEcole.geoDetectee2')}`,
      );
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : this.ts.t('parametresEcole.erreurGps'),
      );
    } finally {
      this.geoLocating.set(false);
    }
  }

  geolocationLabel(): string {
    const status = this.form().statutGeolocalisation ?? this.ecole()?.statutGeolocalisation;
    return status === 'validee'
      ? this.ts.t('parametresEcole.statutsGeo.validee')
      : status === 'a_valider'
        ? this.ts.t('parametresEcole.statutsGeo.a_valider')
        : status === 'a_verifier'
          ? this.ts.t('parametresEcole.statutsGeo.a_verifier')
          : this.ts.t('parametresEcole.statutsGeo.non_renseignee');
  }

  statutAnneeLabel(statut: StatutAnneeScolaire): string {
    return this.ts.t(`parametresEcole.annees.statuts.${statut}`);
  }

  addSchoolYear(): void {
    const code = this.newSchoolYear().trim();
    if (!/^\d{4}-\d{4}$/.test(code)) {
      this.error.set(this.ts.t('parametresEcole.annees.errFormat'));
      return;
    }
    if (this.anneesScolaires().some((annee) => annee.code === code)) {
      this.error.set(this.ts.t('parametresEcole.annees.errExiste'));
      return;
    }
    this.anneesScolaires.update((annees) =>
      [this.defaultSchoolYearConfig(code, 'preparation'), ...annees].sort((a, b) =>
        b.code.localeCompare(a.code),
      ),
    );
    this.newSchoolYear.set(this.nextSchoolYear(code));
  }

  setActiveSchoolYear(code: string): void {
    this.anneeScolaireActive.set(code);
    this.anneesScolaires.update((annees) =>
      annees.map((annee) => ({
        ...annee,
        statut:
          annee.code === code ? 'active' : annee.statut === 'active' ? 'preparation' : annee.statut,
        verrouillee: annee.code === code ? false : annee.verrouillee,
      })),
    );
  }

  setSchoolYearStatus(code: string, statut: StatutAnneeScolaire): void {
    if (statut === 'active') {
      this.setActiveSchoolYear(code);
      return;
    }
    this.anneesScolaires.update((annees) =>
      annees.map((annee) =>
        annee.code === code
          ? {
              ...annee,
              statut,
              verrouillee:
                statut === 'cloturee' || statut === 'archivee' ? true : annee.verrouillee,
            }
          : annee,
      ),
    );
  }

  saveSchoolYears(): void {
    this.schoolYearsSaving.set(true);
    this.error.set(null);
    this.success.set(null);
    this.api
      .updateAnneesScolaires({
        anneeScolaireActive: this.anneeScolaireActive(),
        anneesScolaires: this.anneesScolaires(),
      })
      .pipe(finalize(() => this.schoolYearsSaving.set(false)))
      .subscribe({
        next: (config) => {
          this.syncSchoolYears(config);
          this.success.set(this.ts.t('parametresEcole.annees.succes'));
          this.toast.success(this.ts.t('parametresEcole.annees.succes'));
        },
        error: (err) => {
          const msg = err?.error?.message ?? this.ts.t('parametresEcole.annees.erreur');
          const message = Array.isArray(msg) ? msg.join(' • ') : msg;
          this.error.set(message);
          this.toast.error(message);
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
    const next = this.nextSchoolYear(current);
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

    this.closingSchoolYear.set(true);
    this.error.set(null);
    this.inscriptionsApi
      .cloturerAnnee(current)
      .pipe(finalize(() => this.closingSchoolYear.set(false)))
      .subscribe({
        next: (rapport) => {
          this.syncSchoolYears(rapport);
          this.toast.success(
            `Année ${rapport.anneeCloturee} clôturée : ${rapport.sectionsArchivees} classe(s) archivée(s), ` +
              `${rapport.elevesDesaffectes} élève(s) désaffecté(s). ${rapport.anneeActivee} est active.`,
          );
        },
        error: (err) => {
          const msg = err?.error?.message ?? "Impossible de clôturer l'année scolaire.";
          const message = Array.isArray(msg) ? msg.join(' • ') : msg;
          this.error.set(message);
          this.toast.error(message);
        },
      });
  }

  menaRequirementValid(requirement: MenaRequirement): boolean {
    const f = this.form();
    switch (requirement) {
      case 'nom':
        return this.hasText(f.nom);
      case 'typeEtablissement':
        return this.hasText(f.typeEtablissement);
      case 'typeGestion':
        return this.hasText(f.typeGestion);
      case 'officialCode':
        return this.hasText(f.codeEtablissementMinisteriel) || this.hasText(f.codeStatmen);
      case 'numeroAgrement':
        return !this.isPrivateSchool() || this.hasText(f.numeroAgrement);
      case 'regionDrena':
        return this.hasText(f.regionDrena);
      case 'codeIepp':
        return this.hasText(f.codeIepp);
      case 'ville':
        return this.hasText(f.ville);
      case 'territory':
        return this.hasText(f.commune) || this.hasText(f.sousPrefecture);
      case 'zoneImplantation':
        return this.zones.some((zone) => zone === f.zoneImplantation);
      case 'regime':
        return this.regimes.some((regime) => regime === f.regime);
      case 'dateOuverture':
        return this.hasText(f.dateOuverture);
      case 'gps':
        return f.latitude !== undefined && f.longitude !== undefined;
      case 'officialContact':
        return this.hasText(f.telephone) || this.hasText(f.emailEtablissement);
      case 'directeurNom':
        return this.hasText(f.directeurNom);
      case 'directionContact':
        return this.hasText(f.directeurTelephone) || this.hasText(f.directeurEmail);
    }
  }

  numeroAgrementBadgeLabel(): string {
    if (!this.isPrivateSchool()) return this.ts.t('parametresEcole.agrement.nonRequisPublic');
    return this.menaRequirementValid('numeroAgrement')
      ? this.ts.t('parametresEcole.badgeObligatoireMena')
      : this.ts.t('parametresEcole.agrement.obligatoireSiPrive');
  }

  async sauvegarder(): Promise<void> {
    const data = this.form();
    if (!data.nom || data.nom.trim().length === 0) {
      this.error.set(this.ts.t('parametresEcole.errNom'));
      return;
    }
    if (!data.ville || data.ville.trim().length === 0) {
      this.error.set(this.ts.t('parametresEcole.errVille'));
      return;
    }
    if ((data.latitude === undefined) !== (data.longitude === undefined)) {
      this.error.set(this.ts.t('parametresEcole.errLatLng'));
      return;
    }
    if (!this.isValidOptionalEmail(data.emailEtablissement)) {
      this.error.set(this.ts.t('parametresEcole.errEmailOfficiel'));
      return;
    }
    if (!this.isValidOptionalEmail(data.directeurEmail)) {
      this.error.set(this.ts.t('parametresEcole.errEmailDirection'));
      return;
    }

    const ok = await this.confirm.confirm({
      title: this.ts.t('parametresEcole.confirmTitre'),
      message: this.ts.t('parametresEcole.confirmMessage'),
      confirmLabel: this.ts.t('common.save'),
      type: 'primary',
    });
    if (!ok) {
      this.status.set(this.ts.t('parametresEcole.statusAnnule'));
      this.toast.info(this.ts.t('parametresEcole.statusAnnule'));
      return;
    }

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);
    this.status.set(this.ts.t('parametresEcole.statusEnCours'));
    this.toast.info(this.ts.t('parametresEcole.statusEnCours'));
    const payload = this.cleanForm(data);
    const current = this.ecole();
    if (
      current &&
      payload.latitude === (current.latitude ?? undefined) &&
      payload.longitude === (current.longitude ?? undefined)
    ) {
      delete payload.latitude;
      delete payload.longitude;
      delete payload.statutGeolocalisation;
      delete payload.sourceGeolocalisation;
    }
    this.api
      .updateMonEcole(payload)
      .pipe(switchMap(() => this.api.getMonEcole()))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (persisted) => {
          this.ecole.set(persisted);
          this.syncForm(persisted);
          this.branding.applySchoolBranding(persisted._id, {
            _id: persisted._id,
            slug: this.auth.currentUser()?.ecoleSlug ?? null,
            nom: persisted.nom,
            ville: persisted.ville,
            typeEtablissement: persisted.typeEtablissement,
            logoUrl: persisted.logoUrl ?? null,
            loginMarketingUrl: persisted.loginMarketingUrl ?? null,
            theme: persisted.theme ?? null,
            allowedThemePresets: persisted.allowedThemePresets ?? [...SCHOOL_THEME_PRESETS],
          });
          this.success.set(this.ts.t('parametresEcole.succesEnregistre'));
          this.status.set(this.ts.t('parametresEcole.statusEnregistre'));
          this.toast.success(this.ts.t('parametresEcole.toastEnregistre'));
        },
        error: (err) => {
          const msg = err?.error?.message ?? this.ts.t('parametresEcole.erreurMaj');
          const message = Array.isArray(msg) ? msg.join(' • ') : msg;
          this.status.set(null);
          this.error.set(message);
          this.toast.error(message);
        },
      });
  }

  uploadLogo(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    this.replacePreviewUrl(this.logoPreviewUrl, file);
    this.failedLogoUrl.set(null);
    const currentSchool = this.ecole();
    const logoPreview = this.logoPreviewUrl();
    if (currentSchool && logoPreview) {
      this.applyBrandingFromSchool(currentSchool, { logoUrl: logoPreview }, false);
    }
    this.logoUploading.set(true);
    this.error.set(null);
    this.api
      .uploadMonEcoleLogo(file)
      .pipe(
        finalize(() => {
          this.logoUploading.set(false);
          if (input) input.value = '';
        }),
      )
      .subscribe({
        next: ({ school, url }) => {
          const updated = { ...school, logoUrl: school.logoUrl ?? url ?? null };
          this.ecole.set(updated);
          this.applyBrandingFromSchool(updated, {
            logoUrl: updated.logoUrl ?? this.logoPreviewUrl(),
          });
          this.success.set(this.ts.t('parametresEcole.succesLogo'));
        },
        error: () => {
          this.clearPreviewUrl(this.logoPreviewUrl);
          this.error.set(this.ts.t('parametresEcole.erreurLogo'));
        },
      });
  }

  uploadLoginVisual(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    this.replacePreviewUrl(this.visualPreviewUrl, file);
    this.failedVisualUrl.set(null);
    const currentSchool = this.ecole();
    const visualPreview = this.visualPreviewUrl();
    if (currentSchool && visualPreview) {
      this.applyBrandingFromSchool(currentSchool, { loginMarketingUrl: visualPreview }, false);
    }
    this.visualUploading.set(true);
    this.error.set(null);
    this.api
      .uploadMonEcoleLoginVisual(file)
      .pipe(
        finalize(() => {
          this.visualUploading.set(false);
          if (input) input.value = '';
        }),
      )
      .subscribe({
        next: ({ school, url }) => {
          const updated = {
            ...school,
            loginMarketingUrl: school.loginMarketingUrl ?? url ?? null,
          };
          this.ecole.set(updated);
          this.applyBrandingFromSchool(updated, {
            loginMarketingUrl: updated.loginMarketingUrl ?? this.visualPreviewUrl(),
          });
          this.success.set(this.ts.t('parametresEcole.succesVisuel'));
        },
        error: () => {
          this.clearPreviewUrl(this.visualPreviewUrl);
          this.error.set(this.ts.t('parametresEcole.erreurVisuel'));
        },
      });
  }

  logoDisplayUrl(school: SchoolProfile): string | null {
    const preview = this.logoPreviewUrl();
    if (preview) return preview;
    const logoUrl = school.logoUrl ?? null;
    return logoUrl && logoUrl !== this.failedLogoUrl() ? logoUrl : DEFAULT_APP_LOGO;
  }

  visualDisplayUrl(school: SchoolProfile): string | null {
    const preview = this.visualPreviewUrl();
    if (preview) return preview;
    const visualUrl = school.loginMarketingUrl ?? null;
    return visualUrl && visualUrl !== this.failedVisualUrl() ? visualUrl : null;
  }

  onLogoPreviewError(event: Event): void {
    const failed = (event.target as HTMLImageElement | null)?.currentSrc;
    if (!failed?.startsWith('blob:')) {
      this.failedLogoUrl.set(failed || this.ecole()?.logoUrl || null);
    }
    this.clearPreviewUrl(this.logoPreviewUrl);
  }

  onVisualPreviewError(event: Event): void {
    const failed = (event.target as HTMLImageElement | null)?.currentSrc;
    if (!failed?.startsWith('blob:')) {
      this.failedVisualUrl.set(failed || this.ecole()?.loginMarketingUrl || null);
    }
    this.clearPreviewUrl(this.visualPreviewUrl);
  }

  /** Vide les chaînes vides → ne pas pousser pour ne pas écraser avec "". */
  private cleanForm(dto: UpdateMonEcoleDto): UpdateMonEcoleDto {
    const out: UpdateMonEcoleDto = {};
    const nullableFields = new Set(['regime', 'zoneImplantation', 'theme']);
    for (const [k, v] of Object.entries(dto)) {
      if (v === undefined) continue;
      if (v === null && !nullableFields.has(k)) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      (out as Record<string, unknown>)[k] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  }

  private syncForm(data: SchoolProfile): void {
    const configuredPreset = data.theme?.preset;
    this.themePreset.set(
      configuredPreset === 'premium-noir-or' || configuredPreset === 'standard-doniso'
        ? configuredPreset
        : 'auto',
    );

    this.form.set({
      nom: data.nom,
      ville: data.ville,
      telephone: data.telephone ?? '',
      adresse: data.adresse ?? '',
      emailEtablissement: data.emailEtablissement ?? '',
      siteWeb: data.siteWeb ?? '',
      latitude: data.latitude ?? undefined,
      longitude: data.longitude ?? undefined,
      statutGeolocalisation: data.statutGeolocalisation ?? 'non_renseignee',
      sourceGeolocalisation: data.sourceGeolocalisation ?? undefined,
      typeEtablissement: data.typeEtablissement ?? DEFAULT_TYPE_ETABLISSEMENT,
      typeGestion: data.typeGestion || DEFAULT_TYPE_GESTION,
      codeEtablissementMinisteriel: data.codeEtablissementMinisteriel ?? '',
      codeStatmen: data.codeStatmen ?? '',
      numeroAgrement: data.numeroAgrement ?? '',
      dateOuverture: data.dateOuverture ?? '',
      regime: this.normalizeRegime(data.regime),
      codeIepp: data.codeIepp ?? '',
      regionDrena: data.regionDrena ?? '',
      departement: data.departement ?? '',
      sousPrefecture: data.sousPrefecture ?? '',
      commune: data.commune ?? '',
      quartier: data.quartier ?? '',
      zoneImplantation: this.normalizeZoneImplantation(data.zoneImplantation),
      directeurNom: data.directeurNom ?? '',
      directeurTelephone: data.directeurTelephone ?? '',
      directeurEmail: data.directeurEmail ?? '',
      whatsappNumero: data.whatsappNumero ?? '',
      theme: data.theme ?? null,
    });
  }

  private applyBrandingFromSchool(
    school: SchoolProfile,
    overrides: Partial<Pick<SchoolProfile, 'logoUrl' | 'loginMarketingUrl'>> = {},
    cache = true,
  ): void {
    const loginBranding = {
      _id: school._id,
      slug: this.auth.currentUser()?.ecoleSlug ?? null,
      nom: school.nom,
      ville: school.ville,
      typeEtablissement: school.typeEtablissement,
      logoUrl: overrides.logoUrl ?? school.logoUrl ?? null,
      loginMarketingUrl: overrides.loginMarketingUrl ?? school.loginMarketingUrl ?? null,
      theme: school.theme ?? null,
      allowedThemePresets: school.allowedThemePresets ?? [...SCHOOL_THEME_PRESETS],
    };
    this.branding.applySchoolBranding(school._id, loginBranding);
    if (cache) {
      const cachedBranding = {
        ...loginBranding,
        logoUrl: school.logoUrl ?? null,
        loginMarketingUrl: school.loginMarketingUrl ?? null,
      };
      this.branding.cacheLoginBranding(school._id, cachedBranding);
      if (cachedBranding.slug) {
        this.branding.cacheLoginBranding(cachedBranding.slug, cachedBranding);
      }
    }
  }

  private replacePreviewUrl(target: ReturnType<typeof signal<string | null>>, file: File): void {
    this.clearPreviewUrl(target);
    target.set(URL.createObjectURL(file));
  }

  private clearPreviewUrl(target: ReturnType<typeof signal<string | null>>): void {
    const previous = target();
    if (previous?.startsWith('blob:')) {
      URL.revokeObjectURL(previous);
    }
    target.set(null);
  }

  private syncSchoolYears(config: {
    anneeScolaireActive: string;
    anneesScolaires: AnneeScolaireConfig[];
  }): void {
    // L'année active mémorisée pour la session vient peut-être de changer :
    // sans cela, les écrans déjà ouverts (dossiers, bulletins, frais…)
    // continueraient de travailler sur l'année d'avant la bascule.
    this.anneeActive.invalider();
    const active = config.anneeScolaireActive || currentSchoolYear();
    const annees =
      config.anneesScolaires.length > 0
        ? config.anneesScolaires
        : [
            this.defaultSchoolYearConfig(this.nextSchoolYear(active), 'preparation'),
            this.defaultSchoolYearConfig(active, 'active'),
            this.defaultSchoolYearConfig(this.previousSchoolYear(active), 'archivee'),
          ];
    this.anneeScolaireActive.set(active);
    this.anneesScolaires.set([...annees].sort((a, b) => b.code.localeCompare(a.code)));
    this.newSchoolYear.set(this.nextSchoolYear(active));
  }

  private defaultSchoolYearConfig(code: string, statut: StatutAnneeScolaire): AnneeScolaireConfig {
    const [start, end] = code.split('-').map(Number);
    return {
      code,
      statut,
      dateDebut: `${start}-09-01`,
      dateFin: `${end}-07-31`,
      verrouillee: statut === 'cloturee' || statut === 'archivee',
      periodes: [
        {
          code: 'T1',
          libelle: 'Trimestre 1',
          dateDebut: `${start}-09-01`,
          dateFin: `${start}-12-31`,
        },
        {
          code: 'T2',
          libelle: 'Trimestre 2',
          dateDebut: `${end}-01-01`,
          dateFin: `${end}-03-31`,
        },
        {
          code: 'T3',
          libelle: 'Trimestre 3',
          dateDebut: `${end}-04-01`,
          dateFin: `${end}-07-31`,
        },
      ],
    };
  }

  private nextSchoolYear(code: string): string {
    return this.shiftSchoolYear(code, 1);
  }

  private previousSchoolYear(code: string): string {
    return this.shiftSchoolYear(code, -1);
  }

  private shiftSchoolYear(code: string, delta: number): string {
    const [start, end] = code.split('-').map(Number);
    return `${start + delta}-${end + delta}`;
  }

  private isValidOptionalEmail(value: string | undefined): boolean {
    return !value || value.trim() === '' || EMAIL_RE.test(value.trim());
  }

  private menaComplianceChecks(): Array<{ label: string; valid: boolean }> {
    const check = (requirement: MenaRequirement) => ({
      label: this.ts.t(`parametresEcole.checks.${requirement}`),
      valid: this.menaRequirementValid(requirement),
    });
    const checks = [
      check('nom'),
      check('typeEtablissement'),
      check('typeGestion'),
      check('officialCode'),
      check('regionDrena'),
      check('codeIepp'),
      check('ville'),
      check('territory'),
      check('zoneImplantation'),
      check('regime'),
      check('dateOuverture'),
      check('gps'),
      check('officialContact'),
      check('directeurNom'),
      check('directionContact'),
    ];
    if (this.isPrivateSchool()) {
      checks.splice(4, 0, check('numeroAgrement'));
    }
    return checks;
  }

  private isPrivateSchool(): boolean {
    const typeGestion = this.form().typeGestion;
    return typeof typeGestion === 'string' && typeGestion.startsWith('prive_');
  }

  private normalizeRegime(value: unknown): RegimeEtablissement | null {
    const key = this.normalizedSelectKey(value);
    const aliases: Record<string, RegimeEtablissement> = {
      externat: 'externat',
      externe: 'externat',
      demi_pension: 'demi_pension',
      demipension: 'demi_pension',
      internat: 'internat',
      interne: 'internat',
      mixte: 'mixte',
    };
    return aliases[key] ?? null;
  }

  private normalizeZoneImplantation(value: unknown): ZoneImplantation | null {
    const key = this.normalizedSelectKey(value);
    const aliases: Record<string, ZoneImplantation> = {
      urbaine: 'urbaine',
      urbain: 'urbaine',
      periurbaine: 'periurbaine',
      periurbain: 'periurbaine',
      peri_urbaine: 'periurbaine',
      peri_urbain: 'periurbaine',
      rurale: 'rurale',
      rural: 'rurale',
    };
    return aliases[key] ?? null;
  }

  private normalizedSelectKey(value: unknown): string {
    if (typeof value !== 'string') return '';
    return value
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  }

  private hasText(value: unknown): boolean {
    return typeof value === 'string'
      ? value.trim().length > 0
      : value !== undefined && value !== null;
  }
}
