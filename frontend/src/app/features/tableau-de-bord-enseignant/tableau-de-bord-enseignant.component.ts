import { SchoolModulesService } from '../../core/services/school-modules.service';
import { activeClasses } from '../../core/services/class-selection';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, Observable, timeout } from 'rxjs';
import { finalize } from 'rxjs';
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
import { EvaluationsApiService, ProgrammeCours } from '../../core/services/evaluations-api.service';
import { syntheseClasses } from './synthese-classes';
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
  readonly schoolModules = inject(SchoolModulesService);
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
  private readonly evaluations = inject(EvaluationsApiService);
  private readonly programme = signal<ProgrammeCours | null>(null);
  readonly bilan = computed(() =>
    syntheseClasses(
      this.ecoleId,
      this.quickAnnee(),
      this.mesSections(),
      this.mesEleves(),
      this.programme(),
    ),
  );
  readonly nomsClasses = computed(() =>
    this.bilan()
      .classes.map((c) => c.nom)
      .join(' · '),
  );
  readonly bilanPret = computed(
    () => !this.loading() && this.disponible('Classes et élèves') && this.disponible('Cours'),
  );

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly userId = this.auth.currentUser()?.userId ?? '';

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
  quickAnnee = signal(currentSchoolYearForContext(this.auth.currentUser()));
  quickTrimestre = signal('T1');
  quickPeriode = computed(() => this.quickAnnee() + '-' + this.quickTrimestre());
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

  readonly selectedEleve = computed(
    () => this.mesEleves().find((e) => e._id === this.quickEleveId()) ?? null,
  );

  readonly erreurs = signal<string[]>([]);
  readonly enCours = signal<string[]>([]);

  disponible(bloc: string): boolean {
    return !this.enCours().includes(bloc) && !this.erreurs().includes(bloc);
  }

  private lire<T>(bloc: string, source: Observable<T>, appliquer: (valeur: T) => void): void {
    this.enCours.update((liste) => [...liste, bloc]);
    source
      .pipe(
        timeout(30000),
        finalize(() => {
          this.enCours.update((liste) => liste.filter((item) => item !== bloc));
          if (bloc === 'Classes et élèves') this.loading.set(false);
        }),
      )
      .subscribe({
        next: appliquer,
        error: () => this.erreurs.update((liste) => [...liste, bloc]),
      });
  }

  ngOnInit(): void {
    this.anneeActive.resolve().subscribe((code) => {
      this.quickAnnee.set(code);
      this.chargerTableau();
    });
  }

  chargerTableau(): void {
    if (this.enCours().length) return;
    this.loading.set(true);
    this.erreurs.set([]);
    this.programme.set(null);
    if (
      this.auth.currentUser()?.ecolePays === 'ML' &&
      this.auth.hasRole('ENSEIGNANT') &&
      !this.auth.hasRole('ADMIN') &&
      !this.auth.hasRole('DIRECTEUR')
    ) {
      this.lire('Cours', this.evaluations.programme(this.quickAnnee()), (data) =>
        this.programme.set(data),
      );
    }
    const in30 = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    this.lire('Agenda', this.agendaApi.getByEcole(this.ecoleId, this.today, in30), (events) =>
      this.evenements.set(events.slice(0, 5)),
    );
    this.lire('Compétences', this.referentielApi.getAll(this.ecoleId), (items) =>
      this.competencesDisponibles.set(items as CompetenceRef[]),
    );
    this.lire('Messages', this.messagesApi.countUnread(this.ecoleId), (r) =>
      this.messagesNonLus.set(r.nonLus),
    );
    this.lire(
      'Classes et élèves',
      forkJoin({
        sections: this.sectionsApi.getByEcole(this.ecoleId, this.quickAnnee()),
        eleves: this.elevesApi.getEleves(this.ecoleId),
      }),
      ({ sections, eleves }) => {
        const mes = activeClasses(sections, this.ecoleId, this.quickAnnee(), this.userId);
        this.mesSections.set(mes);

        const mySectionIds = new Set(mes.map((s) => s._id));
        const actifs = eleves.filter(
          (e) => e.actif && e.sectionId && mySectionIds.has(e.sectionId),
        );
        this.mesEleves.set(actifs);

        if (!actifs.length) return;
        const myEleveIds = new Set(actifs.map((e) => e._id));
        this.lire('Présences', this.presencesApi.getByDate(this.ecoleId, this.today), (records) => {
          const myRec = records.filter((r) => myEleveIds.has(r.eleveId));
          const present = myRec.filter(
            (r) => r.statut === 'present' || r.statut === 'cantine',
          ).length;
          const absent = myRec.filter(
            (r) => r.statut === 'absent' || r.statut === 'justifie',
          ).length;
          const nonSaisi = actifs.length - myRec.length;
          this.presencesStats.set({ present, absent, nonSaisi, total: actifs.length });
        });
        this.lire('Alertes', this.presencesApi.getAlertes(this.ecoleId), (rows) => {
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
        });
      },
    );
  }

  async saveQuickAcquis(): Promise<void> {
    const eleveId = this.quickEleveId();
    const compId = this.quickCompId();
    if (this.quickSaving() || !eleveId || !compId) return;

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
