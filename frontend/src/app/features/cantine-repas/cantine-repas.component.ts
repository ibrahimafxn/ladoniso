import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { UserJourneyService } from '../../core/services/user-journey.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import {
  CantineRepasApiService,
  CantineRepasEntry,
  CantineRepasHistoriqueEntry,
  EtatRepas,
} from '../../core/services/cantine-repas-api.service';
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { ConfirmService } from '../../core/services/confirm.service';

@Component({
  selector: 'app-cantine-repas',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
  templateUrl: './cantine-repas.component.html',
  styleUrl: './cantine-repas.component.scss',
})
export class CantineRepasComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private journey = inject(UserJourneyService);
  private location = inject(Location);
  private sectionsApi = inject(SectionsApiService);
  private repasApi = inject(CantineRepasApiService);
  private confirmSvc = inject(ConfirmService);

  readonly etats: EtatRepas[] = ['mange', 'partiel', 'non_mange', 'absent'];

  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  entries = signal<CantineRepasEntry[]>([]);
  search = signal('');
  loading = signal(false);
  error = signal<string | null>(null);

  today = signal(this.todayStr());
  activeTab = signal<'saisie' | 'historique'>('saisie');

  // ── Historique ────────────────────────────────────────────────────────────
  hDateDebut = signal(this.dateStr(this.addDays(new Date(), -6)));
  hDateFin = signal(this.todayStr());
  hRecords = signal<CantineRepasHistoriqueEntry[]>([]);
  hLoading = signal(false);
  hError = signal<string | null>(null);

  private saving = new Set<string>();
  private notesDraft = new Map<string, string>();
  markingAll = signal(false);

  filteredEntries = computed(() => {
    const query = this.normalize(this.search());
    if (!query) return this.entries();
    return this.entries().filter((entry) =>
      this.normalize(`${entry.prenom} ${entry.nom}`).includes(query),
    );
  });

  ngOnInit(): void {
    const ecoleId = this.auth.currentUser()?.ecoleId;
    if (!ecoleId) return;
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => {
        this.sections.set(list.filter((s) => s.active));
        if (list.length > 0) this.selectSection(list[0]._id);
      },
    });
  }

  selectSection(sectionId: string | null): void {
    this.selectedSectionId.set(sectionId);
    this.load();
  }

  load(): void {
    const sectionId = this.selectedSectionId();
    if (!sectionId) return;
    this.loading.set(true);
    this.error.set(null);
    this.repasApi.getBySection(sectionId, this.today()).subscribe({
      next: (list) => {
        this.entries.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(this.ts.t('cantineRepas.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  noteFor(eleveId: string): string {
    return (
      this.notesDraft.get(eleveId) ?? this.entries().find((e) => e.eleveId === eleveId)?.notes ?? ''
    );
  }

  setNote(eleveId: string, value: string): void {
    this.notesDraft.set(eleveId, value);
  }

  saisir(eleveId: string, etat: EtatRepas): void {
    if (this.saving.has(eleveId)) return;
    this.saving.add(eleveId);
    // Toujours envoyer la note effective (brouillon en cours, sinon celle déjà
    // enregistrée) : un simple changement de statut ne doit jamais effacer une
    // note existante que l'utilisateur n'a pas touchée.
    const notes = this.noteFor(eleveId).trim() || null;
    this.repasApi.saisir(eleveId, this.today(), etat, notes).subscribe({
      next: () => {
        this.saving.delete(eleveId);
        this.notesDraft.delete(eleveId);
        this.load();
      },
      error: () => this.saving.delete(eleveId),
    });
  }

  isSaving(eleveId: string): boolean {
    return this.saving.has(eleveId);
  }

  /**
   * Bouton « Tous ont bien mangé » : ne marque que les élèves de la
   * classe active qui n'ont pas encore de saisie aujourd'hui (`nbNonSaisis`)
   * — une saisie individuelle déjà faite (partiel, non mangé, absent...)
   * n'est jamais écrasée, quel que soit l'ordre de saisie.
   */
  async marquerTousMange(): Promise<void> {
    const sectionId = this.selectedSectionId();
    if (!sectionId || this.markingAll()) return;
    const nb = this.nbNonSaisis;
    if (nb === 0) return;

    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('cantineRepas.confirmMarquerTitre'),
      message: `${this.ts.t('cantineRepas.confirmMarquerAvant')} ${nb} ${this.ts.t('cantineRepas.confirmMarquerApres')}`,
    });
    if (!ok) return;

    this.markingAll.set(true);
    this.repasApi.marquerSectionMange(sectionId, this.today()).subscribe({
      next: () => {
        this.markingAll.set(false);
        this.load();
      },
      error: () => {
        this.markingAll.set(false);
        this.error.set(this.ts.t('cantineRepas.erreurMarquer'));
      },
    });
  }

  initiales(e: CantineRepasEntry): string {
    return `${e.prenom?.[0] ?? ''}${e.nom?.[0] ?? ''}`.toUpperCase();
  }

  etatLabel(etat: EtatRepas | null): string {
    if (!etat) return '—';
    return this.ts.t(`cantineRepas.etats.${etat}`);
  }

  etatButtonLines(etat: EtatRepas): string[] {
    const words = this.etatLabel(etat).trim().split(/\s+/).filter(Boolean);
    if (words.length <= 2) return words;
    if (etat === 'non_mange') return [words.slice(0, -1).join(' '), words.at(-1) ?? ''];
    return words;
  }

  get nbMange(): number {
    return this.entries().filter((e) => e.etat === 'mange').length;
  }
  get nbPartiel(): number {
    return this.entries().filter((e) => e.etat === 'partiel').length;
  }
  get nbNonMange(): number {
    return this.entries().filter((e) => e.etat === 'non_mange' || e.etat === 'absent').length;
  }
  get nbNonSaisis(): number {
    return this.entries().filter((e) => !e.etat).length;
  }

  loadHistorique(): void {
    this.hLoading.set(true);
    this.hError.set(null);
    this.repasApi
      .getHistorique(this.hDateDebut(), this.hDateFin(), this.selectedSectionId() ?? undefined)
      .subscribe({
        next: (records) => {
          this.hRecords.set(records);
          this.hLoading.set(false);
        },
        error: () => {
          this.hError.set(this.ts.t('cantineRepas.erreurHistorique'));
          this.hLoading.set(false);
        },
      });
  }

  exportHistorique(): void {
    const t = (k: string) => this.ts.t(k);
    const rows = this.hRecords().map((r) => ({
      [t('presences.colDate')]: r.date,
      [t('presences.csvPrenom')]: r.prenom,
      [t('presences.csvNom')]: r.nom,
      [t('cantineRepas.titre')]: this.etatLabel(r.etat),
      [t('cantine.notes')]: r.notes ?? '',
    }));
    exportCsv(`repas_cantine_${this.hDateDebut()}_${this.hDateFin()}.csv`, rows);
  }

  /** Retour navigation (appbar mobile-first) — même pattern que CantineComponent. */
  goBack(): void {
    this.location.back();
  }

  /**
   * Vrai quand `/cantine-repas` EST la page d'accueil de l'utilisateur
   * courant (déduit de `UserJourneyService.homeRouteFor`, la même logique de
   * priorité des rôles que le routeur post-connexion — pas une réplique ad
   * hoc). `Location.back()` y renverrait vers `/login` (la navigation
   * post-connexion ne fait pas de `replaceUrl`) au lieu de sortir proprement
   * de l'app : pas de bouton retour dans ce cas.
   */
  get isLandingPage(): boolean {
    const roles = this.auth.currentUser()?.roles ?? [];
    return this.journey.homeRouteFor(roles) === '/cantine-repas';
  }

  private todayStr(): string {
    return this.dateStr(new Date());
  }

  private dateStr(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private addDays(date: Date, days: number): Date {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}
