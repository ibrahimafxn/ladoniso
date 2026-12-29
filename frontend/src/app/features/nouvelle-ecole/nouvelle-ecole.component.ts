import { ConfirmService } from '../../core/services/confirm.service';
import { SCHOOL_PILOTS, type SchoolPilot } from './school-pilots';
import {
  indicatifPourPays,
  longueurNumeroPourPays,
  PAYS_CREATION_ECOLE,
  placeholderTelephonePourPays,
  whatsappValidePourPays,
} from '../../shared/utils/indicatifs-pays';
import {
  NIVEAUX_PAR_CYCLE,
  SERIES_LYCEE,
  accepteSerie,
  libelleSerie,
} from '../../core/services/sections-api.service';
import { currentSchoolYear, isSchoolYear } from '../../shared/utils/school-year';
import { SCHOOL_THEME_CATALOG } from '../../core/services/school-theme-catalog';
import { SchoolBrandingComponent } from '../../shared/school-branding/school-branding.component';
import { Component, OnInit, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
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
  readonly pilots = SCHOOL_PILOTS;
  private readonly confirm = inject(ConfirmService);

  async creerPilote(pilot: SchoolPilot): Promise<void> {
    if (this.editing() || this.saving() || this.loading()) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      const ok = await this.confirm.confirm({
        title: 'Créer la démonstration ' + pilot.label + ' ?',
        message: pilot.fiche.nom + ' · ' + pilot.fiche.adresse +
          '. Le logo et le thème seront installés. Aucun courriel ne sera envoyé. Les classes et les tarifs restent à définir.',
        confirmLabel: 'Créer la démonstration',
      });
      if (!ok) {
        this.saving.set(false);
        return;
      }
    } catch {
      this.saving.set(false);
      return;
    }
    this.api.createSchool(pilot.fiche).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: school => void this.router.navigate(['/supervision/ecoles', school._id]),
      error: err => {
        const message = err?.error?.message;
        this.error.set(Array.isArray(message) ? message.join(' · ') :
          message ?? 'Impossible de créer la démonstration. Vérifiez votre session.');
      },
    });
  }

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
  readonly paysCreation = PAYS_CREATION_ECOLE;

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
  readonly classes = signal<NonNullable<CreateSchoolPayload['initialClasses']>>([]);
  readonly series = SERIES_LYCEE;
  readonly accepteSerie = accepteSerie;
  readonly libelleSerie = libelleSerie;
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
  readonly ciCycleLevels: Record<string, string[]> = NIVEAUX_PAR_CYCLE;
  readonly mlCycleLevels: Record<string, string[]> = {
    prescolaire: [],
    fondamental_1: ['1re année', '2e année', '3e année', '4e année', '5e année', '6e année'],
    fondamental_2: ['7e année', '8e année', '9e année'],
    secondaire_general: ['10e année', '11e année', '12e année'],
    secondaire_technique: [],
    formation_professionnelle: [],
  };
  get cycleLevels(): Record<string, string[]> {
    const pays = this.form.controls.pays.value;
    if (pays === 'ML') return this.mlCycleLevels;
    if (pays === 'CI') return this.ciCycleLevels;
    return Object.fromEntries(Object.keys(this.ciCycleLevels).map((cycle) => [cycle, []]));
  }
  get allCycles(): string[] {
    return Object.keys(this.cycleLevels);
  }
  availableCycles(): string[] {
    if (this.form.controls.pays.value === 'ML') {
      const type = this.form.controls.typeEtablissement.value;
      if (type === 'fondamental') return ['fondamental_1', 'fondamental_2'];
      if (type === 'secondaire_general') return ['secondaire_general'];
      if (type === 'secondaire_technique') return ['secondaire_technique'];
      if (type === 'formation_professionnelle') return ['formation_professionnelle'];
      if (type === 'prescolaire') return ['prescolaire'];
      return this.allCycles.filter(
        (cycle) => this.cycleLevels[cycle].length || cycle === 'prescolaire',
      );
    }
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
    this.conserverClassesCompatibles();
  }
  toggleCycle(cycle: string, checked: boolean): void {
    const current = this.form.controls.cycles.value;
    this.form.controls.cycles.setValue(
      checked ? [...current, cycle] : current.filter((c) => c !== cycle),
    );
    this.conserverClassesCompatibles();
  }
  private conserverClassesCompatibles(): void {
    this.classes.update((list) =>
      list.filter((c) =>
        this.form.controls.cycles.value.some((cycle) => this.cycleLevels[cycle].includes(c.niveau)),
      ),
    );
  }
  levels(): string[] {
    const deuxAns = this.form.controls.cpEnDeuxAns.value;
    return this.form.controls.cycles.value
      .flatMap((c) => this.cycleLevels[c] ?? [])
      .filter((n) => (deuxAns ? n !== 'CP' : n !== 'CP1' && n !== 'CP2'));
  }
  addClass(niveau = this.levels()[0]): void {
    if (!niveau || this.classes().length >= 100) return;
    const names = new Set(this.classes().map((c) => c.nom.trim().toLowerCase()));
    let index = 0;
    let nom: string;
    do {
      nom = niveau + ' ' + (index < 26 ? String.fromCharCode(65 + index) : String(index + 1));
      index++;
    } while (names.has(nom.toLowerCase()));
    this.classes.update((list) => [...list, { nom, niveau, capacite: 25 }]);
  }

  completeLevels(): void {
    for (const niveau of this.levels()) {
      if (!this.classes().some((c) => c.niveau === niveau)) this.addClass(niveau);
    }
  }

  private validConfiguration(): boolean {
    if (this.editing()) return true;
    const names = this.classes().map((c) => c.nom.trim().toLowerCase());
    let message = '';
    if (this.classes().some((c) => !this.levels().includes(c.niveau)))
      message = 'Modifiez les classes qui ne correspondent plus au cursus choisi.';
    else if (!isSchoolYear(this.form.controls.anneeScolaire.value ?? ''))
      message = 'Indiquez deux années consécutives, par exemple 2026-2027.';
    else if (
      names.some((name) => !name || name.length > 80) ||
      new Set(names).size !== names.length
    )
      message = 'Chaque classe doit avoir un nom unique de 1 à 80 caractères.';
    else if (
      this.classes().some((c) => !Number.isInteger(c.capacite) || c.capacite < 1 || c.capacite > 80)
    )
      message = 'Chaque capacité doit être un nombre entier de 1 à 80 élèves.';
    if (!message) return true;
    this.error.set(message);
    this.step.set(2);
    return false;
  }

  updateClass(index: number, field: 'nom' | 'niveau' | 'capacite' | 'serie', value: string): void {
    this.classes.update((list) =>
      list.map((c, i) => {
        if (i !== index) return c;
        const classe = { ...c };
        if (field === 'capacite') classe.capacite = Number(value);
        else if (field === 'serie') classe.serie = this.series.find((s) => s === value);
        else classe[field] = value;
        if (!accepteSerie(classe.niveau) || !classe.serie) delete classe.serie;
        return classe;
      }),
    );
  }
  removeClass(index: number): void {
    this.classes.update((list) => list.filter((_, i) => i !== index));
  }
  nextStep(): void {
    if (this.step() === 2 && !this.validConfiguration()) return;
    if (this.step() === 1) this.actualiserValidationWhatsApp();
    const groups = [
      ['nom', 'ville', 'pays', 'typeEtablissement', 'slug'],
      [
        'telephone',
        'adresse',
        'latitude',
        'longitude',
        'codeEtablissementMinisteriel',
        'codeStatmen',
        'numeroAgrement',
      ],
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
    anneeScolaire: [
      currentSchoolYear(),
      [Validators.required, Validators.pattern(/^\d{4}-\d{4}$/)],
    ],
    trialDays: [30, [Validators.required, Validators.min(1), Validators.max(90)]],
    cpEnDeuxAns: this.fb.nonNullable.control(false),
    cycles: this.fb.control<string[]>(['maternelle'], {
      nonNullable: true,
      validators: [Validators.required],
    }),
    isDemo: [false],
    planningActif: this.fb.nonNullable.control(true),
    pointageActif: this.fb.nonNullable.control(true),
    typeEtablissement: ['prescolaire', Validators.required],
    typeGestion: ['prive_laic'],

    // Administrateur initial
    adminEmail: ['', [Validators.required, Validators.email]],

    // Coordonnées
    telephone: ['', [Validators.pattern(/^[+0-9 .()-]{6,20}$/)]],
    whatsappNumero: [''],
    adresse: ['', [Validators.maxLength(255)]],
    latitude: this.fb.control<number | null>(null, [Validators.min(-90), Validators.max(90)]),
    longitude: this.fb.control<number | null>(null, [Validators.min(-180), Validators.max(180)]),

    // Rattachement territorial — l'IEPP dérive la DRENA + le code IEPP.
    ieppId: [''],
    codeEtablissementMinisteriel: ['', [Validators.maxLength(60)]],
    codeStatmen: ['', [Validators.maxLength(60)]],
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

  private readonly whatsappValidator: ValidatorFn = (
    control: AbstractControl,
  ): ValidationErrors | null => {
    const pays = this.form.controls.pays.value;
    const obligatoire = pays === 'ML';
    return whatsappValidePourPays(control.value, pays, obligatoire)
      ? null
      : obligatoire && !String(control.value ?? '').trim()
        ? { required: true }
        : { whatsappNumero: true };
  };

  get profilIvoirien(): boolean {
    return this.form.controls.pays.value === 'CI';
  }

  get profilAvecWhatsApp(): boolean {
    return this.profilIvoirien || this.form.controls.pays.value === 'ML';
  }

  get indicatifWhatsApp(): string {
    return indicatifPourPays(this.form.controls.pays.value) ?? '';
  }

  get exempleWhatsApp(): string {
    return placeholderTelephonePourPays(this.form.controls.pays.value)
      .replace(this.indicatifWhatsApp, '')
      .trim();
  }

  get longueurWhatsApp(): number | null {
    return longueurNumeroPourPays(this.form.controls.pays.value);
  }

  private whatsappNumeroPourSaisie(school: SchoolProfile): string {
    const numero = school.whatsappNumero ?? '';
    const indicatif = indicatifPourPays(school.pays);
    return indicatif && numero.startsWith(indicatif) ? numero.slice(indicatif.length) : numero;
  }

  onPaysChange(): void {
    this.actualiserValidationWhatsApp();
    if (!this.profilAvecWhatsApp) this.form.controls.whatsappNumero.setValue('');
    if (this.form.controls.pays.value === 'ML') {
      if (
        ![
          'prescolaire',
          'fondamental',
          'secondaire_general',
          'secondaire_technique',
          'formation_professionnelle',
          'mixte',
        ].includes(this.form.controls.typeEtablissement.value ?? '')
      ) {
        this.form.controls.typeEtablissement.setValue(
          this.form.controls.typeEtablissement.value === 'lycee'
            ? 'secondaire_general'
            : this.form.controls.typeEtablissement.value === 'college'
              ? 'fondamental'
              : 'mixte',
        );
      }
    } else if (
      [
        'fondamental',
        'secondaire_general',
        'secondaire_technique',
        'formation_professionnelle',
      ].includes(this.form.controls.typeEtablissement.value ?? '')
    ) {
      this.form.controls.typeEtablissement.setValue('mixte');
    }
    this.form.controls.cycles.setValue(this.availableCycles());
    this.conserverClassesCompatibles();
    if (this.profilIvoirien) this.loadTerritories();
    else {
      this.drenaSelectionnee.set('');
      this.drenaControl.setValue('');
      this.form.controls.ieppId.setValue('');
      this.form.controls.codeStatmen.setValue('');
      this.arborescence.set([]);
      this.territoryLoading.set(false);
      this.territoryError.set(false);
    }
  }

  private actualiserValidationWhatsApp(): void {
    const whatsapp = this.form.controls.whatsappNumero;
    whatsapp.setValidators([this.whatsappValidator]);
    whatsapp.updateValueAndValidity({ emitEvent: false });
  }

  get exempleTelephone(): string {
    const pays = this.form.controls.pays.value;
    return indicatifPourPays(pays)
      ? placeholderTelephonePourPays(pays)
      : 'Numéro avec indicatif international';
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('id');
      this.schoolId.set(id);
      if (id) this.loadSchool(id);
    });
    this.onPaysChange();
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
            planningActif: school.planningActif !== false,
            pointageActif: school.pointageActif !== false,
            mfaRequiredRoles: school.mfaRequiredRoles ?? [],
            cpEnDeuxAns: school.cpEnDeuxAns === true,
            slug: school.slug ?? '',
            nom: school.nom,
            ville: school.ville,
            pays: school.pays,
            typeEtablissement:
              school.typeEtablissement === 'maternelle' ? 'prescolaire' : school.typeEtablissement,
            typeGestion: school.typeGestion ?? 'prive_laic',
            telephone: school.telephone ?? '',
            whatsappNumero: this.whatsappNumeroPourSaisie(school),
            adresse: school.adresse ?? '',
            latitude: school.latitude ?? null,
            longitude: school.longitude ?? null,
            adminEmail: school.adminEmail,
            adminPassword: '',
            adminNom: '',
            adminPrenom: '',
            ieppId: school.ieppId ?? '',
            codeEtablissementMinisteriel: school.codeEtablissementMinisteriel ?? '',
            codeStatmen: school.codeStatmen ?? '',
            numeroAgrement: school.numeroAgrement ?? '',
            isDemo: school.isDemo ?? false,
            anneeScolaire: school.anneeScolaireActive ?? currentSchoolYear(),
            themePreset:
              school.theme?.preset ?? school.allowedThemePresets?.[0] ?? 'standard-doniso',
            allowStandardTheme: (
              school.allowedThemePresets ?? [...PUBLIC_SCHOOL_THEME_PRESETS]
            ).includes('standard-doniso'),
            allowPremiumTheme: (
              school.allowedThemePresets ?? [...PUBLIC_SCHOOL_THEME_PRESETS]
            ).includes('premium-noir-or'),
          });
          this.onPaysChange();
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
  private readonly typesStandards = [
    'prescolaire',
    'maternelle',
    'maternelle_primaire',
    'primaire',
    'college',
    'lycee',
    'mixte',
  ];
  private readonly typesMaliens = [
    'prescolaire',
    'fondamental',
    'secondaire_general',
    'secondaire_technique',
    'formation_professionnelle',
    'mixte',
  ];
  private readonly typesGeneriques = [
    'prescolaire',
    'maternelle',
    'maternelle_primaire',
    'primaire',
    'college',
    'lycee',
    'mixte',
  ];
  get typeEtablissementOptions(): string[] {
    if (this.form.controls.pays.value === 'ML') return this.typesMaliens;
    return this.profilIvoirien ? this.typesStandards : this.typesGeneriques;
  }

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
    const maliLabels: Record<string, string> = {
      fondamental: 'Fondamental (1er + 2e cycle)',
      secondaire_general: 'Secondaire général',
      secondaire_technique: 'Secondaire technique',
      formation_professionnelle: 'Formation professionnelle',
    };
    if (this.form.controls.pays.value === 'ML' && maliLabels[v]) {
      return maliLabels[v];
    }
    return this.ts.t(`nouvelleEcole.typesEtablissement.${v}`);
  }

  typeGestionLabel(v: string): string {
    return this.ts.t(`nouvelleEcole.typesGestion.${v}`);
  }

  err(field: string): string | null {
    const ctrl = this.form.get(field);
    if (!ctrl || !ctrl.touched || !ctrl.errors) return null;
    if (field === 'whatsappNumero') {
      if (ctrl.errors['required']) return 'Un numéro WhatsApp de l’école est requis pour le Mali.';
      return `Indiquez exactement ${this.longueurWhatsApp} chiffres nationaux pour ${this.indicatifWhatsApp}.`;
    }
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
    if (!this.editing()) this.actualiserValidationWhatsApp();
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
    if (this.saving() || !this.validConfiguration()) return;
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
    if (!this.profilAvecWhatsApp) delete payload.whatsappNumero;
    if (!this.profilIvoirien) {
      delete payload.codeEtablissementMinisteriel;
      delete payload.codeStatmen;
      delete payload.numeroAgrement;
    }
    if (this.editing()) {
      const update = payload as UpdateSchoolDto & Record<string, unknown>;
      for (const key of ['pays', 'anneeScolaire', 'trialDays', 'creationKey', 'initialClasses'])
        delete update[key];
      // Les champs effacés doivent réellement être vidés, contrairement à la création.
      update.telephone = this.form.controls.telephone.value ?? '';
      update.adresse = this.form.controls.adresse.value ?? '';
      if (this.profilIvoirien) {
        update.numeroAgrement = this.form.controls.numeroAgrement.value ?? '';
        update.codeEtablissementMinisteriel =
          this.form.controls.codeEtablissementMinisteriel.value?.trim() ?? '';
        update.codeStatmen = this.form.controls.codeStatmen.value?.trim() ?? '';
      } else {
        delete update.numeroAgrement;
        delete update.codeEtablissementMinisteriel;
        delete update.codeStatmen;
      }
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
    if (this.profilIvoirien) payload.drenaId = this.drenaSelectionnee() || undefined;
    else {
      delete payload.ieppId;
      delete payload.codeStatmen;
    }
    payload.initialClasses = this.classes();
    payload.theme = { preset: themePreset };
    payload.allowedThemePresets = allowedThemePresets;

    this.api
      .createSchool(payload)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (ecole) => {
          this.success.set(
            ecole.adminCompteActif
              ? `École « ${ecole.nom} » créée avec son compte administrateur.`
              : `École « ${ecole.nom} » créée. Suivez l’invitation sur sa fiche.`,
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
