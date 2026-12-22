import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { DestroyRef } from '@angular/core';
import { onVisibleRefresh } from '../../shared/utils/visible-refresh';
import { localDateKey } from '../../shared/utils/date-format';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { createRequestScope } from '../../shared/utils/request-scope';
import { mealLabel, mealMenu } from '../../shared/utils/parent-meal';
import { TranslationService } from '../../core/services/translation.service';
import { currentSchoolYear, schoolYearBounds } from '../../shared/utils/school-year';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  VieQuotidienne,
  VieQuotidienneApiService,
} from '../../core/services/vie-quotidienne-api.service';

type RepasKey = NonNullable<VieQuotidienne['repas'] | VieQuotidienne['cantineEtat']>;

@Component({
  selector: 'app-parent-cantine-history',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, RouterLink],
  templateUrl: './parent-cantine-history.component.html',
  styleUrls: ['./parent-cantine-history.component.scss'],
})
export class ParentCantineHistoryComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly elevesApi = inject(ElevesApiService);
  private readonly vqApi = inject(VieQuotidienneApiService);
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  readonly ts = inject(TranslationService);
  readonly visibleCount = signal(15);
  private readonly location = inject(Location);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly startDate = schoolYearBounds(currentSchoolYear()).dateDebut;
  readonly endDate = localDateKey(new Date());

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
      .filter((entry) => entry.cantineEtat || entry.repas || !!mealMenu(entry))
      .sort((a, b) => b.date.localeCompare(a.date)),
  );

  stats = computed(() => {
    const entries = this.cantineEntries();
    const counts = {
      total: entries.length,
      tout: 0,
      bien: 0,
      peu: 0,
      rien: 0,
      mange: 0,
      partiel: 0,
      non_mange: 0,
      absent: 0,
    };
    for (const entry of entries) {
      const repas = entry.cantineEtat ?? entry.repas;
      if (repas && repas in counts) counts[repas]++;
    }
    return counts;
  });

  goBack(): void {
    this.location.back();
  }

  private readonly destroy = inject(DestroyRef);
  ngOnInit(): void {
    onVisibleRefresh(this.destroy, () => {
      const child = this.selectedChildId();
      if (child && !this.loading()) this.loadHistory(child, true);
    });
    this.loadChildren();
  }

  loadChildren(): void {
    this.loading.set(true);
    this.error.set(null);
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(this.childReads.untilCancelled())
      .subscribe({
        next: (enfants) => {
          this.enfants.set(enfants);
          const selected = this.selection.initial(enfants);
          if (selected) this.onChildChange(selected);
          else this.loading.set(false);
        },
        error: () => {
          this.error.set('Impossible de charger les enfants rattachés à ce compte.');
          this.loading.set(false);
        },
      });
  }

  onChildChange(childId: string): void {
    if (!childId || childId === this.selectedChildId()) return;
    this.selection.remember(childId);
    this.selectedChildId.set(childId);
    this.loadHistory(childId);
  }

  loadHistory(childId: string, background = false): void {
    this.childReads.cancel();
    if (!background) {
      this.visibleCount.set(15);
      this.entries.set([]);
      this.loading.set(true);
    }
    if (!background) this.error.set(null);
    this.vqApi
      .getByEleve(childId, {
        dateDebut: this.startDate,
        dateFin: this.endDate,
        limit: 260,
      })
      .pipe(this.childReads.untilCancelled())
      .subscribe({
        next: (entries) => {
          this.error.set(null);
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
    return mealMenu(entry) || 'Menu non renseigné';
  }

  repasLabel(value: RepasKey | null): string {
    return mealLabel(this.ts, value);
  }

  repasClass(value: RepasKey | null): string {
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
}
