import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { catchError, of, finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AgendaApiService, Evenement, TYPE_LABELS } from '../../core/services/agenda-api.service';
import { PresencesApiService } from '../../core/services/presences-api.service';
import { MessagesApiService } from '../../core/services/messages-api.service';
import {
  AcquisApiService,
  NiveauMaitrise,
  UpsertAcquisDto,
} from '../../core/services/acquis-api.service';
import { ReferentielApiService, CompetenceRef } from '../../core/services/referentiel-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { PwaBrandingService } from '../../core/services/pwa-branding.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { RadarClasseComponent } from '../radar-classe/radar-classe.component';
import { AlertesPedagogiquesComponent } from '../alertes-pedagogiques/alertes-pedagogiques.component';

@Component({
  selector: 'app-tableau-de-bord-enseignant',
  standalone: true,
  imports: [CommonModule, RouterLink, RadarClasseComponent, AlertesPedagogiquesComponent],
  templateUrl: './tableau-de-bord-enseignant.component.html',
  styleUrls: ['./tableau-de-bord-enseignant.component.scss'],
})
export class TableauDeBordEnseignantComponent implements OnInit {
  readonly auth = inject(AuthService);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  private agendaApi = inject(AgendaApiService);
  private presencesApi = inject(PresencesApiService);
  private messagesApi = inject(MessagesApiService);
  private acquisApi = inject(AcquisApiService);
  private referentielApi = inject(ReferentielApiService);
  private anneeActive = inject(AnneeScolaireActiveService);
  readonly ts = inject(TranslationService);
  private readonly pwaBranding = inject(PwaBrandingService);
  readonly schoolLogoUrl = this.pwaBranding.schoolLogoUrl;

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly userId = this.auth.currentUser()?.userId ?? '';

  onSchoolLogoError(event: Event): void {
    this.pwaBranding.markLogoLoadFailed(
      (event.target as HTMLImageElement | null)?.currentSrc || this.schoolLogoUrl(),
    );
  }

  mesSections = signal<Section[]>([]);
  mesEleves = signal<Eleve[]>([]);
  evenements = signal<Evenement[]>([]);
  messagesNonLus = signal(0);
  presencesStats = signal<{ present: number; absent: number; nonSaisi: number; total: number }>({
    present: 0,
    absent: 0,
    nonSaisi: 0,
    total: 0,
  });
  alertes = signal<{ eleveId: string; prenom: string; nom: string; absences: number }[]>([]);
  loading = signal(true);

  // Saisie rapide acquis
  competencesDisponibles = signal<CompetenceRef[]>([]);
  quickEleveId = signal('');
  quickCompId = signal('');
  quickNiveau = signal<NiveauMaitrise>('acquis');
  quickPeriode = signal(currentSchoolYearForContext(this.auth.currentUser()));
  quickSaving = signal(false);
  quickSuccess = signal<string | null>(null);
  quickError = signal<string | null>(null);

  readonly NIVEAUX: { value: NiveauMaitrise; labelKey: string }[] = [
    { value: 'acquis', labelKey: 'acquis.acquis' },
    { value: 'en_cours', labelKey: 'acquis.enCours' },
    { value: 'non_evalue', labelKey: 'acquis.nonEvalue' },
  ];

  readonly today = new Date().toISOString().slice(0, 10);
  readonly typeLabels = TYPE_LABELS;

  get dateLabel(): string {
    const localeMap: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-SA' };
    const locale = localeMap[this.ts.lang()] ?? 'fr-FR';
    return new Date().toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  get prenomLabel(): string {
    const u = this.auth.currentUser();
    if (u?.prenom) return u.prenom;
    const email = u?.email ?? '';
    const local = email.split('@')[0];
    const parts = local.split(/[._-]/);
    return parts[0] ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : local;
  }

  readonly selectedEleve = computed(
    () => this.mesEleves().find((e) => e._id === this.quickEleveId()) ?? null,
  );

  ngOnInit(): void {
    this.anneeActive.resolve().subscribe((code) => this.quickPeriode.set(code));

    const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

    forkJoin({
      sections: this.sectionsApi.getByEcole(this.ecoleId),
      eleves: this.elevesApi.getEleves(this.ecoleId),
      evenements: this.agendaApi
        .getByEcole(this.ecoleId, this.today, in30)
        .pipe(catchError(() => of([]))),
      competences: this.referentielApi.getAll(this.ecoleId).pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ sections, eleves, evenements, competences }) => {
        const mes = sections.filter((s) => s.enseignantId === this.userId);
        this.mesSections.set(mes);

        const mySectionIds = new Set(mes.map((s) => s._id));
        const actifs = eleves.filter(
          (e) => e.actif && e.sectionId && mySectionIds.has(e.sectionId),
        );
        this.mesEleves.set(actifs);
        this.evenements.set(evenements.slice(0, 5));
        this.competencesDisponibles.set(competences as CompetenceRef[]);

        if (actifs.length > 0) {
          const myEleveIds = new Set(actifs.map((e) => e._id));

          this.presencesApi.getByDate(this.ecoleId, this.today).subscribe({
            next: (records) => {
              const myRec = records.filter((r) => myEleveIds.has(r.eleveId));
              const present = myRec.filter(
                (r) => r.statut === 'present' || r.statut === 'cantine',
              ).length;
              const absent = myRec.filter(
                (r) => r.statut === 'absent' || r.statut === 'justifie',
              ).length;
              const nonSaisi = actifs.length - myRec.length;
              this.presencesStats.set({ present, absent, nonSaisi, total: actifs.length });
            },
            error: () => {},
          });

          this.presencesApi.getAlertes(this.ecoleId).subscribe({
            next: (rows) => {
              const enriched = rows
                .filter((r) => myEleveIds.has(r.eleveId))
                .map((r) => {
                  const eleve = actifs.find((e) => e._id === r.eleveId);
                  return {
                    eleveId: r.eleveId,
                    prenom: eleve?.prenom ?? '—',
                    nom: eleve?.nom ?? '',
                    absences: r.absences,
                  };
                })
                .sort((a, b) => b.absences - a.absences);
              this.alertes.set(enriched);
            },
            error: () => {},
          });
        }

        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    this.messagesApi.countUnread(this.ecoleId).subscribe({
      next: (r) => this.messagesNonLus.set(r.nonLus),
      error: () => {},
    });
  }

  async saveQuickAcquis(): Promise<void> {
    const eleveId = this.quickEleveId();
    const compId = this.quickCompId();
    if (!eleveId || !compId) return;

    const comp = this.competencesDisponibles().find((c) => c._id === compId);
    if (!comp) return;

    this.quickSaving.set(true);
    this.quickSuccess.set(null);
    this.quickError.set(null);

    const dto: UpsertAcquisDto = {
      ecoleId: this.ecoleId,
      eleveId,
      competence: comp.libelle,
      niveau: this.quickNiveau(),
      periode: this.quickPeriode(),
    };

    this.acquisApi
      .upsert(dto)
      .pipe(finalize(() => this.quickSaving.set(false)))
      .subscribe({
        next: () => {
          this.quickSuccess.set(this.ts.t('tdb.acquisSaisi'));
          setTimeout(() => this.quickSuccess.set(null), 3000);
        },
        error: () => this.quickError.set(this.ts.t('tdb.erreurSaisie')),
      });
  }

  typeColor(type: string): string {
    const map: Record<string, string> = {
      SORTIE: '#1565c0',
      REUNION: '#6a1b9a',
      CONGE: '#e53935',
      ACTIVITE: '#2e7d32',
      RAPPEL: '#fb8c00',
      INTERVENANT: '#00838f',
      RYTHME: '#546e7a',
      AUTRE: '#757575',
    };
    return map[type] ?? '#757575';
  }

  formatDate(d: string): string {
    const localeMap: Record<string, string> = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-SA' };
    const locale = localeMap[this.ts.lang()] ?? 'fr-FR';
    return new Date(d).toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
    });
  }
}
