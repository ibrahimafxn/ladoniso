import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { forkJoin, map } from 'rxjs';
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
import { currentSchoolYear } from '../../shared/utils/school-year';

export type TimelineType = 'acquis' | 'appreciation' | 'vie' | 'post';

export interface TimelineItem {
  type: TimelineType;
  date: string; // YYYY-MM-DD (ou hex 8 pour acquis)
  label: string; // prénom + nom enfant
  enfantId: string;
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
  imports: [CommonModule],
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
  readonly periode = currentSchoolYear();

  enfants = signal<Eleve[]>([]);
  allItems = signal<TimelineItem[]>([]);
  photoUrlsMap = signal<Record<string, string>>({});
  loading = signal(true);
  error = signal<string | null>(null);
  lightboxUrl = signal<string | null>(null);

  // Filtres
  filterEnfant = signal<string>('all');
  filterType = signal<string>('all');

  readonly filteredItems = computed(() => {
    let items = this.allItems();
    const fe = this.filterEnfant();
    const ft = this.filterType();
    if (fe !== 'all') items = items.filter((i) => i.enfantId === fe);
    if (ft !== 'all') items = items.filter((i) => i.type === ft);
    return items;
  });

  readonly groupedItems = computed((): MonthGroup[] => {
    const groups = new Map<string, TimelineItem[]>();
    for (const item of this.filteredItems()) {
      const key = this.monthKey(item.date);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, items]) => ({ key, mois: this.formatMonthKey(key), items }));
  });

  niveauLabel(niveau: string): string {
    const icon: Record<string, string> = {
      acquis: '✅',
      en_cours: '🔄',
      non_evalue: '—',
      non_acquis: '—',
    };
    const key: Record<string, string> = {
      acquis: 'acquis.acquis',
      en_cours: 'acquis.enCours',
      non_evalue: 'acquis.nonEvalue',
      non_acquis: 'acquis.nonEvalue',
    };
    return `${icon[niveau] ?? ''} ${this.ts.t(key[niveau] ?? niveau)}`.trim();
  }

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

  ngOnInit(): void {
    forkJoin({
      enfants: this.elevesApi.getEleves(this.ecoleId),
      refs: this.referentielApi.getAll(this.ecoleId),
    }).subscribe({
      next: ({ enfants, refs }) => {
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

  loadTimeline(enfants: Eleve[], refMap: Map<string, CompetenceRef>): void {
    const all: TimelineItem[] = [];
    let remaining = enfants.length;

    enfants.forEach((enfant) => {
      forkJoin({
        acquis: this.acquisApi.getByEleve(enfant._id, this.periode),
        appreciations: this.appreciationsApi.getByEleve(enfant._id, this.periode),
        vq: this.vqApi.getByEleve(enfant._id),
      }).subscribe({
        next: ({ acquis, appreciations, vq }) => {
          const nomEnfant = `${enfant.prenom} ${enfant.nom}`;

          for (const a of acquis) {
            if (a.niveau === 'non_evalue') continue;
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
            if (!v.repas && !v.sieste && !v.humeur && !v.commentaire && !v.activites?.length)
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

          remaining--;
          if (remaining === 0) {
            this.loadPosts(enfants, all);
          }
        },
        error: () => {
          remaining--;
          if (remaining === 0) this.loadPosts(enfants, all);
        },
      });
    });
  }

  loadPosts(enfants: Eleve[], all: TimelineItem[]): void {
    const sectionIds = [
      ...new Set(enfants.map((e) => e.sectionId).filter((s): s is string => !!s)),
    ];
    if (sectionIds.length === 0) {
      const sorted = all.sort((a, b) => b.date.localeCompare(a.date));
      this.allItems.set(sorted);
      this.loading.set(false);
      this.fetchPhotoUrls(sorted);
      return;
    }

    // Un enfant par sectionId pour le label
    const enfantParSection = new Map(
      enfants.filter((e) => e.sectionId).map((e) => [e.sectionId!, e]),
    );

    forkJoin(sectionIds.map((sid) => this.postsApi.getBySection(this.ecoleId, sid, 60))).subscribe({
      next: (results) => {
        results.forEach((posts, i) => {
          const sid = sectionIds[i];
          const enfant = enfantParSection.get(sid);
          for (const p of posts) {
            all.push({
              type: 'post',
              date: p.date,
              label: enfant ? `${enfant.prenom} ${enfant.nom}` : 'Classe',
              enfantId: enfant?._id ?? 'classe',
              icon: '📸',
              post: p,
            });
          }
        });
        const sorted = all.sort((a, b) => b.date.localeCompare(a.date));
        this.allItems.set(sorted);
        this.loading.set(false);
        this.fetchPhotoUrls(sorted);
      },
      error: () => {
        const sorted = all.sort((a, b) => b.date.localeCompare(a.date));
        this.allItems.set(sorted);
        this.loading.set(false);
        this.fetchPhotoUrls(sorted);
      },
    });
  }

  fetchPhotoUrls(items: TimelineItem[]): void {
    const needed: Array<{ refId: string; path: string }> = [];
    for (const item of items) {
      if (item.refId && item.photos?.length) {
        for (const p of item.photos) needed.push({ refId: item.refId, path: p });
      }
    }
    if (needed.length === 0) return;

    forkJoin(
      needed.map(({ refId, path }) =>
        this.referentielApi.getPhotoUrl(refId, path).pipe(map((r) => ({ path, url: r.url }))),
      ),
    ).subscribe({
      next: (results) => {
        const m: Record<string, string> = {};
        for (const r of results) m[r.path] = r.url;
        this.photoUrlsMap.set(m);
      },
    });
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

  countByType(type: TimelineType): number {
    return this.allItems().filter((i) => i.type === type).length;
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
