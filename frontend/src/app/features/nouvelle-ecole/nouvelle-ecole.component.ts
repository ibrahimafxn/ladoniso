import { SCHOOL_THEME_CATALOG } from '../../core/services/school-theme-catalog';
import { SchoolBrandingComponent } from '../../shared/school-branding/school-branding.component';
import { Component, OnInit, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminApiService, CreateSchoolPayload } from '../../core/services/admin-api.service';
import {
  SchoolsApiService,
  SchoolProfile,
  UpdateSchoolDto,
  PUBLIC_SCHOOL_THEME_PRESETS,
  SchoolThemePreset,
} from '../../core/services/schools-api.service';
import {
  DrenaAvecIepps,
  ReferentielTerritorialApiService,
} from '../../core/services/referentiel-territorial-api.service';
import { getBrowserCoordinates } from '../../shared/utils/browser-geolocation';
import { TranslationService } from '../../core/services/translation.service';
import { themeForSave } from '../../shared/utils/school-theme-config';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Formulaire concepteur (SUPER_ADMIN) pour enrôler une école avec tous les
 * champs MENA-CI / STATMEN. Réutilisé pour modifier une école existante.
 * Un compte ADMIN distinct est proposé par défaut.
 */
@Component({
  selector: 'app-nouvelle-ecole',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    ActionButtonDirective,
    SchoolBrandingComponent,
  ],
  templateUrl: './nouvelle-ecole.component.html',
  styleUrls: ['./nouvelle-ecole.component.scss'],
})
export class NouvelleEcoleComponent implements OnInit {
  private api = inject(AdminApiService);
  private schoolsApi = inject(SchoolsApiService);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  readonly schoolId = signal<string | null>(null);
  readonly editing = computed(() => !!this.schoolId());
  readonly loading = signal(false);
  readonly loadFailed = signal(false);
  readonly adminExists = signal(false);
  private loadedSchool: SchoolProfile | null = null;
  readonly brandingSchool = signal<SchoolProfile | null>(null);
  private referentiel = inject(ReferentielTerritorialApiService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  readonly brandingPending = signal(false);
  readonly ts = inject(TranslationService);

  saving = signal(false);
  geoLocating = signal(false);
  geoMessage = signal<string | null>(null);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  /** Pilote l'affichage et la validation des champs du compte ADMIN. */
  creerCompteAdmin = signal(true);
  readonly step = signal(0);
  readonly steps = [
    'Identité',
    'Localisation',
    'Configuration',
    'Direction',
    'Logo, style et validation',
  ];
  private creationKey = crypto.randomUUID();
  readonly classes = signal<Array<{ nom: string; niveau: string; capacite: number }>>([]);
  readonly portalOrigin = typeof window === 'undefined' ? '' : window.location.origin;
  portalLink(): string {
    const slug = this.form.controls.slug.value || this.loadedSchool?.slug;
    return slug ? `${this.portalOrigin}/login/${slug}` : '';
  }
  readonly mfaRoleOptions = [
    { value: 'ADMIN', label: 'Administrateurs' },
    { value: 'DIRECTEUR', label: 'Direction' },
    { value: 'ENSEIGNANT', label: 'Enseignants' },
    { value: 'ATSEM', label: 'ATSEM' },
    { value: 'SURVEILLANT', label: 'Surveillants' },
    { value: 'GESTIONNAIRE_CANTINE', label: 'Cantine' },
    { value: 'RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE', label: 'Activités extrascolaires' },
    { value: 'PARENT', label: 'Parents' },
  ];
  toggleMfaRole(role: string, checked: boolean): void {
    const control = this.form.controls.mfaRequiredRoles;
    control.setValue(
      checked
        ? [...new Set([...control.value, role])]
        : control.value.filter((value) => value !== role),
    );
  }
  readonly allCycles = ['maternelle', 'primaire', 'college', 'lycee'];
  readonly cycleLevels: Record<string, string[]> = {
    maternelle: ['PS', 'MS', 'GS'],
    primaire: ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'],
    college: ['6e', '5e', '4e', '3e'],
    lycee: ['2nde', '1ere', 'Tle'],
  };
  availableCycles(): string[] {
    const type = this.form.controls.typeEtablissement.value ?? 'prescolaire';
    return type === 'mixte'
      ? this.allCycles
      : type === 'maternelle_primaire'
        ? ['maternelle', 'primaire']
        : ['prescolaire', 'maternelle'].includes(type)
          ? ['maternelle']
          : [type];
  }
  onTypeChange(): void {
    this.form.controls.cycles.setValue(this.availableCycles());
    this.classes.set([]);
  }
  toggleCycle(cycle: string, checked: boolean): void {
    const current = this.form.controls.cycles.value;
    this.form.controls.cycles.setValue(
      checked ? [...current, cycle] : current.filter((c) => c !== cycle),
    );
    this.classes.update((list) =>
      list.filter((c) =>
        this.form.controls.cycles.value.some((cycle) => this.cycleLevels[cycle].includes(c.niveau)),
      ),
    );
  }
  levels(): string[] {
    return this.form.controls.cycles.value.flatMap((c) => this.cycleLevels[c] ?? []);
  }
  addClass(): void {
    const niveau = this.levels()[0];
    if (niveau)
      this.classes.update((list) => [
        ...list,
        { nom: `${niveau} ${String.fromCharCode(65 + list.length)}`, niveau, capacite: 25 },
      ]);
  }
  updateClass(index: number, field: 'nom' | 'niveau' | 'capacite', value: string): void {
    this.classes.update((list) =>
      list.map((c, i) =>
        i === index ? { ...c, [field]: field === 'capacite' ? Number(value) : value } : c,
      ),
    );
  }
  removeClass(index: number): void {
    this.classes.update((list) => list.filter((_, i) => i !== index));
  }
  nextStep(): void {
    const groups = [
      ['nom', 'ville', 'pays', 'typeEtablissement', 'slug'],
      ['telephone', 'adresse', 'latitude', 'longitude'],
      ['anneeScolaire', 'trialDays', 'cycles'],
      ['adminEmail', ...(this.creerCompteAdmin() ? ['adminPassword'] : [])],
    ];
    const invalid = (groups[this.step()] ?? []).filter((key) => {
      const c = this.form.get(key);
      c?.markAsTouched();
      return c?.invalid;
    });
    if (invalid.length) {
      this.error.set('Complétez les champs signalés avant de continuer.');
      return;
    }
    this.error.set(null);
    this.step.update((value) => Math.min(4, value + 1));
  }

  // ── Référentiel territorial (cascade DRENA → IEPP) ─────────────────────────
  arborescence = signal<DrenaAvecIepps[]>([]);
  drenaSelectionnee = signal<string>('');
  readonly drenaControl = this.fb.nonNullable.control('');
  readonly territoryLoading = signal(true);
  readonly territoryError = signal(false);

  /** IEPP de la DRENA sélectionnée, pour le second menu déroulant. */
  ieppsDisponibles = computed(() => {
    const drena = this.arborescence().find((d) => d._id === this.drenaSelectionnee());
    return drena?.iepps ?? [];
  });

  /** Vrai tant que le référentiel n'a pas été peuplé (seed manquant). */
  referentielVide = computed(() => this.arborescence().length === 0);

  readonly form = this.fb.group({
    // Identité
    nom: ['', [Validators.required, Validators.maxLength(160)]],
    slug: [
      '',
      [
        Validators.minLength(3),
        Validators.maxLength(80),
        Validators.pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      ],
    ],
    ville: ['', [Validators.required, Validators.maxLength(80)]],
    pays: ['CI', [Validators.required, Validators.pattern(/^[A-Z]{2}$/)]],
    anneeScolaire: [this.defaultYear(), [Validators.required, Validators.pattern(/^\d{4}-\d{4}$/)]],
    trialDays: [30, [Validators.required, Validators.min(1), Validators.max(90)]],
    cycles: this.fb.control<string[]>(['maternelle'], {
      nonNullable: true,
      validators: [Validators.required],
    }),
    isDemo: [false],
    typeEtablissement: ['prescolaire', Validators.required],
    typeGestion: ['prive_laic'],

    // Administrateur initial
    adminEmail: ['', [Validators.required, Validators.email]],

    // Coordonnées
    telephone: ['', [Validators.pattern(/^[+0-9 .()-]{6,20}$/)]],
    adresse: ['', [Validators.maxLength(255)]],
    latitude: this.fb.control<number | null>(null, [Validators.min(-90), Validators.max(90)]),
    longitude: this.fb.control<number | null>(null, [Validators.min(-180), Validators.max(180)]),

    // Rattachement territorial — l'IEPP dérive la DRENA + le code IEPP.
    ieppId: [''],
    numeroAgrement: ['', [Validators.maxLength(60)]],

    // Compte de connexion ADMIN (créé en même temps si activé)
    adminPassword: ['', [Validators.required, Validators.minLength(12), Validators.maxLength(72)]],
    adminNom: ['', [Validators.maxLength(80)]],
    adminPrenom: ['', [Validators.maxLength(80)]],

    mfaRequiredRoles: this.fb.control<string[]>([], { nonNullable: true }),

    // Identité visuelle initiale
    themePreset: this.fb.control<SchoolThemePreset>('standard-doniso', { nonNullable: true }),
    allowStandardTheme: this.fb.control(true, { nonNullable: true }),
    allowPremiumTheme: this.fb.control(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      this.schoolId.set(id);
      if (id) this.loadSchool(id);
    });
    this.loadTerritories();
  }

  private loadSchool(id: string): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.loadedSchool = null;
    this.schoolsApi
      .getSchool(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (school) => {
          if (this.schoolId() !== id) return;
          this.loadedSchool = school;
          this.brandingSchool.set(school);
          this.adminExists.set(school.adminCompteActif === true);
          this.creerCompteAdmin.set(false);
          this.form.patchValue({
            mfaRequiredRoles: school.mfaRequiredRoles ?? [],
            slug: school.slug ?? '',
            nom: school.nom,
            ville: school.ville,
            pays: school.pays,
            typeEtablissement:
              school.typeEtablissement === 'maternelle' ? 'prescolaire' : school.typeEtablissement,
            typeGestion: school.typeGestion ?? 'prive_laic',
            telephone: school.telephone ?? '',
            adresse: school.adresse ?? '',
            latitude: school.latitude ?? null,
            longitude: school.longitude ?? null,
            adminEmail: school.adminEmail,
            adminPassword: '',
            adminNom: '',
            adminPrenom: '',
            ieppId: school.ieppId ?? '',
            numeroAgrement: school.numeroAgrement ?? '',
            isDemo: school.isDemo ?? false,
            anneeScolaire: school.anneeScolaireActive ?? this.defaultYear(),
            themePreset:
              school.theme?.preset ?? school.allowedThemePresets?.[0] ?? 'standard-doniso',
            allowStandardTheme: (
              school.allowedThemePresets ?? [...PUBLIC_SCHOOL_THEME_PRESETS]
            ).includes('standard-doniso'),
            allowPremiumTheme: (
              school.allowedThemePresets ?? [...PUBLIC_SCHOOL_THEME_PRESETS]
            ).includes('premium-noir-or'),
          });
          this.form.controls.cycles.setValue(
            school.cycles?.length ? school.cycles : this.availableCycles(),
          );
          this.drenaSelectionnee.set(school.drenaId ?? '');
          this.drenaControl.setValue(school.drenaId ?? '');
          if (this.route.snapshot?.queryParamMap?.get('etape') === 'identite') this.step.set(4);
          this.classes.set([]);
          for (const key of ['pays', 'anneeScolaire', 'trialDays'] as const)
            this.form.controls[key].disable();
          this.updatePasswordValidators();
          this.loading.set(false);
        },
        error: () => {
          if (this.schoolId() !== id) return;
          this.loading.set(false);
          this.loadFailed.set(true);
          this.error.set('Impossible de charger cette école. Revenez à sa fiche puis réessayez.');
        },
      });
  }

  onBrandingUpdated(school: SchoolProfile): void {
    this.brandingSchool.set(school);
    if (this.loadedSchool)
      this.loadedSchool = {
        ...this.loadedSchool,
        logoMinioPath: school.logoMinioPath,
        logoUrl: school.logoUrl,
        loginMarketingMinioPath: school.loginMarketingMinioPath,
        loginMarketingUrl: school.loginMarketingUrl,
      };
  }

  loadTerritories(): void {
    this.territoryLoading.set(true);
    this.territoryError.set(false);
    this.referentiel
      .getArborescence()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (arbo) => {
          this.arborescence.set(arbo);
          this.territoryLoading.set(false);
        },
        error: () => {
          this.territoryError.set(true);
          this.territoryLoading.set(false);
        },
      });
  }

  savedTerritory(): string | null {
    if (!this.loadedSchool) return null;
    return (
      [this.loadedSchool.regionDrena, this.loadedSchool.codeIepp].filter(Boolean).join(' · ') ||
      null
    );
  }

  hasMissingDrenaOption(): boolean {
    return (
      !!this.drenaSelectionnee() &&
      !this.arborescence().some((d) => d._id === this.drenaSelectionnee())
    );
  }

  hasMissingIeppOption(): boolean {
    const id = this.form.controls.ieppId.value;
    return !!id && !this.ieppsDisponibles().some((i) => i._id === id);
  }

  get privateThemePresets() {
    return SCHOOL_THEME_CATALOG.filter(
      (entry) =>
        !PUBLIC_SCHOOL_THEME_PRESETS.includes(entry.id) &&
        this.loadedSchool?.allowedThemePresets?.includes(entry.id),
    );
  }

  chooseThemePreset(preset: SchoolThemePreset): void {
    this.form.controls.themePreset.setValue(preset);
    if (preset === 'standard-doniso') this.form.controls.allowStandardTheme.setValue(true);
    if (preset === 'premium-noir-or') this.form.controls.allowPremiumTheme.setValue(true);
    this.error.set(null);
  }

  toggleAllowedTheme(preset: SchoolThemePreset, enabled: boolean): void {
    const control = preset === 'premium-noir-or' ? 'allowPremiumTheme' : 'allowStandardTheme';
    this.form.controls[control].setValue(enabled);
    const allowed = this.selectedAllowedThemePresets();
    if (!allowed.length) {
      this.form.controls[control].setValue(true);
      this.error.set('Conservez au moins un style activé pour cette école.');
      return;
    }
    if (!allowed.includes(this.form.controls.themePreset.value))
      this.form.controls.themePreset.setValue(allowed[0]);
    this.error.set(null);
  }

  goToStep(index: number): void {
    if (this.editing()) this.step.set(index);
  }

  private updatePasswordValidators(): void {
    const pwd = this.form.controls.adminPassword;
    pwd.setValidators(
      this.creerCompteAdmin()
        ? [Validators.required, Validators.minLength(12), Validators.maxLength(72)]
        : [],
    );
    if (!this.creerCompteAdmin()) pwd.setValue('');
    pwd.updateValueAndValidity();
  }

  /** Quand la DRENA change, on réinitialise l'IEPP sélectionné. */
  onDrenaChange(drenaId: string): void {
    this.drenaSelectionnee.set(drenaId);
    this.drenaControl.setValue(drenaId);
    this.form.get('ieppId')?.setValue('');
  }

  /** Active/désactive les validateurs du mot de passe selon la case à cocher. */
  toggleCompteAdmin(): void {
    if (this.adminExists()) return;
    this.creerCompteAdmin.update((value) => !value);
    this.updatePasswordValidators();
  }

  /**
   * Catalogue MENA-CI — système éducatif ivoirien :
   * préscolaire → primaire → secondaire (1er cycle = collège,
   * 2nd cycle = lycée).
   */
  readonly typeEtablissementOptions = [
    'prescolaire',
    'maternelle_primaire',
    'primaire',
    'college',
    'lycee',
    'mixte',
  ];

  readonly typeGestionOptions = [
    'public',
    'prive_laic',
    'prive_catholique',
    'prive_protestant',
    'prive_musulman',
    'communautaire',
  ];

  readonly themePresets = [
    {
      id: 'standard-doniso' as const,
      label: 'DONISO Standard',
      detail: 'Vert institutionnel, ivoire et orange.',
      control: 'allowStandardTheme' as const,
    },
    {
      id: 'premium-noir-or' as const,
      label: 'Premium Noir & Or',
      detail: 'Noir profond, jaune or et rouge d’accent.',
      control: 'allowPremiumTheme' as const,
    },
  ];

  typeEtablissementLabel(v: string): string {
    return this.ts.t(`nouvelleEcole.typesEtablissement.${v}`);
  }

  typeGestionLabel(v: string): string {
    return this.ts.t(`nouvelleEcole.typesGestion.${v}`);
  }

  err(field: string): string | null {
    const ctrl = this.form.get(field);
    if (!ctrl || !ctrl.touched || !ctrl.errors) return null;
    if (ctrl.errors['required']) return this.ts.t('nouvelleEcole.errRequired');
    if (ctrl.errors['email']) return this.ts.t('nouvelleEcole.errEmail');
    if (ctrl.errors['maxlength'])
      return `${this.ts.t('nouvelleEcole.errMaxlengthPrefix')} (${ctrl.errors['maxlength'].requiredLength} ${this.ts.t('nouvelleEcole.errMaxlengthSuffix')})`;
    if (ctrl.errors['pattern']) return this.ts.t('nouvelleEcole.errPattern');
    return this.ts.t('nouvelleEcole.errInvalide');
  }

  async utiliserPositionActuelle(): Promise<void> {
    this.geoLocating.set(true);
    this.geoMessage.set(null);
    this.error.set(null);
    try {
      const position = await getBrowserCoordinates();
      this.form.patchValue({
        latitude: position.latitude,
        longitude: position.longitude,
      });
      this.geoMessage.set(
        `${this.ts.t('nouvelleEcole.geoDetectee1')} ${position.accuracy} ${this.ts.t('nouvelleEcole.geoDetectee2')}`,
      );
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : this.ts.t('nouvelleEcole.erreurGps'));
    } finally {
      this.geoLocating.set(false);
    }
  }

  submit(): void {
    if (this.brandingPending()) {
      this.step.set(4);
      this.error.set(
        'Enregistrez ou annulez l’image sélectionnée avant d’enregistrer le formulaire.',
      );
      return;
    }
    if (this.loading() || this.loadFailed() || (this.editing() && !this.loadedSchool)) return;
    if (this.step() < 4) {
      this.nextStep();
      return;
    }
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.step.set(0);
      this.error.set(this.ts.t('nouvelleEcole.erreurChampsRouges'));
      return;
    }
    const latitude = this.form.get('latitude')?.value;
    const longitude = this.form.get('longitude')?.value;
    if ((latitude === null) !== (longitude === null)) {
      this.error.set(this.ts.t('nouvelleEcole.erreurLatLng'));
      return;
    }
    const allowedThemePresets = this.selectedAllowedThemePresets();
    const themePreset = this.form.controls.themePreset.value;
    if (allowedThemePresets.length === 0) {
      this.error.set('Au moins un style doit être activé pour cette école.');
      return;
    }
    if (!allowedThemePresets.includes(themePreset)) {
      this.error.set('Le style par défaut doit faire partie des styles activés.');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);

    // On ne transmet pas les champs vides — le backend les laisse à null.
    const raw = { ...this.form.value } as Record<string, unknown>;
    delete raw['themePreset'];
    delete raw['allowStandardTheme'];
    delete raw['allowPremiumTheme'];
    // Si la création du compte ADMIN est désactivée, on purge ses champs.
    if (!this.editing()) delete raw['slug'];
    if (!this.creerCompteAdmin()) {
      delete raw['adminPassword'];
      delete raw['adminNom'];
      delete raw['adminPrenom'];
    }
    const payload: CreateSchoolPayload = Object.fromEntries(
      Object.entries(raw).filter(([, v]) => v !== '' && v !== null && v !== undefined),
    ) as unknown as CreateSchoolPayload;
    if (this.editing()) {
      const update = payload as UpdateSchoolDto & Record<string, unknown>;
      for (const key of ['pays', 'anneeScolaire', 'trialDays', 'creationKey', 'initialClasses'])
        delete update[key];
      // Les champs effacés doivent réellement être vidés, contrairement à la création.
      update.telephone = this.form.controls.telephone.value ?? '';
      update.adresse = this.form.controls.adresse.value ?? '';
      update.numeroAgrement = this.form.controls.numeroAgrement.value ?? '';
      const ieppId = this.form.controls.ieppId.value || null;
      const drenaId = this.drenaSelectionnee() || null;
      if (
        ieppId !== (this.loadedSchool?.ieppId ?? null) ||
        drenaId !== (this.loadedSchool?.drenaId ?? null)
      ) {
        update.ieppId = ieppId;
        update.drenaId = drenaId;
      } else {
        delete update.ieppId;
        delete update.drenaId;
      }
      if (
        latitude === (this.loadedSchool?.latitude ?? null) &&
        longitude === (this.loadedSchool?.longitude ?? null)
      ) {
        delete update.latitude;
        delete update.longitude;
      } else if (latitude === null && longitude === null) {
        update.latitude = null;
        update.longitude = null;
      }
      update.theme = themeForSave(this.loadedSchool?.theme, themePreset);
      update.allowedThemePresets = allowedThemePresets;
      this.schoolsApi
        .updateSchool(this.schoolId()!, update)
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: () => {
            void this.router.navigate(['/supervision/ecoles', this.schoolId()]);
          },
          error: (err) => {
            const message = err?.error?.message;
            this.error.set(
              Array.isArray(message)
                ? message.join(' · ')
                : (message ?? 'La modification n’a pas été enregistrée.'),
            );
          },
        });
      return;
    }
    payload.creationKey = this.creationKey;
    payload.drenaId = this.drenaSelectionnee() || undefined;
    payload.initialClasses = this.classes();
    payload.theme = { preset: themePreset };
    payload.allowedThemePresets = allowedThemePresets;

    const compteCree = this.creerCompteAdmin();
    this.api
      .createSchool(payload)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (ecole) => {
          this.success.set(
            `✓ ${this.ts.t('nouvelleEcole.succesPrefix')} "${ecole.nom}" ${this.ts.t('nouvelleEcole.succesSuffix')}` +
              (compteCree
                ? ` ${this.ts.t('nouvelleEcole.succesCompte1')} "${payload.adminEmail}" ${this.ts.t('nouvelleEcole.succesCompte2')}`
                : ` ${this.ts.t('nouvelleEcole.succesSansCompte')}`),
          );
          void this.router.navigate(['/supervision/ecoles', ecole._id]);
        },
        error: (err) => {
          const message = err?.error?.message;
          this.error.set(
            Array.isArray(message)
              ? message.join(' · ')
              : (message ?? this.ts.t('nouvelleEcole.erreurCreation')),
          );
        },
      });
  }

  annuler(): void {
    void this.router.navigate(
      this.editing() ? ['/supervision/ecoles', this.schoolId()] : ['/supervision'],
    );
  }

  private defaultYear(): string {
    const now = new Date();
    const start = now.getUTCFullYear() - (now.getUTCMonth() < 8 ? 1 : 0);
    return `${start}-${start + 1}`;
  }

  private selectedAllowedThemePresets(): SchoolThemePreset[] {
    const allowed: SchoolThemePreset[] = [];
    if (this.form.controls.allowStandardTheme.value) allowed.push('standard-doniso');
    if (this.form.controls.allowPremiumTheme.value) allowed.push('premium-noir-or');
    const privatePresets =
      this.loadedSchool?.allowedThemePresets?.filter(
        (preset) => !PUBLIC_SCHOOL_THEME_PRESETS.includes(preset),
      ) ?? [];
    return [...allowed, ...privatePresets];
  }
}
