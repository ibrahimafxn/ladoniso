import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Eleve, ElevesApiService } from '../../core/services/eleves-api.service';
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

const CATEGORIES: Array<{ value: CategorieActiviteExtraScolaire; label: string }> = [
  { value: 'sport', label: 'Sport' },
  { value: 'langue', label: 'Langue' },
  { value: 'culture', label: 'Culture' },
  { value: 'art', label: 'Art' },
  { value: 'science', label: 'Science' },
  { value: 'religion', label: 'Religion' },
  { value: 'autre', label: 'Autre' },
];

@Component({
  selector: 'app-extra-scolaire',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './extra-scolaire.component.html',
  styleUrl: './extra-scolaire.component.scss',
})
export class ExtraScolaireComponent implements OnInit {
  private api = inject(ExtraScolaireApiService);
  private elevesApi = inject(ElevesApiService);
  private auth = inject(AuthService);
  private location = inject(Location);
  private confirm = inject(ConfirmService);

  readonly categories = CATEGORIES;
  readonly statuts: StatutActiviteExtraScolaire[] = ['active', 'suspendue', 'archivee'];
  readonly joursOptions = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  activites = signal<ActiviteExtraScolaire[]>([]);
  inscriptions = signal<InscriptionActiviteExtraScolaire[]>([]);
  eleves = signal<Eleve[]>([]);
  dashboard = signal<ExtraScolaireDashboard | null>(null);
  selectedActivite = signal<ActiviteExtraScolaire | null>(null);
  loading = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);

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
    const payload = {
      ...this.form,
      nom: this.form.nom.trim(),
      jours: this.uniqueJours(this.form.creneaux),
      creneaux: this.form.creneaux.filter(
        (creneau) => creneau.jour && creneau.heureDebut && creneau.heureFin,
      ),
      capacite: Number(this.form.capacite),
      cout: Number(this.form.cout),
    };

    try {
      const id = this.editingId();
      if (id) {
        await firstValueFrom(this.api.updateActivite(id, payload));
      } else {
        await firstValueFrom(this.api.createActivite(payload));
      }
      this.showForm.set(false);
      this.resetForm();
      this.load();
    } catch {
      this.error.set("L'activité n'a pas pu être enregistrée.");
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

  formatCreneaux(activite: ActiviteExtraScolaire): string {
    const creneaux = this.resolveCreneaux(activite);
    if (!creneaux.length) return 'Créneaux à préciser';
    return creneaux
      .map((creneau) => `${creneau.jour} ${creneau.heureDebut}-${creneau.heureFin}`)
      .join(' · ');
  }

  eleveFromInscription(inscription: InscriptionActiviteExtraScolaire): string {
    if (typeof inscription.eleveId === 'string') return inscription.eleveId;
    return `${inscription.eleveId.prenom} ${inscription.eleveId.nom}`;
  }

  private resetForm(): void {
    this.editingId.set(null);
    this.form = {
      nom: '',
      categorie: 'sport',
      description: '',
      lieu: '',
      encadrant: '',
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
}
