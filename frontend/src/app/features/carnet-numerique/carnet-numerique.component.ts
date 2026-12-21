import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { onSchoolUpdate } from '../../shared/utils/school-updates';
import { injectParentChildSelection } from '../../core/services/parent-child-selection.service';
import { createRequestScope } from '../../shared/utils/request-scope';
import { downloadBlob } from '../../shared/utils/download-blob';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { finalize, timeout } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  CarnetApiService,
  DossierCarnet,
  NiveauMaitrise,
} from '../../core/services/carnet-api.service';
import { ChildSwitcherComponent } from '../parent-dashboard/child-switcher.component';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type Registre = 'competences' | 'notes';

/** Cycles affichant prioritairement le registre compétences (préscolaire). */
const CYCLES_COMPETENCES = new Set(['maternelle', 'prescolaire', 'préscolaire']);

/**
 * Carnet numérique de l'élève — vue parent (V2-22-04). Mobile-first.
 *
 * Deux registres adaptatifs selon le cycle courant de l'enfant :
 *  - Registre A « Compétences » (maternelle / préscolaire)
 *  - Registre B « Notes » (primaire → terminale)
 * Le registre pertinent est sélectionné par défaut ; les observations validées
 * et le parcours sont toujours affichés. Le changement d'enfant recharge un
 * dossier dédié (accès ré-asserté côté serveur, aucune fuite inter-enfant).
 */
@Component({
  selector: 'app-carnet-numerique',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, ChildSwitcherComponent, ActionButtonDirective],
  templateUrl: './carnet-numerique.component.html',
  styleUrl: './carnet-numerique.component.scss',
})
export class CarnetNumeriqueComponent implements OnInit {
  private readonly selection = injectParentChildSelection();
  private readonly childReads = createRequestScope();
  readonly exportError = signal(false);
  readonly childrenError = signal(false);
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private carnetApi = inject(CarnetApiService);
  private location = inject(Location);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  enfants = signal<Eleve[]>([]);
  selectedChildId = signal<string | null>(null);
  dossier = signal<DossierCarnet | null>(null);
  loadingEnfants = signal(true);
  loadingDossier = signal(false);
  errorDossier = signal(false);
  exporting = signal(false);
  registre = signal<Registre>('notes');

  /** Cycle courant de l'enfant sélectionné (pour l'en-tête et le défaut de registre). */
  readonly cycleActuel = computed(() => this.dossier()?.eleve.cycleActuel ?? null);

  readonly aCompetences = computed(
    () => (this.dossier()?.registreCompetences.periodes.length ?? 0) > 0,
  );
  readonly aNotes = computed(() => (this.dossier()?.registreNotes.bulletins.length ?? 0) > 0);

  goBack(): void {
    this.location.back();
  }

  private destroy = inject(DestroyRef);
  private refreshing = false;
  readonly refreshFailed = signal(false);
  ngOnInit(): void {
    onSchoolUpdate(this.destroy, () => this.actualiser());
    this.loadChildren();
  }

  loadChildren(): void {
    this.loadingEnfants.set(true);
    this.childrenError.set(false);
    if (!this.ecoleId) {
      this.loadingEnfants.set(false);
      return;
    }
    this.elevesApi
      .getEleves(this.ecoleId)
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.loadingEnfants.set(false)),
      )
      .subscribe({
        next: (enfants) => {
          this.enfants.set(enfants);
          if (enfants.length) this.selectChild(this.selection.initial(enfants));
        },
        error: () => this.childrenError.set(true),
      });
  }

  selectChild(id: string): void {
    if (id === this.selectedChildId()) return;
    this.childReads.cancel();
    this.selection.remember(id);
    this.exportError.set(false);
    this.selectedChildId.set(id);
    // Réinitialise pour éviter d'afficher le dossier de l'enfant précédent.
    this.dossier.set(null);
    this.refreshFailed.set(false);
    this.errorDossier.set(false);
    this.loadDossier(id);
  }

  actualiser(): void {
    const id = this.selectedChildId();
    if (id && !this.loadingDossier() && !this.refreshing) this.loadDossier(id, !!this.dossier());
  }
  loadDossier(eleveId: string, background = false): void {
    this.refreshing = true;
    this.errorDossier.set(false);
    this.loadingDossier.set(!background);
    this.carnetApi
      .getDossier(eleveId)
      .pipe(
        this.childReads.untilCancelled(),
        timeout(18000),
        finalize(() => {
          this.refreshing = false;
          this.loadingDossier.set(false);
        }),
      )
      .subscribe({
        next: (dossier) => {
          // Garde anti-course : ignore une réponse tardive d'un enfant désélectionné.
          if (eleveId !== this.selectedChildId()) return;
          this.refreshFailed.set(false);
          this.dossier.set(dossier);
          if (background) return;
          this.registre.set(this.registreParDefaut(dossier));
        },
        error: (err) => {
          if (eleveId !== this.selectedChildId()) return;
          if (background && ![401, 403, 404].includes(err?.status)) {
            this.refreshFailed.set(true);
            return;
          }
          this.dossier.set(null);
          this.errorDossier.set(true);
        },
      });
  }

  /** Choisit le registre prioritaire selon le cycle, en retombant sur ce qui a des données. */
  private registreParDefaut(dossier: DossierCarnet): Registre {
    const cycle = (dossier.eleve.cycleActuel ?? '').toLowerCase();
    const prefereCompetences = CYCLES_COMPETENCES.has(cycle);
    if (prefereCompetences) {
      return dossier.registreCompetences.periodes.length || !dossier.registreNotes.bulletins.length
        ? 'competences'
        : 'notes';
    }
    return dossier.registreNotes.bulletins.length || !dossier.registreCompetences.periodes.length
      ? 'notes'
      : 'competences';
  }

  setRegistre(r: Registre): void {
    this.registre.set(r);
  }

  niveauLabel(niveau: NiveauMaitrise | string): string {
    const key = `carnetNumerique.niveaux.${niveau}`;
    const label = this.ts.t(key);
    return label === key ? niveau : label;
  }

  rangLabel(rang: number | null, effectif: number | null): string {
    if (rang == null) return '—';
    return effectif ? `${rang}/${effectif}` : `${rang}`;
  }

  exportPdf(): void {
    const id = this.selectedChildId();
    const enfant = this.enfants().find((e) => e._id === id);
    if (!id || this.exporting()) return;
    this.exportError.set(false);
    this.exporting.set(true);
    this.carnetApi
      .getDossierPdf(id)
      .pipe(
        this.childReads.untilCancelled(),
        finalize(() => this.exporting.set(false)),
      )
      .subscribe({
        next: (blob) => downloadBlob(blob, `carnet-${enfant?.prenom.toLowerCase() || id}.pdf`),
        error: () => this.exportError.set(true),
      });
  }
}
