import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { classLabel } from '../../shared/class-picker/class-label.pipe';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { messageErreurApi } from '../../core/http/message-erreur';
import { SchoolAlertComponent } from '../../shared/school-alert/school-alert.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize, forkJoin } from 'rxjs';
import {
  AbsenceJustification,
  PresencesApiService,
  PresenceEntry,
  PresenceStats,
  PresenceRecord,
  SessionPresence,
  StatEleveRow,
} from '../../core/services/presences-api.service';
import { exportCsv } from '../../shared/utils/export-csv';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { NativeUiService } from '../../core/services/native-ui.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { TranslationService } from '../../core/services/translation.service';
import {
  SectionAccordionBadge,
  SectionAccordionComponent,
  SectionAccordionGroup,
} from '../../shared/section-accordion/section-accordion.component';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { formatDateNumerique } from '../../shared/utils/date-format';
import { toQrDataUrl } from '../../shared/utils/qrcode';

interface PresenceSectionGroup {
  id: string;
  label: string;
  niveau: string;
  section: Section | null;
  eleves: Eleve[];
}

type PresenceStatut = PresenceEntry['statut'];

@Component({
  selector: 'app-presences',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent,
    CommonModule,
    SectionAccordionComponent,
    ActionButtonDirective,
    SchoolAlertComponent,
  ],
  templateUrl: './presences.component.html',
  styleUrls: ['./presences.component.scss'],
})
export class PresencesComponent implements OnInit {
  private presencesApi = inject(PresencesApiService);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private confirmSvc = inject(ConfirmService);
  private nativeUi = inject(NativeUiService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  readonly today = new Date().toISOString().slice(0, 10);
  selectedDate = signal(this.today);
  private readonly recorded = signal(new Set<string>());
  private readonly attendanceLoaded = signal(false);

  canRemind(group: PresenceSectionGroup): boolean {
    return (
      (this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN')) &&
      this.selectedDate() === this.today &&
      this.attendanceLoaded() &&
      !this.sectionActionsDisabled() &&
      !!group.section?.active &&
      !!group.section.enseignantId &&
      group.eleves.some((e) => !this.recorded().has(e._id))
    );
  }
  selectedSession = signal<SessionPresence>('matin');
  sessionMeta = computed(() =>
    this.selectedSession() === 'matin'
      ? {
          key: 'matin',
          label: this.ts.t('presences.matin'),
          icon: '🌅',
          hint: this.ts.t('presences.matinHint'),
        }
      : {
          key: 'apres-midi',
          label: this.ts.t('presences.apresMidi'),
          icon: '🌤',
          hint: this.ts.t('presences.apresMidiHint'),
        },
  );

  /** Étiquette de locale Intl dérivée de la langue courante. */
  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  /** Date au format long, dans la langue active (remplace le pipe figé sur 'fr'). */
  dateLongue(iso: string): string {
    return new Date(iso).toLocaleDateString(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  /** En-têtes des exports CSV, traduits dans la langue active. */
  private csvHeaders() {
    const t = (k: string) => this.ts.t(`presences.${k}`);
    return {
      date: t('colDate'),
      session: t('session'),
      prenom: t('csvPrenom'),
      nom: t('csvNom'),
      classe: t('csvClasse'),
      statut: t('statut'),
      note: t('note'),
      saisiPar: t('saisiPar'),
      presents: t('presents'),
      absents: t('absents'),
      justifies: t('justifies'),
      cantine: t('cantine'),
      total: t('total'),
      pctPresence: `% ${t('pctPresence')}`,
      pctAbsence: `% ${t('pctAbsence')}`,
    };
  }
  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  presences = signal<Record<string, string>>({});
  retards = signal<Record<string, boolean>>({});
  notes = signal<Record<string, string | undefined>>({});
  stats = signal<PresenceStats | null>(null);
  absenceJustifications = signal<AbsenceJustification[]>([]);
  absenceJustificationsLoading = signal(false);
  absenceJustificationsError = signal<string | null>(null);
  absenceJustificationActionId = signal<string | null>(null);
  draftStats = computed(() => {
    const counts = {
      total: this.eleves().length,
      retard: 0,
      present: 0,
      absent: 0,
      justifie: 0,
      cantine: 0,
    };
    const presences = this.presences();

    for (const eleve of this.eleves()) {
      const statut = presences[eleve._id] ?? 'present';
      if (statut === 'present' || statut === 'cantine') counts.present += 1;
      if (statut === 'present' && this.retards()[eleve._id]) counts.retard += 1;
      if (statut === 'absent') counts.absent += 1;
      if (statut === 'justifie') counts.justifie += 1;
      if (statut === 'cantine') counts.cantine += 1;
    }

    return counts;
  });

  elevesParSection = computed(() => {
    const sectionMap = new Map(this.sections().map((s) => [s._id, s]));
    const groups = new Map<string, PresenceSectionGroup>();

    for (const eleve of this.eleves()) {
      const key = eleve.sectionId ?? '__none__';
      if (!groups.has(key)) {
        const section = eleve.sectionId ? sectionMap.get(eleve.sectionId) : undefined;
        groups.set(key, {
          id: key,
          label: section ? section.nom : 'Sans section',
          niveau: section?.niveau ?? 'ZZ',
          section: section ?? null,
          eleves: [],
        });
      }
      groups.get(key)!.eleves.push(eleve);
    }

    const ordre = [
      'TPS',
      'PS',
      'MS',
      'GS',
      'CP1',
      'CP2',
      'CE1',
      'CE2',
      'CM1',
      'CM2',
      '6e',
      '5e',
      '4e',
      '3e',
      '2nde',
      '1ere',
      'Tle',
      'ZZ',
    ];
    return [...groups.values()].sort((a, b) => ordre.indexOf(a.niveau) - ordre.indexOf(b.niveau));
  });

  presenceAccordionGroups = computed((): SectionAccordionGroup<PresenceSectionGroup>[] =>
    this.elevesParSection().map((group) => {
      const summary = this.sectionPresenceSummary(group.eleves);
      const pai = group.eleves.filter(
        (eleve) => eleve.vulnerabilite?.amenagementRequis || eleve.vulnerabilite?.situationHandicap,
      ).length;
      const badges: SectionAccordionBadge[] = [
        {
          label: `${summary.present}/${summary.total} ${this.ts.t('presences.presentsMot')}`,
          tone: 'success',
        },
        { label: `${group.eleves.length} élèves`, tone: 'info' },
      ];
      if (summary.absent > 0) badges.push({ label: `${summary.absent} abs.`, tone: 'danger' });
      if (summary.justifie > 0)
        badges.push({ label: `${summary.justifie} just.`, tone: 'warning' });
      if (summary.cantine > 0 && this.canSeeCantine()) {
        badges.push({ label: `${summary.cantine} cantine`, tone: 'success' });
      }
      if (pai > 0) badges.push({ label: `${pai} PAI`, tone: 'warning' });

      return {
        id: group.id,
        title: group.label,
        subtitle:
          group.section?.capacite != null
            ? `${group.section.capacite} ${this.ts.t('presences.places')}`
            : this.ts.t('presences.affectationACompleter'),
        badge: group.section && classLabel(group.section) !== group.label ? group.section.niveau : undefined,
        badges,
        data: group,
      };
    }),
  );

  loading = signal(false);
  sectionSavingId = signal<string | null>(null);
  sectionActionsDisabled = computed(() => this.loading() || this.sectionSavingId() !== null);
  readonly enAttente = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  historyDate = signal(new Date().toISOString().slice(0, 10));
  historySession = signal<SessionPresence>('matin');
  historyRecords = signal<import('../../core/services/presences-api.service').PresenceRecord[]>([]);
  historyLoading = signal(false);
  historyError = signal<string | null>(null);

  // Stats par élève / période
  activeTab = signal<'saisie' | 'stats' | 'historique'>('saisie');
  statsDateDebut = signal(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
  );
  statsDateFin = signal(new Date().toISOString().slice(0, 10));
  statsRows = signal<StatEleveRow[]>([]);
  statsLoading = signal(false);
  statsError = signal<string | null>(null);

  // Historique par plage
  histoDateDebut = signal(
    new Date(new Date().setDate(new Date().getDate() - 6)).toISOString().slice(0, 10),
  );
  histoDateFin = signal(new Date().toISOString().slice(0, 10));
  histoSession = signal<SessionPresence | ''>('');
  histoRecords = signal<(PresenceRecord & { prenom: string; nom: string })[]>([]);
  histoLoading = signal(false);
  histoError = signal<string | null>(null);

  qrEleve = signal<Eleve | null>(null);
  qrToken = signal<string | null>(null);
  qrExpiresAt = signal<string | null>(null);
  /**
   * Data URL (PNG base64) du QR de présence, généré localement. Le token
   * encode `ecoleId`/`eleveId` en clair (signé HMAC, pas chiffré) : l'envoyer
   * à un service tiers de rendu QR exposerait ces identifiants à un serveur
   * externe non maîtrisé.
   */
  qrDataUrl = signal<string | null>(null);
  qrScanToken = signal('');
  qrLoading = signal(false);
  qrError = signal<string | null>(null);
  sessionSwipePreview = signal(0);

  private touchQuickTapEnabled = false;
  /** Jeton anti-réponse-obsolète pour loadPresencesDuJour() (voir plus bas). */
  private presencesRequestId = 0;
  /**
   * Élèves modifiés (statut ou note) depuis le début du rechargement en
   * cours. Sans ce suivi, une saisie faite pendant la fenêtre réseau de
   * loadPresencesDuJour() (changement de date/session) serait écrasée sans
   * prévenir dès que la réponse serveur arrive.
   */
  private touchedEleveIds = new Set<string>();
  private cardPointerStart: { eleveId: string; x: number; y: number } | null = null;
  private sessionPointerStart: { x: number; y: number } | null = null;

  /**
   * L'ENSEIGNANT ne doit pas voir/saisir le statut "cantine" (réservé à
   * ATSEM/DIRECTEUR/ADMIN qui gèrent la restauration scolaire). Restriction
   * côté interface uniquement — voir docs/product/06-conception/PERMISSIONS_ENSEIGNANT.md.
   */
  readonly canSeeCantine = computed(() => !this.auth.hasRole('ENSEIGNANT'));
  readonly canManageAbsenceJustifications = computed(
    () => this.auth.hasRole('DIRECTEUR') || this.auth.hasRole('ADMIN'),
  );

  readonly statutOptions = computed<readonly ('present' | 'absent' | 'justifie' | 'cantine')[]>(
    () =>
      this.canSeeCantine()
        ? ['present', 'absent', 'justifie', 'cantine']
        : ['present', 'absent', 'justifie'],
  );

  ngOnInit(): void {
    this.loadEleves();
    this.loadHistory();
    if (this.canManageAbsenceJustifications()) {
      this.loadAbsenceJustifications();
    }
  }

  loadEleves(): void {
    this.loading.set(true);
    this.error.set(null);

    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
    }).subscribe({
      next: ({ eleves, sections }) => {
        this.sections.set(sections);
        const actifs = eleves.filter((e) => e.actif);
        this.eleves.set(actifs);
        // loadPresencesDuJour() reste responsable de repasser loading à false :
        // le faire ici relancerait `loading` à false pendant que cet appel est
        // encore en cours (fenêtre d'affichage instable, cartes sans statut).
        this.loadPresencesDuJour();
      },
      error: () => {
        this.error.set(this.ts.t('presences.erreurEleves'));
        this.loading.set(false);
      },
    });
  }

  /**
   * (Re)charge les statuts déjà enregistrés pour la date/session en cours.
   * Sans cet appel, la saisie repartait toujours de 'present' pour tout le
   * monde : changer la date ne rechargeait rien, et « Enregistrer » écrasait
   * silencieusement tout statut déjà en base (absent/justifié/cantine, saisi
   * par n'importe quel rôle) pour chaque élève non retouché manuellement.
   *
   * `presencesRequestId` protège contre les réponses obsolètes/désordonnées :
   * un changement rapide de date/session déclenche un nouvel appel sans
   * attendre le précédent (même garde que `loadHistory()` un peu plus bas,
   * mais par jeton plutôt que par comparaison de date, pour couvrir aussi le
   * cas d'un même date/session redemandé deux fois de suite).
   */
  loadPresencesDuJour(): void {
    const actifs = this.eleves();
    const requestId = ++this.presencesRequestId;
    this.touchedEleveIds.clear();
    this.attendanceLoaded.set(false);
    this.loading.set(true);

    this.presencesApi
      .getByDate(this.ecoleId, this.selectedDate(), this.selectedSession())
      .pipe(
        finalize(() => {
          if (requestId === this.presencesRequestId) this.loading.set(false);
        }),
      )
      .subscribe({
        next: (records) => {
          if (requestId !== this.presencesRequestId) return; // réponse obsolète
          this.error.set(null);
          const byEleve = new Map(records.map((r) => [r.eleveId, r]));
          this.recorded.set(new Set(byEleve.keys()));
          this.attendanceLoaded.set(true);
          this.applyLoadedPresences(actifs, (e) => {
            const rec = byEleve.get(e._id);
            return { statut: rec?.statut ?? 'present', note: rec?.note, enRetard: rec?.enRetard };
          });
        },
        error: () => {
          if (requestId !== this.presencesRequestId) return; // réponse obsolète
          this.error.set(this.ts.t('presences.erreurChargementStatuts'));
          this.applyLoadedPresences(actifs, () => ({ statut: 'present', note: undefined }));
        },
      });
  }

  /**
   * Applique un statut/note « chargés du serveur » pour chaque élève, sauf
   * pour ceux modifiés par l'utilisateur depuis le début de ce rechargement
   * (`touchedEleveIds`) : leur saisie en cours est préservée telle quelle.
   */
  private applyLoadedPresences(
    actifs: Eleve[],
    loaded: (eleve: Eleve) => { statut: string; note?: string; enRetard?: boolean },
  ): void {
    const currentPresences = this.presences();
    const currentNotes = this.notes();
    const initial: Record<string, string> = {};
    const retards: Record<string, boolean> = {};
    const initialNotes: Record<string, string | undefined> = {};

    actifs.forEach((e) => {
      if (this.touchedEleveIds.has(e._id)) {
        initial[e._id] = currentPresences[e._id] ?? 'present';
        initialNotes[e._id] = currentNotes[e._id];
        if (this.retards()[e._id]) retards[e._id] = true;
        return;
      }
      const { statut, note, enRetard } = loaded(e);
      if (statut === 'present' && enRetard) retards[e._id] = true;
      initial[e._id] = statut;
      initialNotes[e._id] = note;
    });

    this.presences.set(initial);
    this.notes.set(initialNotes);
    this.retards.set(retards);
  }

  onDateChange(value: string): void {
    this.selectedDate.set(value);
    this.loadPresencesDuJour();
  }

  setRetard(eleveId: string, enRetard: boolean): void {
    this.touchedEleveIds.add(eleveId);
    this.retards.update((current) => ({ ...current, [eleveId]: enRetard }));
  }

  setStatut(eleveId: string, statut: string): void {
    if (statut !== 'present') this.setRetard(eleveId, false);
    this.touchedEleveIds.add(eleveId);
    this.presences.update((p) => ({ ...p, [eleveId]: statut }));
  }

  nextStatut(statut: string, direction = 1): 'present' | 'absent' | 'justifie' | 'cantine' {
    const order = this.statutOptions();
    const current = Math.max(0, order.indexOf(statut as (typeof order)[number]));
    return order[(current + direction + order.length) % order.length];
  }

  setSession(session: SessionPresence): void {
    if (session === this.selectedSession()) return;
    this.selectedSession.set(session);
    void this.nativeUi.impact('medium');
    this.loadPresencesDuJour();
  }

  nextSession(session: SessionPresence, direction = 1): SessionPresence {
    const order: SessionPresence[] = ['matin', 'apres_midi'];
    const current = Math.max(0, order.indexOf(session));
    return order[(current + direction + order.length) % order.length];
  }

  handleCardTap(eleveId: string, event: MouseEvent): void {
    if (!this.touchQuickTapEnabled || this.isInteractiveTarget(event.target)) return;
    const current = this.displayStatutClass(this.presences()[eleveId] ?? 'present');
    this.setStatut(eleveId, this.nextStatut(current));
    void this.nativeUi.impact('light');
  }

  onCardPointerDown(event: PointerEvent, eleveId: string): void {
    if (event.pointerType !== 'touch' || this.isInteractiveTarget(event.target)) return;
    this.touchQuickTapEnabled = true;
    this.cardPointerStart = { eleveId, x: event.clientX, y: event.clientY };
  }

  onCardPointerUp(event: PointerEvent, eleveId: string): void {
    const start = this.cardPointerStart;
    this.cardPointerStart = null;
    if (!start || start.eleveId !== eleveId || event.pointerType !== 'touch') return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const current = this.displayStatutClass(this.presences()[eleveId] ?? 'present');
    this.setStatut(eleveId, this.nextStatut(current, dx < 0 ? 1 : -1));
    void this.nativeUi.impact('light');
  }

  onCardPointerCancel(): void {
    this.cardPointerStart = null;
  }

  onSessionPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || this.isInteractiveTarget(event.target)) return;
    this.sessionPointerStart = { x: event.clientX, y: event.clientY };
    this.sessionSwipePreview.set(0);
  }

  onSessionPointerMove(event: PointerEvent): void {
    const start = this.sessionPointerStart;
    if (!start || event.pointerType !== 'touch') return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(dy) * 1.5) {
      this.sessionSwipePreview.set(0);
      return;
    }
    this.sessionSwipePreview.set(dx < 0 ? 1 : -1);
  }

  onSessionPointerUp(event: PointerEvent): void {
    const start = this.sessionPointerStart;
    this.sessionPointerStart = null;
    this.sessionSwipePreview.set(0);
    if (!start || event.pointerType !== 'touch') return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    this.setSession(this.nextSession(this.selectedSession(), dx < 0 ? 1 : -1));
  }

  onSessionPointerCancel(): void {
    this.sessionPointerStart = null;
    this.sessionSwipePreview.set(0);
  }

  sectionPresenceSummary(eleves: Eleve[]): {
    total: number;
    present: number;
    absent: number;
    justifie: number;
    cantine: number;
  } {
    const counts = { total: eleves.length, present: 0, absent: 0, justifie: 0, cantine: 0 };
    const presences = this.presences();

    for (const eleve of eleves) {
      const statut = (presences[eleve._id] ?? 'present') as PresenceStatut;
      if (statut === 'present' || statut === 'cantine') counts.present += 1;
      if (statut === 'absent') counts.absent += 1;
      if (statut === 'justifie') counts.justifie += 1;
      if (statut === 'cantine') counts.cantine += 1;
    }

    return counts;
  }

  isSectionSaving(sectionId: string): boolean {
    return this.sectionSavingId() === sectionId;
  }

  setAllStatut(statut: string, eleveIds?: string[]): void {
    const ids = eleveIds ?? this.eleves().map((e) => e._id);
    ids.forEach((id) => this.touchedEleveIds.add(id));
    if (statut !== 'present') {
      const updated = { ...this.retards() };
      ids.forEach((id) => delete updated[id]);
      this.retards.set(updated);
    }
    this.presences.update((p) => {
      const updated = { ...p };
      ids.forEach((id) => (updated[id] = statut));
      return updated;
    });
  }

  setNote(eleveId: string, note: string): void {
    this.touchedEleveIds.add(eleveId);
    this.notes.update((n) => ({ ...n, [eleveId]: note }));
  }

  loadAbsenceJustifications(): void {
    if (!this.canManageAbsenceJustifications()) return;
    this.absenceJustificationsLoading.set(true);
    this.absenceJustificationsError.set(null);
    this.presencesApi
      .getJustifications('en_attente')
      .pipe(finalize(() => this.absenceJustificationsLoading.set(false)))
      .subscribe({
        next: (demandes) => this.absenceJustifications.set(demandes),
        error: () =>
          this.absenceJustificationsError.set(this.ts.t('presences.justificatifsErreurChargement')),
      });
  }

  async accepterJustification(demande: AbsenceJustification): Promise<void> {
    if (this.absenceJustificationActionId()) return;
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('presences.justificatifAccepter'),
      message: `${this.ts.t('presences.justificatifConfirmAccepter')} ${this.eleveLabelDemande(demande)} - ${this.formatDateCourte(demande.date)} ?`,
    });
    if (!ok) return;

    this.absenceJustificationActionId.set(demande._id);
    this.presencesApi
      .accepterJustification(demande._id)
      .pipe(finalize(() => this.absenceJustificationActionId.set(null)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('presences.justificatifAccepteSucces'));
          const dateDemande = demande.date.slice(0, 10);
          this.loadAbsenceJustifications();
          if (this.selectedDate() === dateDemande) {
            this.selectedSession.set(demande.session);
            this.loadPresencesDuJour();
          }
          this.loadStats();
          this.historyDate.set(dateDemande);
          this.historySession.set(demande.session);
          this.loadHistory(dateDemande);
        },
        error: () => this.error.set(this.ts.t('presences.justificatifActionErreur')),
      });
  }

  async rejeterJustification(demande: AbsenceJustification): Promise<void> {
    if (this.absenceJustificationActionId()) return;
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('presences.justificatifRejeter'),
      message: `${this.ts.t('presences.justificatifConfirmRejeter')} ${this.eleveLabelDemande(demande)} - ${this.formatDateCourte(demande.date)} ?`,
    });
    if (!ok) return;

    this.absenceJustificationActionId.set(demande._id);
    this.presencesApi
      .rejeterJustification(demande._id)
      .pipe(finalize(() => this.absenceJustificationActionId.set(null)))
      .subscribe({
        next: () => {
          this.success.set(this.ts.t('presences.justificatifRejeteSucces'));
          this.loadAbsenceJustifications();
        },
        error: () => this.error.set(this.ts.t('presences.justificatifActionErreur')),
      });
  }

  eleveLabelDemande(demande: AbsenceJustification): string {
    const label = `${demande.elevePrenom ?? ''} ${demande.eleveNom ?? ''}`.trim();
    return label || this.eleveNom(demande.eleveId);
  }

  parentLabelDemande(demande: AbsenceJustification): string {
    const label = `${demande.parentPrenom ?? ''} ${demande.parentNom ?? ''}`.trim();
    return label || demande.parentEmail || this.ts.t('roles.parent');
  }

  formatDateCourte(value: string): string {
    return new Date(value).toLocaleDateString(this.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  async saveSectionStatut(
    group: PresenceSectionGroup,
    statut: Extract<PresenceStatut, 'present' | 'absent'>,
  ): Promise<void> {
    if (group.eleves.length === 0 || this.sectionActionsDisabled()) return;

    const actionLabel =
      statut === 'present'
        ? this.ts.t('presences.classePresente')
        : this.ts.t('presences.classeAbsente');
    const ok = await this.confirmSvc.confirm({
      title: actionLabel,
      message: `${this.ts.t('presences.confirmClasseMessage')} ${group.label} - ${this.selectedDate()} (${this.sessionMeta().label}) ?`,
    });
    if (!ok) return;

    const dateEnregistree = this.selectedDate();
    const sessionEnregistree = this.selectedSession();
    const ids = group.eleves.map((eleve) => eleve._id);
    const notesMap = this.notes();
    const entries: PresenceEntry[] = group.eleves.map((eleve) => ({
      eleveId: eleve._id,
      statut,
      ...(statut === 'present' && this.retards()[eleve._id] ? { enRetard: true } : {}),
      ...(notesMap[eleve._id] ? { note: notesMap[eleve._id] } : {}),
    }));

    this.sectionSavingId.set(group.id);
    this.error.set(null);
    this.success.set(null);
    this.enAttente.set(false);

    this.presencesApi
      .saveBulk({
        ecoleId: this.ecoleId,
        date: dateEnregistree,
        session: sessionEnregistree,
        presences: entries,
      })
      .pipe(finalize(() => this.sectionSavingId.set(null)))
      .subscribe({
        next: (resultat) => {
          if (resultat?.queued) {
            this.enAttente.set(true);
            return;
          }
          this.recorded.update((previous) => new Set([...previous, ...ids]));
          this.setAllStatut(statut, ids);
          this.success.set(`${this.ts.t('presences.succesClasseEnregistree')} ${group.label}.`);
          void this.nativeUi.success();
          this.loadStats();
          this.historyDate.set(dateEnregistree);
          this.loadHistory(dateEnregistree);
        },
        error: () => this.error.set(this.ts.t('presences.erreurEnregistrer')),
      });
  }

  async submitPresences(): Promise<void> {
    const presencesMap = this.presences();
    const notesMap = this.notes();
    const entries = this.eleves().map((e) => ({
      eleveId: e._id,
      statut: (presencesMap[e._id] ?? 'present') as 'present' | 'absent' | 'justifie' | 'cantine',
      ...(presencesMap[e._id] === 'present' && this.retards()[e._id] ? { enRetard: true } : {}),
      ...(notesMap[e._id] ? { note: notesMap[e._id] } : {}),
    }));
    const sessionLabel = this.sessionMeta().label;
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('presences.saveAll'),
      message: `${this.ts.t('presences.confirmSaisie1')} ${this.selectedDate()} (${sessionLabel}) ${this.ts.t('presences.confirmSaisie2')} ${entries.length} ${this.ts.t('presences.elevesSuffixe')} ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);
    this.enAttente.set(false);

    const dateEnregistree = this.selectedDate();
    this.presencesApi
      .saveBulk({
        ecoleId: this.ecoleId,
        date: dateEnregistree,
        session: this.selectedSession(),
        presences: entries,
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (resultat) => {
          if (resultat?.queued) {
            this.enAttente.set(true);
            return;
          }
          this.recorded.set(new Set(entries.map((entry) => entry.eleveId)));
          this.success.set(this.ts.t('presences.succesEnregistre'));
          void this.nativeUi.success();
          this.loadStats();
          // Synchroniser l'historique si la date correspond
          this.historyDate.set(dateEnregistree);
          this.loadHistory(dateEnregistree);
        },
        error: () => this.error.set(this.ts.t('presences.erreurEnregistrer')),
      });
  }

  loadStats(): void {
    const today = this.selectedDate();
    this.presencesApi.getStats(this.ecoleId, today, today).subscribe({
      next: (s) => this.stats.set(s),
      error: () => {},
    });
  }

  loadHistory(date?: string): void {
    if (date) this.historyDate.set(date);
    const requestedDate = this.historyDate();
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.presencesApi.getByDate(this.ecoleId, requestedDate, this.historySession()).subscribe({
      next: (records) => {
        // Ignorer les réponses obsolètes (changement de date rapide)
        if (this.historyDate() !== requestedDate) return;
        this.historyRecords.set(records);
        this.historyLoading.set(false);
      },
      error: () => {
        this.historyError.set("Impossible de charger l'historique.");
        this.historyLoading.set(false);
      },
    });
  }

  statutLabel(statut: string): string {
    const map: Record<string, string> = {
      present: this.ts.t('presences.present'),
      absent: this.ts.t('presences.absent'),
      justifie: this.ts.t('presences.justifie'),
      cantine: this.ts.t('presences.cantine'),
    };
    return map[statut] ?? statut;
  }

  /**
   * Statut à afficher dans l'Historique/export : un enseignant ne doit pas
   * voir qu'un élève a été marqué "cantine" (saisi par ATSEM/DIRECTEUR/ADMIN).
   * On retombe sur "présent" — le fait réel (l'élève était à l'école) reste
   * juste, sans révéler l'information restreinte.
   */
  private displayStatut(statut: string): string {
    return statut === 'cantine' && !this.canSeeCantine() ? 'present' : statut;
  }

  displayStatutLabel(statut: string, enRetard = false): string {
    if (statut === 'present' && enRetard) return this.ts.t('presences.enRetard');
    return this.statutLabel(this.displayStatut(statut));
  }

  displayStatutClass(statut: string): string {
    return this.displayStatut(statut);
  }

  eleveNom(eleveId: string): string {
    const e = this.eleves().find((el) => el._id === eleveId);
    return e ? `${e.prenom} ${e.nom}` : eleveId;
  }

  exportHistory(): void {
    const sectionMap = new Map(this.sections().map((s) => [s._id, s.nom]));
    const eleveMap = new Map(this.eleves().map((e) => [e._id, e]));
    const rows = this.historyRecords().map((r) => {
      const eleve = eleveMap.get(r.eleveId);
      const c = this.csvHeaders();
      return {
        [c.date]: r.date,
        [c.prenom]: eleve?.prenom ?? '',
        [c.nom]: eleve?.nom ?? '',
        [c.classe]: eleve?.sectionId ? (sectionMap.get(eleve.sectionId) ?? '') : '',
        [c.statut]: this.displayStatutLabel(r.statut, r.enRetard),
        [c.note]: r.note ?? '',
      };
    });
    exportCsv(`presences_${this.historyDate()}.csv`, rows);
  }

  // ── Stats par élève (S9-03) ──

  loadStatsEleves(): void {
    this.statsLoading.set(true);
    this.statsError.set(null);
    this.statsRows.set([]);
    this.presencesApi
      .getStatsEleves(this.ecoleId, this.statsDateDebut(), this.statsDateFin())
      .subscribe({
        next: (rows) => {
          this.statsRows.set(rows);
          this.statsLoading.set(false);
        },
        error: () => {
          this.statsError.set('Impossible de charger les statistiques.');
          this.statsLoading.set(false);
        },
      });
  }

  // Lignes enrichies avec nom + section, groupées par section
  get statsRowsEnriched(): {
    sectionNom: string;
    rows: (StatEleveRow & { prenom: string; nom: string })[];
  }[] {
    const eleveMap = new Map(this.eleves().map((e) => [e._id, e]));
    const sectionMap = new Map(this.sections().map((s) => [s._id, s]));

    const grouped = new Map<
      string,
      { sectionNom: string; rows: (StatEleveRow & { prenom: string; nom: string })[] }
    >();
    for (const row of this.statsRows()) {
      const eleve = eleveMap.get(row.eleveId);
      const section = eleve?.sectionId ? sectionMap.get(eleve.sectionId) : undefined;
      const key = section?._id ?? '__none__';
      if (!grouped.has(key)) {
        grouped.set(key, {
          sectionNom: section ? classLabel(section) : 'Sans classe',
          rows: [],
        });
      }
      grouped.get(key)!.rows.push({
        ...row,
        prenom: eleve?.prenom ?? '—',
        nom: eleve?.nom ?? '—',
      });
    }
    // Tri alphabétique par section
    return [...grouped.values()].sort((a, b) => a.sectionNom.localeCompare(b.sectionNom));
  }

  loadHistorique(): void {
    this.histoLoading.set(true);
    this.histoError.set(null);
    this.presencesApi
      .getHistorique(
        this.ecoleId,
        this.histoDateDebut(),
        this.histoDateFin(),
        this.histoSession() || undefined,
      )
      .subscribe({
        next: (r) => {
          this.histoRecords.set(r);
          this.histoLoading.set(false);
        },
        error: () => {
          this.histoError.set("Impossible de charger l'historique.");
          this.histoLoading.set(false);
        },
      });
  }

  exportHistorique(): void {
    const c = this.csvHeaders();
    const rows = this.histoRecords().map((r) => ({
      [c.date]: formatDateNumerique(r.date),
      [c.session]:
        r.session === 'matin' ? this.ts.t('presences.matin') : this.ts.t('presences.apresMidi'),
      [c.prenom]: r.prenom,
      [c.nom]: r.nom,
      [c.statut]: this.displayStatutLabel(r.statut, r.enRetard),
      [c.note]: r.note ?? '',
      [c.saisiPar]: r.saisiPar,
    }));
    exportCsv(`historique_presences_${this.histoDateDebut()}_${this.histoDateFin()}.csv`, rows);
  }

  exportStats(): void {
    const c = this.csvHeaders();
    const seeCantine = this.canSeeCantine();
    const rows = this.statsRowsEnriched.flatMap((g) =>
      g.rows.map((r) => ({
        [c.classe]: g.sectionNom,
        [c.prenom]: r.prenom,
        [c.nom]: r.nom,
        [c.presents]: r.present,
        [c.absents]: r.absent,
        [c.justifies]: r.justifie,
        ...(seeCantine ? { [c.cantine]: r.cantine } : {}),
        [c.total]: r.total,
        [c.pctPresence]: r.pctPresent,
        [c.pctAbsence]: r.pctAbsent,
      })),
    );
    exportCsv(`stats_presences_${this.statsDateDebut()}_${this.statsDateFin()}.csv`, rows);
  }

  genererQr(eleve: Eleve): void {
    this.qrLoading.set(true);
    this.qrError.set(null);
    this.qrEleve.set(eleve);
    this.qrToken.set(null);
    this.qrExpiresAt.set(null);
    this.qrDataUrl.set(null);
    this.presencesApi
      .generateQr(eleve._id, this.ecoleId)
      .pipe(finalize(() => this.qrLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.qrToken.set(res.token);
          this.qrExpiresAt.set(res.expiresAt);
          toQrDataUrl(res.token, { width: 260, margin: 1 })
            .then((dataUrl) => this.qrDataUrl.set(dataUrl))
            .catch(() => this.qrDataUrl.set(null));
        },
        error: () => this.qrError.set(this.ts.t('presences.qrErreurGenerer')),
      });
  }

  fermerQr(): void {
    this.qrEleve.set(null);
    this.qrToken.set(null);
    this.qrExpiresAt.set(null);
    this.qrDataUrl.set(null);
    this.qrError.set(null);
  }

  setQrScanToken(value: string): void {
    this.qrScanToken.set(value.trim());
    if (value.trim()) this.qrError.set(null);
  }

  async scannerQr(): Promise<void> {
    const token = this.qrScanToken().trim();
    if (!token) {
      this.qrError.set(this.ts.t('presences.qrErreurJeton'));
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('presences.qrConfirmTitre'),
      message: `${this.ts.t('presences.qrConfirmMessage')} ${this.selectedDate()} (${this.sessionMeta().label}) ?`,
    });
    if (!ok) return;

    this.qrLoading.set(true);
    this.qrError.set(null);
    this.presencesApi
      .scanQr(
        { token, date: this.selectedDate(), session: this.selectedSession(), statut: 'present' },
        this.ecoleId,
      )
      .pipe(finalize(() => this.qrLoading.set(false)))
      .subscribe({
        next: (res) => {
          this.touchedEleveIds.add(res.eleve._id);
          this.presences.update((p) => ({ ...p, [res.eleve._id]: res.presence.statut }));
          this.success.set(`Présence QR enregistrée pour ${res.eleve.prenom} ${res.eleve.nom}.`);
          this.qrScanToken.set('');
          void this.nativeUi.success();
          this.loadStats();
          this.loadHistory(this.selectedDate());
        },
        error: (err) =>
          this.qrError.set(messageErreurApi(err, this.ts.t('presences.qrErreurRefuse'))),
      });
  }

  private isInteractiveTarget(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLElement && !!target.closest('button,input,select,textarea,a,label')
    );
  }
}
