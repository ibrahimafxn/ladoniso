import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import {
  AdministrativeGeometry,
  AdministrativeRegionsGeoJson,
  CarteScolaire,
  CartographieEcole,
  CartographieEcoles,
  GeoJsonPosition,
  PilotageNationalApiService,
  RegionCarte,
} from '../../../core/services/pilotage-national-api.service';
import { DRENA_OFFICIELLES, DrenaOfficielle } from '../../../core/constants/drena-officielles';
import { currentSchoolYear } from '../../../shared/utils/school-year';
import { TranslationService } from '../../../core/services/translation.service';
import { ActionButtonDirective } from '../../../shared/action-button/action-button.directive';

/**
 * Centres des sièges des 41 DRENA officielles. L'alias Bouaké conserve la
 * compatibilité avec les anciennes données de démonstration antérieures au
 * découpage explicite Bouaké 1 / Bouaké 2.
 */
const DRENA_COORDS: Record<string, { lat: number; lng: number } | undefined> = {
  ...Object.fromEntries(
    DRENA_OFFICIELLES.map((drena) => [drena.nom, { lat: drena.latitude, lng: drena.longitude }]),
  ),
  Bouaké: { lat: 7.6905, lng: -5.03 },
};

function normalizeTerritorialName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .toLowerCase()
    .trim();
}

// Dimensions du viewBox SVG.
const VIEW_W = 800;
const VIEW_H = 900;

// Emprise exacte du fond ADM2 World Bank 2016 distribué par geoBoundaries.
const LAT_MIN = 4.360553222000021;
const LAT_MAX = 10.745650689000058;
const LNG_MIN = -8.584146518999944;
const LNG_MAX = -2.492308867999952;
const REFERENCE_LAT = (LAT_MIN + LAT_MAX) / 2;
const LONGITUDE_CORRECTION = Math.cos((REFERENCE_LAT * Math.PI) / 180);
const MAP_PADDING_X = 56;
const MAP_PADDING_Y = 58;
const PROJECTION_SCALE = Math.min(
  (VIEW_W - MAP_PADDING_X * 2) / ((LNG_MAX - LNG_MIN) * LONGITUDE_CORRECTION),
  (VIEW_H - MAP_PADDING_Y * 2) / (LAT_MAX - LAT_MIN),
);
const MAP_OFFSET_X = (VIEW_W - (LNG_MAX - LNG_MIN) * LONGITUDE_CORRECTION * PROJECTION_SCALE) / 2;
const MAP_OFFSET_Y = (VIEW_H - (LAT_MAX - LAT_MIN) * PROJECTION_SCALE) / 2;
const KM_PER_LATITUDE_DEGREE = 111.32;
const EXPLORER_VISIBLE_ITEMS = 6;

/**
 * Contour de secours si le fond ADM2 embarqué ne peut pas être chargé.
 * En fonctionnement normal, le SVG utilise les 33 polygones administratifs
 * issus de geoBoundaries et ce tracé n'est jamais affiché.
 */
const CI_OUTLINE: ReadonlyArray<[number, number]> = [
  [-8.04, 10.5],
  [-7.72, 10.43],
  [-7.36, 10.45],
  [-7.02, 10.62],
  [-6.63, 10.58],
  [-6.24, 10.56],
  [-5.87, 10.49],
  [-5.51, 10.43],
  [-5.23, 10.27],
  [-4.93, 10.16],
  [-4.62, 10.05],
  [-4.27, 9.84],
  [-3.91, 9.77],
  [-3.56, 9.62],
  [-3.18, 9.5],
  [-2.92, 9.27],
  [-2.76, 8.99],
  [-2.67, 8.7],
  [-2.55, 8.47],
  [-2.5, 8.2],
  [-2.57, 7.91],
  [-2.65, 7.63],
  [-2.65, 7.34],
  [-2.78, 6.97],
  [-2.88, 6.61],
  [-2.95, 6.3],
  [-3.06, 6.03],
  [-3.1, 5.77],
  [-3.08, 5.53],
  [-3.13, 5.07],
  [-3.38, 5.09],
  [-3.5, 5.13],
  [-3.79, 5.18],
  [-4.05, 5.2],
  [-4.35, 5.18],
  [-4.66, 5.18],
  [-4.94, 5.16],
  [-5.18, 5.05],
  [-5.4, 4.95],
  [-5.73, 4.85],
  [-6.16, 4.74],
  [-6.42, 4.76],
  [-6.64, 4.74],
  [-6.86, 4.6],
  [-7.13, 4.48],
  [-7.38, 4.36],
  [-7.59, 4.5],
  [-7.64, 4.84],
  [-7.73, 5.19],
  [-7.82, 5.5],
  [-7.96, 5.82],
  [-8.2, 6.31],
  [-8.23, 6.69],
  [-8.1, 7.13],
  [-8.25, 7.43],
  [-8.49, 7.84],
  [-8.46, 8.17],
  [-8.4, 8.49],
  [-8.35, 8.85],
  [-8.2, 9.18],
  [-8.2, 9.59],
  [-8.06, 9.98],
  [-8.04, 10.5],
];

export type IndicateurCarte = 'effectifs' | 'performance' | 'ratio' | 'recouvrement' | 'alertes';

interface BulleRegion {
  region: RegionCarte;
  cx: number;
  cy: number;
  r: number;
  color: string;
  label: string;
}

interface PointEcole {
  ecole: CartographieEcole;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

interface AdministrativeRegionPath {
  id: string;
  name: string;
  path: string;
  labelX: number;
  labelY: number;
  tooltipLeft: number;
  tooltipTop: number;
  autonomous: boolean;
  fill: string;
  stats: {
    nbEcoles: number;
    nbEleves: number;
    nbEnseignants: number;
    ratioElevesEnseignant: number | null;
    totalLocaux: number;
    locauxDegrades: number;
    besoinsUrgents: number;
    nbAlertes: number;
    gpsValides: number;
    drenas: string[];
    drenasRaccordees: string[];
  };
}

interface DrenaReferencePoint extends DrenaOfficielle {
  cx: number;
  cy: number;
  raccordee: boolean;
}

@Component({
  selector: 'app-carte-scolaire',
  standalone: true,
  imports: [CommonModule, FormsModule, ActionButtonDirective],
  templateUrl: './carte-scolaire.component.html',
  styleUrls: ['./carte-scolaire.component.scss'],
})
export class CarteScolaireComponent implements OnInit {
  readonly ts = inject(TranslationService);
  private api = inject(PilotageNationalApiService);

  readonly viewBox = `0 0 ${VIEW_W} ${VIEW_H}`;
  readonly outlinePath = this.buildOutlinePath();
  readonly scaleBarWidth = (100 / KM_PER_LATITUDE_DEGREE) * PROJECTION_SCALE;
  readonly administrativeSourceUrl = 'https://www.geoboundaries.org/api/current/gbOpen/CIV/ADM2/';

  anneeScol = signal(currentSchoolYear());
  carte = signal<CarteScolaire | null>(null);
  cartographie = signal<CartographieEcoles | null>(null);
  carteAdministrative = signal<AdministrativeRegionsGeoJson | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  vue = signal<'regions' | 'ecoles'>('ecoles');
  indicateur = signal<IndicateurCarte>('effectifs');
  recherche = signal('');
  selection = signal<RegionCarte | null>(null);
  selectionEcole = signal<CartographieEcole | null>(null);
  selectionRegionAdministrativeId = signal<string | null>(null);
  survolRegionAdministrativeId = signal<string | null>(null);

  administrativeRegions = computed<AdministrativeRegionPath[]>(() => {
    const ecoles = this.ecolesGeolocalisees();
    const features = this.carteAdministrative()?.features ?? [];
    // 1er passage : stats par région, pour normaliser la choroplèthe au maximum national.
    const prepared = features.map((feature) => {
      const ecolesRegion = ecoles.filter((ecole) =>
        this.geometryContains(
          feature.geometry,
          ecole.localisation.latitude!,
          ecole.localisation.longitude!,
        ),
      );
      return {
        feature,
        stats: this.buildAdministrativeStats(
          ecolesRegion,
          this.administrativeRegionLabel(feature.properties.shapeName),
        ),
      };
    });
    const maxEcoles = Math.max(1, ...prepared.map((p) => p.stats.nbEcoles));
    return prepared.map(({ feature, stats }) => {
      const label = this.labelPointFor(feature.geometry);
      return {
        id: feature.properties.shapeID,
        name: this.administrativeRegionLabel(feature.properties.shapeName),
        path: this.buildAdministrativePath(feature.geometry),
        labelX: label.x,
        labelY: label.y,
        tooltipLeft: Math.min(84, Math.max(16, (label.x / VIEW_W) * 100)),
        tooltipTop: Math.min(82, Math.max(18, (label.y / VIEW_H) * 100)),
        autonomous: feature.properties.shapeName.startsWith('District Autonome'),
        fill: this.administrativeRegionFill(stats, maxEcoles),
        stats,
      };
    });
  });

  drenaReferencePoints = computed<DrenaReferencePoint[]>(() => {
    const drenasRaccordees = new Set(
      (this.carte()?.regions ?? []).map((region) => normalizeTerritorialName(region.region)),
    );
    return DRENA_OFFICIELLES.map((drena) => {
      const point = this.project(drena.latitude, drena.longitude);
      return {
        ...drena,
        cx: point.x,
        cy: point.y,
        raccordee:
          drenasRaccordees.has(normalizeTerritorialName(drena.nom)) ||
          (drena.nom === 'Bouaké 1' && drenasRaccordees.has('bouake')),
      };
    });
  });

  selectionRegionAdministrative = computed(
    () =>
      this.administrativeRegions().find(
        (region) => region.id === this.selectionRegionAdministrativeId(),
      ) ?? null,
  );

  survolRegionAdministrative = computed(
    () =>
      this.administrativeRegions().find(
        (region) => region.id === this.survolRegionAdministrativeId(),
      ) ?? null,
  );

  bulles = computed<BulleRegion[]>(() => {
    const data = this.carte();
    if (!data) return [];
    const ind = this.indicateur();
    const maxEleves = Math.max(1, ...data.regions.map((r) => r.nbEleves));

    return data.regions
      .map((region) => {
        const coords = DRENA_COORDS[region.region];
        if (!coords) return null;
        const { x, y } = this.project(coords.lat, coords.lng);
        // Rayon proportionnel à la racine carrée des effectifs (12 → 48 px)
        const r = 12 + Math.sqrt(region.nbEleves / maxEleves) * 36;
        return {
          region,
          cx: x,
          cy: y,
          r,
          color: this.colorFor(region, ind),
          label: region.region,
        } satisfies BulleRegion;
      })
      .filter((b): b is BulleRegion => b !== null);
  });

  ecolesGeolocalisees = computed(() =>
    (this.cartographie()?.ecoles ?? []).filter((ecole) => this.hasCoords(ecole)),
  );

  ecolesAffichees = computed(() => {
    const query = this.normalize(this.recherche());
    return this.ecolesGeolocalisees()
      .filter(
        (ecole) =>
          !query ||
          this.normalize(
            [ecole.nom, ecole.ville, ecole.regionDrena ?? '', ecole.codeIepp ?? ''].join(' '),
          ).includes(query),
      )
      .sort((a, b) => b.alertes.length - a.alertes.length || a.nom.localeCompare(b.nom, 'fr'));
  });

  ecolesExplorer = computed(() => this.ecolesAffichees().slice(0, EXPLORER_VISIBLE_ITEMS));

  ecolesExplorerRestantes = computed(() =>
    Math.max(0, this.ecolesAffichees().length - EXPLORER_VISIBLE_ITEMS),
  );

  regionsExplorer = computed(() => (this.carte()?.regions ?? []).slice(0, EXPLORER_VISIBLE_ITEMS));

  regionsExplorerRestantes = computed(() =>
    Math.max(0, (this.carte()?.regions.length ?? 0) - EXPLORER_VISIBLE_ITEMS),
  );

  ecolesSansCoordonnees = computed(() =>
    (this.cartographie()?.ecoles ?? []).filter((ecole) => !this.hasCoords(ecole)),
  );

  ecolesAValider = computed(() =>
    this.ecolesGeolocalisees().filter((ecole) => ecole.localisation.statut !== 'validee'),
  );

  pointsEcoles = computed<PointEcole[]>(() =>
    this.ecolesAffichees().map((ecole) => {
      const { x, y } = this.project(ecole.localisation.latitude!, ecole.localisation.longitude!);
      return {
        ecole,
        cx: x,
        cy: y,
        r: ecole.alertes.length > 0 ? 7 : 5,
        color: this.colorForEcole(ecole),
      };
    }),
  );

  ngOnInit(): void {
    this.charger();
  }

  charger(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      carte: this.api.getCarteScolaire(this.anneeScol()),
      cartographie: this.api.getCartographieEcoles(),
      carteAdministrative: this.api.getCarteAdministrative().pipe(catchError(() => of(null))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ carte, cartographie, carteAdministrative }) => {
          this.carte.set(carte);
          this.cartographie.set(cartographie);
          this.carteAdministrative.set(carteAdministrative);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? 'Impossible de charger la carte scolaire.');
          this.carte.set(null);
          this.cartographie.set(null);
        },
      });
  }

  selectionner(region: RegionCarte | null): void {
    this.selection.set(region);
    if (region) {
      this.selectionEcole.set(null);
      this.selectionRegionAdministrativeId.set(null);
    }
  }

  selectionnerEcole(ecole: CartographieEcole | null): void {
    this.selectionEcole.set(ecole);
    if (ecole) {
      this.selection.set(null);
      this.selectionRegionAdministrativeId.set(null);
    }
  }

  selectionnerRegionAdministrative(regionId: string | null): void {
    this.selectionRegionAdministrativeId.set(regionId);
    if (regionId) {
      this.selection.set(null);
      this.selectionEcole.set(null);
    }
  }

  survolerRegionAdministrative(regionId: string | null): void {
    this.survolRegionAdministrativeId.set(regionId);
  }

  changerVue(vue: 'regions' | 'ecoles'): void {
    this.vue.set(vue);
    if (vue === 'regions') {
      this.selectionnerEcole(null);
    } else {
      this.selectionner(null);
    }
  }

  // ── Projection lat/lng → coordonnées SVG ───────────────────────────────────
  private project(lat: number, lng: number): { x: number; y: number } {
    const x = MAP_OFFSET_X + (lng - LNG_MIN) * LONGITUDE_CORRECTION * PROJECTION_SCALE;
    const y = MAP_OFFSET_Y + (LAT_MAX - lat) * PROJECTION_SCALE;
    return { x, y };
  }

  private buildOutlinePath(): string {
    return (
      CI_OUTLINE.map(([lng, lat], i) => {
        const p = this.project(lat, lng);
        return `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ') + ' Z'
    );
  }

  private buildAdministrativePath(geometry: AdministrativeGeometry): string {
    return this.polygonsFor(geometry)
      .flatMap((polygon) => polygon.map((ring) => this.buildRingPath(ring)))
      .join(' ');
  }

  private buildRingPath(ring: GeoJsonPosition[]): string {
    return (
      ring
        .map(([lng, lat], index) => {
          const p = this.project(lat, lng);
          return `${index === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  }

  private labelPointFor(geometry: AdministrativeGeometry): { x: number; y: number } {
    const outerRings = this.polygonsFor(geometry).map((polygon) => polygon[0]);
    const largestRing = outerRings.reduce((largest, ring) =>
      Math.abs(this.ringArea(ring)) > Math.abs(this.ringArea(largest)) ? ring : largest,
    );
    const centroid = this.ringCentroid(largestRing);
    return this.project(centroid.lat, centroid.lng);
  }

  private polygonsFor(geometry: AdministrativeGeometry): GeoJsonPosition[][][] {
    return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  }

  private ringArea(ring: GeoJsonPosition[]): number {
    return (
      ring.reduce((area, [x1, y1], index) => {
        const [x2, y2] = ring[(index + 1) % ring.length];
        return area + x1 * y2 - x2 * y1;
      }, 0) / 2
    );
  }

  private ringCentroid(ring: GeoJsonPosition[]): { lng: number; lat: number } {
    const area = this.ringArea(ring);
    if (Math.abs(area) < Number.EPSILON) {
      const [lng, lat] = ring[0];
      return { lng, lat };
    }

    const centroid = ring.reduce(
      (sum, [x1, y1], index) => {
        const [x2, y2] = ring[(index + 1) % ring.length];
        const factor = x1 * y2 - x2 * y1;
        return {
          lng: sum.lng + (x1 + x2) * factor,
          lat: sum.lat + (y1 + y2) * factor,
        };
      },
      { lng: 0, lat: 0 },
    );

    return {
      lng: centroid.lng / (6 * area),
      lat: centroid.lat / (6 * area),
    };
  }

  private administrativeRegionLabel(name: string): string {
    return (
      (
        {
          'Agneby-Tiassa': 'Agnéby-Tiassa',
          Bagoue: 'Bagoué',
          Belier: 'Bélier',
          Bere: 'Béré',
          "District Autonome D'Abidjan": 'Abidjan',
          'District Autonome De Yamoussoukro': 'Yamoussoukro',
          Gbeke: 'Gbêkê',
          Gbokle: 'Gbôklé',
          Goh: 'Gôh',
          'Grands Ponts': 'Grands-Ponts',
          Guemon: 'Guémon',
          'Indenie-Djuablin': 'Indénié-Djuablin',
          'Loh-Djiboua': 'Lôh-Djiboua',
          Me: 'La Mé',
          'San Pedro': 'San-Pédro',
          'Sud-Comoe': 'Sud-Comoé',
        } as Record<string, string | undefined>
      )[name] ?? name
    );
  }

  private buildAdministrativeStats(
    ecoles: CartographieEcole[],
    territoireAdministratif: string,
  ): AdministrativeRegionPath['stats'] {
    const nbEleves = ecoles.reduce((total, ecole) => total + ecole.indicateurs.nbEleves, 0);
    const nbEnseignants = ecoles.reduce(
      (total, ecole) => total + ecole.indicateurs.nbEnseignants,
      0,
    );
    return {
      nbEcoles: ecoles.length,
      nbEleves,
      nbEnseignants,
      ratioElevesEnseignant:
        nbEnseignants > 0 ? Math.round((nbEleves / nbEnseignants) * 10) / 10 : null,
      totalLocaux: ecoles.reduce((total, ecole) => total + ecole.indicateurs.totalLocaux, 0),
      locauxDegrades: ecoles.reduce((total, ecole) => total + ecole.indicateurs.locauxDegrades, 0),
      besoinsUrgents: ecoles.reduce((total, ecole) => total + ecole.indicateurs.besoinsUrgents, 0),
      nbAlertes: ecoles.filter((ecole) => ecole.alertes.length > 0).length,
      gpsValides: ecoles.filter((ecole) => ecole.localisation.statut === 'validee').length,
      drenas: DRENA_OFFICIELLES.filter(
        (drena) =>
          normalizeTerritorialName(drena.territoireAdministratif) ===
          normalizeTerritorialName(territoireAdministratif),
      ).map((drena) => drena.nom),
      drenasRaccordees: [
        ...new Set(
          ecoles
            .map((ecole) => ecole.regionDrena)
            .filter((drena): drena is string => Boolean(drena)),
        ),
      ].sort((a, b) => a.localeCompare(b, 'fr')),
    };
  }

  /** Cinq paliers chauds de couverture scolaire (faible → forte), lisibles sur le fond vert. */
  private static readonly COVERAGE_PALETTE = [
    'rgba(254, 240, 138, .46)', // couverture faible
    'rgba(253, 199, 71, .52)',
    'rgba(251, 146, 60, .56)',
    'rgba(234, 88, 12, .60)',
    'rgba(194, 65, 12, .66)', // couverture forte
  ];

  /**
   * Choroplèthe de couverture scolaire : intensité chaude proportionnelle au
   * nombre d'écoles géolocalisées de la région, normalisée au maximum national
   * (échelle racine carrée pour étaler les faibles densités). Les régions sans
   * école restent en teinte neutre pour faire ressortir les déserts scolaires.
   */
  private administrativeRegionFill(
    stats: AdministrativeRegionPath['stats'],
    maxEcoles: number,
  ): string {
    if (stats.nbEcoles === 0) return 'rgba(255, 252, 229, .06)';
    const intensite = Math.sqrt(stats.nbEcoles / Math.max(1, maxEcoles));
    const palette = CarteScolaireComponent.COVERAGE_PALETTE;
    const index = Math.min(palette.length - 1, Math.floor(intensite * palette.length));
    return palette[index];
  }

  private geometryContains(geometry: AdministrativeGeometry, lat: number, lng: number): boolean {
    return this.polygonsFor(geometry).some((polygon) => {
      const [outerRing, ...holes] = polygon;
      return (
        this.ringContains(outerRing, lat, lng) &&
        !holes.some((hole) => this.ringContains(hole, lat, lng))
      );
    });
  }

  private ringContains(ring: GeoJsonPosition[], lat: number, lng: number): boolean {
    let inside = false;
    for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
      const [currentLng, currentLat] = ring[current];
      const [previousLng, previousLat] = ring[previous];
      const intersects =
        currentLat > lat !== previousLat > lat &&
        lng <
          ((previousLng - currentLng) * (lat - currentLat)) / (previousLat - currentLat) +
            currentLng;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  // ── Coloration selon l'indicateur sélectionné ──────────────────────────────
  private colorFor(region: RegionCarte, ind: IndicateurCarte): string {
    switch (ind) {
      case 'effectifs':
        return '#087a4b';
      case 'performance':
        return this.heatGreen(region.moyenneAcademique, 8, 16);
      case 'ratio':
        return this.heatRed(region.ratioElevesEnseignant, 30, 60);
      case 'recouvrement':
        return this.heatGreen(region.tauxRecouvrement, 30, 90);
      case 'alertes':
        return region.alertes.length === 0
          ? '#43a047'
          : region.alertes.length === 1
            ? '#fb8c00'
            : '#d32f2f';
    }
  }

  private colorForEcole(ecole: CartographieEcole): string {
    if (ecole.alertes.includes('BESOINS_URGENTS') || ecole.alertes.includes('BATIMENTS_DEGRADES'))
      return '#d32f2f';
    if (ecole.alertes.includes('CLASSES_SATUREES') || ecole.alertes.includes('SUREFFECTIF'))
      return '#fb8c00';
    if (ecole.localisation.statut !== 'validee') return '#d97706';
    return '#1b5e20';
  }

  /** Échelle rouge → orange → vert pour les indicateurs où "haut = bon". */
  private heatGreen(value: number | null, minBad: number, maxGood: number): string {
    if (value === null) return '#bdbdbd';
    if (value <= minBad) return '#d32f2f';
    if (value >= maxGood) return '#1b5e20';
    const t = (value - minBad) / (maxGood - minBad);
    return t < 0.5 ? '#fb8c00' : '#43a047';
  }

  /** Échelle inverse : vert → orange → rouge pour les indicateurs où "haut = mauvais". */
  private heatRed(value: number | null, minGood: number, maxBad: number): string {
    if (value === null) return '#bdbdbd';
    if (value <= minGood) return '#1b5e20';
    if (value >= maxBad) return '#d32f2f';
    const t = (value - minGood) / (maxBad - minGood);
    return t < 0.5 ? '#43a047' : '#fb8c00';
  }

  // ── Helpers UI ─────────────────────────────────────────────────────────────
  /** Traduit `key`, ou retourne `fallback` si la clé est absente du bundle. */
  private tOr(key: string, fallback: string): string {
    const label = this.ts.t(key);
    return label === key ? fallback : label;
  }

  alerteLibelle(a: string): string {
    return this.tOr(`carteScolaire.alertes.${a}`, a);
  }

  alerteCouleur(a: string): string {
    return a === 'DESERT_SCOLAIRE'
      ? '#6a1b9a'
      : a === 'SUREFFECTIF'
        ? '#d32f2f'
        : a === 'PERFORMANCE_FAIBLE'
          ? '#e65100'
          : a === 'RECOUVREMENT_FAIBLE'
            ? '#ad6800'
            : '#f9a825';
  }

  alerteEcoleLibelle(a: string): string {
    return this.tOr(`carteScolaire.alertesEcole.${a}`, a);
  }

  localisationLabel(ecole: CartographieEcole): string {
    return this.ts.t(
      `parametresEcole.statutsGeo.${ecole.localisation.statut ?? 'non_renseignee'}`,
    );
  }

  hasCoords(ecole: CartographieEcole): boolean {
    return ecole.localisation.latitude !== null && ecole.localisation.longitude !== null;
  }

  localisationClass(ecole: CartographieEcole): string {
    return ecole.localisation.statut === 'validee'
      ? 'status--ok'
      : ecole.localisation.statut === 'non_renseignee'
        ? 'status--missing'
        : 'status--pending';
  }

  sourceLabel(ecole: CartographieEcole): string {
    const source = ecole.localisation.source;
    if (!source) return this.ts.t('pilotageTerritorial.srcNonRenseignee');
    if (source.startsWith('demo_estimee')) return this.ts.t('pilotageTerritorial.srcDemoEstimee');
    if (source === 'gps_navigateur') return this.ts.t('pilotageTerritorial.srcGpsEcole');
    if (source === 'gps_navigateur_supervision')
      return this.ts.t('pilotageTerritorial.srcGpsSupervision');
    if (source === 'seed_demo_mena') return this.ts.t('pilotageTerritorial.srcDemo');
    return source.replaceAll('_', ' ');
  }

  formatDateTime(value: string): string {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }

  formatCompact(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')} M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace('.', ',')} k`;
    return n.toString();
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}
