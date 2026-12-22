import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { createRequestScope } from '../../shared/utils/request-scope';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { acquisPeriodesAnnee } from '../../shared/utils/acquis-periode';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Observable, forkJoin, map, catchError, of, shareReplay } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService } from '../../core/services/acquis-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ReferentielApiService, CompetenceRef } from '../../core/services/referentiel-api.service';
import {
  VieQuotidienneApiService,
  VieQuotidienne,
} from '../../core/services/vie-quotidienne-api.service';
import { PostsDuJourApiService, PostDuJour } from '../../core/services/posts-du-jour-api.service';
import { schoolYearBounds } from '../../shared/utils/school-year';

export type TimelineType = 'acquis' | 'appreciation' | 'vie' | 'post';

export interface TimelineItem {
  type: TimelineType;
  date: string; // YYYY-MM-DD (ou hex 8 pour acquis)
  label: string; // prénom + nom enfant
  enfantId: string;
  sectionId?: string;
  icon: string;
  niveau?: string;
  competence?: string;
  domaine?: string | null;
  texte?: string;
  refId?: string;
  photos?: string[];
  vq?: VieQuotidienne;
  post?: PostDuJour;
}

export interface MonthGroup {
  mois: string; // ex. "Mars 2026"
  key: string; // "2026-03"
  items: TimelineItem[];
}

const REPAS_ICON: Record<string, string> = { tout: '🍽️', bien: '👍', peu: '🍴', rien: '❌' };
const SIESTE_ICON: Record<string, string> = {
  longue: '😴💤',
  normale: '😴',
  courte: '💤',
  aucune: '⚡',
};
const HUMEUR_ICON: Record<string, string> = {
  heureux: '😊',
  excite: '🤩',
  neutre: '😐',
  fatigue: '😴',
  triste: '😢',
};

@Component({
  selector: 'app-parent-timeline',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule],
  templateUrl: './parent-timeline.component.html',
  styleUrls: ['./parent-timeline.component.scss'],
})
export class ParentTimelineComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  private referentielApi = inject(ReferentielApiService);
  private vqApi = inject(VieQuotidienneApiService);
  private postsApi = inject(PostsDuJourApiService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  private readonly activeYear = inject(AnneeScolaireActiveService);
  private readonly reads = createRequestScope();
  periode = this.activeYear.fallback();
  readonly visibleCount = signal(20);

  enfants = signal<Eleve[]>([]);
  allItems = signal<TimelineItem[]>([]);
  private readonly photos = new Map<string, Observable<string | null>>();
  loading = signal(true);
  error = signal<string | null>(null);
  lightboxUrl = signal<string | null>(null);

  // Filtres
  filterEnfant = signal<string>('all');
  filterType = signal<string>('all');

  private readonly childItems = computed(() => {
    const id = this.filterEnfant();
    if (id === 'all') return this.allItems();
    const section = this.enfants().find((e) => e._id === id)?.sectionId;
    return this.allItems().filter((item) =>
      item.type === 'post' ? !!section && item.sectionId === section : item.enfantId === id,
    );
  });

  readonly counts = computed(() => {
    const counts = { acquis: 0, appreciation: 0, vie: 0, post: 0 };
    for (const item of this.childItems()) counts[item.type]++;
    return counts;
  });

  readonly filteredItems = computed(() => {
    const type = this.filterType();
    return type === 'all' ? this.childItems() : this.childItems().filter((i) => i.type === type);
  });

  setFilter(key: 'child' | 'type', value: string): void {
    this.visibleCount.set(20);
    (key === 'child' ? this.filterEnfant : this.filterType).set(value);
  }

  readonly groupedItems = computed((): MonthGroup[] => {
    const groups = new Map<string, TimelineItem[]>();
    for (const item of this.filteredItems().slice(0, this.visibleCount())) {
      const key = this.monthKey(item.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, items]) => ({ key, mois: this.formatMonthKey(key), items }));
  });

  repasIcon(v: string | null) {
    return v ? (REPAS_ICON[v] ?? v) : null;
  }
  siesteIcon(v: string | null) {
    return v ? (SIESTE_ICON[v] ?? v) : null;
  }
  humeurIcon(v: string | null) {
    return v ? (HUMEUR_ICON[v] ?? v) : null;
  }
  repasLabel(v: string | null) {
    return v ? this.ts.t(`vieQuotidienne.repasOptions.${v}`) : null;
  }
  siesteLabel(v: string | null) {
    return v ? this.ts.t(`vieQuotidienne.siesteOptions.${v}`) : null;
  }
  humeurLabel(v: string | null) {
    return v ? this.ts.t(`vieQuotidienne.humeurOptions.${v}`) : null;
  }

  private optionalList<T>(source: Observable<T[]>): Observable<T[]> {
    return source.pipe(
      catchError(() => {
        this.error.set(this.ts.t('common.loadFailed'));
        return of<T[]>([]);
      }),
    );
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.reads.cancel();
    this.loading.set(true);
    this.error.set(null);
    this.photos.clear();
    this.allItems.set([]);
    forkJoin({
      year: this.activeYear.resolve(),
      enfants: this.elevesApi.getEleves(this.ecoleId),
      refs: this.optionalList(this.referentielApi.getAll(this.ecoleId)),
    })
      .pipe(this.reads.untilCancelled())
      .subscribe({
        next: ({ enfants, refs, year }) => {
          this.periode = year;
          if (!enfants.some((e) => e._id === this.filterEnfant())) this.filterEnfant.set('all');
          this.enfants.set(enfants);
          if (enfants.length === 0) {
            this.loading.set(false);
            return;
          }
          // Clé = libelle seulement : les acquis peuvent avoir domaine:null
          // même si le référentiel a un domaine renseigné
          const refMap = new Map<string, CompetenceRef>();
          for (const r of refs) {
            if ((r.photos?.length ?? 0) > 0 && !refMap.has(r.libelle)) {
              refMap.set(r.libelle, r);
            }
          }
          this.loadTimeline(enfants, refMap);
        },
        error: () => {
          this.error.set(this.ts.t('acquis.erreurDonnees'));
          this.loading.set(false);
        },
      });
  }

  private loadTimeline(enfants: Eleve[], refMap: Map<string, CompetenceRef>): void {
    const dates = schoolYearBounds(this.periode);
    const periods = new Set([this.periode, ...acquisPeriodesAnnee(this.periode)]);
    const sections = [
      ...new Set(enfants.map((e) => e.sectionId).filter((id): id is string => !!id)),
    ];
    const children = enfants.map((enfant) =>
      forkJoin({
        acquis: this.optionalList(this.acquisApi.getByEleve(enfant._id)),
        appreciations: this.optionalList(this.appreciationsApi.getByEleve(enfant._id)),
        vq: this.optionalList(this.vqApi.getByEleve(enfant._id, { ...dates, limit: 300 })),
      }),
    );
    const posts = sections.map((id) =>
      this.optionalList(this.postsApi.getBySection(this.ecoleId, id, 60)),
    );
    forkJoin({ children: forkJoin(children), posts: posts.length ? forkJoin(posts) : of([]) })
      .pipe(this.reads.untilCancelled())
      .subscribe((results) => {
        const all: TimelineItem[] = [];
        results.children.forEach(({ acquis, appreciations, vq }, index) => {
          const enfant = enfants[index];
          const nomEnfant = `${enfant.prenom} ${enfant.nom}`;

          for (const a of acquis) {
            if (!periods.has(a.periode) || a.niveau === 'non_evalue') continue;
            const ref = refMap.get(a.competence);
            all.push({
              type: 'acquis',
              date: this.objectIdToDate(a._id),
              label: nomEnfant,
              enfantId: enfant._id,
              icon: '🎯',
              niveau: a.niveau,
              competence: a.competence,
              domaine: a.domaine,
              refId: ref?._id,
              photos: ref?.photos?.slice(0, 4),
            });
          }

          for (const ap of appreciations) {
            if (!periods.has(ap.periode)) continue;
            all.push({
              type: 'appreciation',
              date: ap.createdAt?.slice(0, 10) ?? this.objectIdToDate(ap._id),
              label: nomEnfant,
              enfantId: enfant._id,
              icon: '📝',
              texte: ap.texte,
            });
          }

          for (const v of vq) {
            if (!v.cantineEtat && !v.repas && !v.sieste && !v.humeur && !v.commentaire && !v.activites?.length)
              continue;
            const humeurIc = v.humeur ? (HUMEUR_ICON[v.humeur] ?? '📋') : '📋';
            all.push({
              type: 'vie',
              date: v.date,
              label: nomEnfant,
              enfantId: enfant._id,
              icon: humeurIc,
              vq: v,
            });
          }
        });
        results.posts.forEach((list, index) => {
          const sectionId = sections[index];
          const label = enfants
            .filter((e) => e.sectionId === sectionId)
            .map((e) => e.prenom)
            .join(' · ');
          for (const post of list) {
            if (post.date < dates.dateDebut || post.date >= dates.dateFin) continue;
            all.push({
              type: 'post',
              date: post.date,
              label,
              sectionId,
              enfantId: '',
              icon: '📸',
              post,
            });
          }
        });
        this.allItems.set(all.sort((a, b) => b.date.localeCompare(a.date)));
        this.loading.set(false);
      });
  }

  photoUrl(refId: string, path: string): Observable<string | null> {
    const key = refId + ':' + path;
    let photo = this.photos.get(key);
    if (!photo) {
      photo = this.referentielApi.getPhotoUrl(refId, path).pipe(
        map((r) => r.url),
        catchError(() => of(null)),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.photos.set(key, photo);
    }
    return photo;
  }

  private objectIdToDate(id: string): string {
    if (id.length < 8) return id;
    try {
      const ts = parseInt(id.slice(0, 8), 16) * 1000;
      return new Date(ts).toISOString().slice(0, 10);
    } catch {
      return id;
    }
  }

  private monthKey(date: string): string {
    if (!date || date.length < 7) return '0000-00';
    return date.slice(0, 7); // "YYYY-MM"
  }

  private formatMonthKey(key: string): string {
    const [y, m] = key.split('-');
    const d = new Date(+y, +m - 1, 1);
    return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }

  formatDate(d: string): string {
    if (!d || d.length < 8) return '';
    try {
      return new Date(d).toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
    } catch {
      return d;
    }
  }
}
