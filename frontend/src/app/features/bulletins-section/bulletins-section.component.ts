import { Component, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { SectionsApiService, Section } from '../../core/services/sections-api.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import { AcquisApiService, Acquis } from '../../core/services/acquis-api.service';
import {
  AppreciationsApiService,
  Appreciation,
} from '../../core/services/appreciations-api.service';
import { AppreciationEditorComponent } from '../appreciation-editor/appreciation-editor.component';
import { PresencesApiService, PresenceStats } from '../../core/services/presences-api.service';
import { SchoolsApiService } from '../../core/services/schools-api.service';
import { currentSchoolYear } from '../../shared/utils/school-year';

interface BulletinData {
  eleve: Eleve;
  acquis: Acquis[];
  appreciation: Appreciation | null;
  stats: PresenceStats | null;
}

interface DomaineBlock {
  domaine: string;
  items: Acquis[];
  acquis: number;
  enCours: number;
}

@Component({
  selector: 'app-bulletins-section',
  standalone: true,
  imports: [CommonModule, RouterLink, AppreciationEditorComponent],
  templateUrl: './bulletins-section.component.html',
  styleUrl: './bulletins-section.component.scss',
})
export class BulletinsSectionComponent implements OnInit {
  private auth = inject(AuthService);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  private presencesApi = inject(PresencesApiService);
  private schoolsApi = inject(SchoolsApiService);

  /** Nom réel de l'établissement (en-tête du bulletin). */
  ecoleNom = signal<string>('');
  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  periode = signal(currentSchoolYear());
  bulletins = signal<BulletinData[]>([]);
  loading = signal(false);
  printing = signal(false);
  error = signal<string | null>(null);

  readonly today = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  readonly ecoleId = computed(() => this.auth.currentUser()?.ecoleId ?? '');

  selectedSection = computed(
    () => this.sections().find((s) => s._id === this.selectedSectionId()) ?? null,
  );

  ngOnInit(): void {
    const ecoleId = this.ecoleId();
    if (!ecoleId) return;
    this.schoolsApi.getMonEcole().subscribe({
      next: (e) => this.ecoleNom.set(e?.nom ?? ''),
      error: () => this.ecoleNom.set(''),
    });
    this.sectionsApi.getByEcole(ecoleId).subscribe({
      next: (list) => {
        this.sections.set(list.filter((s) => s.active));
        if (list.length > 0) this.selectSection(list[0]._id);
      },
    });
  }

  selectSection(sectionId: string): void {
    this.selectedSectionId.set(sectionId);
    this.bulletins.set([]);
    this.load();
  }

  load(): void {
    const sectionId = this.selectedSectionId();
    const ecoleId = this.ecoleId();
    const periode = this.periode();
    if (!sectionId || !ecoleId) return;

    this.loading.set(true);
    this.error.set(null);

    const annee = periode.split('-');
    const dateDebut = `${annee[0]}-09-01`;
    const dateFin = `${annee[1] ?? String(+annee[0] + 1)}-07-01`;

    this.elevesApi.getEleves(ecoleId).subscribe({
      next: (all) => {
        const eleves = all.filter((e) => e.sectionId === sectionId && e.actif);
        if (eleves.length === 0) {
          this.bulletins.set([]);
          this.loading.set(false);
          return;
        }

        forkJoin({
          // Bulletin annuel : on récupère tous les acquis de l'élève puis on
          // agrège les trimestres de l'année (dernier niveau par compétence).
          acquis: forkJoin(eleves.map((e) => this.acquisApi.getByEleve(e._id))),
          appreciations: forkJoin(
            eleves.map((e) => this.appreciationsApi.getByEleve(e._id, periode)),
          ),
          stats: forkJoin(
            eleves.map((e) => this.presencesApi.getStats(ecoleId, dateDebut, dateFin, [e._id])),
          ),
        }).subscribe({
          next: ({ acquis, appreciations, stats }) => {
            this.bulletins.set(
              eleves.map((e, i) => ({
                eleve: e,
                acquis: this.acquisAnnee(acquis[i] ?? [], periode),
                appreciation: appreciations[i]?.[0] ?? null,
                stats: stats[i] ?? null,
              })),
            );
            this.loading.set(false);
          },
          error: () => {
            this.error.set('Erreur lors du chargement des bulletins.');
            this.loading.set(false);
          },
        });
      },
      error: () => {
        this.error.set('Erreur lors du chargement des élèves.');
        this.loading.set(false);
      },
    });
  }

  /**
   * Agrège les acquis de l'année scolaire : les acquis sont saisis par
   * trimestre (ex. 2025-S1/2025-S2/2026-S1 pour 2025-2026). Le bulletin annuel
   * conserve, pour chaque compétence, le niveau du trimestre le plus récent.
   */
  private acquisAnnee(all: Acquis[], annee: string): Acquis[] {
    const [y0, y1] = annee.split('-');
    const trimestres = [`${y0}-S1`, `${y0}-S2`, `${y1 ?? +y0 + 1}-S1`];
    const rang = new Map(trimestres.map((p, i) => [p, i]));
    const parCompetence = new Map<string, Acquis>();
    for (const a of all) {
      if (!rang.has(a.periode)) continue;
      const existant = parCompetence.get(a.competence);
      if (!existant || (rang.get(a.periode) ?? -1) >= (rang.get(existant.periode) ?? -1)) {
        parCompetence.set(a.competence, a);
      }
    }
    return [...parCompetence.values()];
  }

  parDomaine(acquis: Acquis[]): DomaineBlock[] {
    const map = new Map<string, Acquis[]>();
    for (const a of acquis) {
      const d = a.domaine ?? 'Général';
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(a);
    }
    return [...map.entries()].map(([domaine, items]) => ({
      domaine,
      items,
      acquis: items.filter((i) => i.niveau === 'acquis').length,
      enCours: items.filter((i) => i.niveau === 'en_cours').length,
    }));
  }

  pct(b: BulletinData): number {
    const total = b.acquis.length;
    if (!total) return 0;
    return Math.round((b.acquis.filter((a) => a.niveau === 'acquis').length / total) * 100);
  }

  niveauClass(n: string): string {
    return (
      { acquis: 'niveau-acquis', en_cours: 'niveau-encours', non_evalue: 'niveau-non' }[n] ?? ''
    );
  }

  niveauLabel(n: string): string {
    return { acquis: 'A', en_cours: 'EC', non_evalue: 'NE' }[n] ?? n;
  }

  initiales(e: Eleve): string {
    return `${e.prenom[0] ?? ''}${e.nom[0] ?? ''}`.toUpperCase();
  }

  onApprecSaved(eleveId: string, apprec: Appreciation): void {
    this.bulletins.update((list) =>
      list.map((b) => (b.eleve._id === eleveId ? { ...b, appreciation: apprec } : b)),
    );
  }

  printAll(): void {
    this.printing.set(true);
    const content = document.querySelector('.bs-print-area');
    if (!content) {
      this.printing.set(false);
      return;
    }

    const styles = Array.from(document.styleSheets)
      .flatMap((ss) => {
        try {
          return Array.from(ss.cssRules).map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      this.printing.set(false);
      return;
    }

    win.document.write(`<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
${styles}
@page { margin: 10mm 15mm; size: A4; }
body { background: white !important; margin: 0; }
.bs-bulletin { page-break-after: always; padding: 0 !important; box-shadow: none !important; border: none !important; }
.bs-bulletin:last-child { page-break-after: avoid; }
.no-print { display: none !important; }
</style>
</head>
<body>${content.innerHTML}
<script>window.onload=function(){ window.print(); setTimeout(()=>window.close(),500); }<\/script>
</body></html>`);
    win.document.close();
    this.printing.set(false);
  }
}
