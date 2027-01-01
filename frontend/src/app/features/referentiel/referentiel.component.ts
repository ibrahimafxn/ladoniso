import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { RouterLink } from '@angular/router';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../shared/utils/smart-filter';
import { finalize } from 'rxjs';
import { ReferentielApiService, CompetenceRef } from '../../core/services/referentiel-api.service';
import {
  NIVEAU_TO_CYCLE,
  NIVEAUX_PAR_CYCLE,
  SectionsApiService,
  type CycleScolaire,
  type NiveauSection,
  type Section,
} from '../../core/services/sections-api.service';
import {
  DOMAINES_MATERNELLE,
  DOMAINES_PAR_CYCLE,
  type DomaineOption,
} from '../../core/constants/domaines';
import { SchoolsApiService, type TypeEtablissement } from '../../core/services/schools-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { CURRICULUM_ML } from '../../core/constants/curriculum-mali';

const CYCLES_PAR_TYPE: Record<TypeEtablissement, CycleScolaire[]> = {
  prescolaire: ['maternelle'],
  maternelle: ['maternelle'],
  maternelle_primaire: ['maternelle', 'primaire'],
  primaire: ['primaire'],
  college: ['college'],
  lycee: ['lycee'],
  mixte: ['maternelle', 'primaire', 'college', 'lycee'],
};

@Component({
  selector: 'app-referentiel',
  standalone: true,
  imports: [ListSort, SortHeader, RouterLink, ModuleBarComponent, CommonModule, PaginationComponent, ActionButtonDirective],
  templateUrl: './referentiel.component.html',
  styleUrls: ['./referentiel.component.scss'],
})
export class ReferentielComponent implements OnInit {
  private api = inject(ReferentielApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);

  private schoolsApi = inject(SchoolsApiService);
  private sectionsApi = inject(SectionsApiService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly paysEcole = signal<string | null>(null);
  readonly profilEcoleCharge = signal(false);
  readonly curriculumMali = CURRICULUM_ML;
  readonly ecoleMali = computed(() => this.paysEcole() === 'ML');
  readonly niveauxMali = computed(() =>
    this.curriculumMali.cycles.flatMap((cycle) => cycle.levels),
  );
  readonly niveauMaliSelectionne = signal<string>(
    CURRICULUM_ML.cycles[0].levels[0].code,
  );
  readonly rechercheMali = signal('');
  readonly gestionMatieres = computed(() => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'));

  changerNiveauMali(code: string): void {
    this.niveauMaliSelectionne.set(code);
    this.rechercheMali.set('');
  }
  readonly niveauMaliActif = computed(
    () =>
      this.niveauxMali().find(
        (niveau) => niveau.code === this.niveauMaliSelectionne(),
      ) ?? null,
  );
  readonly domainesMaliFiltres = computed(() => {
    const level = this.niveauMaliActif();
    const query = this.rechercheMali().trim().toLocaleLowerCase();
    if (!level) return [];
    return level.domains
      .map((domain) => ({
        ...domain,
        subjects: domain.subjects.filter((subject) =>
          `${subject.code} ${subject.name} ${domain.name}`
            .toLocaleLowerCase()
            .includes(query),
        ),
      }))
      .filter((domain) => domain.subjects.length > 0);
  });
  readonly nombreMatieresMali = computed(() =>
    this.niveauxMali().reduce(
      (count, level) =>
        count +
        level.domains.reduce(
          (domainCount, domain) => domainCount + domain.subjects.length,
          0,
        ),
      0,
    ),
  );
  readonly nombreMatieresMaliFiltrees = computed(() =>
    this.domainesMaliFiltres().reduce(
      (count, domain) => count + domain.subjects.length,
      0,
    ),
  );

  /** Type d'établissement de l'école (chargé en ngOnInit). */
  typeEtablissement = signal<TypeEtablissement | null>(null);

  /** Cycles autorisés pour ce type (ex: maternelle_primaire → ['maternelle','primaire']). */
  readonly allowedCycles = computed<CycleScolaire[]>(() => {
    const t = this.typeEtablissement();
    if (this.ecoleMali()) return [];
    return t
      ? (CYCLES_PAR_TYPE[t] ?? [])
      : ['maternelle', 'primaire', 'college', 'lycee'];
  });

  /** Niveaux autorisés (aplatissement des cycles). */
  readonly niveaux = computed<NiveauSection[]>(() =>
    this.allowedCycles().flatMap((c) => NIVEAUX_PAR_CYCLE[c]),
  );

  /** Domaines disponibles, dépendant du niveau sélectionné ou créé. */
  readonly domaines = computed<DomaineOption[]>(() => {
    const niv = this.newNiveau();
    if (niv) {
      const cycle = NIVEAU_TO_CYCLE[niv];
      return DOMAINES_PAR_CYCLE[cycle] ?? DOMAINES_MATERNELLE;
    }
    // Fusion de tous les domaines des cycles autorisés
    const seen = new Set<string>();
    const merged: DomaineOption[] = [];
    for (const c of this.allowedCycles()) {
      for (const d of DOMAINES_PAR_CYCLE[c]) {
        if (!seen.has(d.value)) {
          seen.add(d.value);
          merged.push(d);
        }
      }
    }
    return merged.length ? merged : DOMAINES_MATERNELLE;
  });

  filterNiveau = signal<NiveauSection | ''>('');
  searchQuery = signal('');
  refPage = signal(1);
  readonly PAGE_SIZE = 20;

  competences = signal<CompetenceRef[]>([]);
  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  seeding = signal(false);
  repairing = signal(false);
  resetting = signal(false);

  // Photos
  photoCompId = signal<string | null>(null);
  photoUrls = signal<Record<string, string>>({});
  uploadingPhoto = signal(false);

  // Form création — sélection d'une classe concrète (le niveau en est déduit)
  sections = signal<Section[]>([]);
  readonly classesOptions = computed<Section[]>(() => {
    const allowed = new Set<string>(this.niveaux());
    return this.sections()
      .filter((s) => s.active && allowed.has(s.niveau))
      .sort((a, b) => a.niveau.localeCompare(b.niveau) || a.nom.localeCompare(b.nom));
  });

  newClasseId = signal('');
  newNiveau = signal<NiveauSection | ''>('');
  newDomaine = signal('');
  newDomaineMode = signal<'select' | 'custom'>('select');
  newLibelle = signal('');
  newOrdre = signal(0);

  onClasseChange(classeId: string): void {
    this.newClasseId.set(classeId);
    const section = this.sections().find((s) => s._id === classeId);
    this.newNiveau.set(section?.niveau ?? '');
  }

  onDomaineSelectChange(value: string): void {
    if (value === '__new__') {
      this.newDomaineMode.set('custom');
      this.newDomaine.set('');
    } else {
      this.newDomaineMode.set('select');
      this.newDomaine.set(value);
    }
  }

  // Edition
  editId = signal<string | null>(null);
  editLibelle = signal('');
  editDomaine = signal('');
  editOrdre = signal(0);

  filtered = computed(() => {
    const allowed = new Set<string>(this.niveaux());
    const all = this.competences().filter((c) => allowed.has(c.niveau));
    const n = this.filterNiveau();
    const byNiveau = n ? all.filter((c) => c.niveau === n) : all;
    return smartFilter(byNiveau, this.searchQuery(), ['libelle', 'domaine']);
  });

  paged = computed(() => paginate(this.filtered(), this.refPage(), this.PAGE_SIZE));

  grouped = computed(() => {
    const map: Record<string, CompetenceRef[]> = {};
    for (const c of this.paged()) {
      const key = `${c.niveau} — ${c.domaine ?? 'Général'}`;
      if (!map[key]) map[key] = [];
      map[key].push(c);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  });

  onSearch(q: string): void {
    this.searchQuery.set(q);
    this.refPage.set(1);
  }
  onNiveauFilter(n: string): void {
    this.filterNiveau.set(n as NiveauSection | '');
    this.refPage.set(1);
  }

  ngOnInit(): void {
    this.schoolsApi.getMonEcole().subscribe({
      next: (ecole) => {
        this.paysEcole.set(ecole.pays?.trim().toUpperCase() ?? null);
        this.profilEcoleCharge.set(true);
        this.typeEtablissement.set(ecole.typeEtablissement);
        // Initialise le niveau par défaut sur le 1er niveau autorisé
        if (!this.newNiveau()) {
          const first = this.niveaux()[0];
          if (first) this.newNiveau.set(first);
        }
        if (ecole.pays?.trim().toUpperCase() === 'CI') {
          this.sectionsApi.getByEcole(this.ecoleId).subscribe({
            next: (sections) => {
              this.sections.set(sections);
              if (!this.newClasseId()) {
                const first = this.classesOptions()[0];
                if (first) this.onClasseChange(first._id);
              }
            },
            error: () => {},
          });
          this.load();
        }
      },
      error: () => {
        this.profilEcoleCharge.set(true);
        this.error.set("Impossible de déterminer le pays de l'établissement.");
      },
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getAll(this.ecoleId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.competences.set(data),
        error: () => this.error.set('Impossible de charger le référentiel.'),
      });
  }

  canEdit(): boolean {
    return (
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN')
    );
  }

  async create(): Promise<void> {
    const niveau = this.newNiveau();
    if (!this.newClasseId() || !niveau || !this.newLibelle().trim() || !this.newDomaine()) {
      this.error.set('Classe, libellé et domaine sont obligatoires.');
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: 'Ajouter une compétence',
      message: `Ajouter "${this.newLibelle()}" (${niveau} — ${this.newDomaine()}) ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);
    this.api
      .create({
        ecoleId: this.ecoleId,
        niveau,
        domaine: this.newDomaine().trim(),
        libelle: this.newLibelle().trim(),
        ordre: this.newOrdre(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Compétence ajoutée.');
          this.newLibelle.set('');
          this.newDomaine.set('');
          this.newDomaineMode.set('select');
          this.newOrdre.set(0);
          this.load();
        },
        error: () => this.error.set("Impossible d'ajouter la compétence."),
      });
  }

  startEdit(c: CompetenceRef): void {
    this.editId.set(c._id);
    this.editLibelle.set(c.libelle);
    this.editDomaine.set(c.domaine ?? '');
    this.editOrdre.set(c.ordre);
  }

  cancelEdit(): void {
    this.editId.set(null);
  }

  async saveEdit(): Promise<void> {
    const id = this.editId();
    if (!id) return;
    const ok = await this.confirmSvc.confirm({
      title: 'Modifier la compétence',
      message: 'Enregistrer les modifications ?',
    });
    if (!ok) return;

    this.loading.set(true);
    this.api
      .update(id, {
        libelle: this.editLibelle().trim(),
        domaine: this.editDomaine().trim() || undefined,
        ordre: this.editOrdre(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.editId.set(null);
          this.success.set('Compétence modifiée.');
          this.load();
        },
        error: () => this.error.set('Impossible de modifier la compétence.'),
      });
  }

  async resetSeedMenaCI(): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: '⚠️ Réinitialiser avec le référentiel MENA CI',
      message:
        "Cette action supprime TOUTES les compétences existantes et les remplace par le programme officiel du Ministère de l'Éducation Nationale de Côte d'Ivoire (TPS → GS). Les acquis élèves ne sont pas effacés. Confirmer ?",
      confirmLabel: 'Réinitialiser',
      type: 'danger',
    });
    if (!ok) return;
    this.resetting.set(true);
    this.api
      .resetSeedMenaCI(this.ecoleId)
      .pipe(finalize(() => this.resetting.set(false)))
      .subscribe({
        next: (res) => {
          const cyclesLabel = (res.cycles ?? []).join(', ') || '—';
          this.success.set(`✅ ${res.inserted} compétences MENA CI importées (${cyclesLabel}).`);
          this.load();
        },
        error: () => this.error.set('Erreur lors de la réinitialisation du référentiel.'),
      });
  }

  repairDomaines(): void {
    this.repairing.set(true);
    this.api
      .repairDomaines(this.ecoleId)
      .pipe(finalize(() => this.repairing.set(false)))
      .subscribe({
        next: (res) => this.success.set(`${res.fixed} acquis réparés (domaine rattaché).`),
        error: () => this.error.set('Erreur lors de la réparation des domaines.'),
      });
  }

  async seedReferentiel(): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Importer le référentiel standard',
      message:
        'Importer toutes les compétences maternelle (TPS, PS, MS, GS) ? Cette action ne modifie pas les compétences existantes.',
    });
    if (!ok) return;
    this.seeding.set(true);
    this.api
      .seed(this.ecoleId)
      .pipe(finalize(() => this.seeding.set(false)))
      .subscribe({
        next: (res) => {
          if (res.skipped) {
            this.success.set(`Le référentiel contient déjà ${res.count} compétences.`);
          } else {
            this.success.set(`${res.inserted} compétences importées avec succès.`);
            this.load();
          }
        },
        error: () => this.error.set("Impossible d'importer le référentiel."),
      });
  }

  togglePhotoPanel(c: CompetenceRef): void {
    if (this.photoCompId() === c._id) {
      this.photoCompId.set(null);
    } else {
      this.photoCompId.set(c._id);
      this.loadPhotoUrls(c);
    }
  }

  loadPhotoUrls(c: CompetenceRef): void {
    const paths = c.photos ?? [];
    if (paths.length === 0) return;
    const current = { ...this.photoUrls() };
    for (const p of paths) {
      if (current[p]) continue;
      this.api.getPhotoUrl(c._id, p).subscribe((res) => {
        this.photoUrls.update((m) => ({ ...m, [p]: res.url }));
      });
    }
  }

  onPhotoFileChange(event: Event, c: CompetenceRef): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.uploadingPhoto.set(true);
    this.api.addPhoto(c._id, file).subscribe({
      next: (res) => {
        this.uploadingPhoto.set(false);
        this.competences.update((list) =>
          list.map((x) => (x._id === c._id ? { ...x, photos: res.photos } : x)),
        );
        const updated = this.competences().find((x) => x._id === c._id);
        if (updated) this.loadPhotoUrls(updated);
      },
      error: () => {
        this.uploadingPhoto.set(false);
        this.error.set('Erreur upload photo.');
      },
    });
  }

  async removePhoto(c: CompetenceRef, path: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer la photo',
      message: 'Supprimer cette photo ?',
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.api.removePhoto(c._id, path).subscribe({
      next: (res) => {
        this.competences.update((list) =>
          list.map((x) => (x._id === c._id ? { ...x, photos: res.photos } : x)),
        );
        this.photoUrls.update((m) => {
          const copy = { ...m };
          delete copy[path];
          return copy;
        });
      },
      error: () => this.error.set('Erreur suppression photo.'),
    });
  }

  async remove(c: CompetenceRef): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer la compétence',
      message: `Supprimer "${c.libelle}" ?`,
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;

    this.loading.set(true);
    this.api
      .remove(c._id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Compétence supprimée.');
          this.load();
        },
        error: (err) => {
          const msg: string = err?.error?.message ?? '';
          this.error.set(msg.includes('acquis') ? msg : 'Impossible de supprimer la compétence.');
        },
      });
  }
}
