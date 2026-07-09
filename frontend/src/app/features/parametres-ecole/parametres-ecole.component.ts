import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, switchMap } from 'rxjs';
import {
  SchoolsApiService,
  RegimeEtablissement,
  SchoolProfile,
  TypeEtablissement,
  UpdateMonEcoleDto,
  ZoneImplantation,
} from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import { getBrowserCoordinates } from '../../shared/utils/browser-geolocation';
import { TranslationService } from '../../core/services/translation.service';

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
  imports: [CommonModule, FormsModule],
  templateUrl: './parametres-ecole.component.html',
  styleUrls: ['./parametres-ecole.component.scss'],
})
export class ParametresEcoleComponent implements OnInit {
  private api = inject(SchoolsApiService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);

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

  // Modèle formulaire — pré-rempli depuis l'API au chargement.
  form = signal<UpdateMonEcoleDto>({});

  loading = signal(false);
  saving = signal(false);
  logoUploading = signal(false);
  visualUploading = signal(false);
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
        next: ({ school }) => {
          this.ecole.set(school);
          this.success.set(this.ts.t('parametresEcole.succesLogo'));
        },
        error: () => this.error.set(this.ts.t('parametresEcole.erreurLogo')),
      });
  }

  uploadLoginVisual(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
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
        next: ({ school }) => {
          this.ecole.set(school);
          this.success.set(this.ts.t('parametresEcole.succesVisuel'));
        },
        error: () => this.error.set(this.ts.t('parametresEcole.erreurVisuel')),
      });
  }

  /** Vide les chaînes vides → ne pas pousser pour ne pas écraser avec "". */
  private cleanForm(dto: UpdateMonEcoleDto): UpdateMonEcoleDto {
    const out: UpdateMonEcoleDto = {};
    const nullableFields = new Set(['regime', 'zoneImplantation']);
    for (const [k, v] of Object.entries(dto)) {
      if (v === undefined) continue;
      if (v === null && !nullableFields.has(k)) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      (out as Record<string, unknown>)[k] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  }

  private syncForm(data: SchoolProfile): void {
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
    });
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
