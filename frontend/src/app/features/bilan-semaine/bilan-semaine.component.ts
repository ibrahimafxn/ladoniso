import { createRequestScope } from '../../shared/utils/request-scope';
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
import { TranslationService } from '../../core/services/translation.service';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-bilan-semaine',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './bilan-semaine.component.html',
  styleUrls: ['./bilan-semaine.component.scss'],
})
export class BilanSemaineComponent implements OnChanges {
  @Input({ required: true }) eleveId!: string;

  private static readonly WEEK_DOTS = 5;

  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private parentApi = inject(ParentApiService);

  readonly week = currentWeekDates();

  data = signal<BilanSemaineData | null>(null);
  loading = signal(false);
  error = signal(false);

  // Barre de présences : 5 points max, remplis selon le ratio de présence.
  presenceDots = computed(() => {
    const d = this.data();
    if (!d) return [];
    const total = d.presences.total;
    const presentDots =
      total > 0 ? Math.round((d.presences.present / total) * BilanSemaineComponent.WEEK_DOTS) : 0;
    return Array.from({ length: BilanSemaineComponent.WEEK_DOTS }, (_, i) => i < presentDots);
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

  galleryHref = computed(() => {
    const slug = this.auth.currentUser()?.ecoleSlug;
    return slug ? `/${slug}/logiciel/galerie` : '/galerie';
  });

  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  formattedWeek = computed(() => {
    const fmt = (s: string) =>
      new Date(s).toLocaleDateString(this.locale(), { day: 'numeric', month: 'long' });
    return `${fmt(this.week.dateDebut)} – ${fmt(this.week.dateFin)}`;
  });

  nextEventLabel = computed(() => {
    const ev = this.data()?.nextEvent;
    if (!ev) return null;
    const date = new Date(ev.dateDebut).toLocaleDateString(this.locale(), {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    const key = `eventTypes.${ev.type}`;
    const label = this.ts.t(key);
    const type = label === key ? this.ts.t('bilanSemaine.evenement') : label;
    return { titre: ev.titre, date, type };
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['eleveId'] && this.eleveId) this.load();
  }

  private readonly reads = createRequestScope();

  load(): void {
    this.reads.cancel();
    this.data.set(null);
    this.loading.set(true);
    this.error.set(false);
    this.parentApi
      .getBilanSemaine(this.eleveId, this.week.dateDebut, this.week.dateFin)
      .pipe(this.reads.untilCancelled())
      .subscribe({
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
