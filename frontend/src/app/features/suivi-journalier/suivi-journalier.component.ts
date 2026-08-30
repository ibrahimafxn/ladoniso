import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, finalize } from 'rxjs';
import { PostDuJourWidgetComponent } from '../post-du-jour/post-du-jour-widget.component';
import { AuthService } from '../../core/auth/auth.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import {
  VieQuotidienneApiService,
  Repas,
  Sieste,
  Humeur,
  VieQuotidienneHistoriqueItem,
} from '../../core/services/vie-quotidienne-api.service';
import { ToastService } from '../../core/services/toast.service';
import { exportCsv } from '../../shared/utils/export-csv';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';
import { formatDateNumerique } from '../../shared/utils/date-format';

interface RowState {
  repas: Repas | null;
  sieste: Sieste | null;
  humeur: Humeur | null;
  medicamentAdministre: boolean;
  noteMedicament: string;
  commentaire: string;
  dirty: boolean;
}

const REPAS_OPTS: { value: Repas; icon: string; label: string }[] = [
  { value: 'rien', icon: '😞', label: 'Rien' },
  { value: 'peu', icon: '😐', label: 'Peu' },
  { value: 'bien', icon: '😊', label: 'Bien' },
  { value: 'tout', icon: '😄', label: 'Tout' },
];
const SIESTE_OPTS: { value: Sieste; icon: string; label: string }[] = [
  { value: 'aucune', icon: '😵', label: 'Aucune' },
  { value: 'courte', icon: '😴', label: 'Courte' },
  { value: 'normale', icon: '😌', label: 'Normale' },
  { value: 'longue', icon: '💤', label: 'Longue' },
];
const HUMEUR_OPTS: { value: Humeur; icon: string; label: string }[] = [
  { value: 'triste', icon: '😢', label: 'Triste' },
  { value: 'neutre', icon: '😐', label: 'Neutre' },
  { value: 'heureux', icon: '😊', label: 'Heureux' },
  { value: 'excite', icon: '🤩', label: 'Enthousiaste' },
  { value: 'fatigue', icon: '😪', label: 'Fatigué' },
];

function emptyRow(): RowState {
  return {
    repas: null,
    sieste: null,
    humeur: null,
    medicamentAdministre: false,
    noteMedicament: '',
    commentaire: '',
    dirty: false,
  };
}

@Component({
  selector: 'app-suivi-journalier',
  standalone: true,
  imports: [CommonModule, FormsModule, PostDuJourWidgetComponent, ActionButtonDirective],
  templateUrl: './suivi-journalier.component.html',
  styleUrls: ['./suivi-journalier.component.scss'],
})
export class SuiviJournalierComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }
  private auth = inject(AuthService);
  private elevesApi = inject(ElevesApiService);
  private sectionsApi = inject(SectionsApiService);
  private vqApi = inject(VieQuotidienneApiService);
  private toast = inject(ToastService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly today = new Date().toISOString().slice(0, 10);
  private locale(): string {
    return { fr: 'fr-CI', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }

  get todayLabel(): string {
    return new Date().toLocaleDateString(this.locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }

  readonly REPAS_OPTS = REPAS_OPTS;
  readonly SIESTE_OPTS = SIESTE_OPTS;
  readonly HUMEUR_OPTS = HUMEUR_OPTS;

  /**
   * L'ENSEIGNANT ne doit pas voir/saisir le suivi des repas (information
   * relevant de la restauration scolaire, réservée à ATSEM/DIRECTEUR/ADMIN).
   * Restriction côté interface uniquement — voir
   * docs/product/06-conception/PERMISSIONS_ENSEIGNANT.md.
   */
  readonly canSeeRepas = computed(() => !this.auth.hasRole('ENSEIGNANT'));

  eleves = signal<Eleve[]>([]);
  sections = signal<Section[]>([]);
  rows = signal<Record<string, RowState>>({});
  loading = signal(true);
  saving = signal(false);
  historyOpen = signal(false);
  historyLoading = signal(false);
  historyError = signal<string | null>(null);
  historyEntries = signal<VieQuotidienneHistoriqueItem[]>([]);

  selectedSectionId = signal<string>('');
  historySectionId = signal('');
  historyDateDebut = signal('');
  historyDateFin = signal('');

  elevesDeSection = computed(() => {
    const sid = this.selectedSectionId();
    const all = this.eleves().filter((e) => e.actif);
    return sid ? all.filter((e) => e.sectionId === sid) : all;
  });

  remplis = computed(
    () =>
      this.elevesDeSection().filter((e) => {
        const r = this.rows()[e._id];
        return r && (r.repas || r.sieste || r.humeur);
      }).length,
  );

  total = computed(() => this.elevesDeSection().length);
  canViewHistory = computed(
    () =>
      this.auth.hasRole('ENSEIGNANT') ||
      this.auth.hasRole('DIRECTEUR') ||
      this.auth.hasRole('ADMIN') ||
      this.auth.hasRole('ATSEM'),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({
      eleves: this.elevesApi.getEleves(this.ecoleId),
      sections: this.sectionsApi.getByEcole(this.ecoleId),
      vqs: this.vqApi.getByEcoleDate(this.ecoleId, this.today),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ eleves, sections, vqs }) => {
          this.sections.set(sections.filter((s) => s.active));
          this.eleves.set(eleves.filter((e) => e.actif));

          if (sections.length > 0) {
            this.selectedSectionId.set(sections.find((s) => s.active)?._id ?? '');
          }

          const vqMap = new Map(vqs.map((v) => [v.eleveId, v]));
          const initial: Record<string, RowState> = {};
          eleves.forEach((e) => {
            const vq = vqMap.get(e._id);
            initial[e._id] = vq
              ? {
                  repas: vq.repas,
                  sieste: vq.sieste,
                  humeur: vq.humeur,
                  medicamentAdministre: vq.medicamentAdministre ?? false,
                  noteMedicament: vq.noteMedicament ?? '',
                  commentaire: vq.commentaire ?? '',
                  dirty: false,
                }
              : emptyRow();
          });
          this.rows.set(initial);
        },
        error: () => this.toast.error(this.ts.t('acquis.erreurDonnees')),
      });
  }

  toggleHistory(): void {
    const next = !this.historyOpen();
    this.historyOpen.set(next);
    if (next) {
      this.loadHistory();
    }
  }

  loadHistory(): void {
    if (!this.canViewHistory()) return;
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.vqApi
      .getHistorique(this.ecoleId, {
        dateDebut: this.historyDateDebut() || undefined,
        dateFin: this.historyDateFin() || undefined,
        sectionId: this.historySectionId() || undefined,
      })
      .pipe(finalize(() => this.historyLoading.set(false)))
      .subscribe({
        next: (entries) => this.historyEntries.set(entries),
        error: () => {
          this.historyEntries.set([]);
          this.historyError.set("Impossible de charger l'historique complet.");
        },
      });
  }

  resetHistoryFilters(): void {
    this.historySectionId.set('');
    this.historyDateDebut.set('');
    this.historyDateFin.set('');
    this.loadHistory();
  }

  exportHistory(): void {
    const entries = this.historyEntries();
    if (entries.length === 0) {
      this.toast.error(this.ts.t('suiviJournalier.erreurExportVide'));
      return;
    }

    const t = (k: string) => this.ts.t(k);
    const seeRepas = this.canSeeRepas();
    const rows = entries.map((entry) => ({
      [t('presences.colDate')]: formatDateNumerique(entry.date),
      [t('presences.csvPrenom')]: entry.elevePrenom,
      [t('presences.csvNom')]: entry.eleveNom,
      [t('evaluations.section')]: this.sectionName(entry.sectionId),
      ...(seeRepas ? { [t('vieQuotidienne.repas')]: this.repasLabel(entry.repas) } : {}),
      [t('vieQuotidienne.sieste')]: this.siesteLabel(entry.sieste),
      [t('vieQuotidienne.humeur')]: this.humeurLabel(entry.humeur),
      [t('suiviJournalier.medicament')]: entry.medicamentAdministre
        ? t('suiviJournalier.oui')
        : t('suiviJournalier.non'),
      [t('suiviJournalier.noteDuJour')]: entry.commentaire ?? '',
      [t('suiviJournalier.noteMedicament')]: entry.noteMedicament ?? '',
    }));

    const start = this.historyDateDebut() || 'debut';
    const end = this.historyDateFin() || 'aujourdhui';
    exportCsv(`historique_suivi_journalier_${start}_${end}.csv`, rows);
  }

  setRepas(eleveId: string, v: Repas): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], repas: v, dirty: true } }));
  }

  setSieste(eleveId: string, v: Sieste): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], sieste: v, dirty: true } }));
  }

  setHumeur(eleveId: string, v: Humeur): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], humeur: v, dirty: true } }));
  }

  toggleMedicament(eleveId: string): void {
    this.rows.update((r) => {
      const curr = r[eleveId];
      return {
        ...r,
        [eleveId]: { ...curr, medicamentAdministre: !curr.medicamentAdministre, dirty: true },
      };
    });
  }

  setNoteMed(eleveId: string, note: string): void {
    this.rows.update((r) => ({
      ...r,
      [eleveId]: { ...r[eleveId], noteMedicament: note, dirty: true },
    }));
  }

  setCommentaire(eleveId: string, c: string): void {
    this.rows.update((r) => ({ ...r, [eleveId]: { ...r[eleveId], commentaire: c, dirty: true } }));
  }

  quickFill(field: 'repas' | 'sieste', value: Repas | Sieste): void {
    this.rows.update((r) => {
      const updated = { ...r };
      this.elevesDeSection().forEach((e) => {
        updated[e._id] = { ...updated[e._id], [field]: value, dirty: true };
      });
      return updated;
    });
  }

  saveAll(): void {
    const rowsSnap = this.rows();
    const eleves = this.elevesDeSection();
    const toSave = eleves.filter((e) => rowsSnap[e._id]?.dirty);

    if (toSave.length === 0) {
      this.toast.success(this.ts.t('suiviJournalier.aucuneModification'));
      return;
    }

    this.saving.set(true);
    const calls = toSave.map((e) => {
      const row = rowsSnap[e._id];
      return this.vqApi.upsert({
        ecoleId: this.ecoleId,
        eleveId: e._id,
        date: this.today,
        repas: row.repas,
        sieste: row.sieste,
        humeur: row.humeur,
        commentaire: row.commentaire || null,
        medicamentAdministre: row.medicamentAdministre,
        noteMedicament: row.noteMedicament || null,
      });
    });

    forkJoin(calls)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.rows.update((r) => {
            const cleared = { ...r };
            toSave.forEach((e) => {
              cleared[e._id] = { ...cleared[e._id], dirty: false };
            });
            return cleared;
          });
          this.toast.success(
            `${toSave.length} ${this.ts.t(
              toSave.length > 1
                ? 'suiviJournalier.sauvegardesPluriel'
                : 'suiviJournalier.sauvegardeSingulier',
            )}`,
          );
        },
        error: () => this.toast.error(this.ts.t('vieQuotidienne.erreur')),
      });
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  sectionName(sectionId: string | null | undefined): string {
    if (!sectionId) return this.ts.t('suiviJournalier.sectionNonRenseignee');
    return (
      this.sections().find((section) => section._id === sectionId)?.nom ??
      this.ts.t('suiviJournalier.sectionInconnue')
    );
  }

  /** Libellés courts des pastilles ; fallback sur la constante si clé absente. */
  private optLabel(groupe: string, value: string | null): string {
    if (!value) return this.ts.t('suiviJournalier.nonRenseigne');
    const key = `suiviJournalier.${groupe}.${value}`;
    const label = this.ts.t(key);
    return label === key ? value : label;
  }

  repasLabel(value: Repas | null): string {
    return this.optLabel('repasOptions', value);
  }

  siesteLabel(value: Sieste | null): string {
    return this.optLabel('siesteOptions', value);
  }

  humeurLabel(value: Humeur | null): string {
    return this.optLabel('humeurOptions', value);
  }
}
