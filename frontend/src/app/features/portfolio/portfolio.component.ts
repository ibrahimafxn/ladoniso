import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../shared/utils/smart-filter';
import { PortfolioApiService, PortfolioItem } from '../../core/services/portfolio-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ReferentielApiService, CompetenceRef } from '../../core/services/referentiel-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { DOMAINES_MATERNELLE } from '../../core/constants/domaines';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

export const SMILEYS = [
  { value: 1, emoji: '😕', label: 'Pas encore' },
  { value: 2, emoji: '🙂', label: 'En cours' },
  { value: 3, emoji: '😄', label: 'Acquis' },
];

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, PaginationComponent, ActionButtonDirective],
  templateUrl: './portfolio.component.html',
  styleUrl: './portfolio.component.scss',
})
export class PortfolioComponent implements OnInit {
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }
  private portfolioApi = inject(PortfolioApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private referentielApi = inject(ReferentielApiService);
  private confirmSvc = inject(ConfirmService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly isParent = computed(
    () =>
      this.auth.hasRole('PARENT') &&
      !this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('DIRECTEUR'),
  );
  readonly canValidate = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );

  // Données
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  items = signal<PortfolioItem[]>([]);
  competences = signal<CompetenceRef[]>([]);

  // Sélection
  selectedEleveId = signal('');

  // Formulaire upload
  newTitre = signal('');
  newDomaine = signal('');
  newCommentaire = signal('');
  newNiveauEleve = signal<number | null>(null);
  newCompetenceIds = signal<string[]>([]);
  selectedFile = signal<File | null>(null);
  filePreviewUrl = signal<string | null>(null);

  // UI
  loading = signal(false);
  uploading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);
  activeFilter = signal<string>('');
  searchQuery = signal('');
  portfolioPage = signal(1);
  readonly PAGE_SIZE = 9;

  readonly domaines = DOMAINES_MATERNELLE;
  readonly smileys = SMILEYS;

  // Compétences filtrées selon le domaine sélectionné dans le form
  readonly competencesFiltrees = computed(() => {
    const d = this.newDomaine();
    if (!d) return [];
    return this.competences().filter((c) => c.domaine === d);
  });

  // Items filtrés selon le filtre actif + recherche
  readonly itemsFiltres = computed(() => {
    const f = this.activeFilter();
    const byDomaine = f ? this.items().filter((i) => i.domaine === f) : this.items();
    return smartFilter(byDomaine, this.searchQuery(), [
      'titre',
      'domaine',
      'commentaireEnseignant',
    ]);
  });

  readonly itemsPaged = computed(() =>
    paginate(this.itemsFiltres(), this.portfolioPage(), this.PAGE_SIZE),
  );

  onSearch(q: string): void {
    this.searchQuery.set(q);
    this.portfolioPage.set(1);
  }
  setFilter(f: string): void {
    this.activeFilter.set(f);
    this.portfolioPage.set(1);
  }

  ngOnInit(): void {
    this.loading.set(true);
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId).pipe(catchError(() => of<Section[]>([]))),
      competences: this.referentielApi
        .getAll(this.ecoleId)
        .pipe(catchError(() => of<CompetenceRef[]>([]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections, competences }) => {
          this.eleves.set(eleves);
          this.sections.set(sections);
          this.competences.set(competences);
          // Auto-sélectionner le premier enfant pour les parents
          if (this.isParent() && eleves.length > 0 && !this.selectedEleveId()) {
            this.selectEleve(eleves[0]._id);
          }
        },
        error: () => this.error.set('Impossible de charger les données.'),
      });
  }

  sectionLabel(eleve: Eleve): string {
    if (!eleve.sectionId) return '';
    const s = this.sections().find((sec) => sec._id === eleve.sectionId);
    return s ? ` — ${s.nom}` : '';
  }

  selectEleve(eleveId: string): void {
    this.selectedEleveId.set(eleveId);
    this.activeFilter.set('');
    this.loadPortfolio();
  }

  loadPortfolio(): void {
    const id = this.selectedEleveId();
    if (!id) return;
    this.loading.set(true);
    this.error.set(null);
    this.portfolioApi
      .getByEleve(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.items.set(data),
        error: () => this.error.set('Impossible de charger le portfolio.'),
      });
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.selectedFile.set(file);
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => this.filePreviewUrl.set(e.target?.result as string);
      reader.readAsDataURL(file);
    } else {
      this.filePreviewUrl.set(null);
    }
  }

  toggleCompetence(id: string): void {
    const current = this.newCompetenceIds();
    if (current.includes(id)) {
      this.newCompetenceIds.set(current.filter((c) => c !== id));
    } else {
      this.newCompetenceIds.set([...current, id]);
    }
  }

  setNiveau(n: number): void {
    this.newNiveauEleve.set(this.newNiveauEleve() === n ? null : n);
  }

  async uploadFile(): Promise<void> {
    const file = this.selectedFile();
    const eleveId = this.selectedEleveId();
    if (!file || !eleveId || !this.newTitre()) return;

    const ok = await this.confirmSvc.confirm({
      title: 'Ajouter au portfolio',
      message: `Ajouter "${this.newTitre()}" au portfolio ?`,
    });
    if (!ok) return;

    this.uploading.set(true);
    this.error.set(null);
    this.success.set(null);

    this.portfolioApi
      .upload(eleveId, this.ecoleId, file, {
        titre: this.newTitre(),
        domaine: this.newDomaine() || undefined,
        competenceIds: this.newCompetenceIds(),
        commentaireEnseignant: this.newCommentaire() || undefined,
        niveauEleve: this.newNiveauEleve() ?? undefined,
      })
      .pipe(finalize(() => this.uploading.set(false)))
      .subscribe({
        next: () => {
          this.success.set('Ajouté au portfolio.');
          this.resetForm();
          this.loadPortfolio();
        },
        error: () => this.error.set("Impossible d'uploader le fichier."),
      });
  }

  async deleteItem(id: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: 'Supprimer du portfolio',
      message: 'Supprimer définitivement cet élément ?',
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    this.portfolioApi.deleteItem(id).subscribe({
      next: () => this.items.update((items) => items.filter((i) => i._id !== id)),
      error: () => this.error.set("Impossible de supprimer l'élément."),
    });
  }

  async validateItem(item: PortfolioItem, statut: 'valide' | 'rejete'): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: statut === 'valide' ? 'Valider la réalisation' : 'Rejeter la réalisation',
      message:
        statut === 'valide'
          ? `Valider "${item.titre}" pour publication dans le journal de vie ?`
          : `Rejeter "${item.titre}" ?`,
      confirmLabel: statut === 'valide' ? 'Valider' : 'Rejeter',
      type: statut === 'valide' ? 'primary' : 'danger',
    });
    if (!ok) return;
    this.portfolioApi.validateItem(item._id, statut).subscribe({
      next: (updated) => {
        this.items.update((items) =>
          items.map((current) => (current._id === updated._id ? updated : current)),
        );
        this.success.set(statut === 'valide' ? 'Réalisation validée.' : 'Réalisation rejetée.');
      },
      error: () => this.error.set('Validation impossible.'),
    });
  }

  validationLabel(item: PortfolioItem): string {
    const statut = item.statutValidation ?? 'en_attente';
    return statut === 'valide'
      ? 'Validé direction'
      : statut === 'rejete'
        ? 'Rejeté'
        : statut === 'brouillon'
          ? 'Brouillon'
          : 'En attente direction';
  }

  domaineInfo(value: string | null) {
    return DOMAINES_MATERNELLE.find((d) => d.value === value) ?? null;
  }

  smileyInfo(niveau: number | null) {
    return SMILEYS.find((s) => s.value === niveau) ?? null;
  }

  isImage(item: PortfolioItem) {
    return item.typeFichier === 'image';
  }
  isAudio(item: PortfolioItem) {
    return item.typeFichier === 'audio';
  }
  isVideo(item: PortfolioItem) {
    return item.typeFichier === 'video';
  }
  isDocument(item: PortfolioItem) {
    return item.typeFichier === 'document';
  }

  private resetForm(): void {
    this.newTitre.set('');
    this.newDomaine.set('');
    this.newCommentaire.set('');
    this.newNiveauEleve.set(null);
    this.newCompetenceIds.set([]);
    this.selectedFile.set(null);
    this.filePreviewUrl.set(null);
  }
}
