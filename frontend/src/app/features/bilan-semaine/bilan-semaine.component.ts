import {
  Component,
  Input,
  OnChanges,
  SimpleChanges,
  inject,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ParentApiService, BilanSemaineData } from '../../core/services/parent-api.service';
import { currentWeekDates } from '../../shared/utils/school-year';

const TYPE_LABELS: Record<string, string> = {
  SORTIE: 'Sortie',
  REUNION: 'Réunion',
  CONGE: 'Congé',
  ACTIVITE: 'Activité',
  RAPPEL: 'Rappel',
  INTERVENANT: 'Intervenant',
  RYTHME: 'Rythme',
  AUTRE: 'Événement',
};

@Component({
  selector: 'app-bilan-semaine',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bilan-semaine.component.html',
  styleUrls: ['./bilan-semaine.component.scss'],
})
export class BilanSemaineComponent implements OnChanges {
  @Input({ required: true }) eleveId!: string;

  private parentApi = inject(ParentApiService);

  readonly week = currentWeekDates();

  data = signal<BilanSemaineData | null>(null);
  loading = signal(false);
  error = signal(false);

  // Barre de présences : nb de points (une pastille par jour enregistré)
  presenceDots = computed(() => {
    const d = this.data();
    if (!d) return [];
    const total = Math.max(d.presences.total, 5); // 5 jours max
    return Array.from({ length: total }, (_, i) => i < d.presences.present);
  });

  presencePct = computed(() => {
    const p = this.data()?.presences;
    if (!p || p.total === 0) return 0;
    return Math.round((p.present / p.total) * 100);
  });

  presenceColor = computed(() => {
    const pct = this.presencePct();
    if (pct >= 80) return '#059669';
    if (pct >= 60) return '#d97706';
    return '#dc2626';
  });

  formattedWeek = computed(() => {
    const fmt = (s: string) =>
      new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    return `${fmt(this.week.dateDebut)} – ${fmt(this.week.dateFin)}`;
  });

  nextEventLabel = computed(() => {
    const ev = this.data()?.nextEvent;
    if (!ev) return null;
    const date = new Date(ev.dateDebut).toLocaleDateString('fr-FR', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const type = TYPE_LABELS[ev.type] ?? 'Événement';
    return { titre: ev.titre, date, type };
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['eleveId'] && this.eleveId) this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.parentApi.getBilanSemaine(this.eleveId, this.week.dateDebut, this.week.dateFin).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }
}
