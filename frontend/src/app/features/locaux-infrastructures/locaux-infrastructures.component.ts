import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { CommonModule, Location } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize, firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import {
  FacilitiesApiService,
  Facility,
  TypeLocal,
  SousTypeLocal,
  UsageLocal,
  EtatLocal,
  NiveauUrgenceInfrastructure,
} from '../../core/services/facilities-api.service';
import { SectionsApiService } from '../../core/services/sections-api.service';
import { smartFilter } from '../../shared/utils/smart-filter';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface EquipementDraft {
  nom: string;
  quantite: string;
  etat: EtatLocal;
}

interface FacilityDraft {
  nom: string;
  type: TypeLocal;
  sousType: SousTypeLocal;
  usage: UsageLocal;
  superficie: string;
  capacite: string;
  etat: EtatLocal;
  besoinUrgent: boolean;
  niveauUrgence: NiveauUrgenceInfrastructure;
  photosJustificatives: string;
  site: string;
  commentaires: string;
  equipementsDetails: EquipementDraft[];
}

const TYPE_LABELS: Record<TypeLocal, string> = {
  salle_classe: 'Classe',
  bureau: 'Bureau',
  cantine: 'Cantine',
  infirmerie: 'Infirmerie',
  salle_repos: 'Salle de repos',
  bloc_sanitaire: 'Sanitaire',
  cour: 'Cour',
  bibliotheque: 'Bibliothèque',
  salle_sport: 'Salle de sport',
  autre: 'Autre',
};

const SOUS_TYPE_LABELS: Record<SousTypeLocal, string> = {
  dur: 'Dur',
  semi_dur: 'Semi-dur',
  prefabrique: 'Préfabriqué',
};

const USAGE_LABELS: Record<UsageLocal, string> = {
  pedagogique: 'Pédagogique',
  administratif: 'Administratif',
  sanitaire: 'Sanitaire',
  autre: 'Autre',
};

const ETAT_LABELS: Record<EtatLocal, string> = {
  bon: 'Bon',
  acceptable: 'Moyen',
  degrade: 'Mauvais',
};

const TYPE_OPTIONS: Array<{ value: TypeLocal; label: string }> = Object.entries(TYPE_LABELS).map(
  ([value, label]) => ({ value: value as TypeLocal, label }),
);
const SOUS_TYPE_OPTIONS: Array<{ value: SousTypeLocal; label: string }> = Object.entries(
  SOUS_TYPE_LABELS,
).map(([value, label]) => ({ value: value as SousTypeLocal, label }));
const USAGE_OPTIONS: Array<{ value: UsageLocal; label: string }> = Object.entries(USAGE_LABELS).map(
  ([value, label]) => ({ value: value as UsageLocal, label }),
);
const ETAT_OPTIONS: Array<{ value: EtatLocal; label: string }> = Object.entries(ETAT_LABELS).map(
  ([value, label]) => ({ value: value as EtatLocal, label }),
);
const URGENCE_LABELS: Record<NiveauUrgenceInfrastructure, string> = {
  normal: 'Normal',
  a_surveiller: 'À surveiller',
  urgent: 'Urgent',
  critique: 'Critique',
};
const URGENCE_OPTIONS: Array<{ value: NiveauUrgenceInfrastructure; label: string }> =
  Object.entries(URGENCE_LABELS).map(([value, label]) => ({
    value: value as NiveauUrgenceInfrastructure,
    label,
  }));

@Component({
  selector: 'app-locaux-infrastructures',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './locaux-infrastructures.component.html',
  styleUrls: ['./locaux-infrastructures.component.scss'],
})
export class LocauxInfrastructuresComponent {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }
  private auth = inject(AuthService);
  private facilitiesApi = inject(FacilitiesApiService);
  private sectionsApi = inject(SectionsApiService);
  private confirmSvc = inject(ConfirmService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  readonly facilities = signal<Facility[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly search = signal('');
  readonly filterType = signal<'all' | TypeLocal>('all');
  readonly filterEtat = signal<'all' | EtatLocal>('all');
  readonly editingId = signal<string | null>(null);
  readonly showForm = signal(false);

  readonly draft = signal<FacilityDraft>(this.emptyDraft());

  readonly typeOptions = TYPE_OPTIONS;
  readonly sousTypeOptions = SOUS_TYPE_OPTIONS;
  readonly usageOptions = USAGE_OPTIONS;
  readonly etatOptions = ETAT_OPTIONS;
  readonly urgenceOptions = URGENCE_OPTIONS;

  readonly filteredFacilities = computed(() => {
    let items = this.facilities();
    if (this.filterType() !== 'all') {
      items = items.filter((item) => item.type === this.filterType());
    }
    if (this.filterEtat() !== 'all') {
      items = items.filter((item) => item.etat === this.filterEtat());
    }
    const sorted = [...items].sort((a, b) => {
      const typeRank =
        a.type === 'salle_classe'
          ? -1
          : b.type === 'salle_classe'
            ? 1
            : a.type.localeCompare(b.type);
      if (typeRank !== 0) return typeRank;
      return a.nom.localeCompare(b.nom);
    });
    return smartFilter(sorted, this.search(), ['nom', 'type', 'site', 'commentaires', 'usage']);
  });

  readonly stats = computed(() => {
    const items = this.facilities();
    return {
      total: items.length,
      classes: items.filter((item) => item.type === 'salle_classe').length,
      sanitaires: items.filter((item) => item.type === 'bloc_sanitaire').length,
      degrade: items.filter((item) => item.etat === 'degrade').length,
      urgents: items.filter(
        (item) =>
          item.besoinUrgent || item.niveauUrgence === 'urgent' || item.niveauUrgence === 'critique',
      ).length,
      capacite: items.reduce((sum, item) => sum + (item.capacite ?? 0), 0),
    };
  });

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.loading.set(true);
    this.error.set(null);
    this.facilitiesApi
      .list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (items) => this.facilities.set(items),
        error: () => this.error.set('Impossible de charger les locaux.'),
      });
  }

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  typeLabel(type: TypeLocal): string {
    return this.tOr(`locaux.types.${type}`, TYPE_LABELS[type] ?? type);
  }

  sousTypeLabel(value?: SousTypeLocal | null): string {
    const v = value ?? 'dur';
    return this.tOr(`locaux.sousTypes.${v}`, SOUS_TYPE_LABELS[v] ?? v);
  }

  usageLabel(value?: UsageLocal | null): string {
    const v = value ?? 'autre';
    return this.tOr(`locaux.usages.${v}`, USAGE_LABELS[v] ?? v);
  }

  etatLabel(value: EtatLocal): string {
    return this.tOr(`locaux.etats.${value}`, ETAT_LABELS[value] ?? value);
  }

  urgenceLabel(value?: NiveauUrgenceInfrastructure | null): string {
    const v = value ?? 'normal';
    return this.tOr(`locaux.urgences.${v}`, URGENCE_LABELS[v] ?? v);
  }

  openCreate(type: TypeLocal = 'salle_classe'): void {
    this.editingId.set(null);
    this.showForm.set(true);
    this.success.set(null);
    this.error.set(null);
    this.draft.set(this.emptyDraft(type));
  }

  editFacility(item: Facility): void {
    this.editingId.set(item._id);
    this.showForm.set(true);
    this.success.set(null);
    this.error.set(null);
    this.draft.set({
      nom: item.nom,
      type: item.type,
      sousType: item.sousType ?? 'dur',
      usage: item.usage ?? this.defaultUsage(item.type),
      superficie: item.superficie?.toString() ?? '',
      capacite: item.capacite?.toString() ?? '',
      etat: item.etat,
      besoinUrgent: item.besoinUrgent ?? false,
      niveauUrgence: item.niveauUrgence ?? this.defaultNiveauUrgence(item.etat),
      photosJustificatives: (item.photosJustificatives ?? []).join('\n'),
      site: item.site ?? '',
      commentaires: item.commentaires ?? '',
      equipementsDetails: (item.equipementsDetails?.length
        ? item.equipementsDetails
        : item.equipements.map((nom) => ({ nom, quantite: '1', etat: item.etat }))
      ).map((eq) => ({ nom: eq.nom, quantite: String(eq.quantite), etat: eq.etat })),
    });
  }

  cancelForm(): void {
    this.editingId.set(null);
    this.showForm.set(false);
    this.draft.set(this.emptyDraft());
  }

  setType(type: TypeLocal): void {
    this.draft.update((draft) => ({
      ...draft,
      type,
      usage: this.defaultUsage(type),
      sousType: this.defaultSousType(type),
      equipementsDetails:
        draft.equipementsDetails.length > 0
          ? draft.equipementsDetails
          : this.defaultEquipements(type),
    }));
  }

  addEquipement(): void {
    this.draft.update((draft) => ({
      ...draft,
      equipementsDetails: [...draft.equipementsDetails, { nom: '', quantite: '1', etat: 'bon' }],
    }));
  }

  removeEquipement(index: number): void {
    this.draft.update((draft) => ({
      ...draft,
      equipementsDetails: draft.equipementsDetails.filter((_, i) => i !== index),
    }));
  }

  setEquipement(index: number, field: keyof EquipementDraft, value: string): void {
    this.draft.update((draft) => ({
      ...draft,
      equipementsDetails: draft.equipementsDetails.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    }));
  }

  async saveFacility(): Promise<void> {
    const d = this.draft();
    if (!d.nom.trim()) {
      this.error.set('Le nom du local est obligatoire.');
      return;
    }

    const equipements = d.equipementsDetails
      .filter((item) => item.nom.trim().length > 0)
      .map((item) => ({
        nom: item.nom.trim(),
        quantite: Math.max(1, Number(item.quantite) || 1),
        etat: item.etat,
      }));

    const payload = {
      nom: d.nom.trim(),
      type: d.type,
      sousType: d.sousType,
      usage: d.usage,
      superficie: this.asNumberOrNull(d.superficie),
      capacite: this.asNumberOrNull(d.capacite),
      etat: d.etat,
      besoinUrgent:
        d.besoinUrgent || d.niveauUrgence === 'urgent' || d.niveauUrgence === 'critique',
      niveauUrgence: d.niveauUrgence,
      photosJustificatives: d.photosJustificatives
        .split('\n')
        .map((value) => value.trim())
        .filter(Boolean),
      site: d.site.trim() || null,
      commentaires: d.commentaires.trim() || null,
      equipements: equipements.map((item) => item.nom),
      equipementsDetails: equipements,
    };

    const title = this.editingId()
      ? this.ts.t('locaux.modifierLocal')
      : this.ts.t('locaux.creerLocal');
    const message = this.editingId()
      ? `${this.ts.t('locaux.confirmModifier')} ${payload.nom} ?`
      : `${this.ts.t('locaux.confirmCreer')} ${payload.nom} ?`;
    const ok = await this.confirmSvc.confirm({
      title,
      message,
      confirmLabel: this.ts.t('locaux.valider'),
    });
    if (!ok) return;

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);

    const request = this.editingId()
      ? this.facilitiesApi.update(this.editingId()!, payload)
      : this.facilitiesApi.create(payload);

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.success.set(
          this.editingId() ? this.ts.t('locaux.succesModifie') : this.ts.t('locaux.succesCree'),
        );
        this.cancelForm();
        this.loadAll();
      },
      error: (err) => {
        const message = err?.error?.message;
        this.error.set(
          Array.isArray(message)
            ? message.join(' · ')
            : (message ?? this.ts.t('locaux.errEnregistrement')),
        );
      },
    });
  }

  async deleteFacility(item: Facility): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer le local',
      message: `Supprimer ${item.nom} ? Cette action est irréversible.`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);
    this.facilitiesApi
      .remove(item._id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('locaux.succesSupprime'));
          if (this.editingId() === item._id) this.cancelForm();
          this.loadAll();
        },
        error: () => this.error.set(this.ts.t('locaux.errSuppression')),
      });
  }

  async prefillFromSections(): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('locaux.preremplir'),
      message: this.ts.t('locaux.confirmPreremplir'),
      confirmLabel: this.ts.t('locaux.preremplirCourt'),
    });
    if (!ok) return;

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);

    try {
      const [sections, facilities] = await Promise.all([
        firstValueFrom(this.sectionsApi.getByEcole(this.ecoleId)),
        firstValueFrom(this.facilitiesApi.list()),
      ]);

      const existingNames = new Set(
        facilities
          .filter((item) => item.type === 'salle_classe')
          .map((item) => item.nom.toLowerCase()),
      );
      const toCreate = sections
        .filter((section) => !existingNames.has(`salle ${section.nom}`.toLowerCase()))
        .map((section) => ({
          nom: `Salle ${section.nom}`,
          type: 'salle_classe' as const,
          sousType: 'dur' as const,
          usage: 'pedagogique' as const,
          superficie: this.defaultSuperficie(section.niveau),
          capacite: section.capacite ?? 30,
          etat: 'bon' as const,
          besoinUrgent: false,
          niveauUrgence: 'normal' as const,
          photosJustificatives: [],
          site: 'Site principal',
          commentaires: `Prérempli depuis la section ${section.nom}`,
          equipements: this.defaultEquipements('salle_classe').map((item) => item.nom),
          equipementsDetails: this.defaultEquipements('salle_classe').map((item) => ({
            nom: item.nom,
            quantite: Math.max(1, Number(item.quantite) || 1),
            etat: item.etat,
          })),
        }));

      for (const item of toCreate) {
        await firstValueFrom(this.facilitiesApi.create(item));
      }

      this.success.set(
        toCreate.length > 0
          ? `${toCreate.length} ${this.ts.t('locaux.sallesPreremplies')}`
          : this.ts.t('locaux.sallesExistent'),
      );
      this.loadAll();
    } catch {
      this.error.set(this.ts.t('locaux.errPreremplissage'));
    } finally {
      this.saving.set(false);
    }
  }

  private emptyDraft(type: TypeLocal = 'salle_classe'): FacilityDraft {
    return {
      nom: '',
      type,
      sousType: this.defaultSousType(type),
      usage: this.defaultUsage(type),
      superficie: '',
      capacite: '',
      etat: 'bon',
      besoinUrgent: false,
      niveauUrgence: 'normal',
      photosJustificatives: '',
      site: 'Site principal',
      commentaires: '',
      equipementsDetails: this.defaultEquipements(type),
    };
  }

  private defaultUsage(type: TypeLocal): UsageLocal {
    if (type === 'salle_classe' || type === 'bibliotheque' || type === 'salle_sport')
      return 'pedagogique';
    if (type === 'bureau') return 'administratif';
    if (type === 'bloc_sanitaire') return 'sanitaire';
    return 'autre';
  }

  private defaultSousType(type: TypeLocal): SousTypeLocal {
    return type === 'salle_classe' || type === 'bureau' ? 'dur' : 'semi_dur';
  }

  private defaultSuperficie(niveau: string): number {
    return ['TPS', 'PS', 'MS', 'GS'].includes(niveau) ? 42 : 48;
  }

  private defaultNiveauUrgence(etat: EtatLocal): NiveauUrgenceInfrastructure {
    return etat === 'degrade' ? 'a_surveiller' : 'normal';
  }

  private defaultEquipements(type: TypeLocal): EquipementDraft[] {
    switch (type) {
      case 'salle_classe':
        return [
          { nom: 'Tableau', quantite: '1', etat: 'bon' },
          { nom: 'Tables-bancs', quantite: '12', etat: 'bon' },
          { nom: 'Ventilateur', quantite: '1', etat: 'bon' },
        ];
      case 'bureau':
        return [
          { nom: 'Ordinateur', quantite: '1', etat: 'bon' },
          { nom: 'Armoire', quantite: '1', etat: 'bon' },
        ];
      case 'bloc_sanitaire':
        return [
          { nom: 'Toilettes', quantite: '4', etat: 'bon' },
          { nom: 'Lavabos', quantite: '2', etat: 'bon' },
        ];
      case 'bibliotheque':
        return [
          { nom: 'Rayonnages', quantite: '3', etat: 'bon' },
          { nom: 'Coin lecture', quantite: '1', etat: 'bon' },
        ];
      case 'cour':
        return [
          { nom: 'Aire de jeux', quantite: '1', etat: 'bon' },
          { nom: 'Clôture', quantite: '1', etat: 'bon' },
        ];
      default:
        return [];
    }
  }

  private asNumberOrNull(value: string): number | null {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
}
