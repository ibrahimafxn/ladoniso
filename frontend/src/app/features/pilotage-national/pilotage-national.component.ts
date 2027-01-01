import { ListSort, SortHeader } from '../../shared/sort/list-sort';
import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  PilotageNationalApiService,
  SyntheseNationale,
  CarteScolaire,
  RegionCarte,
  AlerteCarte,
  ConformiteArtciNationale,
} from '../../core/services/pilotage-national-api.service';
import { currentSchoolYear } from '../../shared/utils/school-year';
import { CarteScolaireComponent } from './carte-scolaire/carte-scolaire.component';
import { InclusionNationalComponent } from './inclusion-national/inclusion-national.component';
import { injectPilotageTranslations } from './pilotage-translations';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

// Les Records sont typés `string | undefined` parce que les clés (mode de
// paiement, type d'établissement, etc.) viennent de données dynamiques :
// si une valeur inattendue apparaît, l'indexation renvoie undefined et le
// fallback `?? value` reste légitime.
const CYCLE_LABEL: Record<string, string | undefined> = {
  maternelle: 'Préscolaire / Maternelle',
  primaire: 'Primaire',
  college: 'Collège',
  lycee: 'Lycée',
};

/** Couleur de cycle pour la barre de répartition empilée (démographie). */
const CYCLE_COLOR: Record<string, string | undefined> = {
  maternelle: '#f59e0b',
  primaire: '#0e9f6e',
  college: '#3b82f6',
  lycee: '#8b5cf6',
};

const STATUT_LABEL: Record<string, string | undefined> = {
  active: 'Actives',
  trial: 'Prévalidation',
  suspended: 'Suspendues',
};

const MODE_LABEL: Record<string, string | undefined> = {
  ESPECES: 'Espèces',
  MOBILE_MONEY: 'Mobile Money',
  CHEQUE: 'Chèque',
  VIREMENT: 'Virement',
};

const TYPE_LABEL: Record<string, string | undefined> = {
  prescolaire: 'Préscolaire',
  maternelle: 'Préscolaire',
  maternelle_primaire: 'Maternelle + primaire',
  primaire: 'Primaire',
  college: 'Secondaire 1er cycle',
  lycee: 'Secondaire 2nd cycle',
  mixte: 'Mixte',
};

/** Libellé + sévérité (1 = info, 3 = critique) des alertes territoriales. */
const ALERTE_META: Record<AlerteCarte, { label: string; severite: 1 | 2 | 3 }> = {
  DESERT_SCOLAIRE: { label: 'Désert scolaire', severite: 3 },
  SUREFFECTIF: { label: 'Sureffectif (> 50 élèves/maître)', severite: 3 },
  RECOUVREMENT_FAIBLE: { label: 'Recouvrement < 50 %', severite: 2 },
  PERFORMANCE_FAIBLE: { label: 'Performance académique faible', severite: 2 },
  PARITE_FAIBLE: { label: 'Parité filles < 40 %', severite: 1 },
};

const ALERTE_ORDER: AlerteCarte[] = [
  'DESERT_SCOLAIRE',
  'SUREFFECTIF',
  'RECOUVREMENT_FAIBLE',
  'PERFORMANCE_FAIBLE',
  'PARITE_FAIBLE',
];

/** Indicateurs prioritaires, re-scopables au national ou à une DRENA. */
interface ScopedKpi {
  nbEcoles: number;
  nbEleves: number;
  nbEnseignants: number;
  ratio: number | null;
  tauxFilles: number | null;
  tauxRecouvrement: number | null;
  moyenne: number | null;
}

interface AlerteItem {
  region: string;
  type: AlerteCarte;
  label: string;
  severite: 1 | 2 | 3;
}

/** Colonnes numériques (valeur `number | null`) triables du classement DRENA. */
type RegionMetricKey =
  | 'nbEcoles'
  | 'nbEleves'
  | 'nbEnseignants'
  | 'tauxFilles'
  | 'ratioElevesEnseignant'
  | 'moyenneAcademique'
  | 'tauxRecouvrement';

/** Clé de tri du classement : métrique numérique, nom, ou nombre d'alertes. */
type RegionSortKey = RegionMetricKey | 'region' | 'alertes';

/** Repères comparatifs d'une DRENA vs le national (part / écart). */
interface KpiContexte {
  partEcoles: number;
  partEleves: number;
  partEnseignants: number;
  ratioDelta: number | null;
  fillesDelta: number | null;
  recouvrementDelta: number | null;
}

/** Pouls exécutif du périmètre courant (national ou DRENA filtrée). */
interface PulseExecutif {
  scope: string;
  nbRegions: number;
  nbRegionsEnAlerte: number;
  nbAlertesCritiques: number;
  tauxRecouvrement: number | null;
  nbSousParite: number;
  tone: 'critique' | 'vigilance' | 'sain';
}

const SECTIONS = [
  'situation',
  'alertes',
  'carte',
  'inclusion',
  'conformite',
  'couverture',
  'demographie',
  'resultats',
  'finances',
] as const;

/**
 * Pilotage National (MENA-CI) — tableau de bord ministériel data-dense.
 * Vue d'ensemble + drill-down régional (filtre DRENA), panneau d'alertes
 * actionnables et exports. Lecture seule (SUPERVISEUR_MENA, ADMIN, rôles État).
 */
@Component({
  selector: 'app-pilotage-national',
  standalone: true,
  imports: [ListSort, SortHeader,
    ModuleBarComponent,
    CommonModule,
    FormsModule,
    CarteScolaireComponent,
    InclusionNationalComponent,
    ActionButtonDirective,
  ],
  templateUrl: './pilotage-national.component.html',
  styleUrls: ['./pilotage-national.component.scss'],
})
export class PilotageNationalComponent implements OnInit, OnDestroy {
  readonly triEffectifsValeurs = { part: (r: { nbEleves: number }) => r.nbEleves };

  readonly triCyclesValeurs = { part: (r: { nbEleves: number }) => r.nbEleves, ratio: (r: { cycle: string }) => this.ratioPourCycle(this.synthese()?.demographie.ratioParCycle ?? [], r.cycle) };

  readonly ts = injectPilotageTranslations();

  private api = inject(PilotageNationalApiService);
  readonly auth = inject(AuthService);

  /** Scroll-spy : surligne la section visible dans la nav collante. */
  private scrollSpy?: IntersectionObserver;

  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  cycleLabel(c: string): string {
    return this.tOr(`cycles.${c}`, CYCLE_LABEL[c] ?? c);
  }

  statutLabel(s: string): string {
    return this.tOr(`pilotageNational.statuts.${s}`, STATUT_LABEL[s] ?? s);
  }

  modeLabel(m: string): string {
    return this.tOr(`frais.modes.${m}`, MODE_LABEL[m] ?? m);
  }

  typeLabel(t: string): string {
    return this.tOr(`pilotageNational.types.${t}`, TYPE_LABEL[t] ?? t);
  }

  alerteLabel(a: string): string {
    return this.tOr(`pilotageNational.alertes.${a}`, ALERTE_META[a as AlerteCarte]?.label ?? a);
  }
  readonly sections = SECTIONS;

  anneeScol = signal(currentSchoolYear());
  synthese = signal<SyntheseNationale | null>(null);
  carte = signal<CarteScolaire | null>(null);
  conformite = signal<ConformiteArtciNationale | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);

  /** Filtre DRENA actif (null = vue nationale consolidée). */
  regionFilter = signal<string | null>(null);
  /** Section visible (scroll-spy) pour la nav collante. */
  activeSection = signal<string>('situation');

  /** Liste des régions DRENA disponibles, triée par nombre d'écoles. */
  regions = computed<RegionCarte[]>(() => {
    const c = this.carte();
    if (!c) return [];
    return [...c.regions].sort((a, b) => b.nbEcoles - a.nbEcoles);
  });

  /** Région sélectionnée (objet complet) ou null si vue nationale. */
  regionSelectionnee = computed<RegionCarte | null>(() => {
    const f = this.regionFilter();
    if (!f) return null;
    return this.regions().find((r) => r.region === f) ?? null;
  });

  /** Colonne et sens de tri du classement régional. */
  sortKey = signal<RegionSortKey>('nbEcoles');
  sortDir = signal<'asc' | 'desc'>('desc');

  /** Régions triées selon la colonne active (nuls relégués en fin de liste). */
  regionsSortees = computed<RegionCarte[]>(() => {
    const key = this.sortKey();
    const dir = this.sortDir() === 'asc' ? 1 : -1;
    return [...this.regions()].sort((a, b) => {
      if (key === 'region') return a.region.localeCompare(b.region, 'fr') * dir;
      if (key === 'alertes') return (a.alertes.length - b.alertes.length) * dir;
      const va = a[key as RegionMetricKey];
      const vb = b[key as RegionMetricKey];
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va - vb) * dir;
    });
  });

  /** Bascule la colonne de tri (ou inverse le sens si déjà active). */
  trier(key: RegionSortKey): void {
    if (this.sortKey() === key) {
      this.sortDir.set(this.sortDir() === 'asc' ? 'desc' : 'asc');
    } else {
      this.sortKey.set(key);
      // Texte ascendant par défaut, indicateurs descendants (meilleurs d'abord).
      this.sortDir.set(key === 'region' ? 'asc' : 'desc');
    }
  }

  /** Indicateur de tri (▲/▼) pour l'en-tête de colonne, ou '' si inactive. */
  triIndicateur(key: RegionSortKey): string {
    if (this.sortKey() !== key) return '↕';
    return this.sortDir() === 'asc' ? '▲' : '▼';
  }

  /** KPI prioritaires, re-scopés selon le filtre régional. */
  kpis = computed<ScopedKpi | null>(() => {
    const region = this.regionSelectionnee();
    if (region) {
      return {
        nbEcoles: region.nbEcoles,
        nbEleves: region.nbEleves,
        nbEnseignants: region.nbEnseignants,
        ratio: region.ratioElevesEnseignant,
        tauxFilles: region.tauxFilles,
        tauxRecouvrement: region.tauxRecouvrement,
        moyenne: region.moyenneAcademique,
      };
    }
    const s = this.synthese();
    if (!s) return null;
    return {
      nbEcoles: s.couverture.totalEcoles,
      nbEleves: s.demographie.totalEleves,
      nbEnseignants: s.demographie.totalEnseignants,
      ratio: s.demographie.ratioGlobal,
      tauxFilles: s.demographie.tauxFilles,
      tauxRecouvrement: s.financier.tauxRecouvrement,
      moyenne: null,
    };
  });

  /**
   * Contexte comparatif des KPI quand une DRENA est sélectionnée :
   * part du national (effectifs) et écart vs moyenne nationale (taux).
   * Donne au directeur régional un repère immédiat (au-dessus / en-dessous).
   */
  kpiContexte = computed<KpiContexte | null>(() => {
    const region = this.regionSelectionnee();
    const s = this.synthese();
    if (!region || !s) return null;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const part = (val: number, total: number) => (total > 0 ? r1((val / total) * 100) : 0);
    return {
      partEcoles: part(region.nbEcoles, s.couverture.totalEcoles),
      partEleves: part(region.nbEleves, s.demographie.totalEleves),
      partEnseignants: part(region.nbEnseignants, s.demographie.totalEnseignants),
      ratioDelta:
        region.ratioElevesEnseignant !== null && s.demographie.ratioGlobal !== null
          ? r1(region.ratioElevesEnseignant - s.demographie.ratioGlobal)
          : null,
      fillesDelta:
        region.tauxFilles !== null ? r1(region.tauxFilles - s.demographie.tauxFilles) : null,
      recouvrementDelta:
        region.tauxRecouvrement !== null
          ? r1(region.tauxRecouvrement - s.financier.tauxRecouvrement)
          : null,
    };
  });

  /**
   * Pouls exécutif du périmètre courant : phrase/pastilles de pilotage en
   * tête de page. Le ton (critique / vigilance / sain) découle des alertes
   * de sévérité 3 et du nombre de régions sous le seuil de parité.
   */
  pulse = computed<PulseExecutif | null>(() => {
    const c = this.carte();
    const s = this.synthese();
    if (!c || !s) return null;
    const f = this.regionFilter();
    const scopeRegions = f ? c.regions.filter((r) => r.region === f) : c.regions;
    if (scopeRegions.length === 0) return null;
    const items = this.alertes();
    const critiques = items.filter((a) => a.severite === 3).length;
    const regionsEnAlerte = new Set(items.map((a) => a.region)).size;
    const sousParite = scopeRegions.filter(
      (r) => r.tauxFilles !== null && r.tauxFilles < 40,
    ).length;
    const tone: PulseExecutif['tone'] =
      critiques > 0 ? 'critique' : regionsEnAlerte > 0 ? 'vigilance' : 'sain';
    return {
      scope: f ?? 'National',
      nbRegions: scopeRegions.length,
      nbRegionsEnAlerte: regionsEnAlerte,
      nbAlertesCritiques: critiques,
      tauxRecouvrement: f ? scopeRegions[0].tauxRecouvrement : s.financier.tauxRecouvrement,
      nbSousParite: sousParite,
      tone,
    };
  });

  /** Liste d'alertes actionnables (filtrée par région si filtre actif). */
  alertes = computed<AlerteItem[]>(() => {
    const c = this.carte();
    if (!c) return [];
    const f = this.regionFilter();
    const items: AlerteItem[] = [];
    for (const r of c.regions) {
      if (f && r.region !== f) continue;
      for (const type of r.alertes) {
        const meta = ALERTE_META[type];
        if (!meta) continue;
        items.push({
          region: r.region,
          type,
          label: meta.label,
          severite: meta.severite,
        });
      }
    }
    return items.sort((a, b) => b.severite - a.severite || a.region.localeCompare(b.region, 'fr'));
  });

  /** Synthèse des alertes par type (pour le bandeau de tuiles). */
  alerteStats = computed(() => {
    const items = this.alertes();
    return ALERTE_ORDER.map((type) => ({
      type,
      label: this.alerteLabel(type),
      severite: ALERTE_META[type].severite,
      count: items.filter((i) => i.type === type).length,
    })).filter((x) => x.count > 0);
  });

  /** Top écoles filtré sur la région active. */
  topEcolesScopees = computed(() => {
    const s = this.synthese();
    if (!s) return [];
    const f = this.regionFilter();
    if (!f) return s.resultats.topEcoles;
    return s.resultats.topEcoles.filter((e) => e.region === f);
  });

  /** Vue active : tableau de bord ou bilan sectoriel structuré (DESPS). */
  vue = signal<'dashboard' | 'bilan'>('dashboard');
  /** Période du bilan (intitulé documentaire PND/PIP). */
  periode = signal<'annuel' | 'semestre_1' | 'semestre_2'>('annuel');
  exportEnCours = signal(false);
  bilanGenereLe = signal<Date>(new Date());

  readonly periodeLabel = computed(() =>
    this.periode() === 'annuel'
      ? 'Bilan annuel'
      : this.periode() === 'semestre_1'
        ? 'Bilan semestriel — 1er semestre'
        : 'Bilan semestriel — 2nd semestre',
  );

  /** Effectif maximum pour normaliser les barres de répartition. */
  maxParRegion = computed(() => {
    const s = this.synthese();
    if (!s) return 1;
    return Math.max(1, ...s.couverture.parRegion.map((r) => r.count));
  });

  maxAdoption = computed(() => {
    const s = this.synthese();
    if (!s) return 1;
    return Math.max(1, ...s.couverture.adoption.map((a) => a.count));
  });

  /** Total des mentions pour calculer les pourcentages. */
  totalMentions = computed(() => {
    const s = this.synthese();
    if (!s) return 1;
    return Math.max(
      1,
      s.resultats.distribution.reduce((sum, d) => sum + d.count, 0),
    );
  });

  maxVolumeMobile = computed(() => {
    const s = this.synthese();
    if (!s) return 1;
    return Math.max(1, ...s.financier.volumeMobileMoney.map((v) => v.total));
  });

  ngOnInit(): void {
    this.charger();
  }

  ngOnDestroy(): void {
    this.scrollSpy?.disconnect();
  }

  /**
   * Active le scroll-spy : la section dont le centre traverse le milieu du
   * viewport devient la section active de la nav. Recréé à chaque chargement
   * (les sections n'existent dans le DOM qu'après réception des données).
   */
  private activerScrollSpy(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.scrollSpy?.disconnect();
    setTimeout(() => {
      this.scrollSpy = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) this.activeSection.set(e.target.id);
          }
        },
        { rootMargin: '-45% 0px -50% 0px', threshold: 0 },
      );
      for (const id of SECTIONS) {
        const el = document.getElementById(id);
        if (el) this.scrollSpy.observe(el);
      }
    }, 0);
  }

  scrollToSection(sectionId: string): void {
    this.vue.set('dashboard');
    this.activeSection.set(sectionId);
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  filtrerRegion(region: string | null): void {
    this.regionFilter.set(region);
    this.activeSection.set('situation');
  }

  explorerRegion(region: string): void {
    this.filtrerRegion(region);
    this.scrollToSection('situation');
  }

  ouvrirBilan(): void {
    this.bilanGenereLe.set(new Date());
    this.vue.set('bilan');
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  ouvrirDashboard(): void {
    this.scrollToSection(this.activeSection());
  }

  imprimerBilan(): void {
    this.bilanGenereLe.set(new Date());
    this.vue.set('bilan');
    setTimeout(() => window.print(), 200);
  }

  /** Ratio élèves / enseignant titulaire pour un cycle donné (null si inconnu). */
  ratioPourCycle(
    ratios: Array<{ cycle: string; ratio: number | null }>,
    cycle: string,
  ): number | null {
    return ratios.find((r) => r.cycle === cycle)?.ratio ?? null;
  }

  exporterBilan(): void {
    if (this.exportEnCours()) return;
    this.exportEnCours.set(true);
    this.api
      .bilanXlsx(this.anneeScol(), this.periode())
      .pipe(finalize(() => this.exportEnCours.set(false)))
      .subscribe({
        next: (blob) =>
          this.telechargerBlob(blob, `Bilan_national_${this.periode()}_${this.anneeScol()}.xlsx`),
        error: () => this.error.set(this.ts.t('pilotageNational.errExportBilan')),
      });
  }

  private telechargerBlob(blob: Blob, nomFichier: string): void {
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nomFichier.replace(/[^A-Za-z0-9_.-]+/g, '_');
    lien.click();
    URL.revokeObjectURL(url);
  }

  /** Total des élèves (normalisation des parts par cycle dans le bilan). */
  totalElevesBilan(): number {
    return this.synthese()?.demographie.totalEleves ?? 0;
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      synthese: this.api.getSynthese(this.anneeScol()),
      carte: this.api.getCarteScolaire(this.anneeScol()),
      conformite: this.api.getConformiteArtci(),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ synthese, carte, conformite }) => {
          this.synthese.set(synthese);
          this.carte.set(carte);
          this.conformite.set(conformite);
          this.activerScrollSpy();
        },
        error: (err: { error?: { message?: string } }) => {
          this.error.set(err?.error?.message ?? 'Impossible de charger les indicateurs nationaux.');
          this.synthese.set(null);
          this.carte.set(null);
          this.conformite.set(null);
        },
      });
  }

  // ── Exports ────────────────────────────────────────────────────────────────

  /** Export PDF via l'impression navigateur (feuille print dédiée). */
  exporterPdf(): void {
    window.print();
  }

  /** Export Excel-compatible (CSV) des indicateurs régionaux consolidés. */
  exporterCsv(): void {
    const regions = this.regions();
    if (regions.length === 0) return;
    const t = (k: string) => this.ts.t(`pilotageNational.${k}`);
    const entete = [
      t('csvRegion'),
      t('csvEcoles'),
      t('csvEleves'),
      t('csvFilles'),
      t('csvEnseignants'),
      t('csvRatio'),
      'Moyenne /20',
      'Recouvrement (%)',
      'Alertes',
    ];
    const lignes = regions.map((r) =>
      [
        r.region,
        r.nbEcoles,
        r.nbEleves,
        r.tauxFilles ?? '',
        r.nbEnseignants,
        r.ratioElevesEnseignant ?? '',
        r.moyenneAcademique ?? '',
        r.tauxRecouvrement ?? '',
        r.alertes.length,
      ].join(';'),
    );
    const csv = [entete.join(';'), ...lignes].join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pilotage-national-${this.anneeScol()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── Formatage ────────────────────────────────────────────────────────────

  /** Écart signé lisible en français : +3,2 / −1,5 / = (égal). */
  signe(n: number): string {
    if (n > 0) return `+${n.toString().replace('.', ',')}`;
    if (n < 0) return `−${Math.abs(n).toString().replace('.', ',')}`;
    return '=';
  }

  /**
   * Sens favorable d'un écart régional vs national.
   * `betterWhenLower` = true pour le ratio élèves/maître (plus bas = mieux).
   */
  sensEcart(n: number, betterWhenLower = false): 'good' | 'bad' | 'flat' {
    if (n === 0) return 'flat';
    return n > 0 !== betterWhenLower ? 'good' : 'bad';
  }

  // ── Seuils de cellule (scan visuel du classement régional) ─────────────────

  /** Ratio élèves/maître : ≤ 40 bon · ≤ 50 vigilance · > 50 critique. */
  classeRatio(v: number | null): string {
    if (v === null) return '';
    return v <= 40 ? 'cell-good' : v <= 50 ? 'cell-warn' : 'cell-bad';
  }

  /** Recouvrement : ≥ 75 % bon · ≥ 50 % vigilance · < 50 % critique. */
  classeRecouvrement(v: number | null): string {
    if (v === null) return '';
    return v >= 75 ? 'cell-good' : v >= 50 ? 'cell-warn' : 'cell-bad';
  }

  /** Parité filles : ≥ 45 % bon · ≥ 40 % vigilance · < 40 % critique. */
  classeParite(v: number | null): string {
    if (v === null) return '';
    return v >= 45 ? 'cell-good' : v >= 40 ? 'cell-warn' : 'cell-bad';
  }

  /** Moyenne /20 : ≥ 12 bon · ≥ 10 vigilance · < 10 critique. */
  classeMoyenne(v: number | null): string {
    if (v === null) return '';
    return v >= 12 ? 'cell-good' : v >= 10 ? 'cell-warn' : 'cell-bad';
  }

  // ── Formatage compact ──────────────────────────────────────────────────────

  /** Format compact d'un nombre (1 234 567 → "1,2 M"). */
  formatCompact(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} k`;
    return n.toString();
  }

  /** Format FCFA français. */
  formatFcfa(n: number): string {
    return `${n.toLocaleString('fr-FR')} FCFA`;
  }

  /** Pourcentage d'une mention par rapport au total. */
  pctMention(count: number): number {
    return Math.round((count / this.totalMentions()) * 1000) / 10;
  }

  /** Format mois "2026-05" → "Mai 2026". */
  formatMois(s: string): string {
    const [y, m] = s.split('-');
    const moisNames = [
      'Janv.',
      'Févr.',
      'Mars',
      'Avr.',
      'Mai',
      'Juin',
      'Juil.',
      'Août',
      'Sept.',
      'Oct.',
      'Nov.',
      'Déc.',
    ];
    return `${moisNames[+m - 1] ?? m} ${y}`;
  }

  /** Couleur de cycle (barre de répartition empilée), gris si inconnu. */
  cycleColor(cycle: string): string {
    return CYCLE_COLOR[cycle] ?? '#94a3b8';
  }

  /** Couleur de mention. */
  mentionColor(mention: string): string {
    return mention === 'Très Bien'
      ? '#1b5e20'
      : mention === 'Bien'
        ? '#2e7d32'
        : mention === 'Assez Bien'
          ? '#558b2f'
          : mention === 'Passable'
            ? '#f9a825'
            : mention === 'Insuffisant'
              ? '#e65100'
              : '#c62828';
  }
}
