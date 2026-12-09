import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminApiService, CreateSchoolPayload } from '../../core/services/admin-api.service';
import { SCHOOL_THEME_PRESETS, SchoolThemePreset } from '../../core/services/schools-api.service';
import {
  DrenaAvecIepps,
  ReferentielTerritorialApiService,
} from '../../core/services/referentiel-territorial-api.service';
import { getBrowserCoordinates } from '../../shared/utils/browser-geolocation';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

/**
 * Formulaire concepteur (SUPER_ADMIN) pour enrôler une école avec tous les
 * champs MENA-CI / STATMEN. Pas de flow email — création immédiate ;
 * un compte ADMIN école distinct devra être créé séparément ensuite.
 */
@Component({
  selector: 'app-nouvelle-ecole',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ActionButtonDirective],
  templateUrl: './nouvelle-ecole.component.html',
  styleUrls: ['./nouvelle-ecole.component.scss'],
})
export class NouvelleEcoleComponent implements OnInit {
  private api = inject(AdminApiService);
  private referentiel = inject(ReferentielTerritorialApiService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  readonly ts = inject(TranslationService);

  saving = signal(false);
  geoLocating = signal(false);
  geoMessage = signal<string | null>(null);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  /** Pilote l'affichage et la validation des champs du compte ADMIN. */
  creerCompteAdmin = signal(false);
  readonly step = signal(0);
  readonly steps = ['Identité', 'Localisation', 'Configuration', 'Direction', 'Validation'];
  private creationKey = crypto.randomUUID();
  readonly classes = signal<Array<{ nom: string; niveau: string; capacite: number }>>([]);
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
      ['nom', 'ville', 'pays', 'typeEtablissement'],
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
    adminPassword: ['', [Validators.minLength(12), Validators.maxLength(72)]],
    adminNom: ['', [Validators.maxLength(80)]],
    adminPrenom: ['', [Validators.maxLength(80)]],

    // Identité visuelle initiale
    themePreset: this.fb.control<SchoolThemePreset>('standard-doniso', { nonNullable: true }),
    allowStandardTheme: this.fb.control(true, { nonNullable: true }),
    allowPremiumTheme: this.fb.control(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.referentiel.getArborescence().subscribe({
      next: (arbo) => this.arborescence.set(arbo),
      error: () => this.error.set(this.ts.t('nouvelleEcole.erreurReferentiel')),
    });
  }

  /** Quand la DRENA change, on réinitialise l'IEPP sélectionné. */
  onDrenaChange(drenaId: string): void {
    this.drenaSelectionnee.set(drenaId);
    this.form.get('ieppId')?.setValue('');
  }

  /** Active/désactive les validateurs du mot de passe selon la case à cocher. */
  toggleCompteAdmin(): void {
    const next = !this.creerCompteAdmin();
    this.creerCompteAdmin.set(next);
    const pwd = this.form.get('adminPassword');
    if (next) {
      pwd?.addValidators([Validators.required, Validators.minLength(12)]);
    } else {
      pwd?.clearValidators();
      pwd?.setValue('');
    }
    pwd?.updateValueAndValidity();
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
    if (!this.creerCompteAdmin()) {
      delete raw['adminPassword'];
      delete raw['adminNom'];
      delete raw['adminPrenom'];
    }
    const payload: CreateSchoolPayload = Object.fromEntries(
      Object.entries(raw).filter(([, v]) => v !== '' && v !== null && v !== undefined),
    ) as unknown as CreateSchoolPayload;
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
    void this.router.navigate(['/supervision']);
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
    return allowed.filter((preset) => SCHOOL_THEME_PRESETS.includes(preset));
  }
}
