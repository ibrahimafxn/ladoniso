import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import {
  Anomalie,
  AlertingApiService,
  CategorieAnomalie,
  RapportAnomalies,
  Severite,
  StatutTraitement,
} from '../../core/services/alerting-api.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

const CATEGORIE_LABEL: Record<CategorieAnomalie, string> = {
  saas: 'Cycle de vie & onboarding',
  pedagogique: 'Performance pédagogique',
  couverture: 'Couverture territoriale',
  financier: 'Recouvrement financier',
  absenteisme: 'Absentéisme',
};

type FiltreStatut = 'tous' | 'active' | StatutTraitement;

/**
 * Centre de veille — affiche les anomalies détectées sur l'ensemble du
 * réseau, filtrables par sévérité et catégorie, avec suivi du traitement
 * (acquittement, résolution, mise en sourdine).
 */
@Component({
  selector: 'app-alertes',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './alertes.component.html',
  styleUrls: ['./alertes.component.scss'],
})
export class AlertesComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  private locale(): string {
    return { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' }[this.ts.lang()];
  }
  private api = inject(AlertingApiService);

  anneeScol = signal(currentSchoolYear());
  rapport = signal<RapportAnomalies | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  busyId = signal<string | null>(null);

  filtreSeverite = signal<Severite | 'tous'>('tous');
  filtreCategorie = signal<CategorieAnomalie | 'tous'>('tous');
  filtreStatut = signal<FiltreStatut>('tous');
  /** Masque les anomalies résolues / ignorées (les acquittées restent). */
  masquerTraitees = signal(true);

  anomaliesFiltrees = computed<Anomalie[]>(() => {
    const r = this.rapport();
    if (!r) return [];
    const sev = this.filtreSeverite();
    const cat = this.filtreCategorie();
    const statut = this.filtreStatut();
    const masquer = this.masquerTraitees();
    return r.anomalies.filter((a) => {
      if (sev !== 'tous' && a.severite !== sev) return false;
      if (cat !== 'tous' && a.categorie !== cat) return false;
      if (statut === 'active' && a.traitement) return false;
      if (statut !== 'tous' && statut !== 'active' && a.traitement?.statut !== statut) return false;
      if (
        statut === 'tous' &&
        masquer &&
        (a.traitement?.statut === 'resolue' || a.traitement?.statut === 'ignoree')
      ) {
        return false;
      }
      return true;
    });
  });

  filtresTous = computed(
    () =>
      this.filtreSeverite() === 'tous' &&
      this.filtreCategorie() === 'tous' &&
      this.filtreStatut() === 'tous' &&
      !this.masquerTraitees(),
  );

  resumeFiltres = computed(() => {
    const pieces: string[] = [];
    const sev = this.filtreSeverite();
    const cat = this.filtreCategorie();
    const statut = this.filtreStatut();
    if (sev !== 'tous')
      pieces.push(`${this.ts.t('alertesReseau.severite')} : ${this.severiteLabel(sev)}`);
    if (cat !== 'tous')
      pieces.push(`${this.ts.t('alertesReseau.categorie')} : ${this.categorieLabel(cat)}`);
    if (statut !== 'tous')
      pieces.push(`${this.ts.t('frais.colStatut')} : ${this.statutFiltreLabel(statut)}`);
    if (this.masquerTraitees() && statut === 'tous')
      pieces.push(this.ts.t('alertesReseau.traiteesMasquees'));
    return pieces.length > 0 ? pieces.join(' · ') : null;
  });

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .getAnomalies(this.anneeScol())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => this.rapport.set(r),
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Impossible de charger les anomalies.');
          this.rapport.set(null);
        },
      });
  }

  // ── Actions de traitement ──────────────────────────────────────────────────
  traiter(a: Anomalie, statut: StatutTraitement): void {
    let note: string | undefined;
    if (statut === 'resolue') {
      note = window.prompt(this.ts.t('alertesReseau.promptNote')) ?? undefined;
    }
    this.busyId.set(a.id);
    this.api
      .traiter(a.id, statut, a.description, note)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => this.charger(),
        error: (err) => this.error.set(err?.error?.message ?? this.ts.t('alertesReseau.errAction')),
      });
  }

  reouvrir(a: Anomalie): void {
    this.busyId.set(a.id);
    this.api
      .reouvrir(a.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => this.charger(),
        error: (err) =>
          this.error.set(err?.error?.message ?? this.ts.t('alertesReseau.errReouverture')),
      });
  }

  // ── Filtres ────────────────────────────────────────────────────────────────
  selectionnerSeverite(severite: Severite): void {
    this.filtreSeverite.set(this.filtreSeverite() === severite ? 'tous' : severite);
    this.filtreCategorie.set('tous');
    this.filtreStatut.set('tous');
    this.masquerTraitees.set(true);
  }

  selectionnerCategorie(categorie: CategorieAnomalie | 'tous'): void {
    this.filtreCategorie.set(categorie);
    this.filtreSeverite.set('tous');
    this.filtreStatut.set('tous');
    this.masquerTraitees.set(true);
  }

  selectionnerStatut(statut: FiltreStatut): void {
    const next = this.filtreStatut() === statut ? 'tous' : statut;
    this.filtreStatut.set(next);
    this.filtreSeverite.set('tous');
    this.filtreCategorie.set('tous');
    this.masquerTraitees.set(next === 'resolue' || next === 'ignoree' ? false : true);
  }

  reinitialiserFiltres(): void {
    this.filtreSeverite.set('tous');
    this.filtreCategorie.set('tous');
    this.filtreStatut.set('tous');
    this.masquerTraitees.set(false);
  }

  // ── Helpers d'affichage ────────────────────────────────────────────────────
  severiteIcone(s: Severite): string {
    return s === 'critique' ? '🔴' : s === 'avertissement' ? '🟠' : '🔵';
  }

  categorieLabel(c: CategorieAnomalie): string {
    const key = `alertesReseau.categories.${c}`;
    const label = this.ts.t(key);
    return label === key ? CATEGORIE_LABEL[c] : label;
  }

  severiteLabel(s: Severite): string {
    return this.ts.t(`alertesReseau.severites.${s}`);
  }

  statutLabel(s: StatutTraitement): string {
    return this.ts.t(`alertesReseau.statuts.${s}`);
  }

  statutFiltreLabel(s: FiltreStatut): string {
    if (s === 'tous') return this.ts.t('frais.filtreTous');
    if (s === 'active') return this.ts.t('alertesReseau.active');
    return this.statutLabel(s);
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleString(this.locale(), { dateStyle: 'long', timeStyle: 'short' });
  }

  formatDateCourte(iso: string): string {
    return new Date(iso).toLocaleDateString(this.locale(), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
}
