import { SortMenu } from '../../../shared/sort/sort-menu';
import { Order, orderRows } from '../../../shared/sort/list-sort';
import { classLabel } from '../../../shared/class-picker/class-label.pipe';
import { ModuleSearchComponent } from '../../../shared/module-search/module-search.component';
import { ModuleBarComponent } from '../../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import {
  ElevesApiService,
  Eleve,
  CreateElevePayload,
  Genre,
} from '../../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../../core/services/sections-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { PaginationComponent } from '../../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../../shared/utils/smart-filter';
import { exportCsv } from '../../../shared/utils/export-csv';
import { TranslationService } from '../../../core/services/translation.service';
import {
  SectionAccordionBadge,
  SectionAccordionComponent,
  SectionAccordionGroup,
} from '../../../shared/section-accordion/section-accordion.component';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';

interface ElevesSectionGroup {
  section: Section | null;
  eleves: Eleve[];
}

@Component({
  selector: 'app-eleves-list',
  standalone: true,
  imports: [SortMenu, ModuleSearchComponent, ModuleBarComponent,
    CommonModule,
    RouterLink,
    PaginationComponent,
    SectionAccordionComponent,
    ActionButtonDirective,
  ],
  templateUrl: './eleves-list.component.html',
  styleUrls: ['./eleves-list.component.scss'],
})
export class ElevesListComponent implements OnInit {
  readonly triListe = signal<Order | null>(null);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);

  genreLabel(g: string): string {
    const slug = g === 'Fille' ? 'fille' : 'garcon';
    return this.ts.t(`eleveDetail.genres.${slug}`);
  }

  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  loading = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);
  showForm = signal(false);
  photoErrors = signal<Record<string, true>>({});

  readonly isEnseignant = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR') &&
      !this.auth.hasRole('ADMIN'),
  );
  voirTousEleves = signal(false);

  // Champs du formulaire
  prenom = signal('');
  nom = signal('');
  dateNaissance = signal('');
  genre = signal<Genre>('Garçon');
  readonly genreOptions: Genre[] = ['Garçon', 'Fille'];
  readonly nationaliteOptions = [
    { code: 'CI', label: 'Ivoirien(ne)' },
    { code: 'BF', label: 'Burkinabè' },
    { code: 'ML', label: 'Malien(ne)' },
    { code: 'SN', label: 'Sénégalais(e)' },
    { code: 'GN', label: 'Guinéen(ne)' },
    { code: 'GH', label: 'Ghanéen(ne)' },
    { code: 'NG', label: 'Nigérian(e)' },
    { code: 'CM', label: 'Camerounais(e)' },
    { code: 'FR', label: 'Français(e)' },
    { code: 'LB', label: 'Libanais(e)' },
    { code: 'OTHER', label: 'Autre' },
  ];

  private nationaliteParDefaut(): string {
    const pays = this.auth.currentUser()?.ecolePays?.trim().toUpperCase();
    return this.nationaliteOptions.find(option => option.code === pays)?.code ?? 'OTHER';
  }

  nationalite = signal(this.nationaliteParDefaut());
  nationaliteAutre = signal('');

  searchQuery = signal('');
  filterNationalite = signal('');
  filterGenre = signal<Genre | ''>('');
  filterDateNaissanceFrom = signal('');
  filterDateNaissanceTo = signal('');
  readonly activeFilterCount = computed(() => [
    this.filterNationalite(), this.filterGenre(),
    this.filterDateNaissanceFrom(), this.filterDateNaissanceTo(),
  ].filter(Boolean).length);
  page = signal(1);
  readonly PAGE_SIZE = 12;

  elevesActifs = computed(() => {
    const actifs = this.eleves().filter((e) => e.actif);
    if (!this.isEnseignant() || this.voirTousEleves()) return actifs;
    const userId = this.auth.currentUser()?.userId ?? '';
    const mesSectionIds = new Set(
      this.sections()
        .filter((s) => s.enseignantId === userId)
        .map((s) => s._id),
    );
    return actifs.filter((e) => e.sectionId && mesSectionIds.has(e.sectionId));
  });

  elevesFiltres = computed(() =>
    orderRows(this.elevesActifs().filter(
      (eleve) => this.matchesAdvancedFilters(eleve) && this.matchesSearch(eleve),
    ), this.triListe()),
  );

  // Groupement par section (utilisé quand pas de recherche active)
  elevesParSection = computed(() => {
    const sectionMap = new Map(this.sections().map((s) => [s._id, s]));
    const groups = new Map<string, ElevesSectionGroup>();

    for (const eleve of this.elevesFiltres()) {
      const key = eleve.sectionId ?? '__sans_section__';
      const section = eleve.sectionId ? (sectionMap.get(eleve.sectionId) ?? null) : null;
      if (!groups.has(key)) groups.set(key, { section, eleves: [] });
      groups.get(key)!.eleves.push(eleve);
    }

    // Trier : sections actives d'abord (par niveau), puis sans section
    return [...groups.values()].sort((a, b) => {
      if (!a.section) return 1;
      if (!b.section) return -1;
      const ordre = [
        'TPS',
        'PS',
        'MS',
        'GS',
        'CP1',
        'CP2',
        'CE1',
        'CE2',
        'CM1',
        'CM2',
        '6e',
        '5e',
        '4e',
        '3e',
        '2nde',
        '1ere',
        'Tle',
      ];
      return ordre.indexOf(a.section.niveau) - ordre.indexOf(b.section.niveau);
    });
  });

  sectionAccordionGroups = computed((): SectionAccordionGroup<ElevesSectionGroup>[] =>
    this.elevesParSection().map((group) => {
      // amenagementRequis : champ top-level dérivé, présent sur la fiche
      // allégée (personnel de terrain) comme sur la fiche complète (repli
      // sur vulnerabilite pour DIRECTEUR/ADMIN/PARENT si absent).
      const paiCount = group.eleves.filter(
        (eleve) =>
          eleve.amenagementRequis ??
          (eleve.vulnerabilite?.amenagementRequis || eleve.vulnerabilite?.situationHandicap),
      ).length;
      const id = group.section?._id ?? '__sans_section__';
      const title = group.section?.nom ?? this.ts.t('eleves.sansSection');
      const badge = group.section && classLabel(group.section) !== title ? group.section.niveau : undefined;
      const subtitle = group.section
        ? `${group.section.capacite} places`
        : 'Affectation à compléter';
      const badges: SectionAccordionBadge[] = [
        {
          label: `${group.eleves.length} ${this.ts.t('eleves.eleveCount')}`,
          tone: 'info',
        },
      ];
      if (paiCount > 0) {
        badges.push({ label: `${paiCount} PAI`, tone: 'warning' });
      }
      return { id, title, subtitle, badge, badges, data: group };
    }),
  );

  filtered = computed(() => this.elevesFiltres());
  paged = computed(() => paginate(this.filtered(), this.page(), this.PAGE_SIZE));

  private matchesSearch(eleve: Eleve): boolean {
    return smartFilter([eleve], this.searchQuery(), ['prenom', 'nom']).length > 0;
  }

  private matchesAdvancedFilters(eleve: Eleve): boolean {
    if (this.filterGenre() && eleve.genre !== this.filterGenre()) {
      return false;
    }
    if (this.filterNationalite() && eleve.nationalite !== this.filterNationalite()) {
      return false;
    }
    if (this.filterDateNaissanceFrom() || this.filterDateNaissanceTo()) {
      if (!eleve.dateNaissance) return false;
      const birth = new Date(eleve.dateNaissance);
      const from = this.filterDateNaissanceFrom() ? new Date(this.filterDateNaissanceFrom()) : null;
      const to = this.filterDateNaissanceTo() ? new Date(this.filterDateNaissanceTo()) : null;
      if (from && birth < from) return false;
      if (to && birth > to) return false;
    }
    return true;
  }

  resetAdvancedFilters(): void {
    this.filterNationalite.set('');
    this.filterGenre.set('');
    this.filterDateNaissanceFrom.set('');
    this.filterDateNaissanceTo.set('');
    this.page.set(1);
  }

  onSearch(q: string): void {
    this.searchQuery.set(q);
    this.page.set(1);
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  hasProfilePhoto(e: Eleve): boolean {
    return !!e.photoUrl && !this.photoErrors()[e._id];
  }

  markPhotoError(e: Eleve): void {
    this.photoErrors.update((errors) => ({ ...errors, [e._id]: true }));
  }

  age(e: Eleve): number | null {
    if (!e.dateNaissance) return null;
    const birth = new Date(e.dateNaissance);
    const today = new Date();
    let a = today.getFullYear() - birth.getFullYear();
    if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) a--;
    return a;
  }

  sectionLabel(e: Eleve): string {
    if (!e.sectionId) return '';
    const s = this.sections().find((sec) => sec._id === e.sectionId);
    return s ? s.niveau : '';
  }

  exportEleves(): void {
    const sectionMap = new Map(this.sections().map((s) => [s._id, s.nom]));
    const rows = this.filtered().map((e) => ({
      Prénom: e.prenom,
      Nom: e.nom,
      'Date naissance': e.dateNaissance ?? '',
      Genre: e.genre ?? '',
      Nationalité: e.nationalite ?? '',
      Section: e.sectionId ? (sectionMap.get(e.sectionId) ?? '') : '',
    }));
    exportCsv('eleves.csv', rows);
  }

  ngOnInit() {
    this.loadEleves();
  }

  loadEleves() {
    this.loading.set(true);
    this.error.set(null);
    this.photoErrors.set({});
    const ecoleId = this.auth.currentUser()?.ecoleId ?? '';
    let elevesFailed = false;
    let sectionsFailed = false;

    forkJoin({
      eleves: this.elevesApi.getEleves(ecoleId).pipe(
        catchError(() => {
          elevesFailed = true;
          return of<Eleve[]>([]);
        }),
      ),
      sections: this.sectionsApi.getByEcole(ecoleId).pipe(
        catchError(() => {
          sectionsFailed = true;
          return of<Section[]>([]);
        }),
      ),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections }) => {
          this.eleves.set(eleves);
          this.sections.set(sections);
          if (elevesFailed && sectionsFailed) {
            this.error.set('Impossible de joindre le backend. Vérifie la connexion et réessaie.');
          } else if (elevesFailed) {
            this.error.set('Impossible de charger la liste des élèves.');
          } else if (sectionsFailed) {
            this.error.set(
              'Impossible de charger les sections. La liste des élèves reste disponible.',
            );
          }
        },
        error: () => this.error.set('Impossible de charger la liste des élèves.'),
      });
  }

  openForm() {
    this.prenom.set('');
    this.nom.set('');
    this.dateNaissance.set('');
    this.genre.set('Garçon');
    this.nationalite.set(this.nationaliteParDefaut());
    this.nationaliteAutre.set('');
    this.showForm.set(true);
  }

  async createEleve() {
    if (!this.prenom() || !this.nom() || !this.dateNaissance()) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Créer un élève',
      message: `Créer le dossier de ${this.prenom()} ${this.nom()} ?`,
    });
    if (!ok) return;
    this.saving.set(true);
    const payload: CreateElevePayload = {
      ecoleId: this.auth.currentUser()?.ecoleId ?? '',
      prenom: this.prenom(),
      nom: this.nom(),
      dateNaissance: this.dateNaissance(),
      genre: this.genre(),
      nationalite:
        this.nationalite() === 'OTHER'
          ? this.nationaliteAutre().trim() || 'OTHER'
          : this.nationalite(),
    };
    this.elevesApi
      .createEleve(payload)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (eleve) => {
          this.eleves.update((list) => [...list, eleve]);
          this.showForm.set(false);
        },
        error: () => this.error.set("Erreur lors de la création de l'élève."),
      });
  }
}
