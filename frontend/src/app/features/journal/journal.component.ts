import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import {
  LogsApiService,
  JournalEntry,
  StatsUsage,
  VerbeCrud,
} from '../../core/services/logs-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Connexion',
  LOGIN_FAILED: 'Connexion refusée',
  LOGOUT: 'Déconnexion',
  READ: 'Consultation',
  CREATE_ELEVE: 'Création élève',
  UPDATE_ELEVE: 'Modification élève',
  DELETE_ELEVE: 'Suppression élève',
  CREATE_SECTION: 'Création section',
  UPDATE_SECTION: 'Modification section',
  DELETE_SECTION: 'Suppression section',
  CREATE_PRESENCE: 'Saisie présences',
  UPDATE_PRESENCE: 'Modification présences',
  CREATE_UTILISATEUR: 'Création utilisateur',
  UPDATE_UTILISATEUR: 'Modification utilisateur',
  DELETE_UTILISATEUR: 'Suppression utilisateur',
  CREATE_INSCRIPTION: 'Inscription élève',
  DELETE_INSCRIPTION: 'Désinscription élève',
  CREATE_MESSAGE: 'Envoi message',
  DELETE_MESSAGE: 'Suppression message',
  CREATE_AGENDA: 'Création événement',
  UPDATE_AGENDA: 'Modification événement',
  DELETE_AGENDA: 'Suppression événement',
  CREATE_ACQUIS: 'Saisie acquis',
  UPDATE_ACQUIS: 'Modification acquis',
  CREATE_PORTFOLIO: 'Ajout portfolio',
  DELETE_PORTFOLIO: 'Suppression portfolio',
  ACCESS_SANTE: 'Consultation santé',
  CREATE_SANTE: 'Création dossier santé',
  UPDATE_SANTE: 'Modification santé',
  ACCESS_FAMILLE: 'Consultation famille',
  UPDATE_FAMILLE: 'Modification famille',
  ACCESS_MESSAGE: 'Lecture message',
  ACCESS_CONSENTEMENT: 'Consultation consentement',
  CREATE_CONSENTEMENT: 'Création consentement',
  REVOKE_CONSENTEMENT: 'Révocation consentement',
  CREATE_COMPETENCE: 'Création compétence',
  UPDATE_COMPETENCE: 'Modification compétence',
  DELETE_COMPETENCE: 'Suppression compétence',
  CREATE_GALERIE: 'Ajout galerie',
  DELETE_GALERIE: 'Suppression galerie',
  CREATE_EMPLOI_DU_TEMPS: 'Création emploi du temps',
  UPDATE_EMPLOI_DU_TEMPS: 'Modification emploi du temps',
  DELETE_EMPLOI_DU_TEMPS: 'Suppression emploi du temps',
  CREATE_INFRASTRUCTURE: 'Création infrastructure',
  UPDATE_INFRASTRUCTURE: 'Modification infrastructure',
  DELETE_INFRASTRUCTURE: 'Suppression infrastructure',
  CREATE_OBSERVATION: 'Observation carnet',
  VALIDATE_OBSERVATION: 'Validation observation',
  DELETE_OBSERVATION: 'Suppression observation',
  CREATE_CANTINE: 'Création menu cantine',
  UPDATE_CANTINE: 'Modification menu cantine',
  DELETE_CANTINE: 'Suppression menu cantine',
  SAISIE_REPAS_CANTINE: 'Saisie repas cantine',
  EXPORT: 'Export données',
  MUTATION: 'Modification',
  DELETE: 'Suppression',
};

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
  imports: [ModuleBarComponent, CommonModule, ActionButtonDirective],
  templateUrl: './journal.component.html',
  styleUrl: './journal.component.scss',
})
export class JournalComponent implements OnInit {
  private auth = inject(AuthService);
  private logsApi = inject(LogsApiService);
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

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

  readonly actionOptions = Object.keys(ACTION_LABELS);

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
  load() {
    this.loading.set(true);
    this.logsApi
      .getAll(this.ecoleId, {
        page: this.page(),
        limit: 50,
        action: this.action() || undefined,
        userId: this.userId() || undefined,
        categorie: this.categorie() || undefined,
        success: this.succes() === '' ? undefined : this.succes() === 'true',
        from: this.from() || undefined,
        to: this.borneFin(),
      })
      .subscribe({
        next: (r) => {
          this.entries.set(r.items);
          this.total.set(r.total);
          this.pages.set(r.pages ?? Math.ceil(r.total / 50));
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  loadStats() {
    this.statsLoading.set(true);
    this.statsErreur.set(false);
    this.logsApi
      .getStats(this.ecoleId, {
        from: this.from() || undefined,
        to: this.borneFin(),
      })
      .subscribe({
        next: (s) => {
          this.stats.set(s);
          this.statsLoading.set(false);
        },
        error: () => {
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

  applyFilters() {
    this.page.set(1);
    this.load();
    this.loadStats();
  }

  resetFilters() {
    this.action.set('');
    this.userId.set('');
    this.categorie.set('');
    this.succes.set('');
    this.from.set('');
    this.to.set('');
    this.applyFilters();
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

  badgeClass(action: string) {
    if (action === 'LOGIN_FAILED') return 'badge-delete';
    if (action.startsWith('CREATE') || action === 'LOGIN') return 'badge-create';
    if (action.startsWith('UPDATE') || action.startsWith('ACCESS')) return 'badge-update';
    if (action.startsWith('DELETE') || action === 'REVOKE_CONSENTEMENT') return 'badge-delete';
    return 'badge-other';
  }

  formatDate(ts: string) {
    return new Date(ts).toLocaleString('fr-FR', {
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
