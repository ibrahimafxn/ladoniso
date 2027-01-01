import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  inject,
  signal,
  ElementRef,
  viewChild,
  afterNextRender,
  Injector,
} from '@angular/core';
import { exportCsv } from '../../shared/utils/export-csv';
import { SortMenu } from '../../shared/sort/sort-menu';
import { Order, orderRows } from '../../shared/sort/list-sort';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, firstValueFrom } from 'rxjs';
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
  sousType: SousTypeLocal | '';
  usage: UsageLocal;
  superficie: string;
  capacite: string;
  etat: EtatLocal | '';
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
  imports: [SortMenu, ModuleBarComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './locaux-infrastructures.component.html',
  styleUrls: ['./locaux-infrastructures.component.scss'],
})
export class LocauxInfrastructuresComponent {
  readonly ts = inject(TranslationService);

  private injector = inject(Injector);
  private editor = viewChild<ElementRef<HTMLElement>>('editor');
  private focusEditor() {
    afterNextRender(() => this.editor()?.nativeElement.focus(), { injector: this.injector });
  }

  private params = inject(ActivatedRoute).snapshot.queryParamMap;
  private initialRoom = this.params.get('local');
  private request = 0;
  readonly incompleteOnly = signal(this.params.get('incomplets') === '1');
  readonly urgency = signal('all');
  readonly order = signal<Order | null>(null);
  readonly loadFailed = signal(false);
  readonly linkedRoom = computed(() =>
    this.facilities().some((room) => room._id === this.editingId() && !!room.classeCle),
  );
  readonly completing = computed(() =>
    this.facilities().some((f) => f._id === this.editingId() && f.aCompleter),
  );
  readonly pending = computed(() => this.facilities().filter((f) => f.aCompleter).length);
  private facilitiesApi = inject(FacilitiesApiService);
  private sectionsApi = inject(SectionsApiService);
  private confirmSvc = inject(ConfirmService);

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
    let items = this.facilities().filter((item) => !this.incompleteOnly() || item.aCompleter);
    if (this.filterType() !== 'all')
      items = items.filter((item) => item.type === this.filterType());
    if (this.filterEtat() !== 'all')
      items = items.filter((item) => !item.aCompleter && item.etat === this.filterEtat());
    if (this.urgency() !== 'all')
      items = items.filter((item) => this.level(item) === this.urgency());
    const matching = smartFilter(
      items.map((item) => ({
        item,
        text: [
          item.nom,
          this.typeLabel(item.type),
          item.site,
          item.commentaires,
          this.usageLabel(item.usage),
          ...this.equipment(item).map((eq) => eq.nom),
        ].join(' '),
      })),
      this.search(),
      ['text'],
    ).map((row) => row.item);
    matching.sort(
      (a, b) =>
        Number(b.type === 'salle_classe') - Number(a.type === 'salle_classe') ||
        a.nom.localeCompare(b.nom, 'fr', { numeric: true }),
    );
    return orderRows(matching, this.order());
  });

  level(item: Facility): NiveauUrgenceInfrastructure {
    if (item.niveauUrgence === 'critique') return 'critique';
    return item.besoinUrgent ? 'urgent' : (item.niveauUrgence ?? 'normal');
  }

  equipment(item: Facility) {
    return item.equipementsDetails?.length
      ? item.equipementsDetails
      : (item.equipements ?? [])
          .filter((nom) => nom.trim())
          .map((nom) => ({ nom, quantite: 1, etat: item.etat }));
  }

  quantity(item: Facility) {
    return this.equipment(item).reduce((sum, eq) => sum + eq.quantite, 0);
  }

  readonly stats = computed(() => {
    const items = this.filteredFacilities();
    return {
      total: items.length,
      classes: items.filter((item) => item.type === 'salle_classe').length,
      sanitaires: items.filter((item) => item.type === 'bloc_sanitaire').length,
      degrade: items.filter((item) => item.etat === 'degrade').length,
      urgents: items.filter((item) => ['urgent', 'critique'].includes(this.level(item))).length,
      capacite: items.reduce((sum, item) => sum + (item.capacite ?? 0), 0),
      equipements: items.reduce((sum, item) => sum + this.quantity(item), 0),
    };
  });

  exportInventory() {
    if (this.loading() || this.loadFailed() || this.saving()) return;
    exportCsv(
      'inventaire-locaux.csv',
      this.filteredFacilities().map((item) => ({
        Local: item.nom,
        Type: this.typeLabel(item.type),
        Site: item.site,
        Capacite: item.capacite,
        Superficie_m2: item.superficie,
        Etat: item.aCompleter ? '' : this.etatLabel(item.etat),
        Urgence: this.urgenceLabel(this.level(item)),
        A_completer: item.aCompleter ? 1 : 0,
        Quantite: this.quantity(item),
        Equipements: this.equipment(item)
          .map((eq) => eq.nom + ' × ' + eq.quantite + ' (' + this.etatLabel(eq.etat) + ')')
          .join(' | '),
      })),
    );
  }

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set(null);
    this.facilitiesApi.list().subscribe({
      next: (items) => {
        if (request !== this.request) return;
        this.loading.set(false);
        this.facilities.set(items);
        if (this.initialRoom) {
          const room = items.find((item) => item._id === this.initialRoom);
          this.initialRoom = null;
          if (room) this.editFacility(room);
          else this.error.set(this.ts.t('locaux.introuvable'));
        }
      },
      error: () => {
        if (request !== this.request) return;
        this.loading.set(false);
        this.facilities.set([]);
        this.loadFailed.set(true);
      },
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
    this.focusEditor();
    this.success.set(null);
    this.error.set(null);
    this.draft.set(this.emptyDraft(type));
  }

  editFacility(item: Facility): void {
    this.editingId.set(item._id);
    this.showForm.set(true);
    this.focusEditor();
    this.success.set(null);
    this.error.set(null);
    this.draft.set({
      nom: item.nom,
      type: item.type,
      sousType: item.aCompleter ? '' : (item.sousType ?? 'dur'),
      usage: item.usage ?? this.defaultUsage(item.type),
      superficie: item.superficie?.toString() ?? '',
      capacite: item.capacite?.toString() ?? '',
      etat: item.aCompleter ? '' : item.etat,
      niveauUrgence: this.level(item),
      photosJustificatives: (item.photosJustificatives ?? []).join('\n'),
      site: item.site ?? '',
      commentaires: item.commentaires ?? '',
      equipementsDetails: this.equipment(item).map((eq) => ({
        ...eq,
        quantite: String(eq.quantite),
      })),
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
    if (this.saving()) return;
    const d = this.draft();
    const positive = (value: string) => Number.isSafeInteger(Number(value)) && Number(value) > 0;
    if (
      (d.capacite && !positive(d.capacite)) ||
      (d.superficie && (!Number.isFinite(Number(d.superficie)) || Number(d.superficie) <= 0)) ||
      d.equipementsDetails.some((eq) => !eq.nom.trim() || !positive(eq.quantite))
    ) {
      this.error.set(this.ts.t('locaux.invalide'));
      return;
    }
    if (this.completing() && (!d.site.trim() || !d.capacite || !d.superficie)) {
      this.error.set(this.ts.t('locaux.aRenseigner'));
      return;
    }
    if (!d.etat || !d.sousType) {
      this.error.set(this.ts.t('locaux.preciser'));
      return;
    }
    if (!d.nom.trim()) {
      this.error.set('Le nom du local est obligatoire.');
      return;
    }

    const equipements = d.equipementsDetails
      .filter((item) => item.nom.trim().length > 0)
      .map((item) => ({
        nom: item.nom.trim(),
        quantite: Number(item.quantite),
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
      besoinUrgent: d.niveauUrgence === 'urgent' || d.niveauUrgence === 'critique',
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
      const result = await firstValueFrom(this.sectionsApi.completerLocaux());
      this.success.set(
        result.rattachees
          ? result.rattachees + ' ' + this.ts.t('locaux.sallesPreremplies')
          : this.ts.t('locaux.sallesExistent'),
      );
      this.loadAll();
    } catch {
      this.loadAll();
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
      niveauUrgence: 'normal',
      photosJustificatives: '',
      site: 'Site principal',
      commentaires: '',
      equipementsDetails: [],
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

  private asNumberOrNull(value: string): number | null {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
}
