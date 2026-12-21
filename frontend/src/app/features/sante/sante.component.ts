import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { SanteApiService, SanteDto } from '../../core/services/sante-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface SanteRow {
  eleve: Eleve;
  section: Section | null;
  sante: SanteDto;
  // Indicateurs pour filtrage rapide
  hasAllergies: boolean;
  hasPathologies: boolean;
  hasTraitements: boolean;
  hasMedecin: boolean;
  // Nombre de champs renseignés — sert de score de "complexité médicale"
  risques: number;
  // Concaténation des champs pour la recherche full-text
  searchBlob: string;
}

type Tristate = 'all' | 'with' | 'without';
type SortField = 'nom' | 'section' | 'risques';

@Component({
  selector: 'app-sante',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './sante.component.html',
  styleUrls: ['./sante.component.scss'],
})
export class SanteComponent implements OnInit {
  private santeApi = inject(SanteApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);
  private route = inject(ActivatedRoute);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  // ── Données chargées ─────────────────────────────────────
  rows = signal<SanteRow[]>([]);
  sections = signal<Section[]>([]);
  readonly eleves = computed(() => this.rows().map((row) => row.eleve));

  // ── Vue active ──────────────────────────────────────────
  view = signal<'liste' | 'fiche'>('liste');
  selectedEleveId = signal('');

  // ── Filtres avancés ─────────────────────────────────────
  search = signal('');
  filterSection = signal('');
  filterAllergies = signal<Tristate>('all');
  filterPathologies = signal<Tristate>('all');
  filterTraitements = signal<Tristate>('all');
  filterMedecin = signal<Tristate>('all');
  sortField = signal<SortField>('nom');
  sortAsc = signal(true);

  // ── Édition fiche ──────────────────────────────────────
  allergies = signal('');
  pathologies = signal('');
  traitements = signal('');
  medecinContact = signal('');
  editMode = signal(false);
  readonly canEditSante = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );
  readonly canProposeSante = computed(
    () =>
      this.auth.hasRole('PARENT') &&
      !this.auth.hasRole('DIRECTEUR') &&
      !this.auth.hasRole('ADMIN') &&
      !this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('ATSEM'),
  );
  readonly canOpenEdit = computed(() => this.canEditSante() || this.canProposeSante());

  // ── États UI ───────────────────────────────────────────
  loading = signal(false);
  saving = signal(false);
  deciding = signal(false);
  error = signal<string | null>(null);
  readonly unavailable = signal<string[]>([]);
  success = signal<string | null>(null);

  // ── Vue dérivée ────────────────────────────────────────
  readonly selectedRow = computed<SanteRow | null>(() => {
    const id = this.selectedEleveId();
    if (!id) return null;
    return this.rows().find((r) => r.eleve._id === id) ?? null;
  });

  readonly filtered = computed<SanteRow[]>(() => {
    const q = this.search().trim().toLowerCase();
    const secId = this.filterSection();
    const fA = this.filterAllergies();
    const fP = this.filterPathologies();
    const fT = this.filterTraitements();
    const fM = this.filterMedecin();

    let list = this.rows();

    if (secId) list = list.filter((r) => r.section?._id === secId);
    list = this.applyTristate(list, fA, (r) => r.hasAllergies);
    list = this.applyTristate(list, fP, (r) => r.hasPathologies);
    list = this.applyTristate(list, fT, (r) => r.hasTraitements);
    list = this.applyTristate(list, fM, (r) => r.hasMedecin);

    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      list = list.filter((r) => tokens.every((tok) => r.searchBlob.includes(tok)));
    }

    const field = this.sortField();
    const asc = this.sortAsc() ? 1 : -1;
    return [...list].sort((a, b) => {
      if (field === 'nom') {
        return (
          `${a.eleve.nom} ${a.eleve.prenom}`.localeCompare(`${b.eleve.nom} ${b.eleve.prenom}`) * asc
        );
      }
      if (field === 'section') {
        const sa = a.section?.niveau ?? '';
        const sb = b.section?.niveau ?? '';
        const cmp = sa.localeCompare(sb);
        return (
          (cmp !== 0
            ? cmp
            : `${a.eleve.nom} ${a.eleve.prenom}`.localeCompare(
                `${b.eleve.nom} ${b.eleve.prenom}`,
              )) * asc
        );
      }
      // risques : tri descendant par défaut (plus de risques en haut)
      return (b.risques - a.risques) * asc;
    });
  });

  readonly stats = computed(() => {
    const all = this.rows();
    return {
      total: all.length,
      avecAllergies: all.filter((r) => r.hasAllergies).length,
      avecPathologies: all.filter((r) => r.hasPathologies).length,
      avecTraitements: all.filter((r) => r.hasTraitements).length,
      avecMedecin: all.filter((r) => r.hasMedecin).length,
    };
  });

  readonly hasActiveFilters = computed(
    () =>
      !!this.search().trim() ||
      !!this.filterSection() ||
      this.filterAllergies() !== 'all' ||
      this.filterPathologies() !== 'all' ||
      this.filterTraitements() !== 'all' ||
      this.filterMedecin() !== 'all',
  );

  // ── Cycle de vie ───────────────────────────────────────
  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.unavailable.set([]);
    this.rows.set([]);
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId).pipe(catchError(() => of<Section[]>([]))),
    }).subscribe({
      next: ({ eleves, sections }) => {
        this.sections.set(sections);
        if (eleves.length === 0) {
          this.rows.set([]);
          this.loading.set(false);
          return;
        }

        const sectionMap = new Map<string, Section>(sections.map((s) => [s._id, s]));

        forkJoin(
          eleves.map((e) =>
            this.santeApi
              .getSante(e._id)
              .pipe(catchError(() => of(this.canProposeSante() ? undefined : null))),
          ),
        )
          .pipe(finalize(() => this.loading.set(false)))
          .subscribe({
            next: (santes) => {
              // null est une fiche vierge. Une lecture en échec ne permet aucune correction.
              const unavailable: string[] = [];
              const rows = eleves.flatMap((eleve, i): SanteRow[] => {
                if (santes[i] === undefined) {
                  unavailable.push(eleve.prenom + ' ' + eleve.nom);
                  return [];
                }
                const sante = this.normalizeSante(santes[i]);
                const section = eleve.sectionId ? (sectionMap.get(eleve.sectionId) ?? null) : null;
                return [this.buildRow(eleve, section, sante)];
              });
              this.unavailable.set(unavailable);
              this.rows.set(rows);
              this.openDeepLinkedFicheIfAny();
            },
            error: () => this.error.set(this.ts.t('sante.erreurInfos')),
          });
      },
      error: () => {
        this.error.set(this.ts.t('presences.erreurEleves'));
        this.loading.set(false);
      },
    });
  }

  /** Ouvre directement la fiche d'un élève ciblé par `?eleve=<id>` (deep link notification). */
  private openDeepLinkedFicheIfAny(): void {
    const params = this.route.snapshot.queryParamMap;
    const eleveId = params.get('eleve') ?? params.get('eleveId');
    if (!eleveId) return;
    if (this.rows().some((r) => r.eleve._id === eleveId)) {
      this.openFiche(eleveId);
    }
  }

  // ── Helpers filtre ─────────────────────────────────────
  private applyTristate(list: SanteRow[], f: Tristate, pred: (r: SanteRow) => boolean): SanteRow[] {
    if (f === 'with') return list.filter(pred);
    if (f === 'without') return list.filter((r) => !pred(r));
    return list;
  }

  cycleTristate(current: Tristate): Tristate {
    return current === 'all' ? 'with' : current === 'with' ? 'without' : 'all';
  }

  tristateLabel(t: Tristate, withLabel: string): string {
    return t === 'with'
      ? `${withLabel}`
      : t === 'without'
        ? `Sans ${withLabel.toLowerCase()}`
        : `${withLabel} ?`;
  }

  toggleSort(field: SortField): void {
    if (this.sortField() === field) {
      this.sortAsc.set(!this.sortAsc());
    } else {
      this.sortField.set(field);
      this.sortAsc.set(field !== 'risques'); // risques : desc par défaut
    }
  }

  resetFilters(): void {
    this.search.set('');
    this.filterSection.set('');
    this.filterAllergies.set('all');
    this.filterPathologies.set('all');
    this.filterTraitements.set('all');
    this.filterMedecin.set('all');
  }

  // ── Navigation liste ⇄ fiche ───────────────────────────
  openFiche(eleveId: string): void {
    const row = this.rows().find((r) => r.eleve._id === eleveId);
    if (!row) return;
    this.selectedEleveId.set(eleveId);
    this.editMode.set(false);
    this.error.set(null);
    this.success.set(null);
    this.populateForm(row.sante);
    this.view.set('fiche');
  }

  backToList(): void {
    this.view.set('liste');
    this.error.set(null);
    this.selectedEleveId.set('');
    this.editMode.set(false);
    this.success.set(null);
  }

  // ── Édition ────────────────────────────────────────────
  enableEdit(): void {
    if (!this.canOpenEdit()) return;
    const row = this.selectedRow();
    if (row) this.populateForm(this.formSourceFor(row));
    this.editMode.set(true);
    this.success.set(null);
  }

  private populateForm(data: SanteDto): void {
    const sante = this.normalizeSante(data);
    this.allergies.set(sante.allergies ?? '');
    this.pathologies.set(sante.pathologies ?? '');
    this.traitements.set(sante.traitements ?? '');
    this.medecinContact.set(sante.medecinContact ?? '');
  }

  private formSourceFor(row: SanteRow): SanteDto {
    if (!this.canProposeSante() || !row.sante.demandeParent) return row.sante;
    return {
      ...row.sante,
      allergies: row.sante.demandeParent.allergies,
      pathologies: row.sante.demandeParent.pathologies,
      traitements: row.sante.demandeParent.traitements,
      medecinContact: row.sante.demandeParent.medecinContact,
    };
  }

  private normalizeSante(data: SanteDto | null | undefined): SanteDto {
    const demande = data?.demandeParent;
    return {
      allergies: data?.allergies ?? '',
      pathologies: data?.pathologies ?? '',
      traitements: data?.traitements ?? '',
      medecinContact: data?.medecinContact ?? '',
      updatedAt: data?.updatedAt ?? null,
      demandeParent: demande
        ? {
            allergies: demande.allergies ?? '',
            pathologies: demande.pathologies ?? '',
            traitements: demande.traitements ?? '',
            medecinContact: demande.medecinContact ?? '',
            submittedAt: demande.submittedAt ?? null,
            statut: 'en_attente',
          }
        : null,
    };
  }

  async saveSante(): Promise<void> {
    if (!this.canOpenEdit()) return;
    const eleveId = this.selectedEleveId();
    if (!eleveId) return;

    const officialUpdate = this.canEditSante();
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t(officialUpdate ? 'sante.confirmTitre' : 'sante.confirmDemandeParentTitre'),
      message: this.ts.t(
        officialUpdate ? 'sante.confirmMessage' : 'sante.confirmDemandeParentMessage',
      ),
    });
    if (!ok || this.selectedEleveId() !== eleveId || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    this.success.set(null);

    const dto: SanteDto = {
      allergies: this.allergies(),
      pathologies: this.pathologies(),
      traitements: this.traitements(),
      medecinContact: this.medecinContact(),
    };

    if (officialUpdate) {
      this.santeApi
        .updateSante(eleveId, dto)
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: (data) => {
            this.applySanteToRow(eleveId, this.normalizeSante(data));
            if (this.selectedEleveId() !== eleveId) return;
            this.success.set(this.ts.t('sante.succesSauvegarde'));
            this.editMode.set(false);
          },
          error: () => {
            if (this.selectedEleveId() === eleveId)
              this.error.set(this.ts.t('sante.erreurSauvegarde'));
          },
        });
      return;
    }

    this.santeApi
      .proposerCorrectionParent(eleveId, dto)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (demandeParent) => {
          this.applyDemandeParentToRow(eleveId, demandeParent);
          if (this.selectedEleveId() !== eleveId) return;
          this.success.set(this.ts.t('sante.succesDemandeParent'));
          this.editMode.set(false);
        },
        error: () => {
          if (this.selectedEleveId() === eleveId)
            this.error.set(this.ts.t('sante.erreurDemandeParent'));
        },
      });
  }

  async accepterDemande(): Promise<void> {
    if (!this.canEditSante()) return;
    const eleveId = this.selectedEleveId();
    if (!eleveId) return;

    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('sante.confirmAccepterTitre'),
      message: this.ts.t('sante.confirmAccepterMessage'),
    });
    if (!ok) return;

    this.deciding.set(true);
    this.error.set(null);
    this.success.set(null);
    this.santeApi
      .accepterDemandeParent(eleveId)
      .pipe(finalize(() => this.deciding.set(false)))
      .subscribe({
        next: (data) => {
          this.applySanteToRow(eleveId, this.normalizeSante(data));
          this.success.set(this.ts.t('sante.succesAccepterDemande'));
        },
        error: () => this.error.set(this.ts.t('sante.erreurAccepterDemande')),
      });
  }

  async rejeterDemande(): Promise<void> {
    if (!this.canEditSante()) return;
    const eleveId = this.selectedEleveId();
    if (!eleveId) return;

    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('sante.confirmRejeterTitre'),
      message: this.ts.t('sante.confirmRejeterMessage'),
    });
    if (!ok) return;

    this.deciding.set(true);
    this.error.set(null);
    this.success.set(null);
    this.santeApi
      .rejeterDemandeParent(eleveId)
      .pipe(finalize(() => this.deciding.set(false)))
      .subscribe({
        next: (data) => {
          this.applySanteToRow(eleveId, this.normalizeSante(data));
          this.success.set(this.ts.t('sante.succesRejeterDemande'));
        },
        error: () => this.error.set(this.ts.t('sante.erreurRejeterDemande')),
      });
  }

  private applySanteToRow(eleveId: string, sante: SanteDto): void {
    this.rows.update((list) =>
      list.map((row) =>
        row.eleve._id === eleveId ? this.buildRow(row.eleve, row.section, sante) : row,
      ),
    );
  }

  private applyDemandeParentToRow(
    eleveId: string,
    demandeParent: NonNullable<SanteDto['demandeParent']>,
  ): void {
    this.rows.update((list) =>
      list.map((row) => {
        if (row.eleve._id !== eleveId) return row;
        const sante = this.normalizeSante({
          ...row.sante,
          demandeParent,
        });
        return this.buildRow(row.eleve, row.section, sante);
      }),
    );
  }

  private buildRow(eleve: Eleve, section: Section | null, sante: SanteDto): SanteRow {
    const hasA = !!sante.allergies?.trim();
    const hasP = !!sante.pathologies?.trim();
    const hasT = !!sante.traitements?.trim();
    const hasM = !!sante.medecinContact?.trim();
    return {
      eleve,
      section,
      sante,
      hasAllergies: hasA,
      hasPathologies: hasP,
      hasTraitements: hasT,
      hasMedecin: hasM,
      risques: [hasA, hasP, hasT].filter(Boolean).length,
      searchBlob: this.buildSearchBlob(eleve, section, sante),
    };
  }

  private buildSearchBlob(eleve: Eleve, section: Section | null, sante: SanteDto): string {
    return [
      eleve.prenom,
      eleve.nom,
      section?.nom,
      section?.niveau,
      sante.allergies,
      sante.pathologies,
      sante.traitements,
      sante.medecinContact,
      sante.demandeParent?.allergies,
      sante.demandeParent?.pathologies,
      sante.demandeParent?.traitements,
      sante.demandeParent?.medecinContact,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }
}
