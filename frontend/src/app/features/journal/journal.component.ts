import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { LogsApiService, JournalEntry } from '../../core/services/logs-api.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

const ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Connexion',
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
  EXPORT: 'Export données',
  DELETE: 'Suppression',
};

@Component({
  selector: 'app-journal',
  standalone: true,
  imports: [CommonModule, ActionButtonDirective],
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

  entries = signal<JournalEntry[]>([]);
  total = signal(0);
  pages = signal(1);
  loading = signal(false);

  page = signal(1);
  action = signal('');
  from = signal('');
  to = signal('');

  readonly actionOptions = Object.keys(ACTION_LABELS);

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.logsApi
      .getAll(this.ecoleId, {
        page: this.page(),
        limit: 50,
        action: this.action() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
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

  applyFilters() {
    this.page.set(1);
    this.load();
  }
  resetFilters() {
    this.action.set('');
    this.from.set('');
    this.to.set('');
    this.applyFilters();
  }
  goPage(p: number) {
    this.page.set(p);
    this.load();
  }

  label(action: string) {
    return ACTION_LABELS[action] ?? action;
  }
  badgeClass(action: string) {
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

  pageRange = computed(() => {
    const cur = this.page(),
      total = this.pages();
    const start = Math.max(1, cur - 2);
    const end = Math.min(total, cur + 2);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });
}
