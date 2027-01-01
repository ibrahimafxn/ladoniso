import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { activeClasses, chooseClass, isSchoolClass } from '../../core/services/class-selection';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { onSchoolUpdate } from '../../shared/utils/school-updates';
import { Component, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize, Observable, Subscription, timeout } from 'rxjs';
import {
  EmploiDuTempsApiService,
  ModePlanning,
  PropositionPlanning,
  Creneau,
  CreateCreneauDto,
} from '../../core/services/emploi-du-temps-api.service';
import {
  SectionsApiService,
  Section,
  NIVEAU_TO_CYCLE,
} from '../../core/services/sections-api.service';
import {
  UtilisateursApiService,
  UtilisateurStaff,
} from '../../core/services/utilisateurs-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

const JOURS_KEYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'];

const MATIERES_COULEURS: Record<string, string> = {
  Langage: '#1565c0',
  Français: '#2563eb',
  'Dictée classique': '#9333ea',
  'Animation lecture': '#0f766e',
  TICE: '#0ea5e9',
  Technologie: '#2563eb',
  Mathématiques: '#2e7d32',
  Sciences: '#16a34a',
  'Sciences et Technologie': '#0f766e',
  'Histoire-Géographie': '#f59e0b',
  'Éducation aux Droits de l’Homme et à la Citoyenneté': '#db2777',
  'Arts plastiques': '#ad1457',
  'Éducation physique': '#e65100',
  'Découverte du monde': '#00838f',
  Musique: '#6a1b9a',
  'Vie de classe': '#546e7a',
  Autre: '#757575',
};

// Créneaux de 30 min de 7h30 à 17h30
const SLOTS: string[] = [];
for (let h = 7; h < 18; h++) {
  SLOTS.push(`${String(h).padStart(2, '0')}:00`);
  SLOTS.push(`${String(h).padStart(2, '0')}:30`);
}
SLOTS.push('18:00');

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Date au format ISO local 'YYYY-MM-DD' (sans décalage de fuseau). */
function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Lundi de la semaine contenant `d`, au format ISO 'YYYY-MM-DD'. */
function mondayOf(d: Date): string {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (date.getDay() + 6) % 7; // 0 = lundi
  date.setDate(date.getDate() - offset);
  return toIsoDate(date);
}

/** Parse 'YYYY-MM-DD' en Date locale (minuit). */
function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

interface JourSemaine {
  key: string; // clé i18n du jour
  iso: string; // date 'YYYY-MM-DD'
  dayNum: number; // quantième
  monthShort: string;
  isToday: boolean;
}

@Component({
  selector: 'app-emploi-du-temps',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule, ActionButtonDirective],
  templateUrl: './emploi-du-temps.component.html',
  styleUrl: './emploi-du-temps.component.scss',
})
export class EmploiDuTempsComponent implements OnInit {
  private edtApi = inject(EmploiDuTempsApiService);
  private sectionsApi = inject(SectionsApiService);
  private usersApi = inject(UtilisateursApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly direction = computed(() => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'));
  readonly personnel = computed(() => this.direction() || this.auth.hasRole('ENSEIGNANT'));
  readonly modes = [
    { id: 'centralise', label: 'Centralisé' },
    { id: 'collaboratif', label: 'Collaboratif' },
    { id: 'autonome', label: 'Autonome' },
  ] as const;
  readonly attente = computed(() => this.propositions().filter((p) => p.etat === 'attente').length);
  mode = signal<ModePlanning | null>(null);
  propositions = signal<PropositionPlanning[]>([]);
  info = signal('');
  classesEnAttente = signal<string[]>([]);
  suiviErreur = signal(false);
  private salleClasse = signal('');
  private suiviSub?: Subscription;
  readonly proposition = computed(
    () => !this.direction() && this.auth.hasRole('ENSEIGNANT') && this.mode() === 'collaboratif',
  );
  readonly isEditor = computed(
    () =>
      this.direction() ||
      this.proposition() ||
      (this.auth.hasRole('ENSEIGNANT') && this.mode() === 'autonome'),
  );
  actualiser() {
    const classe = this.selectedSection();
    if (!this.personnel() || !classe) return;
    this.suiviSub?.unsubscribe();
    this.suiviSub = this.edtApi
      .suivi(classe._id)
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          if (this.mode() && this.mode() !== r.mode) this.showForm.set(false);
          this.salleClasse.set(r.salleClasse ?? '');
          this.mode.set(r.mode);
          this.classesEnAttente.set(r.classes);
          this.propositions.set(r.propositions);
          this.suiviErreur.set(false);
        },
        error: () => {
          this.salleClasse.set('');
          this.suiviErreur.set(true);
          this.mode.set(null);
          this.classesEnAttente.set([]);
          this.showForm.set(false);
          this.propositions.set([]);
        },
      });
  }
  private envoyer(obs: Observable<unknown>, message: string) {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.info.set('');
    const generation = this.generation;
    obs
      .pipe(
        timeout(25000),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          if (generation === this.generation) {
            this.info.set(message);
            this.showForm.set(false);
            this.editingId.set(null);
            this.reloadCurrentSection();
          }
          this.actualiser();
        },
        error: (e) => {
          if (generation === this.generation)
            this.error.set(
              typeof e?.error?.message === 'string'
                ? e.error.message
                : 'Action non confirmée. Actualisez le planning avant de réessayer.',
            );
          this.actualiser();
        },
      });
  }
  async changer(mode: ModePlanning) {
    if (!this.direction() || this.mode() === mode || this.saving()) return;
    if (
      await this.confirmSvc.confirm({
        title: 'Modifier les droits de tout l’établissement ?',
        message:
          mode === 'autonome'
            ? 'Chaque enseignant pourra publier, modifier et supprimer les créneaux de ses classes directement.'
            : mode === 'centralise'
              ? 'Seule la direction pourra modifier les horaires.'
              : 'La direction devra valider chaque proposition des enseignants.',
        confirmLabel: 'Appliquer',
        type: 'danger',
      })
    )
      this.envoyer(this.edtApi.regler(mode), 'Mode mis à jour pour tout l’établissement.');
  }
  async decider(p: PropositionPlanning, ok: boolean) {
    if (!this.direction() || this.saving()) return;
    const section = this.selectedSection();
    if (
      (await this.confirmSvc.confirm({
        title: ok ? 'Publier ce changement ?' : 'Refuser cette proposition ?',
        message: ok ? 'Le planning des familles sera mis à jour.' : 'Le planning restera inchangé.',
        confirmLabel: ok ? 'Publier' : 'Refuser',
        type: 'danger',
      })) &&
      this.selectedSection() === section
    )
      this.envoyer(
        this.edtApi.decider(p._id, ok),
        ok ? 'Changement publié.' : 'Proposition refusée.',
      );
  }
  resume(c: Creneau) {
    return [
      this.ts.t('emploiDuTemps.' + JOURS_KEYS[c.jour]),
      c.heureDebut + '–' + c.heureFin,
      c.matiere,
      c.salle,
      c.enseignantId ? this.enseignantNom(c.enseignantId) : '',
      c.semaine ? 'Semaine du ' + c.semaine : 'Chaque semaine',
      c.semainesAnnulees?.length ? 'Annulé les semaines du ' + c.semainesAnnulees.join(', ') : '',
      c.description,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  readonly JOURS_KEYS = JOURS_KEYS;
  readonly SLOTS = SLOTS;
  readonly MATIERES = Object.keys(MATIERES_COULEURS);

  private readonly assignedSections = signal<Section[]>([]);
  readonly showDemo = signal(false);
  readonly hasDemo = computed(() => this.assignedSections().some((s) => !isSchoolClass(s)));
  readonly sections = computed(() => {
    const rows = this.assignedSections();
    if (!this.direction()) return rows;
    return rows.filter((s) => isSchoolClass(s) !== this.showDemo());
  });
  selectedSection = signal<Section | null>(null);
  creneaux = signal<Creneau[]>([]);
  enseignants = signal<UtilisateurStaff[]>([]);
  loading = signal(false);
  saving = signal(false);
  error = signal<string | null>(null);

  // Semaine affichée — lundi ISO 'YYYY-MM-DD'.
  currentMonday = signal<string>(mondayOf(new Date()));

  // Jour affiché en vue mobile (0=lundi … 4=vendredi). Initialisé sur le jour
  // courant si on est en semaine, sinon lundi.
  mobileDayIndex = signal<number>(this.initialMobileDay());

  showForm = signal(false);
  editingId = signal<string | null>(null);
  formJour = signal(0);
  formDebut = signal('08:00');
  formFin = signal('09:00');
  formMatiere = signal('Langage');
  formEnseignantId = signal('');
  formSalle = signal('');
  formDesc = signal('');
  formCouleur = signal('#1565c0');
  // false = créneau récurrent (modèle) ; true = séance propre à la semaine affichée.
  formExceptionnel = signal(false);

  /** Les 5 jours ouvrés de la semaine affichée, avec leur date réelle. */
  weekDays = computed((): JourSemaine[] => {
    const monday = parseIso(this.currentMonday());
    const todayIso = toIsoDate(new Date());
    return JOURS_KEYS.map((key, i) => {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const iso = toIsoDate(d);
      return {
        key,
        iso,
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString(this.ts.lang(), { month: 'short' }),
        isToday: iso === todayIso,
      };
    });
  });

  /** Libellé de la semaine affichée, ex. « 11 – 15 mai 2026 ». */
  weekLabel = computed(() => {
    const monday = parseIso(this.currentMonday());
    const friday = new Date(monday);
    friday.setDate(friday.getDate() + 4);
    const debut = monday.toLocaleDateString(this.ts.lang(), { day: 'numeric', month: 'long' });
    const fin = friday.toLocaleDateString(this.ts.lang(), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `${debut} – ${fin}`;
  });

  /** Vrai si la semaine affichée est la semaine en cours. */
  isCurrentWeek = computed(() => this.currentMonday() === mondayOf(new Date()));

  /** Index lundi…vendredi du jour courant ; 0 (lundi) si week-end. */
  private initialMobileDay(): number {
    const day = new Date().getDay(); // 0=dim … 6=sam
    if (day === 0 || day === 6) return 0;
    return day - 1; // 1→0 (lundi) … 5→4 (vendredi)
  }

  /** Créneaux d'un jour, triés par heure de début (pour la vue mobile). */
  creneauxOfDay(jour: number): Creneau[] {
    return this.creneaux()
      .filter((c) => c.jour === jour)
      .sort((a, b) => timeToMinutes(a.heureDebut) - timeToMinutes(b.heureDebut));
  }

  /** Le jour affiché en vue mobile, en objet `JourSemaine` complet. */
  mobileCurrentDay = computed((): JourSemaine => this.weekDays()[this.mobileDayIndex()]);

  /** Avant la grille mobile : navigation jour précédent (recule de semaine si lundi). */
  prevDay(): void {
    const i = this.mobileDayIndex();
    if (i === 0) {
      this.shiftWeek(-7);
      this.mobileDayIndex.set(4);
    } else {
      this.mobileDayIndex.set(i - 1);
    }
  }

  /** Navigation jour suivant (passe à la semaine d'après si vendredi). */
  nextDay(): void {
    const i = this.mobileDayIndex();
    if (i === 4) {
      this.shiftWeek(7);
      this.mobileDayIndex.set(0);
    } else {
      this.mobileDayIndex.set(i + 1);
    }
  }

  /** Va au jour courant (et semaine courante). */
  goTodayMobile(): void {
    this.currentMonday.set(mondayOf(new Date()));
    this.mobileDayIndex.set(this.initialMobileDay());
    this.reloadCurrentSection();
  }

  // Grille: creneaux[jour][slot_index] → créneaux actifs à ce slot
  grille = computed((): Record<number, Record<string, Creneau[] | undefined>> => {
    const grid: Record<number, Record<string, Creneau[] | undefined>> = {};
    for (let j = 0; j < 5; j++) grid[j] = {};
    for (const c of this.creneaux()) {
      const startMin = timeToMinutes(c.heureDebut);
      const endMin = timeToMinutes(c.heureFin);
      for (const slot of SLOTS) {
        const slotMin = timeToMinutes(slot);
        if (slotMin >= startMin && slotMin < endMin) {
          if (!grid[c.jour][slot]) grid[c.jour][slot] = [];
          grid[c.jour][slot]!.push(c);
        }
      }
    }
    return grid;
  });

  isFirstSlot(_jour: number, slot: string, creneau: Creneau): boolean {
    return (
      slot === creneau.heureDebut ||
      !SLOTS.includes(creneau.heureDebut) ||
      timeToMinutes(slot) === Math.max(timeToMinutes(SLOTS[0]), timeToMinutes(creneau.heureDebut))
    );
  }

  /**
   * Hauteur du bloc en pixels selon la durée réelle du cours (1 slot = 30 min = 60px).
   * Permet d'afficher un cours de 2h sur 4 cellules au lieu d'une seule.
   */
  blockHeightPx(c: Creneau): number {
    const SLOT_HEIGHT_PX = 60;
    const MARGIN_PX = 4;
    const dureeMin = timeToMinutes(c.heureFin) - timeToMinutes(c.heureDebut);
    if (dureeMin <= 0) return SLOT_HEIGHT_PX - MARGIN_PX;
    return Math.max(20, (dureeMin / 30) * SLOT_HEIGHT_PX - MARGIN_PX);
  }

  /**
   * Décalage vertical en pixels si l'heure de début ne tombe pas pile sur un
   * slot de 30 min (ex. 8h15 → décalage de 30px).
   */
  blockOffsetPx(c: Creneau): number {
    const SLOT_HEIGHT_PX = 60;
    const startMin = timeToMinutes(c.heureDebut);
    const slotMin = Math.floor(startMin / 30) * 30;
    return ((startMin - slotMin) / 30) * SLOT_HEIGHT_PX;
  }

  private normalizeMatiere(matiere: string): string {
    return matiere
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private getCategorieMatiere(matiere: string): 'langues' | 'mathsSciences' | 'autres' | 'inconnu' {
    const normalized = this.normalizeMatiere(matiere);
    if (
      normalized.includes('dictee') ||
      normalized.includes('dict') ||
      normalized.includes('lecture') ||
      normalized.includes('francais') ||
      normalized.includes('langage') ||
      normalized.includes('anglais')
    ) {
      return 'langues';
    }
    if (
      normalized.includes('math') ||
      normalized.includes('science') ||
      normalized.includes('technologie') ||
      normalized.includes('tice')
    ) {
      return 'mathsSciences';
    }
    if (
      normalized.includes('histoire') ||
      normalized.includes('geographie') ||
      normalized.includes('edhc') ||
      normalized.includes('eps') ||
      normalized.includes('arts') ||
      normalized.includes('decouverte') ||
      normalized.includes('vie de classe')
    ) {
      return 'autres';
    }
    return 'inconnu';
  }

  private isDicteeMatiere(matiere: string): boolean {
    const normalized = this.normalizeMatiere(matiere);
    return normalized.includes('dictee') || normalized.includes('dict');
  }

  private isLectureMatiere(matiere: string): boolean {
    const normalized = this.normalizeMatiere(matiere);
    return normalized.includes('lecture') || normalized.includes('animation lecture');
  }

  private minutesOf(c: Creneau): number {
    return Math.max(0, timeToMinutes(c.heureFin) - timeToMinutes(c.heureDebut));
  }

  readonly compliance = computed(() => {
    const section = this.selectedSection();
    const creneaux = this.creneaux().filter((c) => !this.isAnnule(c));
    const totals = { langues: 0, mathsSciences: 0, autres: 0, inconnu: 0 };
    let dicteeSessions = 0;
    let lectureSessions = 0;
    let totalMinutes = 0;

    for (const c of creneaux) {
      const minutes = this.minutesOf(c);
      totalMinutes += minutes;
      totals[this.getCategorieMatiere(c.matiere)] += minutes;
      if (this.isDicteeMatiere(c.matiere)) dicteeSessions += 1;
      if (this.isLectureMatiere(c.matiere)) lectureSessions += 1;
    }

    const targets = { langues: 0.45, mathsSciences: 0.35, autres: 0.2 };
    const categories = {
      langues: {
        label: 'Langues',
        minutes: totals.langues,
        ratio: totalMinutes ? totals.langues / totalMinutes : 0,
        target: targets.langues,
        compliant:
          totalMinutes > 0
            ? Math.abs(totals.langues / totalMinutes - targets.langues) <= 0.12
            : true,
      },
      mathsSciences: {
        label: 'Maths + Sciences',
        minutes: totals.mathsSciences,
        ratio: totalMinutes ? totals.mathsSciences / totalMinutes : 0,
        target: targets.mathsSciences,
        compliant:
          totalMinutes > 0
            ? Math.abs(totals.mathsSciences / totalMinutes - targets.mathsSciences) <= 0.12
            : true,
      },
      autres: {
        label: 'Univers social / Autres',
        minutes: totals.autres,
        ratio: totalMinutes ? totals.autres / totalMinutes : 0,
        target: targets.autres,
        compliant:
          totalMinutes > 0 ? Math.abs(totals.autres / totalMinutes - targets.autres) <= 0.12 : true,
      },
    } as const;

    const warnings: string[] = [];
    if (totalMinutes === 0) {
      warnings.push('Aucun créneau enregistré pour cette semaine.');
    }
    if (dicteeSessions === 0 && section?.niveau && ['CP1', 'CP2'].includes(section.niveau)) {
      warnings.push('Aucune séance de dictée classique détectée pour CP1/CP2.');
    }
    if (lectureSessions === 0) {
      warnings.push('Aucun créneau d’animation lecture détecté.');
    }

    return {
      section,
      totalMinutes,
      categories,
      dicteeSessions,
      lectureSessions,
      dicteeRequired: !!section && ['CP1', 'CP2'].includes(section.niveau),
      dicteePresent: dicteeSessions > 0,
      lecturePresent: lectureSessions > 0,
      allDomainsCompliant:
        categories.langues.compliant &&
        categories.mathsSciences.compliant &&
        categories.autres.compliant,
      warnings,
    };
  });

  /** Séance propre à une semaine donnée (et non au modèle récurrent). */
  isExceptionnel(c: Creneau): boolean {
    return c.semaine != null;
  }

  /** Créneau récurrent annulé pour la semaine affichée (férié, compo…). */
  isAnnule(c: Creneau): boolean {
    return c.semaine == null && (c.semainesAnnulees ?? []).includes(this.currentMonday());
  }

  private destroyRef = inject(DestroyRef);
  private lecture?: Subscription;
  private generation = 0;
  ngOnInit(): void {
    onSchoolUpdate(this.destroyRef, () => {
      const s = this.selectedSection();
      if (this.saving()) return;
      this.actualiser();
      if (s && !this.showForm() && !this.loading() && !this.error()) this.loadCreneaux(s._id, true);
    });
    this.loadSections();
    // Liste des enseignants : alimente le sélecteur du formulaire et la
    // résolution des noms (accessible aux directeurs, enseignants et parents).
    this.usersApi.listEnseignants().subscribe({
      next: (list) => this.enseignants.set(list),
      error: () => {},
    });
  }

  /** Nom affichable d'un enseignant à partir de son identifiant. */
  enseignantNom(id: string | null | undefined): string {
    if (!id) return this.ts.t('emploiDuTemps.aucunEnseignant');
    const u = this.enseignants().find((e) => e._id === id);
    if (!u) return this.ts.t('emploiDuTemps.aucunEnseignant');
    return `${u.prenom ?? ''} ${u.nom ?? ''}`.trim() || u.email;
  }

  /** Libellé du cycle d'une section (Maternelle / Primaire / Collège / Lycée). */
  cycleLabel(section: Section | null): string {
    if (!section) return '';
    const cycle = NIVEAU_TO_CYCLE[section.niveau];
    if (cycle === 'lycee') return 'Lycée';
    if (cycle === 'college') return 'Collège';
    if (cycle === 'primaire') return 'Primaire';
    return 'Maternelle';
  }

  // ── Navigation par semaine ────────────────────────────────────────────────

  prevWeek(): void {
    this.shiftWeek(-7);
  }
  nextWeek(): void {
    this.shiftWeek(7);
  }

  goToday(): void {
    const today = mondayOf(new Date());
    if (today === this.currentMonday()) return;
    this.currentMonday.set(today);
    this.reloadCurrentSection();
  }

  private shiftWeek(days: number): void {
    const d = parseIso(this.currentMonday());
    d.setDate(d.getDate() + days);
    this.currentMonday.set(toIsoDate(d));
    this.reloadCurrentSection();
  }

  private reloadCurrentSection(): void {
    const s = this.selectedSection();
    if (s) this.loadCreneaux(s._id);
  }

  loadSections(): void {
    this.sectionsApi.getByEcole(this.ecoleId).subscribe({
      next: (sections) => {
        this.assignedSections.set(activeClasses(sections, this.ecoleId));
        this.syncSelection();
      },
      error: () => this.error.set('Classes indisponibles. Réessayez.'),
    });
  }

  toggleDemo(): void {
    this.showDemo.update((visible) => !visible);
    const current = this.selectedSection();
    if (!current || !this.sections().includes(current)) this.syncSelection();
  }

  private syncSelection(): void {
    const current = chooseClass(this.sections(), this.selectedSection()?._id);
    if (current) this.selectSection(current);
    else {
      this.lecture?.unsubscribe();
      this.suiviSub?.unsubscribe();
      this.salleClasse.set('');
      this.showForm.set(false);
      this.selectedSection.set(null);
      this.creneaux.set([]);
      this.propositions.set([]);
      this.error.set('Aucune classe active disponible.');
    }
  }

  selectSection(s: Section): void {
    this.salleClasse.set('');
    this.selectedSection.set(s);
    this.info.set('');
    this.propositions.set([]);
    this.actualiser();
    this.loadCreneaux(s._id);
  }

  loadCreneaux(sectionId: string, background = false): void {
    this.lecture?.unsubscribe();
    this.generation++;
    if (!background) {
      this.creneaux.set([]);
      this.showForm.set(false);
      this.editingId.set(null);
    }
    this.error.set(null);
    this.loading.set(!background);
    this.lecture = this.edtApi
      .getBySection(this.ecoleId, sectionId, this.currentMonday(), true)
      .pipe(
        timeout(18000),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (data) => this.creneaux.set(data),
        error: () => this.error.set(this.ts.t('emploiDuTemps.erreurChargement')),
      });
  }

  openForm(jour = 0): void {
    this.editingId.set(null);
    this.formJour.set(jour);
    this.formDebut.set('08:00');
    this.formFin.set('09:00');
    this.formMatiere.set('Langage');
    this.formEnseignantId.set('');
    this.formSalle.set(this.salleClasse());
    this.formDesc.set('');
    this.formCouleur.set(MATIERES_COULEURS['Langage']);
    this.formExceptionnel.set(false);
    this.showForm.set(true);
  }

  startEdit(c: Creneau): void {
    this.editingId.set(c._id);
    this.formJour.set(c.jour);
    this.formDebut.set(c.heureDebut);
    this.formFin.set(c.heureFin);
    this.formMatiere.set(c.matiere);
    this.formEnseignantId.set(c.enseignantId ?? '');
    this.formSalle.set(c.salle ?? '');
    this.formDesc.set(c.description ?? '');
    this.formCouleur.set(c.couleur);
    this.formExceptionnel.set(c.semaine != null);
    this.showForm.set(true);
  }

  onMatiereChange(matiere: string): void {
    this.formMatiere.set(matiere);
    if (MATIERES_COULEURS[matiere]) this.formCouleur.set(MATIERES_COULEURS[matiere]);
  }

  async saveCreneau(): Promise<void> {
    const section = this.selectedSection();
    if (
      !this.isEditor() ||
      this.saving() ||
      !section ||
      !this.formDebut() ||
      !this.formFin() ||
      !this.formMatiere()
    )
      return;

    const dto: CreateCreneauDto = {
      ecoleId: this.ecoleId,
      sectionId: section._id,
      jour: this.formJour(),
      heureDebut: this.formDebut(),
      heureFin: this.formFin(),
      matiere: this.formMatiere(),
      enseignantId: this.formEnseignantId() || null,
      salle: this.formSalle() || null,
      // Séance exceptionnelle → rattachée à la semaine affichée ; sinon modèle récurrent.
      semaine: this.formExceptionnel() ? this.currentMonday() : null,
      description: this.formDesc(),
      couleur: this.formCouleur(),
    };

    if (dto.heureFin <= dto.heureDebut) {
      this.error.set('La fin doit suivre le début.');
      return;
    }
    const id = this.editingId();
    if (this.proposition())
      this.envoyer(this.edtApi.proposer(id, dto), 'Proposition envoyée à la direction.');
    else
      this.envoyer(id ? this.edtApi.update(id, dto) : this.edtApi.create(dto), 'Créneau publié.');
  }
  /** Annule / rétablit un créneau récurrent pour la semaine affichée. */
  toggleAnnulation(c: Creneau): void {
    if (!this.isEditor()) return;
    const wk = this.currentMonday();
    const current = c.semainesAnnulees ?? [];
    const next = current.includes(wk) ? current.filter((w) => w !== wk) : [...current, wk];
    const dto = { semainesAnnulees: next, ecoleId: c.ecoleId, sectionId: c.sectionId };
    if (this.proposition())
      this.envoyer(this.edtApi.proposer(c._id, dto), 'Proposition envoyée à la direction.');
    else this.envoyer(this.edtApi.update(c._id, dto), 'Semaine mise à jour.');
  }
  async deleteCreneau(c: Creneau): Promise<void> {
    if (!this.isEditor()) return;
    const gen = this.generation;
    const proposer = this.proposition();
    const jourLabel = this.ts.t(`emploiDuTemps.${JOURS_KEYS[c.jour]}`);
    const ok = await this.confirmSvc.confirm({
      title: proposer ? 'Proposer la suppression ?' : this.ts.t('emploiDuTemps.supprimerCreneau'),
      message: `${this.ts.t('common.delete')} "${c.matiere}" (${jourLabel} ${c.heureDebut}–${c.heureFin}) ?`,
      confirmLabel: proposer ? 'Proposer' : this.ts.t('common.delete'),
      type: 'danger',
    });
    if (!ok || gen !== this.generation || proposer !== this.proposition()) return;
    if (proposer) this.envoyer(this.edtApi.proposer(c._id), 'Suppression proposée à la direction.');
    else this.envoyer(this.edtApi.delete(c._id), 'Créneau supprimé.');
  }
}
