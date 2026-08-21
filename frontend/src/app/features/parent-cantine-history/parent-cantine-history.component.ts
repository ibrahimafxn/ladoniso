import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  VieQuotidienne,
  VieQuotidienneApiService,
} from '../../core/services/vie-quotidienne-api.service';

type RepasKey = 'rien' | 'peu' | 'bien' | 'tout';

@Component({
  selector: 'app-parent-cantine-history',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './parent-cantine-history.component.html',
  styleUrls: ['./parent-cantine-history.component.scss'],
})
export class ParentCantineHistoryComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly vqApi = inject(VieQuotidienneApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly startDate = this.schoolYearStart();
  readonly endDate = new Date().toISOString().slice(0, 10);

  enfants = signal<Eleve[]>([]);
  selectedChildId = signal('');
  entries = signal<VieQuotidienne[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);

  selectedChild = computed(
    () => this.enfants().find((enfant) => enfant._id === this.selectedChildId()) ?? null,
  );

  cantineEntries = computed(() =>
    this.entries()
      .filter((entry) => this.hasMealData(entry))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );

  stats = computed(() => {
    const entries = this.cantineEntries();
    const counts = { total: entries.length, tout: 0, bien: 0, peu: 0, rien: 0 };
    for (const entry of entries) {
      const repas = entry.repas as RepasKey | null;
      if (repas && repas in counts) counts[repas]++;
    }
    return counts;
  });

  goBack(): void {
    this.location.back();
  }

  ngOnInit(): void {
    const requestedChild = this.route.snapshot.queryParamMap.get('enfant') ?? '';
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (enfants) => {
        this.enfants.set(enfants);
        const selected = enfants.some((enfant) => enfant._id === requestedChild)
          ? requestedChild
          : (enfants[0]?._id ?? '');
        this.selectedChildId.set(selected);
        if (selected) this.loadHistory(selected);
        else this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les enfants rattaches a ce compte.');
        this.loading.set(false);
      },
    });
  }

  onChildChange(childId: string): void {
    if (!childId || childId === this.selectedChildId()) return;
    this.selectedChildId.set(childId);
    this.loadHistory(childId);
  }

  loadHistory(childId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.vqApi
      .getByEleve(childId, {
        dateDebut: this.startDate,
        dateFin: this.endDate,
        limit: 260,
      })
      .subscribe({
        next: (entries) => {
          this.entries.set(entries);
          this.loading.set(false);
        },
        error: () => {
          this.error.set("Impossible de charger l'historique cantine.");
          this.entries.set([]);
          this.loading.set(false);
        },
      });
  }

  menuLabel(entry: VieQuotidienne): string {
    const menu = this.normalizeMenu(entry.menuCantine);
    if (menu.length > 0) return menu.join(' · ');
    return (
      [entry.platPrincipal, entry.accompagnement, entry.dessert, entry.boisson]
        .filter(Boolean)
        .join(' · ') || 'Menu non renseigne'
    );
  }

  repasLabel(value: VieQuotidienne['repas']): string {
    const map: Record<RepasKey, string> = {
      rien: "N'a pas mange",
      peu: 'A peu mange',
      bien: 'A bien mange',
      tout: 'A tout mange',
    };
    return value ? map[value] : 'Repas non renseigne';
  }

  repasClass(value: VieQuotidienne['repas']): string {
    return value ?? 'none';
  }

  formatDate(date: string): string {
    return new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  private normalizeMenu(value: VieQuotidienne['menuCantine']): string[] {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'string') {
      return value
        .split(/\s*(?:[·|,-]| - )\s*/g)
        .map((part) => part.trim())
        .filter(Boolean);
    }
    return [];
  }

  private hasMealData(entry: VieQuotidienne): boolean {
    return !!(
      entry.repas ||
      this.normalizeMenu(entry.menuCantine).length ||
      entry.platPrincipal ||
      entry.accompagnement ||
      entry.dessert ||
      entry.boisson
    );
  }

  private schoolYearStart(): string {
    const now = new Date();
    const year = now.getMonth() + 1 >= 9 ? now.getFullYear() : now.getFullYear() - 1;
    return `${year}-09-01`;
  }
}
