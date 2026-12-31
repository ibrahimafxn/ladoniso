import { classLabel } from '../../shared/class-picker/class-label.pipe';
import { ModuleBannerComponent } from '../../shared/module-banner/module-banner.component';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { createRequestScope } from '../../shared/utils/request-scope';
import { downloadBlob } from '../../shared/utils/download-blob';
import { acquisAnnee } from '../../shared/utils/acquis-periode';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError, finalize, forkJoin, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import {
  NIVEAU_TO_CYCLE,
  SectionsApiService,
  Section,
} from '../../core/services/sections-api.service';
import { AnneeScolaireConfig, SchoolsApiService } from '../../core/services/schools-api.service';
import { schoolYearOptionsForContext } from '../../shared/utils/school-year';
import { AnneeScolaireActiveService } from '../../core/services/annee-scolaire-active.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

interface EnfantBulletin {
  enfant: Eleve;
  section: Section | null;
  acquis: Acquis[];
  appreciation: string | null;
  loading: boolean;
  failed?: boolean;
  secondary: boolean;
}

@Component({
  selector: 'app-bulletins-parent',
  standalone: true,
  imports: [ModuleBarComponent, ModuleBannerComponent, CommonModule, RouterLink, ActionButtonDirective],
  templateUrl: './bulletins-parent.component.html',
  styleUrl: './bulletins-parent.component.scss',
})
export class BulletinsParentComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  private sectionsApi = inject(SectionsApiService);
  private schoolsApi = inject(SchoolsApiService);
  private readonly route = inject(ActivatedRoute);
  private anneeActive = inject(AnneeScolaireActiveService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  private readonly reads = createRequestScope();
  readonly failed = signal(false);
  readonly exportError = signal(false);
  private enfants = signal<Eleve[]>([]);
  rows = signal<EnfantBulletin[]>([]);
  loading = signal(true);
  periode = signal(this.anneeActive.fallback());
  anneesScolaires = signal<string[]>(schoolYearOptionsForContext(this.auth.currentUser()));
  exportingId = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.failed.set(false);
    this.loading.set(true);

    forkJoin({
      profil: this.schoolsApi.getMonEcoleProfil().pipe(catchError(() => of(null))),
      enfants: this.elevesApi.getEleves(this.ecoleId).pipe(
        catchError(() => {
          this.failed.set(true);
          return of<Eleve[]>([]);
        }),
      ),
    })
      .pipe(
        this.reads.untilCancelled(),
        finalize(() => this.loading.set(false)),
      )
      .subscribe(({ profil, enfants }) => {
        const active = this.anneeActive.resolveFromProfil(profil);
        const options = this.buildAnneesScolaires(profil?.anneesScolaires ?? [], active);
        const requested = this.route.snapshot.queryParamMap.get('periode');
        const annee = requested && options.includes(requested) ? requested : active;
        this.anneesScolaires.set(options);
        this.periode.set(annee);
        this.enfants.set(enfants);

        if (!enfants.length) {
          this.rows.set([]);
          return;
        }

        this.loadSectionsAndAcquis(annee);
      });
  }

  private buildAnneesScolaires(config: AnneeScolaireConfig[], active: string): string[] {
    const fallback = schoolYearOptionsForContext(this.auth.currentUser());
    const codes = config.map((annee) => annee.code).filter(Boolean);
    return [...new Set([...codes, active, ...fallback])].sort((a, b) => b.localeCompare(a));
  }

  private buildRows(sections: Section[], loading: boolean): EnfantBulletin[] {
    const sectionById = new Map(sections.map((section) => [section._id, section]));
    return this.enfants().map((enfant) => ({
      enfant,
      secondary: ['college', 'lycee'].includes(
        NIVEAU_TO_CYCLE[sectionById.get(enfant.sectionId ?? '')?.niveau ?? 'GS'],
      ),
      section: enfant.sectionId ? (sectionById.get(enfant.sectionId) ?? null) : null,
      acquis: [],
      appreciation: null,
      loading,
    }));
  }

  private loadSectionsAndAcquis(periode: string): void {
    this.reads.cancel();
    this.exportError.set(false);
    this.rows.set(this.buildRows([], true));

    this.sectionsApi
      .getByEcole(this.ecoleId, periode)
      .pipe(
        this.reads.untilCancelled(),
        catchError(() => of<Section[]>([])),
      )
      .subscribe((sections) => {
        if (this.periode() !== periode) return;
        this.rows.set(this.buildRows(sections, true));
        this.loadAcquis(periode);
      });
  }

  private loadAcquis(periode = this.periode()): void {
    const rows = this.rows();
    if (!rows.length) return;

    rows.forEach((row) => {
      if (row.secondary) {
        this.updateRow(row.enfant._id, { loading: false });
        return;
      }
      this.acquisApi
        .getByEleve(row.enfant._id)
        .pipe(
          this.reads.untilCancelled(),
          catchError(() => {
            this.updateRow(row.enfant._id, { loading: false, failed: true });
            return EMPTY;
          }),
        )
        .subscribe((allAcquis) => {
          if (this.periode() !== periode) return;
          const acquis = acquisAnnee(allAcquis, periode);
          this.updateRow(row.enfant._id, { acquis, loading: !acquis.length });
          if (acquis.length === 0) this.loadAppreciation(row.enfant._id, periode);
        });
    });
  }

  private loadAppreciation(eleveId: string, periode: string): void {
    this.appreciationsApi
      .getByEleve(eleveId, periode)
      .pipe(
        this.reads.untilCancelled(),
        catchError(() => {
          this.updateRow(eleveId, { loading: false, failed: true });
          return EMPTY;
        }),
      )
      .subscribe((appreciations) => {
        if (this.periode() !== periode) return;
        this.updateRow(eleveId, { loading: false, appreciation: appreciations[0]?.texte ?? null });
      });
  }

  private updateRow(eleveId: string, patch: Partial<EnfantBulletin>): void {
    this.rows.update((rows) =>
      rows.map((row) => (row.enfant._id === eleveId ? { ...row, ...patch } : row)),
    );
  }

  changePeriode(p: string): void {
    if (!p || p === this.periode()) return;
    this.periode.set(p);
    this.loadSectionsAndAcquis(p);
  }

  pct(row: EnfantBulletin): number {
    const total = row.acquis.length;
    if (!total) return 0;
    const acquis = row.acquis.filter((a) => a.niveau === 'acquis').length;
    return Math.round((acquis / total) * 100);
  }

  totalAcquis(row: EnfantBulletin): number {
    return row.acquis.filter((a) => a.niveau === 'acquis').length;
  }

  initiales(e: Eleve): string {
    return ((e.prenom?.[0] ?? '') + (e.nom?.[0] ?? '')).toUpperCase() || 'E';
  }

  sectionLabel(row: EnfantBulletin): string {
    if (row.section?.nom && row.section?.niveau)
      return classLabel(row.section);
    if (row.section?.nom) return row.section.nom;
    return row.enfant.sectionId
      ? this.ts.t('bulletins.classeIndisponible')
      : this.ts.t('bulletins.classeNonAffectee');
  }

  exportPdf(enfant: Eleve): void {
    if (this.exportingId()) return;
    this.exportError.set(false);
    this.exportingId.set(enfant._id);
    this.elevesApi
      .exportAcquisPdf(enfant._id, this.periode())
      .pipe(
        this.reads.untilCancelled(),
        finalize(() => this.exportingId.set(null)),
      )
      .subscribe({
        next: (blob) =>
          downloadBlob(blob, `bulletin-${enfant.prenom.toLowerCase()}-${this.periode()}.pdf`),
        error: () => this.exportError.set(true),
      });
  }
}
