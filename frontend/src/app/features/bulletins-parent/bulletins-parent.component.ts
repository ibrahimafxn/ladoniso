import { acquisPeriodesAnnee } from '../../shared/utils/acquis-periode';
import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import { AppreciationsApiService } from '../../core/services/appreciations-api.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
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
}

@Component({
  selector: 'app-bulletins-parent',
  standalone: true,
  imports: [CommonModule, RouterLink, ActionButtonDirective],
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
  private anneeActive = inject(AnneeScolaireActiveService);
  private location = inject(Location);

  goBack(): void {
    this.location.back();
  }

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  private enfants = signal<Eleve[]>([]);
  rows = signal<EnfantBulletin[]>([]);
  loading = signal(true);
  periode = signal(this.anneeActive.fallback());
  anneesScolaires = signal<string[]>(schoolYearOptionsForContext(this.auth.currentUser()));
  exportingId = signal<string | null>(null);

  ngOnInit(): void {
    this.loading.set(true);

    forkJoin({
      profil: this.schoolsApi.getMonEcoleProfil().pipe(catchError(() => of(null))),
      enfants: this.elevesApi.getEleves(this.ecoleId).pipe(catchError(() => of<Eleve[]>([]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe(({ profil, enfants }) => {
        const annee = this.anneeActive.resolveFromProfil(profil);
        this.periode.set(annee);
        this.anneesScolaires.set(this.buildAnneesScolaires(profil?.anneesScolaires ?? [], annee));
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
      section: enfant.sectionId ? (sectionById.get(enfant.sectionId) ?? null) : null,
      acquis: [],
      appreciation: null,
      loading,
    }));
  }

  private loadSectionsAndAcquis(periode: string): void {
    this.rows.set(this.buildRows([], true));

    this.sectionsApi
      .getByEcole(this.ecoleId, periode)
      .pipe(catchError(() => of<Section[]>([])))
      .subscribe((sections) => {
        if (this.periode() !== periode) return;
        this.rows.set(this.buildRows(sections, true));
        this.loadAcquis(periode);
      });
  }

  loadAcquis(periode = this.periode()): void {
    const rows = this.rows();
    if (!rows.length) return;

    rows.forEach((row) => {
      this.acquisApi
        .getByEleve(row.enfant._id)
        .pipe(catchError(() => of<Acquis[]>([])))
        .subscribe((allAcquis) => {
          if (this.periode() !== periode) return;
          const acquis = this.acquisAnnee(allAcquis, periode);
          this.updateRow(row.enfant._id, { acquis, loading: false });
          if (acquis.length === 0) this.loadAppreciation(row.enfant._id, periode);
        });
    });
  }

  private loadAppreciation(eleveId: string, periode: string): void {
    this.appreciationsApi
      .getByEleve(eleveId, periode)
      .pipe(catchError(() => of([])))
      .subscribe((appreciations) => {
        if (this.periode() !== periode) return;
        this.updateRow(eleveId, { appreciation: appreciations[0]?.texte ?? null });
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
      return row.section.nom + ' - ' + row.section.niveau;
    if (row.section?.nom) return row.section.nom;
    return row.enfant.sectionId
      ? this.ts.t('bulletins.classeIndisponible')
      : this.ts.t('bulletins.classeNonAffectee');
  }

  private acquisAnnee(all: Acquis[], annee: string): Acquis[] {
    const trimestres = acquisPeriodesAnnee(annee);
    const rang = new Map<string, number>([
      [annee, 99],
      ...trimestres.map((p, i) => [p, i] as const),
    ]);
    const parCompetence = new Map<string, Acquis>();

    for (const acquis of all) {
      if (!rang.has(acquis.periode)) continue;
      const precedent = parCompetence.get(acquis.competence);
      if (!precedent || (rang.get(acquis.periode) ?? -1) >= (rang.get(precedent.periode) ?? -1)) {
        parCompetence.set(acquis.competence, acquis);
      }
    }

    return [...parCompetence.values()];
  }

  exportPdf(enfant: Eleve): void {
    this.exportingId.set(enfant._id);
    this.elevesApi
      .exportAcquisPdf(enfant._id, this.periode())
      .pipe(finalize(() => this.exportingId.set(null)))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'bulletin-' + enfant.prenom.toLowerCase() + '-' + this.periode() + '.pdf';
          a.click();
          URL.revokeObjectURL(url);
        },
        error: () => {},
      });
  }
}
