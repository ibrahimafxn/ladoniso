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
import { PreferencesService } from '../../core/services/preferences.service';
import { currentSchoolYearForContext } from '../../shared/utils/school-year';
import {
  EnteteOfficielle,
  enteteOfficiellePourEcole,
} from '../../shared/utils/entete-officielle';
import { TranslationService } from '../../core/services/translation.service';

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
  readonly ts = inject(TranslationService);
  private auth = inject(AuthService);
  private sectionsApi = inject(SectionsApiService);
  private elevesApi = inject(ElevesApiService);
  private acquisApi = inject(AcquisApiService);
  private appreciationsApi = inject(AppreciationsApiService);
  private presencesApi = inject(PresencesApiService);
  private schoolsApi = inject(SchoolsApiService);
  private prefs = inject(PreferencesService);

  /** Nom réel de l'établissement (en-tête du bulletin). */
  ecoleNom = signal<string>('');
  /**
   * En-tête officiel selon le pays de l'école (ex. Ladonisô → Mali) ;
   * `null` = en-tête par défaut de l'application (i18n, Côte d'Ivoire).
   * Initialisé depuis le contexte utilisateur, affiné une fois le profil
   * établissement chargé (champ `pays`).
   */
  entete = signal<EnteteOfficielle | null>(
    enteteOfficiellePourEcole(this.auth.currentUser()),
  );
  sections = signal<Section[]>([]);
  selectedSectionId = signal<string | null>(null);
  periode = signal(currentSchoolYearForContext(this.auth.currentUser()));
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

  /** Trimestre APC sélectionné (bulletin trimestriel ivoirien). */
  trimestre = signal<'T1' | 'T2' | 'T3'>('T1');

  readonly trimestres: ReadonlyArray<{ key: 'T1' | 'T2' | 'T3' }> = [
    { key: 'T1' },
    { key: 'T2' },
    { key: 'T3' },
  ];

  trimestreLabel(key: 'T1' | 'T2' | 'T3'): string {
    return this.ts.t(`trimestres.${key}`);
  }

  /** Période « acquis » (semestre technique) dérivée de l'année + du trimestre. */
  readonly trimestrePeriode = computed(() => {
    const [y0, y1] = this.periode().split('-');
    const y1n = y1 ?? String(+y0 + 1);
    const map: Record<'T1' | 'T2' | 'T3', string> = {
      T1: `${y0}-S1`,
      T2: `${y0}-S2`,
      T3: `${y1n}-S1`,
    };
    return map[this.trimestre()];
  });

  readonly trimestreCourantLabel = computed(() => this.trimestreLabel(this.trimestre()));

  /** Bornes calendaires du trimestre (assiduité). */
  private trimestreBornes(): { debut: string; fin: string } {
    const [y0, y1] = this.periode().split('-');
    const y1n = y1 ?? String(+y0 + 1);
    const map: Record<'T1' | 'T2' | 'T3', { debut: string; fin: string }> = {
      T1: { debut: `${y0}-09-01`, fin: `${y0}-11-30` },
      T2: { debut: `${y0}-12-01`, fin: `${y1n}-02-28` },
      T3: { debut: `${y1n}-03-01`, fin: `${y1n}-05-31` },
    };
    return map[this.trimestre()];
  }

  changerTrimestre(t: 'T1' | 'T2' | 'T3'): void {
    this.trimestre.set(t);
    this.load();
  }

  ngOnInit(): void {
    const ecoleId = this.ecoleId();
    if (!ecoleId) return;
    this.schoolsApi.getMonEcole().subscribe({
      next: (e) => {
        this.ecoleNom.set(e?.nom ?? '');
        // Le profil établissement fait autorité pour l'en-tête officiel
        // (champ `pays`) — ex. Ladonisô (Mali) ≠ en-tête ivoirien par défaut.
        this.entete.set(
          enteteOfficiellePourEcole({
            ...this.auth.currentUser(),
            pays: e?.pays,
            nom: e?.nom,
          }),
        );
        // Année courante = année scolaire ACTIVE configurée pour l'école
        // (celle que bascule le protocole de clôture) ; le contexte n'est
        // qu'une valeur initiale. On recharge si une classe est déjà affichée.
        const anneeActive = e?.anneeScolaireActive;
        if (anneeActive && anneeActive !== this.periode()) {
          this.periode.set(anneeActive);
          if (this.selectedSectionId()) this.load();
        }
      },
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
    if (!sectionId || !ecoleId) return;

    this.loading.set(true);
    this.error.set(null);

    // Bulletin TRIMESTRIEL (APC) : acquis, appréciation et assiduité du trimestre.
    const per = this.trimestrePeriode();
    const { debut: dateDebut, fin: dateFin } = this.trimestreBornes();

    this.elevesApi.getEleves(ecoleId).subscribe({
      next: (all) => {
        const eleves = all.filter((e) => e.sectionId === sectionId && e.actif);
        if (eleves.length === 0) {
          this.bulletins.set([]);
          this.loading.set(false);
          return;
        }

        forkJoin({
          acquis: forkJoin(eleves.map((e) => this.acquisApi.getByEleve(e._id, per))),
          appreciations: forkJoin(eleves.map((e) => this.appreciationsApi.getByEleve(e._id, per))),
          stats: forkJoin(
            eleves.map((e) => this.presencesApi.getStats(ecoleId, dateDebut, dateFin, [e._id])),
          ),
        }).subscribe({
          next: ({ acquis, appreciations, stats }) => {
            this.bulletins.set(
              eleves.map((e, i) => ({
                eleve: e,
                acquis: acquis[i] ?? [],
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
        this.error.set(this.ts.t('bulletinsSection.erreurChargement'));
        this.loading.set(false);
      },
    });
  }

  parDomaine(acquis: Acquis[]): DomaineBlock[] {
    const map = new Map<string, Acquis[]>();
    for (const a of acquis) {
      const d = a.domaine ?? this.ts.t('bulletin.domaineGeneral');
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

  /**
   * La décision de fin d'année ne s'affiche qu'au 3e trimestre ET si la
   * direction a activé l'option dans ses préférences (désactivée par défaut).
   */
  readonly estFinAnnee = computed(
    () => this.trimestre() === 'T3' && this.prefs.preferences().bulletinDecision,
  );

  /**
   * Proposition de décision de fin d'année, fondée sur le taux de compétences
   * acquises. Reste une PROPOSITION : le conseil des maîtres décide (pratique
   * ivoirienne). Seuil indicatif : ≥ 50 % de compétences acquises → admission.
   */
  decision(b: BulletinData): { texte: string; favorable: boolean; evaluable: boolean } {
    if (b.acquis.length === 0) {
      return {
        texte: this.ts.t('bulletinsSection.decisionDifferee'),
        favorable: false,
        evaluable: false,
      };
    }
    const favorable = this.pct(b) >= 50;
    return {
      texte: favorable
        ? this.ts.t('bulletinsSection.admis')
        : this.ts.t('bulletinsSection.maintenu'),
      favorable,
      evaluable: true,
    };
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
