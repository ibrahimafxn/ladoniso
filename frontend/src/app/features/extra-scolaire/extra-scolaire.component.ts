import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, firstValueFrom } from 'rxjs';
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

type PlanningDay = {
  jour: string;
  items: { activite: ActiviteExtraScolaire; creneau: CreneauActiviteExtraScolaire }[];
};

@Component({
  selector: 'app-extra-scolaire',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './extra-scolaire.component.html',
  styleUrl: './extra-scolaire.component.scss',
})
export class ExtraScolaireComponent implements OnInit {
  private api = inject(ExtraScolaireApiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private utilisateursApi = inject(UtilisateursApiService);
  private auth = inject(AuthService);
  private location = inject(Location);
  private confirm = inject(ConfirmService);
  private readonly activiteColorCache = new Map<string, string>();

  readonly categories = CATEGORIES;
  readonly statuts: StatutActiviteExtraScolaire[] = ['active', 'suspendue', 'archivee'];
  readonly joursOptions = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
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
  saving = signal(false);
  error = signal<string | null>(null);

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
    return this.eleves().filter((eleve) => !enrolled.has(eleve._id));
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
    return this.joursOptions.map((jour) => ({ jour, items: parJour.get(jour) ?? [] }));
  });

  /** Somme (coût × inscrits) des activités actives — indicateur financier. */
  readonly revenuPotentiel = computed(() =>
    this.activitesActives().reduce((sum, a) => sum + (a.cout ?? 0) * (a.inscritsCount ?? 0), 0),
  );

  ngOnInit(): void {
    this.load();
  }

  goBack(): void {
    this.location.back();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getActivites({
        statut: this.filtreStatut(),
        categorie: this.filtreCategorie(),
        q: this.filtreRecherche(),
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (activites) => {
          this.activites.set(activites);
          const selected = this.selectedActivite();
          if (selected) {
            this.selectedActivite.set(activites.find((a) => a._id === selected._id) ?? null);
          }
        },
        error: () => this.error.set('Impossible de charger les activités extra-scolaires.'),
      });
    this.api.dashboard().subscribe({ next: (stats) => this.dashboard.set(stats) });
    this.elevesApi.getEleves(this.ecoleId).subscribe({ next: (eleves) => this.eleves.set(eleves) });
    this.api
      .getActivites({ statut: 'active' })
      .subscribe({ next: (list) => this.activitesActives.set(list) });
    if (!this.sections().length) {
      this.sectionsApi
        .getByEcole(this.ecoleId)
        .subscribe({ next: (sections) => this.sections.set(sections) });
    }
    if (!this.responsables().length) {
      this.utilisateursApi
        .list('RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE')
        .subscribe({ next: (list) => this.responsables.set(list) });
    }
  }

  openFromPlanning(activite: ActiviteExtraScolaire): void {
    this.activeTab.set('activites');
    this.selectActivite(activite);
  }

  selectActivite(activite: ActiviteExtraScolaire): void {
    this.selectedActivite.set(activite);
    this.inscriptions.set([]);
    this.api.getInscriptions(activite._id).subscribe({
      next: (list) => this.inscriptions.set(list),
      error: () => this.error.set('Impossible de charger les inscriptions.'),
    });
  }

  startCreate(): void {
    this.resetForm();
    this.showForm.set(true);
  }

  startEdit(activite: ActiviteExtraScolaire): void {
    this.editingId.set(activite._id);
    this.form = {
      nom: activite.nom,
      categorie: activite.categorie,
      description: activite.description ?? '',
      lieu: activite.lieu ?? '',
      encadrant: activite.encadrant ?? '',
      responsableId: activite.responsableId ?? '',
      jours: [...(activite.jours ?? [])],
      creneaux: this.resolveCreneaux(activite),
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
    this.form.creneaux = [...this.form.creneaux, { jour, heureDebut: '08:00', heureFin: '12:00' }];
  }

  removeCreneau(index: number): void {
    this.form.creneaux = this.form.creneaux.filter((_, i) => i !== index);
  }

  updateCreneau(index: number, field: keyof CreneauActiviteExtraScolaire, value: string): void {
    this.form.creneaux = this.form.creneaux.map((creneau, i) =>
      i === index ? { ...creneau, [field]: value } : creneau,
    );
  }

  async saveActivite(): Promise<void> {
    if (!this.form.nom.trim()) return;
    this.saving.set(true);
    const { statut, ...rest } = this.form;
    const payload = {
      ...rest,
      nom: this.form.nom.trim(),
      responsableId: this.form.responsableId || null,
      jours: this.uniqueJours(this.form.creneaux),
      // Whitelist explicite : un créneau relu depuis une activité existante
      // porte le `_id` de sous-document Mongoose (voir resolveCreneaux), que
      // le backend rejette (ValidationPipe whitelist) car absent du DTO.
      creneaux: this.form.creneaux
        .filter((creneau) => creneau.jour && creneau.heureDebut && creneau.heureFin)
        .map((creneau) => ({
          jour: creneau.jour,
          heureDebut: creneau.heureDebut,
          heureFin: creneau.heureFin,
        })),
      capacite: Number(this.form.capacite),
      cout: Number(this.form.cout),
    };

    try {
      const id = this.editingId();
      if (id) {
        // statut n'est acceptable que sur la mise à jour — CreateActiviteExtraScolaireDto
        // ne le whiteliste pas, et le rejette (400) si on l'envoie à la création.
        await firstValueFrom(this.api.updateActivite(id, { ...payload, statut }));
      } else {
        await firstValueFrom(this.api.createActivite(payload));
      }
      this.showForm.set(false);
      this.resetForm();
      this.load();
    } catch (err: any) {
      this.error.set(err?.error?.message ?? "L'activité n'a pas pu être enregistrée.");
    } finally {
      this.saving.set(false);
    }
  }

  async archive(activite: ActiviteExtraScolaire): Promise<void> {
    const ok = await this.confirm.confirm({
      title: 'Archiver l’activité',
      message: `Archiver "${activite.nom}" ? Les inscriptions actives seront conservées dans l'historique.`,
      confirmLabel: 'Archiver',
      type: 'danger',
    });
    if (!ok) return;
    await firstValueFrom(this.api.archiveActivite(activite._id));
    if (this.selectedActivite()?._id === activite._id) this.selectedActivite.set(null);
    this.load();
  }

  async inscrire(): Promise<void> {
    const activite = this.selectedActivite();
    const eleveId = this.newEleveId();
    if (!activite || !eleveId) return;
    try {
      await firstValueFrom(this.api.inscrireEleve(activite._id, eleveId, this.newNotes()));
      this.newEleveId.set('');
      this.newNotes.set('');
      this.selectActivite(activite);
      this.load();
    } catch {
      this.error.set("L'élève n'a pas pu être inscrit.");
    }
  }

  async retirer(inscription: InscriptionActiviteExtraScolaire): Promise<void> {
    const activite = this.selectedActivite();
    if (!activite) return;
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
    await firstValueFrom(this.api.retirerEleve(activite._id, eleveId));
    this.selectActivite(activite);
    this.load();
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
    return `${n.toLocaleString('fr-FR')} FCFA`;
  }

  fillPct(activite: ActiviteExtraScolaire): number {
    if (!activite.capacite) return 0;
    return Math.min(100, Math.round(((activite.inscritsCount ?? 0) / activite.capacite) * 100));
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

  /** "JJ/MM/AAAA - Prénom Nom · Classe (Niveau)" — classe omise si l'élève n'en a pas. */
  eleveLabel(eleve: Pick<Eleve, 'prenom' | 'nom' | 'sectionId' | 'dateNaissance'>): string {
    const classe = this.sectionLabel(eleve.sectionId);
    const naissance = eleve.dateNaissance
      ? new Date(eleve.dateNaissance).toLocaleDateString('fr-FR')
      : '';
    const nom = naissance
      ? `${naissance} - ${eleve.prenom} ${eleve.nom}`
      : `${eleve.prenom} ${eleve.nom}`;
    return classe ? `${nom} · ${classe}` : nom;
  }

  private sectionLabel(sectionId?: string | null): string | null {
    if (!sectionId) return null;
    const section = this.sections().find((s) => s._id === sectionId);
    return section ? `${section.nom} (${section.niveau})` : null;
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

  private hashString(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
    }
    return hash;
  }
}
