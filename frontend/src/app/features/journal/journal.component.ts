import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ACTION_LABELS, actionBadge, entryLabel } from './audit-presentation';
import { finalize, Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import {
  LogsApiService,
  JournalEntry,
  StatsUsage,
  VerbeCrud,
} from '../../core/services/logs-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

const CRUD_ORDER: VerbeCrud[] = ['lecture', 'creation', 'modification', 'suppression', 'autre'];

const CRUD_LABELS: Record<VerbeCrud, string> = {
  lecture: 'Consultations',
  creation: 'Créations',
  modification: 'Modifications',
  suppression: 'Suppressions',
  autre: 'Autres',
};

type Onglet = 'tableau' | 'journal';

/** Une barre du graphique des connexions par jour. */
interface BarreJour {
  jour: string;
  label: string;
  reussies: number;
  echouees: number;
  total: number;
  /** Hauteurs en % de l'échelle commune, pour l'empilement. */
  hReussies: number;
  hEchouees: number;
}

@Component({
  selector: 'app-journal',
  standalone: true,
  imports: [ListSort, SortHeader, ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './journal.component.html',
  styleUrl: './journal.component.scss',
})
export class JournalComponent implements OnInit {
  private auth = inject(AuthService);
  private logsApi = inject(LogsApiService);
  readonly ts = inject(TranslationService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  onglet = signal<Onglet>('tableau');

  // ── Journal détaillé ─────────────────────────────────────────────────────
  entries = signal<JournalEntry[]>([]);
  total = signal(0);
  pages = signal(1);
  loading = signal(false);

  page = signal(1);
  action = signal('');
  userId = signal('');
  categorie = signal('');
  succes = signal('');
  from = signal('');
  to = signal('');

  readonly actionOptions = Object.keys(ACTION_LABELS).sort((a, b) =>
    ACTION_LABELS[a].localeCompare(ACTION_LABELS[b], 'fr'));
  readonly journalErreur = signal(false);
  private readonly destroyRef = inject(DestroyRef);
  private journalRequest?: Subscription;
  private statsRequest?: Subscription;
  readonly acteurs = computed(() => {
    const users = new Map<string, string>();
    for (const actor of this.stats()?.utilisateurs ?? [])
      users.set(actor.userId, actor.userEmail || actor.userId);
    for (const actor of this.entries())
      if (!users.has(actor.userId)) users.set(actor.userId, actor.userEmail || actor.userId);
    if (this.userId() && !users.has(this.userId())) users.set(this.userId(), this.userId());
    return Array.from(users, ([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom));
  });

  // ── Tableau de bord ──────────────────────────────────────────────────────
  stats = signal<StatsUsage | null>(null);
  statsLoading = signal(false);
  statsErreur = signal(false);

  readonly crudOrder = CRUD_ORDER;

  ngOnInit() {
    // Fenêtre par défaut : les 30 derniers jours, période lisible pour un
    // directeur qui veut savoir qui a utilisé l'application ce mois-ci.
    const auj = new Date();
    const debut = new Date(auj.getTime() - 29 * 86_400_000);
    this.from.set(this.toInputDate(debut));
    this.to.set(this.toInputDate(auj));
    this.loadStats();
    this.load();
  }

  changerOnglet(o: Onglet) {
    this.onglet.set(o);
  }

  // ── Chargements ──────────────────────────────────────────────────────────
  readonly exporting = signal(false);
  readonly exportError = signal('');
  readonly invalidPeriod = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  private exportRequest?: Subscription;

  private filters() {
    return {
      action: this.action() || undefined,
      userId: this.userId() || undefined,
      categorie: this.categorie() || undefined,
      success: this.succes() === '' ? undefined : this.succes() === 'true',
      from: this.from() || undefined,
      to: this.borneFin(),
    };
  }

  exportCsv() {
    if (this.loading() || this.exporting() || !this.total() || this.invalidPeriod() || this.journalErreur()) return;
    this.exportError.set('');
    this.exporting.set(true);
    this.exportRequest = this.logsApi.exportSchool(this.ecoleId, this.filters())
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.exporting.set(false)))
      .subscribe({
        next: blob => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `journal-${this.toInputDate(new Date())}.csv`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: err => this.exportError.set(err.status === 413 ? 'journal.exportLimit' : 'journal.exportError'),
      });
  }

  load() {
    this.exportRequest?.unsubscribe();
    this.exportError.set('');
    this.journalRequest?.unsubscribe();
    this.journalErreur.set(false);
    if (this.invalidPeriod()) {
      this.entries.set([]);
      this.total.set(0);
      this.pages.set(1);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.journalRequest = this.logsApi
      .getAll(this.ecoleId, { page: this.page(), limit: 50, ...this.filters() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.entries.set(r.items);
          this.total.set(r.total);
          this.pages.set(r.pages ?? Math.ceil(r.total / 50));
          this.loading.set(false);
        },
        error: () => {
          this.entries.set([]);
          this.total.set(0);
          this.pages.set(1);
          this.journalErreur.set(true);
          this.loading.set(false);
        },
      });
  }

  loadStats() {
    this.statsRequest?.unsubscribe();
    if (this.invalidPeriod()) {
      this.stats.set(null);
      this.statsLoading.set(false);
      return;
    }
    this.statsLoading.set(true);
    this.statsErreur.set(false);
    this.statsRequest = this.logsApi
      .getStats(this.ecoleId, {
        from: this.from() || undefined,
        to: this.borneFin(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.stats.set(s);
          this.statsLoading.set(false);
        },
        error: () => {
          this.stats.set(null);
          this.statsErreur.set(true);
          this.statsLoading.set(false);
        },
      });
  }

  /**
   * Borne haute inclusive : `<input type="date">` rend une date à minuit, une
   * borne `$lte` brute exclurait donc toute la journée sélectionnée.
   */
  private borneFin(): string | undefined {
    const to = this.to();
    return to ? `${to}T23:59:59.999Z` : undefined;
  }

  private toInputDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  applyFilters(periodChanged = false) {
    this.page.set(1);
    this.load();
    if (periodChanged) this.loadStats();
  }

  resetFilters() {
    this.action.set('');
    this.userId.set('');
    this.categorie.set('');
    this.succes.set('');
    this.from.set('');
    this.to.set('');
    this.applyFilters(true);
  }

  goPage(p: number) {
    this.page.set(p);
    this.load();
  }

  /**
   * Filtre le journal sur un utilisateur depuis le tableau de bord. Le filtre
   * passe par le signal `userId` (et non par un appel direct) pour survivre
   * à la pagination : `goPage()` repasse par `load()`.
   */
  voirUtilisateur(userId: string) {
    this.userId.set(userId);
    this.onglet.set('journal');
    this.page.set(1);
    this.load();
  }

  // ── Mise en forme des graphiques ─────────────────────────────────────────
  /**
   * Barres empilées connexions réussies / refusées. Les deux séries partagent
   * une seule échelle (jamais deux axes) : la hauteur totale de la barre est
   * le nombre de tentatives du jour.
   */
  readonly barresJour = computed<BarreJour[]>(() => {
    const src = this.stats()?.connexionsParJour ?? [];
    const max = Math.max(1, ...src.map((j) => j.reussies + j.echouees));
    return src.map((j) => {
      const total = j.reussies + j.echouees;
      return {
        jour: j.jour,
        label: this.labelJourCourt(j.jour),
        reussies: j.reussies,
        echouees: j.echouees,
        total,
        hReussies: (j.reussies / max) * 100,
        hEchouees: (j.echouees / max) * 100,
      };
    });
  });

  /** 24 créneaux systématiques : une heure creuse est une information. */
  readonly barresHeure = computed(() => {
    const src = this.stats()?.connexionsParHeure ?? [];
    const parHeure = new Map(src.map((h) => [h.heure, h.count]));
    const max = Math.max(1, ...src.map((h) => h.count));
    return Array.from({ length: 24 }, (_, h) => {
      const count = parHeure.get(h) ?? 0;
      return { heure: h, count, hauteur: (count / max) * 100 };
    });
  });

  readonly heurePointe = computed(() => {
    const barres = this.barresHeure();
    const max = Math.max(...barres.map((b) => b.count), 0);
    if (max === 0) return null;
    return barres.find((b) => b.count === max) ?? null;
  });

  readonly totalCrud = computed(() => {
    const crud = this.stats()?.crud;
    if (!crud) return 0;
    return CRUD_ORDER.reduce((acc, k) => acc + (crud[k] ?? 0), 0);
  });

  crudValeur(v: VerbeCrud): number {
    return this.stats()?.crud[v] ?? 0;
  }

  crudPourcent(v: VerbeCrud): number {
    const total = this.totalCrud();
    return total === 0 ? 0 : Math.round((this.crudValeur(v) / total) * 100);
  }

  crudLabel(v: VerbeCrud): string {
    return CRUD_LABELS[v];
  }

  /** Taux d'échec des connexions — signal de sécurité (bourrage d'identifiants). */
  readonly tauxEchecConnexion = computed(() => {
    const t = this.stats()?.totaux;
    if (!t) return 0;
    const tentatives = t.connexions + t.connexionsEchouees;
    return tentatives === 0 ? 0 : Math.round((t.connexionsEchouees / tentatives) * 100);
  });

  // ── Libellés ─────────────────────────────────────────────────────────────
  label(action: string) {
    return ACTION_LABELS[action] ?? action;
  }

  readonly badgeClass = actionBadge;
  readonly entryLabel = entryLabel;

  formatDate(ts: string) {
    return new Date(ts).toLocaleString('fr-FR', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  formatDateCourte(ts: string) {
    return new Date(ts).toLocaleString('fr-FR', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private labelJourCourt(jour: string) {
    const [, m, d] = jour.split('-');
    return `${d}/${m}`;
  }

  heureLabel(h: number) {
    return `${String(h).padStart(2, '0')}h`;
  }

  pageRange = computed(() => {
    const cur = this.page(),
      total = this.pages();
    const start = Math.max(1, cur - 2);
    const end = Math.min(total, cur + 2);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });
}
