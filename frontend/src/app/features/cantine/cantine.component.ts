import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import {
  ActionHistoriqueCantine,
  CantineApiService,
  CantineHistoriqueItem,
  CantineMenu,
  StatutCantineMenu,
} from '../../core/services/cantine-api.service';
import { currentSchoolYearForContext, schoolYearBounds } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { smartFilter } from '../../shared/utils/smart-filter';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type ViewTab = 'list' | 'editor' | 'history';

interface TagDraft {
  value: string;
}

interface CantineDraft {
  date: string;
  titre: string;
  statut: StatutCantineMenu;
  menuCantine: TagDraft[];
  platPrincipal: string;
  accompagnement: string;
  dessert: string;
  boisson: string;
  allergenes: TagDraft[];
  nutritionScore: string;
  portions: string;
  notes: string;
}

const STATUS_LABELS: Record<StatutCantineMenu, string> = {
  brouillon: 'Brouillon',
  publie: 'Publié',
  archive: 'Archivé',
};

/** Options du select statut ; '' = tous. */
const STATUS_FILTER_VALUES = ['', 'brouillon', 'publie', 'archive'] as const;

const STATUS_TONES: Record<StatutCantineMenu, string> = {
  brouillon: 'draft',
  publie: 'published',
  archive: 'archived',
};

const ACTION_LABELS: Record<ActionHistoriqueCantine, string> = {
  create: 'Création',
  update: 'Modification',
  delete: 'Archivage',
  publish: 'Publication',
  archive: 'Archivage',
  restore: 'Restauration',
};

@Component({
  selector: 'app-cantine',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './cantine.component.html',
  styleUrls: ['./cantine.component.scss'],
})
export class CantineComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private readonly api = inject(CantineApiService);
  private readonly auth = inject(AuthService);
  private readonly confirmSvc = inject(ConfirmService);
  private readonly anneeActive = inject(AnneeScolaireActiveService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = new Date().toISOString().slice(0, 10);
  // Repli le temps de résoudre l'année active réelle de l'école (voir ngOnInit).
  private readonly fallbackBounds = schoolYearBounds(
    currentSchoolYearForContext(this.auth.currentUser()),
  );

  readonly activeTab = signal<ViewTab>('list');
  readonly menus = signal<CantineMenu[]>([]);
  readonly history = signal<CantineHistoriqueItem[]>([]);
  readonly loadingMenus = signal(false);
  readonly loadingHistory = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly search = signal('');
  readonly filterStatut = signal<StatutCantineMenu | ''>('');
  readonly historySearch = signal('');

  readonly dateDebut = signal(this.fallbackBounds.dateDebut);
  readonly dateFin = signal(this.today);
  readonly editingId = signal<string | null>(null);
  readonly draft = signal<CantineDraft>(this.emptyDraft());

  readonly statusOptions = STATUS_FILTER_VALUES.map((value) => ({ value }));

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  statusOptionLabel(value: string): string {
    return value === ''
      ? this.ts.t('cantine.tousStatuts')
      : this.statusLabel(value as StatutCantineMenu);
  }

  readonly filteredMenus = computed(() => {
    const source = this.filterStatut()
      ? this.menus().filter((item) => item.statut === this.filterStatut())
      : this.menus();
    return smartFilter(source, this.search(), [
      'titre',
      'date',
      'platPrincipal',
      'accompagnement',
      'dessert',
      'boisson',
      'notes',
    ]);
  });

  readonly filteredHistory = computed(() =>
    smartFilter(this.history(), this.historySearch(), [
      'titre',
      'dateMenu',
      'resume',
      'auteurEmail',
      'action',
    ]),
  );

  readonly stats = computed(() => {
    const items = this.menus();
    return {
      total: items.length,
      publies: items.filter((item) => item.statut === 'publie').length,
      brouillons: items.filter((item) => item.statut === 'brouillon').length,
      archives: items.filter((item) => item.statut === 'archive').length,
      scores: items.reduce((sum, item) => sum + (item.nutritionScore ?? 0), 0),
    };
  });

  ngOnInit(): void {
    // `dateDebut` démarre sur le repli (voir déclaration) : on lance le
    // chargement tout de suite plutôt que d'attendre la résolution de
    // l'année active, et on corrige/recharge en arrière-plan si l'année
    // réelle diverge du repli.
    this.loadMenus();
    this.loadHistory();

    this.anneeActive.resolve().subscribe((code) => {
      const dateDebut = schoolYearBounds(code).dateDebut;
      if (dateDebut !== this.dateDebut()) {
        this.dateDebut.set(dateDebut);
        this.loadMenus();
        this.loadHistory();
      }
    });
  }

  setTab(tab: ViewTab): void {
    this.activeTab.set(tab);
    if (tab === 'history' && !this.history().length) {
      this.loadHistory();
    }
  }

  loadMenus(): void {
    this.loadingMenus.set(true);
    this.error.set(null);
    // Capturé à l'appel : deux requêtes peuvent être en vol en parallèle
    // (repli, puis correction dès que l'année active réelle est connue).
    // Si la réponse au repli arrive APRÈS celle de la correction, elle ne
    // doit pas écraser une liste déjà à jour pour une autre plage.
    const dateDebutDemandee = this.dateDebut();
    this.api
      .list({ dateDebut: dateDebutDemandee, dateFin: this.dateFin() || this.today })
      .pipe(finalize(() => this.loadingMenus.set(false)))
      .subscribe({
        next: (items) => {
          if (this.dateDebut() === dateDebutDemandee) this.menus.set(items);
        },
        error: () => this.error.set(this.ts.t('cantine.erreurChargement')),
      });
  }

  loadHistory(): void {
    this.loadingHistory.set(true);
    const dateDebutDemandee = this.dateDebut();
    this.api
      .history({ dateDebut: dateDebutDemandee, dateFin: this.dateFin() || this.today, limit: 300 })
      .pipe(finalize(() => this.loadingHistory.set(false)))
      .subscribe({
        next: (items) => {
          if (this.dateDebut() === dateDebutDemandee) this.history.set(items);
        },
        error: () => this.error.set(this.ts.t('cantine.erreurHistorique')),
      });
  }

  applyRange(): void {
    this.loadMenus();
    this.loadHistory();
  }

  openCreate(): void {
    this.editingId.set(null);
    this.draft.set(this.emptyDraft());
    this.error.set(null);
    this.success.set(null);
    this.activeTab.set('editor');
  }

  edit(menu: CantineMenu): void {
    this.editingId.set(menu._id);
    this.draft.set({
      date: menu.date,
      titre: menu.titre,
      statut: menu.statut,
      menuCantine: this.toDraftTags(menu.menuCantine),
      platPrincipal: menu.platPrincipal ?? '',
      accompagnement: menu.accompagnement ?? '',
      dessert: menu.dessert ?? '',
      boisson: menu.boisson ?? '',
      allergenes: this.toDraftTags(menu.allergenes),
      nutritionScore: String(menu.nutritionScore ?? 0),
      portions: menu.portions == null ? '' : String(menu.portions),
      notes: menu.notes ?? '',
    });
    this.error.set(null);
    this.success.set(null);
    this.activeTab.set('editor');
  }

  addMenuItem(): void {
    this.draft.update((draft) => ({
      ...draft,
      menuCantine: [...draft.menuCantine, { value: '' }],
    }));
  }

  removeMenuItem(index: number): void {
    this.draft.update((draft) => ({
      ...draft,
      menuCantine: draft.menuCantine.filter((_, i) => i !== index),
    }));
  }

  addAllergene(): void {
    this.draft.update((draft) => ({ ...draft, allergenes: [...draft.allergenes, { value: '' }] }));
  }

  removeAllergene(index: number): void {
    this.draft.update((draft) => ({
      ...draft,
      allergenes: draft.allergenes.filter((_, i) => i !== index),
    }));
  }

  setMenuItem(index: number, value: string): void {
    this.draft.update((draft) => ({
      ...draft,
      menuCantine: draft.menuCantine.map((item, i) => (i === index ? { value } : item)),
    }));
  }

  setAllergene(index: number, value: string): void {
    this.draft.update((draft) => ({
      ...draft,
      allergenes: draft.allergenes.map((item, i) => (i === index ? { value } : item)),
    }));
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    const draft = this.draft();
    if (!draft.date || !draft.titre.trim()) {
      this.error.set(this.ts.t('cantine.errDateTitre'));
      return;
    }
    const isEdit = this.editingId() !== null;

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);

    const payload = {
      date: draft.date,
      titre: draft.titre.trim(),
      statut: draft.statut,
      menuCantine: this.normalizeTags(draft.menuCantine),
      platPrincipal: this.cleanText(draft.platPrincipal),
      accompagnement: this.cleanText(draft.accompagnement),
      dessert: this.cleanText(draft.dessert),
      boisson: this.cleanText(draft.boisson),
      allergenes: this.normalizeTags(draft.allergenes),
      nutritionScore: this.parseOptionalInt(draft.nutritionScore, 0, 100) ?? 0,
      portions: this.parseOptionalInt(draft.portions, 1, 9999),
      notes: this.cleanText(draft.notes),
    };

    const request = this.editingId()
      ? this.api.update(this.editingId()!, payload)
      : this.api.create(payload);

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.success.set(isEdit ? this.ts.t('cantine.succesMaj') : this.ts.t('cantine.succesCree'));
        this.activeTab.set('list');
        this.editingId.set(null);
        this.draft.set(this.emptyDraft());
        this.loadMenus();
        this.loadHistory();
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? this.ts.t('cantine.erreurEnregistrer'));
      },
    });
  }

  async remove(menu: CantineMenu): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('cantine.confirmArchiverTitre'),
      message: `${this.ts.t('cantine.confirmArchiver1')} "${menu.titre}" ${this.ts.t('cantine.confirmArchiver2')} ${this.formatIsoDate(menu.date)} ?`,
      confirmLabel: this.ts.t('eleves.archiver'),
      type: 'danger',
    });
    if (!ok) return;

    this.api.remove(menu._id).subscribe({
      next: () => {
        this.success.set(this.ts.t('cantine.succesArchive'));
        this.loadMenus();
        this.loadHistory();
      },
      error: () => this.error.set(this.ts.t('cantine.erreurArchiver')),
    });
  }

  setStatut(menu: CantineMenu, statut: StatutCantineMenu): void {
    this.api.update(menu._id, { statut }).subscribe({
      next: () => {
        this.success.set(`Statut mis à jour : ${STATUS_LABELS[statut]}.`);
        this.loadMenus();
        this.loadHistory();
      },
      error: () => this.error.set(this.ts.t('cantine.erreurStatut')),
    });
  }

  statusLabel(value: StatutCantineMenu): string {
    return this.tOr(`cantine.statuts.${value}`, STATUS_LABELS[value] ?? value);
  }

  statusTone(value: StatutCantineMenu): string {
    return STATUS_TONES[value] ?? 'draft';
  }

  actionLabel(value: ActionHistoriqueCantine): string {
    return this.tOr(`cantine.actions.${value}`, ACTION_LABELS[value] ?? value);
  }

  menuSummary(menu: CantineMenu): string {
    const items =
      menu.menuCantine.length > 0
        ? menu.menuCantine
        : ([menu.platPrincipal, menu.accompagnement, menu.dessert, menu.boisson].filter(
            Boolean,
          ) as string[]);
    return items.length ? items.join(' • ') : this.ts.t('cantine.menuNonRenseigne');
  }

  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  formatIsoDate(value: string): string {
    return new Date(`${value}T12:00:00`).toLocaleDateString(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  formatDateTime(value: string): string {
    return new Date(value).toLocaleString(this.locale(), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private emptyDraft(): CantineDraft {
    return {
      date: this.today,
      titre: '',
      statut: 'brouillon',
      menuCantine: [{ value: '' }],
      platPrincipal: '',
      accompagnement: '',
      dessert: '',
      boisson: '',
      allergenes: [{ value: '' }],
      nutritionScore: '0',
      portions: '',
      notes: '',
    };
  }

  private normalizeTags(items: TagDraft[]): string[] {
    return [...new Set(items.map((item) => item.value.trim()).filter(Boolean))];
  }

  private toDraftTags(values: string[]): TagDraft[] {
    const items = values.length > 0 ? values : [''];
    return items.map((value) => ({ value }));
  }

  private cleanText(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  private parseOptionalInt(value: string, min: number, max: number): number | null {
    const raw = value.trim();
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
    return parsed;
  }
}
