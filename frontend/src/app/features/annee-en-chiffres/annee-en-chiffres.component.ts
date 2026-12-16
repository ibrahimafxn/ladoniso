import { createRequestScope } from '../../shared/utils/request-scope';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { acquisAnnee } from '../../shared/utils/acquis-periode';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import { PresencesApiService, PresenceRecord } from '../../core/services/presences-api.service';
import { GalerieApiService, GaleriePhoto } from '../../core/services/galerie-api.service';
import {
  VieQuotidienneApiService,
  VieQuotidienne,
} from '../../core/services/vie-quotidienne-api.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../core/services/appreciations-api.service';
import { schoolYearBounds, schoolYearMonths } from '../../shared/utils/school-year';

interface Stat {
  key: string;
  icon: string;
  labelKey: string;
  target: number;
  color: string;
  suffix?: string;
}

@Component({
  selector: 'app-annee-en-chiffres',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './annee-en-chiffres.component.html',
  styleUrl: './annee-en-chiffres.component.scss',
})
export class AnneeEnChiffresComponent implements OnInit {
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  private readonly activeYear = inject(AnneeScolaireActiveService);
  readonly error = signal(false);
  periode = this.activeYear.fallback();
  private auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private presencesApi = inject(PresencesApiService);
  private galerieApi = inject(GalerieApiService);
  private vqApi = inject(VieQuotidienneApiService);
  private appreciationsApi = inject(AppreciationsApiService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  enfants = signal<Eleve[]>([]);
  selectedId = signal<string | null>(null);
  loading = signal(true);
  stats = signal<Stat[]>([]);
  domainesData = signal<{ key: string; acquis: number; total: number }[]>([]);
  humeurData = signal({ heureux: 0, neutre: 0, triste: 0, total: 0 });
  photos = signal<GaleriePhoto[]>([]);
  lightboxUrl = signal<string | null>(null);

  readonly selectedEnfant = computed(
    (): Eleve | null =>
      this.enfants().find((e) => e._id === this.selectedId()) ?? this.enfants()[0] ?? null,
  );

  readonly DOMAINS = [
    'Langage',
    'Mathématiques',
    'Activités artistiques',
    'Éducation physique',
    'Découverte du monde',
    'Comportement / Vie de classe',
  ];

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(false);
    forkJoin({ enfants: this.elevesApi.getEleves(this.ecoleId), annee: this.activeYear.resolve() })
      .pipe(this.childReads.untilCancelled())
      .subscribe({
        next: ({ enfants, annee }) => {
          this.enfants.set(enfants);
          this.periode = annee;
          if (enfants.length) this.selectEnfant(this.selection.initial(enfants));
          else this.loading.set(false);
        },
        error: () => {
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  selectEnfant(eleveId: string): void {
    if (eleveId === this.selectedId() && !this.error()) return;
    this.childReads.cancel();
    this.selection.remember(eleveId);
    this.selectedId.set(eleveId);
    this.lightboxUrl.set(null);
    this.loading.set(true);
    this.error.set(false);
    const dates = schoolYearBounds(this.periode);
    const months = schoolYearMonths(this.periode).map((m) =>
      this.presencesApi.getByEleveMonth(eleveId, m.year, m.month),
    );
    forkJoin({
      acquis: this.acquisApi.getByEleve(eleveId),
      galerie: this.galerieApi.getByEcole(this.ecoleId, undefined, eleveId),
      vq: this.vqApi.getByEleve(eleveId, { ...dates, limit: 300 }),
      appreciations: this.appreciationsApi.getByEleve(eleveId, this.periode),
      presences: months.length ? forkJoin(months) : of([]),
    })
      .pipe(this.childReads.untilCancelled())
      .subscribe({
        next: ({ acquis, galerie, vq, appreciations, presences }) => {
          this.buildStats(
            acquisAnnee(acquis, this.periode),
            galerie.filter((p) => p.createdAt >= dates.dateDebut && p.createdAt < dates.dateFin),
            vq,
            appreciations,
            presences.flat(),
          );
          this.loading.set(false);
        },
        error: () => {
          this.error.set(true);
          this.loading.set(false);
        },
      });
  }

  private buildStats(
    acquis: Acquis[],
    galerie: GaleriePhoto[],
    vq: VieQuotidienne[],
    appreciations: Appreciation[],
    presences: PresenceRecord[],
  ): void {
    const sessions = presences.filter((p) => p.statut === 'present' || p.statut === 'cantine');
    const joursPresent = new Set(sessions.map((p) => p.date.slice(0, 10))).size;
    const acquisCount = acquis.filter((a) => a.niveau === 'acquis').length;
    const enCoursCount = acquis.filter((a) => a.niveau === 'en_cours').length;
    const activitesCount = vq.reduce((s, r) => s + (r.activites?.length ?? 0), 0);
    const bonneHumeur = vq.filter((r) => r.humeur === 'heureux' || r.humeur === 'excite').length;
    const tauxPresence =
      presences.length > 0 ? Math.round((sessions.length / presences.length) * 100) : 0;

    this.humeurData.set({
      heureux: vq.filter((r) => r.humeur === 'heureux' || r.humeur === 'excite').length,
      neutre: vq.filter((r) => r.humeur === 'neutre' || r.humeur === 'fatigue').length,
      triste: vq.filter((r) => r.humeur === 'triste').length,
      total: vq.filter((r) => r.humeur !== null).length,
    });

    this.photos.set(galerie);

    this.domainesData.set(
      this.DOMAINS.map((key) => ({
        key,
        acquis: acquis.filter((a) => a.domaine === key && a.niveau === 'acquis').length,
        total: acquis.filter((a) => a.domaine === key).length,
      })),
    );

    const stats: Stat[] = [
      {
        key: 'presence',
        icon: '📅',
        labelKey: 'anneeChiffres.joursPresence',
        target: joursPresent,
        color: 'linear-gradient(135deg,#667eea 0%,#764ba2 100%)',
      },
      {
        key: 'taux',
        icon: '📈',
        labelKey: 'anneeChiffres.tauxPresence',
        target: tauxPresence,
        color: 'linear-gradient(135deg,#f093fb 0%,#f5576c 100%)',
        suffix: '%',
      },
      {
        key: 'acquis',
        icon: '⭐',
        labelKey: 'anneeChiffres.competencesAcquises',
        target: acquisCount,
        color: 'linear-gradient(135deg,#4facfe 0%,#00f2fe 100%)',
      },
      {
        key: 'enCours',
        icon: '🔄',
        labelKey: 'anneeChiffres.enCours',
        target: enCoursCount,
        color: 'linear-gradient(135deg,#43e97b 0%,#38f9d7 100%)',
      },
      {
        key: 'photos',
        icon: '📸',
        labelKey: 'anneeChiffres.photosGalerie',
        target: galerie.length,
        color: 'linear-gradient(135deg,#fa709a 0%,#fee140 100%)',
      },
      {
        key: 'activites',
        icon: '🎨',
        labelKey: 'anneeChiffres.activites',
        target: activitesCount,
        color: 'linear-gradient(135deg,#a18cd1 0%,#fbc2eb 100%)',
      },
      {
        key: 'humeur',
        icon: '😊',
        labelKey: 'anneeChiffres.joursHeureux',
        target: bonneHumeur,
        color: 'linear-gradient(135deg,#ffecd2 0%,#fcb69f 100%)',
      },
      {
        key: 'apprs',
        icon: '📝',
        labelKey: 'anneeChiffres.appreciations',
        target: appreciations.length,
        color: 'linear-gradient(135deg,#a1c4fd 0%,#c2e9fb 100%)',
      },
    ];
    this.stats.set(stats);
  }

  get prenom(): string {
    return this.selectedEnfant()?.prenom ?? '';
  }

  humeurPct(n: number): number {
    const t = this.humeurData().total;
    return t > 0 ? Math.round((n / t) * 100) : 0;
  }

  domainShort(key: string): string {
    const map: Record<string, string> = {
      Langage: 'Langage',
      Mathématiques: 'Maths',
      'Activités artistiques': 'Arts',
      'Éducation physique': 'Sport',
      'Découverte du monde': 'Découverte',
      'Comportement / Vie de classe': 'Vie de classe',
    };
    return map[key] ?? key;
  }

  domainIcon(key: string): string {
    const map: Record<string, string> = {
      Langage: '📖',
      Mathématiques: '🔢',
      'Activités artistiques': '🎨',
      'Éducation physique': '⚽',
      'Découverte du monde': '🌍',
      'Comportement / Vie de classe': '🤝',
    };
    return map[key] ?? '📚';
  }
}
