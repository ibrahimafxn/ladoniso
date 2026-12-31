import { classLabel } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Eleve, ElevesApiService } from '../../core/services/eleves-api.service';
import { Section, SectionsApiService } from '../../core/services/sections-api.service';
import {
  UtilisateursApiService,
  UtilisateurStaff,
} from '../../core/services/utilisateurs-api.service';
import {
  ActiviteExtraScolaire,
  CategorieActiviteExtraScolaire,
  CreneauActiviteExtraScolaire,
  ExtraScolaireApiService,
  ExtraScolaireDashboard,
  InscriptionActiviteExtraScolaire,
  StatutActiviteExtraScolaire,
} from '../../core/services/extra-scolaire-api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { formatDateNumerique } from '../../shared/utils/date-format';

const CATEGORIES: Array<{ value: CategorieActiviteExtraScolaire; label: string }> = [
  { value: 'sport', label: 'Sport' },
  { value: 'langue', label: 'Langue' },
  { value: 'culture', label: 'Culture' },
  { value: 'art', label: 'Art' },
  { value: 'science', label: 'Science' },
  { value: 'religion', label: 'Religion' },
  { value: 'autre', label: 'Autre' },
];

const CATEGORY_META: Record<CategorieActiviteExtraScolaire, { icon: string; color: string }> = {
  sport: { icon: '⚽', color: '#16a34a' },
  langue: { icon: '🗣️', color: '#0284c7' },
  culture: { icon: '🎭', color: '#7c3aed' },
  art: { icon: '🎨', color: '#db2777' },
  science: { icon: '🔬', color: '#0891b2' },
  religion: { icon: '📖', color: '#b45309' },
  autre: { icon: '✨', color: '#64748b' },
};

const ACTIVITY_COLOR_SATURATION = 68;
const ACTIVITY_COLOR_LIGHTNESS = 37;
const GOLDEN_ANGLE = 137.508;

const JOURS_PLANNING = {
  Lun: 'Lundi', Mar: 'Mardi', Mer: 'Mercredi', Jeu: 'Jeudi',
  Ven: 'Vendredi', Sam: 'Samedi', Dim: 'Dimanche',
};

type PlanningDay = {
  jour: string;
  libelle: string;
  items: { activite: ActiviteExtraScolaire; creneau: CreneauActiviteExtraScolaire }[];
};

@Component({
  selector: 'app-extra-scolaire',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './extra-scolaire.component.html',
  styleUrl: './extra-scolaire.component.scss',
})
export class ExtraScolaireComponent implements OnInit {
  private api = inject(ExtraScolaireApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private utilisateursApi = inject(UtilisateursApiService);
  private auth = inject(AuthService);
  private confirm = inject(ConfirmService);
  private readonly activiteColorCache = new Map<string, string>();
  private activitesRequestId = 0;
  private dashboardRequestId = 0;
  private activitesActivesRequestId = 0;
  private inscriptionsRequestId = 0;
  private elevesRequestId = 0;
  private sectionsRequestId = 0;
  private responsablesRequestId = 0;

  readonly categories = CATEGORIES;
  readonly statuts: StatutActiviteExtraScolaire[] = ['active', 'suspendue', 'archivee'];
  readonly joursOptions = Object.keys(JOURS_PLANNING);
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  activites = signal<ActiviteExtraScolaire[]>([]);
  /* Activités actives, non filtrées par les contrôles de recherche — sert
     uniquement au calcul du KPI "revenu potentiel", pour qu'il reste stable
     quand on change le filtre de statut/catégorie de la liste principale. */
  activitesActives = signal<ActiviteExtraScolaire[]>([]);
  inscriptions = signal<InscriptionActiviteExtraScolaire[]>([]);
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  /** Comptes Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE de l'école — pour l'affectation. */
  responsables = signal<UtilisateurStaff[]>([]);
  dashboard = signal<ExtraScolaireDashboard | null>(null);
  selectedActivite = signal<ActiviteExtraScolaire | null>(null);
  loading = signal(false);
  inscriptionsLoading = signal(false);
  saving = signal(false);
  enrolling = signal(false);
  archivingId = signal<string | null>(null);
  removingInscriptionId = signal<string | null>(null);
  error = signal<string | null>(null);
  inscriptionsError = signal<string | null>(null);

  activeTab = signal<'planning' | 'activites'>('planning');

  filtreRecherche = signal('');
  filtreCategorie = signal<CategorieActiviteExtraScolaire | ''>('');
  filtreStatut = signal<StatutActiviteExtraScolaire | ''>('active');

  showForm = signal(false);
  editingId = signal<string | null>(null);
  newEleveId = signal('');
  newNotes = signal('');

  form = {
    nom: '',
    categorie: 'sport' as CategorieActiviteExtraScolaire,
    description: '',
    lieu: '',
    encadrant: '',
    responsableId: '',
    jours: [] as string[],
    creneaux: [
      { jour: 'Lun', heureDebut: '08:00', heureFin: '12:00' },
    ] as CreneauActiviteExtraScolaire[],
    heureDebut: '',
    heureFin: '',
    capacite: 30,
    cout: 0,
    statut: 'active' as StatutActiviteExtraScolaire,
  };

  readonly availableEleves = computed(() => {
    const enrolled = new Set(
      this.inscriptions().map((inscription) =>
        typeof inscription.eleveId === 'string' ? inscription.eleveId : inscription.eleveId._id,
      ),
    );
    return this.eleves().filter((eleve) => eleve.actif !== false && !enrolled.has(eleve._id));
  });

  /** Emploi du temps hebdomadaire : chaque activité peut apparaître sur plusieurs jours. */
  readonly planning = computed<PlanningDay[]>(() => {
    const parJour = new Map<string, PlanningDay['items']>(
      this.joursOptions.map((jour) => [jour, []]),
    );
    for (const activite of this.activites()) {
      for (const creneau of this.resolveCreneaux(activite)) {
        parJour.get(creneau.jour)?.push({ activite, creneau });
      }
    }
    for (const items of parJour.values()) {
      items.sort((a, b) => a.creneau.heureDebut.localeCompare(b.creneau.heureDebut));
    }
    return Object.entries(JOURS_PLANNING).map(([jour, libelle]) => ({
      jour, libelle, items: parJour.get(jour) ?? [],
    }));
  });

  /** Somme (coût × inscrits) des activités actives — indicateur financier. */
  readonly revenuPotentiel = computed(() =>
    this.activitesActives().reduce((sum, a) => sum + (a.cout ?? 0) * (a.inscritsCount ?? 0), 0),
  );

  readonly canInscrire = computed(() => {
    const activite = this.selectedActivite();
    return (
      !!activite &&
      activite.statut === 'active' &&
      !!this.newEleveId() &&
      !this.enrolling() &&
      !this.inscriptionsLoading()
    );
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    if (!this.hasEcoleContext()) return;
    this.loadActivites();
    this.loadDashboard();
    this.loadActivitesActives();
    this.loadReferenceData();
  }

  loadActivites(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.activitesRequestId;
    const filters = {
      statut: this.filtreStatut(),
      categorie: this.filtreCategorie(),
      q: this.filtreRecherche().trim(),
    };
    this.loading.set(true);
    this.error.set(null);

    this.api.getActivites(filters).subscribe({
      next: (activites) => {
        if (requestId !== this.activitesRequestId || !this.sameFilters(filters)) return;

        this.activites.set(activites);
        const selected = this.selectedActivite();
        if (selected) {
          const nextSelected = activites.find((a) => a._id === selected._id) ?? null;
          if (nextSelected) {
            this.selectedActivite.set(nextSelected);
          } else {
            this.clearSelectedActivite();
          }
        }
        this.loading.set(false);
      },
      error: () => {
        if (requestId !== this.activitesRequestId) return;
        this.activites.set([]);
        this.clearSelectedActivite();
        this.error.set('Impossible de charger les activités extra-scolaires.');
        this.loading.set(false);
      },
    });
  }

  loadDashboard(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.dashboardRequestId;
    this.api.dashboard().subscribe({
      next: (stats) => {
        if (requestId !== this.dashboardRequestId) return;
        this.dashboard.set(stats);
      },
      error: () => {
        if (requestId !== this.dashboardRequestId) return;
        this.dashboard.set(null);
        this.error.set('Impossible de charger le tableau de bord extra-scolaire.');
      },
    });
  }

  loadActivitesActives(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.activitesActivesRequestId;
    this.api.getActivites({ statut: 'active' }).subscribe({
      next: (list) => {
        if (requestId !== this.activitesActivesRequestId) return;
        this.activitesActives.set(list);
      },
      error: () => {
        if (requestId !== this.activitesActivesRequestId) return;
        this.activitesActives.set([]);
      },
    });
  }

  loadReferenceData(): void {
    if (!this.hasEcoleContext()) return;

    this.loadEleves();
    if (!this.sections().length) {
      this.loadSections();
    }
    if (!this.responsables().length) {
      this.loadResponsables();
    }
  }

  loadEleves(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.elevesRequestId;
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (eleves) => {
        if (requestId !== this.elevesRequestId) return;
        this.eleves.set(eleves);
      },
      error: () => {
        if (requestId !== this.elevesRequestId) return;
        this.eleves.set([]);
        this.error.set('Impossible de charger la liste des élèves.');
      },
    });
  }

  loadSections(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.sectionsRequestId;
    this.sectionsApi.getByEcole(this.ecoleId).subscribe({
      next: (sections) => {
        if (requestId !== this.sectionsRequestId) return;
        this.sections.set(sections);
      },
      error: () => {
        if (requestId !== this.sectionsRequestId) return;
        this.sections.set([]);
      },
    });
  }

  loadResponsables(): void {
    if (!this.hasEcoleContext()) return;

    const requestId = ++this.responsablesRequestId;
    this.utilisateursApi.list('RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE').subscribe({
      next: (list) => {
        if (requestId !== this.responsablesRequestId) return;
        this.responsables.set(list);
      },
      error: () => {
        if (requestId !== this.responsablesRequestId) return;
        this.responsables.set([]);
      },
    });
  }

  openFromPlanning(activite: ActiviteExtraScolaire): void {
    this.activeTab.set('activites');
    this.selectActivite(activite);
  }

  setFiltreRecherche(value: string): void {
    this.filtreRecherche.set(value);
    this.loadActivites();
  }

  setFiltreCategorie(value: string): void {
    this.filtreCategorie.set(
      this.categories.some((categorie) => categorie.value === value)
        ? (value as CategorieActiviteExtraScolaire)
        : '',
    );
    this.loadActivites();
  }

  setFiltreStatut(value: string): void {
    this.filtreStatut.set(
      this.statuts.includes(value as StatutActiviteExtraScolaire)
        ? (value as StatutActiviteExtraScolaire)
        : '',
    );
    this.loadActivites();
  }

  selectActivite(activite: ActiviteExtraScolaire): void {
    this.selectedActivite.set(activite);
    this.newEleveId.set('');
    this.newNotes.set('');
    this.loadInscriptions(activite._id);
  }

  startCreate(): void {
    if (this.saving()) return;
    this.resetForm();
    this.error.set(null);
    this.showForm.set(true);
  }

  toggleForm(): void {
    if (this.saving()) return;
    if (this.showForm()) {
      this.showForm.set(false);
      this.resetForm();
      return;
    }
    this.startCreate();
  }

  startEdit(activite: ActiviteExtraScolaire): void {
    if (this.saving()) return;
    const creneaux = this.resolveCreneaux(activite);
    this.editingId.set(activite._id);
    this.form = {
      nom: activite.nom,
      categorie: activite.categorie,
      description: activite.description ?? '',
      lieu: activite.lieu ?? '',
      encadrant: activite.encadrant ?? '',
      responsableId: activite.responsableId ?? '',
      jours: [...(activite.jours ?? [])],
      creneaux: creneaux.length
        ? creneaux
        : [{ jour: 'Lun', heureDebut: '08:00', heureFin: '12:00' }],
      heureDebut: '',
      heureFin: '',
      capacite: activite.capacite,
      cout: activite.cout,
      statut: activite.statut,
    };
    this.showForm.set(true);
  }

  toggleJour(jour: string): void {
    this.addCreneau(jour);
  }

  addCreneau(jour = 'Lun'): void {
    if (this.form.creneaux.length >= 14) {
      this.error.set('Une activité ne peut pas dépasser 14 créneaux.');
      return;
    }
    this.form.creneaux = [...this.form.creneaux, { jour, heureDebut: '08:00', heureFin: '12:00' }];
  }

  removeCreneau(index: number): void {
    if (this.form.creneaux.length <= 1) return;
    this.form.creneaux = this.form.creneaux.filter((_, i) => i !== index);
  }

  updateCreneau(index: number, field: keyof CreneauActiviteExtraScolaire, value: string): void {
    this.form.creneaux = this.form.creneaux.map((creneau, i) =>
      i === index ? { ...creneau, [field]: value } : creneau,
    );
  }

  async saveActivite(): Promise<void> {
    const payload = this.buildActivitePayload();
    if (!payload || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);

    try {
      const id = this.editingId();
      if (id) {
        // statut n'est acceptable que sur la mise à jour — CreateActiviteExtraScolaireDto
        // ne le whiteliste pas, et le rejette (400) si on l'envoie à la création.
        await firstValueFrom(this.api.updateActivite(id, { ...payload, statut: this.form.statut }));
      } else {
        await firstValueFrom(this.api.createActivite(payload));
      }
      this.showForm.set(false);
      this.resetForm();
      this.load();
    } catch (err: unknown) {
      this.error.set(this.apiErrorMessage(err, "L'activité n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  async archive(activite: ActiviteExtraScolaire): Promise<void> {
    if (this.archivingId()) return;
    const ok = await this.confirm.confirm({
      title: 'Archiver l’activité',
      message: `Archiver "${activite.nom}" ? Les inscriptions actives seront conservées dans l'historique.`,
      confirmLabel: 'Archiver',
      type: 'danger',
    });
    if (!ok) return;

    this.archivingId.set(activite._id);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.archiveActivite(activite._id));
      if (this.selectedActivite()?._id === activite._id) this.clearSelectedActivite();
      this.load();
    } catch (err: unknown) {
      this.error.set(this.apiErrorMessage(err, "L'activité n'a pas pu être archivée."));
    } finally {
      if (this.archivingId() === activite._id) this.archivingId.set(null);
    }
  }

  async inscrire(): Promise<void> {
    const activite = this.selectedActivite();
    const eleveId = this.newEleveId();
    if (!activite || activite.statut !== 'active' || !eleveId || this.enrolling()) return;

    this.enrolling.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.inscrireEleve(activite._id, eleveId, this.newNotes().trim()));
      this.newEleveId.set('');
      this.newNotes.set('');
      if (this.selectedActivite()?._id === activite._id) this.loadInscriptions(activite._id);
      this.loadActivites();
      this.loadDashboard();
      this.loadActivitesActives();
    } catch (err: unknown) {
      this.error.set(this.apiErrorMessage(err, "L'élève n'a pas pu être inscrit."));
    } finally {
      this.enrolling.set(false);
    }
  }

  async retirer(inscription: InscriptionActiviteExtraScolaire): Promise<void> {
    const activite = this.selectedActivite();
    if (!activite || this.removingInscriptionId()) return;
    const eleve = this.eleveFromInscription(inscription);
    const ok = await this.confirm.confirm({
      title: 'Retirer un élève',
      message: `Retirer ${eleve} de "${activite.nom}" ?`,
      confirmLabel: 'Retirer',
      type: 'danger',
    });
    if (!ok) return;
    const eleveId =
      typeof inscription.eleveId === 'string' ? inscription.eleveId : inscription.eleveId._id;

    this.removingInscriptionId.set(inscription._id);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.retirerEleve(activite._id, eleveId));
      if (this.selectedActivite()?._id === activite._id) this.loadInscriptions(activite._id);
      this.loadActivites();
      this.loadDashboard();
      this.loadActivitesActives();
    } catch (err: unknown) {
      this.error.set(this.apiErrorMessage(err, "L'inscription n'a pas pu être retirée."));
    } finally {
      if (this.removingInscriptionId() === inscription._id) this.removingInscriptionId.set(null);
    }
  }

  labelCategorie(value: CategorieActiviteExtraScolaire): string {
    return this.categories.find((categorie) => categorie.value === value)?.label ?? value;
  }

  categorieMeta(value: CategorieActiviteExtraScolaire): { icon: string; color: string } {
    return CATEGORY_META[value] ?? CATEGORY_META['autre'];
  }

  activiteColor(activite: ActiviteExtraScolaire): string {
    const key = activite._id || activite.nom || activite.categorie;
    const cached = this.activiteColorCache.get(key);
    if (cached) return cached;

    const hue = Math.round((this.hashString(key) * GOLDEN_ANGLE) % 360);
    const color = `hsl(${hue} ${ACTIVITY_COLOR_SATURATION}% ${ACTIVITY_COLOR_LIGHTNESS}%)`;
    this.activiteColorCache.set(key, color);
    return color;
  }

  formatFCFA(n: number): string {
    const amount = Number.isFinite(n) ? n : 0;
    return `${amount.toLocaleString('fr-FR')} FCFA`;
  }

  fillPct(activite: ActiviteExtraScolaire): number {
    if (!activite.capacite || !Number.isFinite(activite.capacite)) return 0;
    const inscrits = activite.inscritsCount ?? 0;
    if (!Number.isFinite(inscrits)) return 0;
    return Math.max(0, Math.min(100, Math.round((inscrits / activite.capacite) * 100)));
  }

  pct(value: number): number {
    return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
  }

  formatCreneaux(activite: ActiviteExtraScolaire): string {
    const creneaux = this.resolveCreneaux(activite);
    if (!creneaux.length) return 'Créneaux à préciser';
    return creneaux
      .map((creneau) => `${creneau.jour} ${creneau.heureDebut}-${creneau.heureFin}`)
      .join(' · ');
  }

  eleveFromInscription(inscription: InscriptionActiviteExtraScolaire): string {
    if (typeof inscription.eleveId === 'string') {
      const eleve = this.eleves().find((e) => e._id === inscription.eleveId);
      return eleve ? this.eleveLabel(eleve) : inscription.eleveId;
    }
    return this.eleveLabel(inscription.eleveId);
  }

  /** "JJ-MM-AAAA - Prénom Nom · Classe (Niveau)" — classe omise si l'élève n'en a pas. */
  eleveLabel(eleve: Pick<Eleve, 'prenom' | 'nom' | 'sectionId' | 'dateNaissance'>): string {
    const classe = this.sectionLabel(eleve.sectionId);
    const naissance = formatDateNumerique(eleve.dateNaissance, '');
    const nom = naissance
      ? `${naissance} - ${eleve.prenom} ${eleve.nom}`
      : `${eleve.prenom} ${eleve.nom}`;
    return classe ? `${nom} · ${classe}` : nom;
  }

  private sectionLabel(sectionId?: string | null): string | null {
    if (!sectionId) return null;
    const section = this.sections().find((s) => s._id === sectionId);
    return section ? classLabel(section) : null;
  }

  private resetForm(): void {
    this.editingId.set(null);
    this.form = {
      nom: '',
      categorie: 'sport',
      description: '',
      lieu: '',
      encadrant: '',
      responsableId: '',
      jours: [],
      creneaux: [{ jour: 'Lun', heureDebut: '08:00', heureFin: '12:00' }],
      heureDebut: '',
      heureFin: '',
      capacite: 30,
      cout: 0,
      statut: 'active',
    };
  }

  isFormValid(): boolean {
    return !!this.validateActiviteForm(false);
  }

  private buildActivitePayload() {
    return this.validateActiviteForm(true);
  }

  private validateActiviteForm(writeError: boolean) {
    const nom = this.form.nom.trim();
    const capacite = Number(this.form.capacite);
    const cout = Number(this.form.cout);
    const creneaux = this.form.creneaux
      .map((creneau) => ({
        jour: creneau.jour?.trim(),
        heureDebut: creneau.heureDebut?.trim(),
        heureFin: creneau.heureFin?.trim(),
      }))
      .filter((creneau) => creneau.jour || creneau.heureDebut || creneau.heureFin);

    const fail = (message: string) => {
      if (writeError) this.error.set(message);
      return null;
    };

    if (!nom) return fail('Le nom de l’activité est requis.');
    if (!Number.isInteger(capacite) || capacite < 1 || capacite > 500) {
      return fail('La capacité doit être comprise entre 1 et 500.');
    }
    if (!Number.isFinite(cout) || cout < 0) {
      return fail('Le coût doit être un montant positif ou nul.');
    }
    if (creneaux.length === 0) return fail('Ajoutez au moins un créneau horaire.');
    if (creneaux.length > 14) return fail('Une activité ne peut pas dépasser 14 créneaux.');

    for (const creneau of creneaux) {
      if (
        !creneau.jour ||
        !this.joursOptions.includes(creneau.jour) ||
        !creneau.heureDebut ||
        !creneau.heureFin
      ) {
        return fail(
          'Chaque créneau doit indiquer un jour, une heure de début et une heure de fin.',
        );
      }
      if (creneau.heureDebut >= creneau.heureFin) {
        return fail(`Le créneau ${creneau.jour} doit finir après son heure de début.`);
      }
    }

    return {
      nom,
      categorie: this.form.categorie,
      description: this.form.description.trim(),
      lieu: this.form.lieu.trim(),
      encadrant: this.form.encadrant.trim(),
      responsableId: this.form.responsableId || null,
      jours: this.uniqueJours(creneaux),
      creneaux,
      capacite,
      cout,
    };
  }

  private resolveCreneaux(activite: ActiviteExtraScolaire): CreneauActiviteExtraScolaire[] {
    if (activite.creneaux?.length) return activite.creneaux.map((creneau) => ({ ...creneau }));
    if (activite.jours?.length && activite.heureDebut && activite.heureFin) {
      return activite.jours.map((jour) => ({
        jour,
        heureDebut: activite.heureDebut ?? '',
        heureFin: activite.heureFin ?? '',
      }));
    }
    return [];
  }

  private uniqueJours(creneaux: CreneauActiviteExtraScolaire[]): string[] {
    return Array.from(new Set(creneaux.map((creneau) => creneau.jour).filter(Boolean)));
  }

  private loadInscriptions(activiteId: string): void {
    if (this.selectedActivite()?._id !== activiteId) return;

    const requestId = ++this.inscriptionsRequestId;
    this.inscriptions.set([]);
    this.inscriptionsLoading.set(true);
    this.inscriptionsError.set(null);
    this.api.getInscriptions(activiteId).subscribe({
      next: (list) => {
        if (
          requestId !== this.inscriptionsRequestId ||
          this.selectedActivite()?._id !== activiteId
        ) {
          return;
        }
        this.inscriptions.set(list);
        this.inscriptionsLoading.set(false);
      },
      error: () => {
        if (requestId !== this.inscriptionsRequestId) return;
        this.inscriptions.set([]);
        this.inscriptionsError.set('Impossible de charger les inscriptions.');
        this.inscriptionsLoading.set(false);
      },
    });
  }

  private clearSelectedActivite(): void {
    this.inscriptionsRequestId++;
    this.selectedActivite.set(null);
    this.inscriptions.set([]);
    this.inscriptionsLoading.set(false);
    this.inscriptionsError.set(null);
    this.newEleveId.set('');
    this.newNotes.set('');
  }

  private sameFilters(filters: {
    statut: StatutActiviteExtraScolaire | '';
    categorie: CategorieActiviteExtraScolaire | '';
    q: string;
  }): boolean {
    return (
      filters.statut === this.filtreStatut() &&
      filters.categorie === this.filtreCategorie() &&
      filters.q === this.filtreRecherche().trim()
    );
  }

  private hasEcoleContext(): boolean {
    if (this.ecoleId) return true;
    this.activites.set([]);
    this.activitesActives.set([]);
    this.inscriptions.set([]);
    this.dashboard.set(null);
    this.error.set('Aucune école associée à ce compte.');
    this.loading.set(false);
    this.inscriptionsLoading.set(false);
    return false;
  }

  private apiErrorMessage(err: unknown, fallback: string): string {
    const apiMessage = (err as { error?: { message?: unknown } })?.error?.message;
    return typeof apiMessage === 'string' && apiMessage.trim() ? apiMessage : fallback;
  }

  private hashString(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
    }
    return hash;
  }
}
