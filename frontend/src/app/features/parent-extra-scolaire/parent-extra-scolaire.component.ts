import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { createRequestScope } from '../../shared/utils/request-scope';
import { CommonModule, Location } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { Eleve, ElevesApiService } from '../../core/services/eleves-api.service';
import {
  ActiviteExtraScolaire,
  CategorieActiviteExtraScolaire,
  CreneauActiviteExtraScolaire,
  ExtraScolaireApiService,
  ParentActiviteExtraScolaire,
  StatutInscriptionActivite,
} from '../../core/services/extra-scolaire-api.service';
import { AuthService } from '../../core/auth/auth.service';

type ParentExtraItem = ParentActiviteExtraScolaire;
type PlanningDay = { jour: string; items: ParentExtraItem[] };

const CATEGORY_META: Record<
  CategorieActiviteExtraScolaire,
  { icon: string; label: string; color: string }
> = {
  sport: { icon: '⚽', label: 'Sport', color: '#0f766e' },
  langue: { icon: '🗣️', label: 'Langue', color: '#2563eb' },
  culture: { icon: '🎭', label: 'Culture', color: '#7c3aed' },
  art: { icon: '🎨', label: 'Art', color: '#db2777' },
  science: { icon: '🔬', label: 'Science', color: '#0891b2' },
  religion: { icon: '📖', label: 'Religion', color: '#b45309' },
  autre: { icon: '✨', label: 'Autre', color: '#64748b' },
};

@Component({
  selector: 'app-parent-extra-scolaire',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, RouterLink],
  templateUrl: './parent-extra-scolaire.component.html',
  styleUrl: './parent-extra-scolaire.component.scss',
})
export class ParentExtraScolaireComponent implements OnInit {
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  private readonly api = inject(ExtraScolaireApiService);
  private readonly auth = inject(AuthService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly location = inject(Location);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly joursOptions = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  enfants = signal<Eleve[]>([]);
  selectedChildId = signal('');
  parentActivites = signal<ParentExtraItem[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  selectedChild = computed(
    () => this.enfants().find((enfant) => enfant._id === this.selectedChildId()) ?? null,
  );

  filteredItems = computed(() => {
    const childId = this.selectedChildId();
    if (!childId) return this.parentActivites();
    return this.parentActivites().filter((item) => item.eleve._id === childId);
  });

  childActivityCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const item of this.parentActivites()) {
      counts.set(item.eleve._id, (counts.get(item.eleve._id) ?? 0) + 1);
    }
    return counts;
  });

  activeItems = computed(() =>
    this.filteredItems().filter(
      (item) => item.activite.statut === 'active' && item.inscription.statut === 'inscrit',
    ),
  );

  waitingItems = computed(() =>
    this.filteredItems().filter((item) => item.inscription.statut === 'liste_attente'),
  );

  nextSlots = computed(() =>
    this.activeItems()
      .flatMap((item) => this.resolveCreneaux(item.activite).map((creneau) => ({ item, creneau })))
      .sort((a, b) => this.slotOrder(a.creneau) - this.slotOrder(b.creneau))
      .slice(0, 4),
  );

  private slotOrder(slot: CreneauActiviteExtraScolaire): number {
    const now = new Date();
    const [hour, minute] = slot.heureDebut.split(':').map(Number);
    const days = this.joursOptions.indexOf(slot.jour) - ((now.getDay() + 6) % 7);
    return (
      (days * 1440 + hour * 60 + minute - now.getHours() * 60 - now.getMinutes() + 10080) % 10080
    );
  }

  planning = computed<PlanningDay[]>(() => {
    const parJour = new Map<string, ParentExtraItem[]>(this.joursOptions.map((jour) => [jour, []]));
    for (const item of this.activeItems()) {
      const jours = new Set(this.resolveCreneaux(item.activite).map((creneau) => creneau.jour));
      for (const jour of jours) parJour.get(jour)?.push(item);
    }
    return this.joursOptions.map((jour) => ({ jour, items: parJour.get(jour) ?? [] }));
  });

  ngOnInit(): void {
    this.load();
  }

  goBack(): void {
    this.location.back();
  }

  onChildChange(childId: string): void {
    this.selection.remember(childId);
    this.selectedChildId.set(childId);
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      enfants: this.elevesApi.getEleves(this.ecoleId),
      items: this.api.getParentActivites(),
    })
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ enfants, items }) => {
          this.enfants.set(enfants);
          this.parentActivites.set(items);
          this.onChildChange(this.selection.initial(enfants));
        },
        error: () => {
          this.enfants.set([]);
          this.parentActivites.set([]);
          this.selectedChildId.set('');
          this.error.set('Impossible de charger le suivi extra-scolaire.');
        },
      });
  }

  categorieMeta(categorie: CategorieActiviteExtraScolaire) {
    return CATEGORY_META[categorie] ?? CATEGORY_META.autre;
  }

  statusLabel(statut: StatutInscriptionActivite): string {
    if (statut === 'liste_attente') return "Liste d'attente";
    if (statut === 'annule') return 'Annulée';
    return 'Inscrit';
  }

  statusClass(statut: StatutInscriptionActivite): string {
    return statut.replace('_', '-');
  }

  childLabel(item: ParentExtraItem): string {
    return `${item.eleve.prenom} ${item.eleve.nom}`.trim();
  }

  childActivityCountLabel(childId: string): string {
    const count = this.childActivityCounts().get(childId) ?? 0;
    return `${count} activité${count > 1 ? 's' : ''}`;
  }

  scheduleLabel(activite: ActiviteExtraScolaire): string {
    const creneaux = this.resolveCreneaux(activite);
    if (creneaux.length === 0) return "Planning communiqué par l'école";
    return creneaux.map((c) => `${c.jour} ${c.heureDebut}-${c.heureFin}`).join(' · ');
  }

  formatFCFA(value: number): string {
    if (!value) return 'Gratuit';
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'XOF',
      maximumFractionDigits: 0,
    }).format(value);
  }

  resolveCreneaux(activite: ActiviteExtraScolaire): CreneauActiviteExtraScolaire[] {
    if (activite.creneaux?.length) return activite.creneaux;
    if (activite.jours?.length && activite.heureDebut && activite.heureFin) {
      return activite.jours.map((jour) => ({
        jour,
        heureDebut: activite.heureDebut ?? '',
        heureFin: activite.heureFin ?? '',
      }));
    }
    return [];
  }
}
