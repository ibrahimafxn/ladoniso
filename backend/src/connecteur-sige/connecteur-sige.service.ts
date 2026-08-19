import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { School, SchoolDocument } from '../schools/school.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';

/**
 * Connecteur SIGE — produit des exports nationaux dans un format attendu
 * par le Système d'Information de Gestion de l'Éducation (SIGE) du MENA-CI.
 *
 * Conventions de mapping (extrait — sera affiné lors d'une convention
 * d'interopérabilité officielle avec la DSPS) :
 *
 *   CODE_ETAB          ← School._id
 *   CODE_ETAB_MIN      ← School.codeEtablissementMinisteriel
 *   CODE_STATMEN       ← School.codeStatmen
 *   NOM_ETAB           ← School.nom
 *   VILLE              ← School.ville
 *   REGION_DRENA       ← School.regionDrena
 *   DEPARTEMENT        ← School.departement
 *   SOUS_PREFECTURE    ← School.sousPrefecture
 *   COMMUNE            ← School.commune
 *   TYPE_GESTION       ← School.typeGestion
 *   CODE_IEPP          ← School.codeIepp
 *   NUMERO_AGREMENT    ← School.numeroAgrement
 *
 *   CYCLE              ← Section.niveau mappé via NIVEAU_TO_CYCLE
 *   NB_ELEVES_G        ← count(Eleve where genre='Garçon')
 *   NB_ELEVES_F        ← count(Eleve where genre='Fille')
 *
 *   MOYENNE_GENERALE   ← AVG(note/bareme*20) sur anneeScol
 *
 * Aucune donnée nominative n'est exportée — l'export est statistique
 * et anonymisé par construction, conforme à la loi 2013-450.
 */
@Injectable()
export class ConnecteurSigeService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
  ) {}

  /**
   * Aperçu — renvoie le payload JSON complet structuré pour SIGE.
   * Utilisé par la page UI pour la prévisualisation.
   */
  async getApercu(anneeScol: string) {
    const ecoles = await this.schoolModel
      .find({})
      .lean<Array<Record<string, unknown>>>();
    const lignes = await Promise.all(
      ecoles.map((ec) => this.buildLigneEcole(ec, anneeScol)),
    );

    return {
      meta: {
        format: 'SIGE-MENA-CI v1',
        anneeScol,
        dateGeneration: new Date().toISOString(),
        nbEtablissements: ecoles.length,
        nbEleves: lignes.reduce((s, l) => s + l.NB_ELEVES_TOTAL, 0),
        nbEnseignants: lignes.reduce((s, l) => s + l.NB_ENSEIGNANTS, 0),
        emetteur: 'Doniso ENT',
        cible: 'SIGE / DSPS — MENA-CI',
      },
      etablissements: lignes,
    };
  }

  getSchema() {
    return {
      format: 'SIGE-MENA-CI-v1-pilote',
      statut: 'document_de_travail_a_valider_DISI_DPS',
      objets: {
        etablissement: [
          'CODE_ETAB',
          'CODE_ETAB_MIN',
          'CODE_STATMEN',
          'NOM_ETAB',
          'VILLE',
          'REGION_DRENA',
          'DEPARTEMENT',
          'SOUS_PREFECTURE',
          'COMMUNE',
          'QUARTIER',
          'ZONE_IMPLANTATION',
          'CODE_IEPP',
          'TYPE_GESTION',
          'TYPE_ETAB',
          'REGIME',
          'NUMERO_AGREMENT',
          'DATE_OUVERTURE',
          'LATITUDE',
          'LONGITUDE',
          'STATUT_GEOLOCALISATION',
          'STATUT',
        ],
        indicateurs: [
          'NB_ELEVES_TOTAL',
          'NB_ELEVES_G',
          'NB_ELEVES_F',
          'TAUX_FILLES_PCT',
          'NB_ENSEIGNANTS',
          'RATIO_E_M',
          'MOYENNE_GENERALE',
          'TAUX_RECOUVREMENT_PCT',
        ],
        synchronisation: ['etablissements', 'classes', 'effectifsAgreges'],
      },
      principes: [
        'Aucune donnée nominative élève dans les exports nationaux par défaut.',
        'Les formats officiels restent soumis à validation DISI / DPS.',
        'Toute remontée est journalisée dans admin_audit avec action SIGE.EXPORT.',
      ],
    };
  }

  /**
   * Schéma de référence cible attendu par le SIGE/DSPS. Tant que la
   * convention d'interopérabilité officielle n'est pas signée, cette
   * référence est une hypothèse de travail (V2-S1-06). Lorsqu'un format
   * officiel sera communiqué par la DISI/DPS, il suffira de remplacer ce
   * bloc — `validateSchema()` détectera alors les écarts à corriger.
   */
  static readonly REFERENCE_SCHEMA = {
    objets: {
      etablissement: [
        'CODE_ETAB',
        'CODE_ETAB_MIN',
        'CODE_STATMEN',
        'NOM_ETAB',
        'VILLE',
        'REGION_DRENA',
        'DEPARTEMENT',
        'SOUS_PREFECTURE',
        'COMMUNE',
        'QUARTIER',
        'ZONE_IMPLANTATION',
        'CODE_IEPP',
        'TYPE_GESTION',
        'TYPE_ETAB',
        'REGIME',
        'NUMERO_AGREMENT',
        'DATE_OUVERTURE',
        'LATITUDE',
        'LONGITUDE',
        'STATUT_GEOLOCALISATION',
        'STATUT',
      ],
      indicateurs: [
        'NB_ELEVES_TOTAL',
        'NB_ELEVES_G',
        'NB_ELEVES_F',
        'TAUX_FILLES_PCT',
        'NB_ENSEIGNANTS',
        'RATIO_E_M',
        'MOYENNE_GENERALE',
        'TAUX_RECOUVREMENT_PCT',
      ],
      synchronisation: ['etablissements', 'classes', 'effectifsAgreges'],
    },
  } as const;

  /**
   * Compare le schéma courant au schéma de référence cible et renvoie les
   * écarts (champs manquants / champs en trop) par objet. Aucun export de
   * production n'est autorisé tant que `statut` reste un document de travail.
   */
  validateSchema() {
    const courant = this.getSchema();
    const ref = ConnecteurSigeService.REFERENCE_SCHEMA.objets;
    const objets = courant.objets as Record<string, readonly string[]>;

    const ecartsDetectes: Array<{
      objet: string;
      champsManquants: string[];
      champsEnTrop: string[];
    }> = [];

    const objetsKnown = new Set([...Object.keys(ref), ...Object.keys(objets)]);
    for (const objet of objetsKnown) {
      const attendus = new Set<string>(
        (ref as Record<string, readonly string[]>)[objet] ?? [],
      );
      const presents = new Set<string>(objets[objet] ?? []);
      const champsManquants = [...attendus].filter(
        (champ) => !presents.has(champ),
      );
      const champsEnTrop = [...presents].filter(
        (champ) => !attendus.has(champ),
      );
      if (champsManquants.length > 0 || champsEnTrop.length > 0) {
        ecartsDetectes.push({ objet, champsManquants, champsEnTrop });
      }
    }

    const recommandations: string[] = [];
    if (courant.statut !== 'valide_DISI_DPS') {
      recommandations.push(
        "Schéma en document de travail : aucun export de production ne doit être livré au SIGE tant que la convention DISI/DPS n'est pas signée.",
      );
    }
    if (ecartsDetectes.length > 0) {
      recommandations.push(
        'Aligner les champs divergents sur le schéma de référence avant toute remontée officielle.',
      );
    }

    return {
      schemaVersion: 'SIGE-MENA-CI v1',
      statut: courant.statut,
      conforme: ecartsDetectes.length === 0,
      ecartsDetectes,
      recommandations,
      validatedAt: new Date().toISOString(),
      format: 'DONISO-SIGE-SCHEMA-VALIDATION-v1',
    };
  }

  // ── Qualité de la donnée (US-SIGE-08) ──────────────────────────────────────

  /** Seuil de cohérence sous lequel un flux est marqué bloquant (à corriger). */
  static readonly SEUIL_BLOQUANT_COHERENCE = 70;
  /** Donnée fraîche : mise à jour il y a ≤ 30 j (cadence mensuelle attendue). */
  static readonly FRAICHEUR_OK_JOURS = 30;
  /** Donnée périmée : aucune mise à jour depuis ≥ 120 j → fraîcheur nulle. */
  static readonly FRAICHEUR_KO_JOURS = 120;

  /**
   * Champs de complétude évalués par établissement (clé technique → libellé
   * lisible affiché dans la liste des champs manquants).
   */
  static readonly CHAMPS_COMPLETUDE: ReadonlyArray<{
    cle: string;
    label: string;
  }> = [
    { cle: 'CODE_ETAB_MIN', label: 'Code établissement ministériel' },
    { cle: 'CODE_STATMEN', label: 'Code STATMEN' },
    { cle: 'REGION_DRENA', label: 'Région DRENA' },
    { cle: 'DEPARTEMENT', label: 'Département' },
    { cle: 'TYPE_GESTION', label: 'Type de gestion' },
    { cle: 'CODE_IEPP', label: 'Code IEPP' },
    { cle: 'NB_ELEVES_TOTAL', label: 'Effectif élèves' },
    { cle: 'NB_ENSEIGNANTS', label: 'Effectif enseignants' },
    { cle: 'GEOLOCALISATION', label: 'Géolocalisation (latitude/longitude)' },
  ];

  /**
   * Calcule l'indice de qualité de donnée d'un établissement sur trois
   * dimensions normalisées 0–100 (complétude / fraîcheur / cohérence).
   * Logique pure et déterministe (aucun accès base) afin d'être testable
   * isolément, à l'image de `validateSchema`.
   *
   * @param ligne   ligne établissement issue de `buildLigneEcole`.
   * @param majDate date de dernière mise à jour de l'établissement.
   * @param now     horloge injectable (timestamp ms) pour la fraîcheur.
   */
  static scoreEtablissement(
    ligne: Record<string, unknown>,
    majDate: Date | string | null | undefined,
    now: number = Date.now(),
  ) {
    const str = (v: unknown): string =>
      v === null || v === undefined ? '' : String(v).trim();
    const num = (v: unknown): number | null =>
      typeof v === 'number' && Number.isFinite(v) ? v : null;

    const total = num(ligne.NB_ELEVES_TOTAL) ?? 0;
    const nbG = num(ligne.NB_ELEVES_G) ?? 0;
    const nbF = num(ligne.NB_ELEVES_F) ?? 0;
    const enseignants = num(ligne.NB_ENSEIGNANTS) ?? 0;
    const ratio = num(ligne.RATIO_E_M);
    const tauxFilles = num(ligne.TAUX_FILLES_PCT);
    const moyenne = num(ligne.MOYENNE_GENERALE);
    const recouvrement = num(ligne.TAUX_RECOUVREMENT_PCT);
    const lat = num(ligne.LATITUDE);
    const lon = num(ligne.LONGITUDE);

    // ── Complétude ──
    const champsManquants: string[] = [];
    for (const champ of ConnecteurSigeService.CHAMPS_COMPLETUDE) {
      let present: boolean;
      if (champ.cle === 'GEOLOCALISATION')
        present = lat !== null && lon !== null;
      else if (champ.cle === 'NB_ELEVES_TOTAL') present = total > 0;
      else if (champ.cle === 'NB_ENSEIGNANTS') present = enseignants > 0;
      else present = str(ligne[champ.cle]) !== '';
      if (!present) champsManquants.push(champ.label);
    }
    const nbChamps = ConnecteurSigeService.CHAMPS_COMPLETUDE.length;
    const completude = Math.round(
      ((nbChamps - champsManquants.length) / nbChamps) * 100,
    );

    // ── Fraîcheur ──
    const maj = majDate ? new Date(majDate) : null;
    let fraicheur: number;
    let joursDepuisMaj: number | null = null;
    if (!maj || Number.isNaN(maj.getTime())) {
      fraicheur = 0;
    } else {
      joursDepuisMaj = Math.max(
        0,
        Math.floor((now - maj.getTime()) / 86_400_000),
      );
      const { FRAICHEUR_OK_JOURS: ok, FRAICHEUR_KO_JOURS: ko } =
        ConnecteurSigeService;
      if (joursDepuisMaj <= ok) fraicheur = 100;
      else if (joursDepuisMaj >= ko) fraicheur = 0;
      else
        fraicheur = Math.round(100 * (1 - (joursDepuisMaj - ok) / (ko - ok)));
    }

    // ── Cohérence ──
    const anomalies: string[] = [];
    let coherence = 100;
    if (nbG + nbF !== total) {
      coherence -= 40;
      anomalies.push('Somme garçons + filles ≠ effectif total');
    }
    if (ratio !== null && (ratio <= 0 || ratio > 80)) {
      coherence -= 25;
      anomalies.push('Ratio élèves/maître implausible');
    }
    if (tauxFilles !== null && (tauxFilles < 0 || tauxFilles > 100)) {
      coherence -= 20;
      anomalies.push('Taux de filles hors bornes [0–100]');
    }
    if (moyenne !== null && (moyenne < 0 || moyenne > 20)) {
      coherence -= 20;
      anomalies.push('Moyenne générale hors bornes [0–20]');
    }
    if (recouvrement !== null && (recouvrement < 0 || recouvrement > 100)) {
      coherence -= 15;
      anomalies.push('Taux de recouvrement hors bornes [0–100]');
    }
    if ((lat === null) !== (lon === null)) {
      coherence -= 10;
      anomalies.push('Coordonnées géographiques incomplètes');
    }
    coherence = Math.max(0, coherence);

    const scoreGlobal = Math.round(
      0.4 * completude + 0.3 * fraicheur + 0.3 * coherence,
    );

    return {
      completude,
      fraicheur,
      coherence,
      scoreGlobal,
      bloquant: coherence < ConnecteurSigeService.SEUIL_BLOQUANT_COHERENCE,
      champsManquants,
      anomalies,
      joursDepuisMaj,
    };
  }

  /**
   * Indice de qualité de la donnée remontée au SIGE (US-SIGE-08).
   * Score par établissement + consolidation nationale / DRENA, classement
   * des établissements à relancer (du moins bon au meilleur). Aucune donnée
   * nominative : agrégats et identifiants d'établissement uniquement.
   */
  async getQualiteDonnee(anneeScol: string, region?: string) {
    const ecoles = await this.schoolModel
      .find({})
      .lean<Array<Record<string, unknown>>>();
    const cible = region
      ? ecoles.filter((ec) => String(ec.regionDrena ?? '') === region)
      : ecoles;
    const now = Date.now();

    const etablissements = await Promise.all(
      cible.map(async (ec) => {
        const ligne = await this.buildLigneEcole(ec, anneeScol);
        const score = ConnecteurSigeService.scoreEtablissement(
          ligne as Record<string, unknown>,
          ec.updatedAt as Date | undefined,
          now,
        );
        return {
          codeEtab: ligne.CODE_ETAB,
          nom: ligne.NOM_ETAB,
          region: ligne.REGION_DRENA || null,
          ...score,
        };
      }),
    );

    // Tri "à relancer d'abord" : score global croissant.
    etablissements.sort((a, b) => a.scoreGlobal - b.scoreGlobal);

    const moyenne = (sel: (e: (typeof etablissements)[number]) => number) =>
      etablissements.length === 0
        ? 0
        : Math.round(
            (etablissements.reduce((s, e) => s + sel(e), 0) /
              etablissements.length) *
              10,
          ) / 10;

    const global = {
      completude: moyenne((e) => e.completude),
      fraicheur: moyenne((e) => e.fraicheur),
      coherence: moyenne((e) => e.coherence),
      scoreGlobal: moyenne((e) => e.scoreGlobal),
      nbBloquants: etablissements.filter((e) => e.bloquant).length,
    };

    // Consolidation par DRENA.
    const groupes = new Map<string, typeof etablissements>();
    for (const e of etablissements) {
      const cle = e.region ?? '— Non renseignée';
      const arr = groupes.get(cle) ?? [];
      arr.push(e);
      groupes.set(cle, arr);
    }
    const parRegion = [...groupes.entries()]
      .map(([reg, arr]) => {
        const moy = (sel: (e: (typeof arr)[number]) => number) =>
          Math.round((arr.reduce((s, e) => s + sel(e), 0) / arr.length) * 10) /
          10;
        return {
          region: reg,
          nbEcoles: arr.length,
          completude: moy((e) => e.completude),
          fraicheur: moy((e) => e.fraicheur),
          coherence: moy((e) => e.coherence),
          scoreGlobal: moy((e) => e.scoreGlobal),
          nbBloquants: arr.filter((e) => e.bloquant).length,
        };
      })
      .sort((a, b) => a.scoreGlobal - b.scoreGlobal);

    return {
      meta: {
        format: 'DONISO-SIGE-QUALITE-v1',
        anneeScol,
        region: region ?? null,
        generatedAt: new Date().toISOString(),
        nbEtablissements: etablissements.length,
        seuilBloquantCoherence: ConnecteurSigeService.SEUIL_BLOQUANT_COHERENCE,
      },
      global,
      parRegion,
      etablissements,
    };
  }

  async getDelta(since = new Date(0)) {
    const schoolFilter = { updatedAt: { $gte: since } };
    const schools = await this.schoolModel
      .find(schoolFilter)
      .select(
        'nom ville regionDrena departement sousPrefecture commune quartier zoneImplantation codeIepp typeGestion typeEtablissement regime statut latitude longitude statutGeolocalisation codeEtablissementMinisteriel codeStatmen updatedAt',
      )
      .lean<Array<Record<string, unknown>>>()
      .exec();
    const schoolIds = schools.map((school) => school._id as Types.ObjectId);
    const sections = await this.sectionModel
      .find({ ecoleId: { $in: schoolIds } })
      .select('ecoleId nom niveau capacite anneeScol updatedAt')
      .lean<Array<Record<string, unknown>>>()
      .exec();

    const effectifs = await this.eleveModel.aggregate<{
      _id: { ecoleId: unknown; sectionId: unknown; genre: string };
      count: number;
    }>([
      { $match: { ecoleId: { $in: schoolIds }, actif: true } },
      {
        $group: {
          _id: {
            ecoleId: '$ecoleId',
            sectionId: '$sectionId',
            genre: '$genre',
          },
          count: { $sum: 1 },
        },
      },
    ]);

    return {
      meta: {
        format: 'SIGE-MENA-CI-v1-delta',
        since: since.toISOString(),
        generatedAt: new Date().toISOString(),
        nbEtablissements: schools.length,
        nbClasses: sections.length,
      },
      etablissements: schools.map((school) => ({
        codeEtab: String(school._id),
        nom: school.nom ?? '',
        ville: school.ville ?? '',
        regionDrena: school.regionDrena ?? null,
        departement: school.departement ?? null,
        sousPrefecture: school.sousPrefecture ?? null,
        commune: school.commune ?? null,
        quartier: school.quartier ?? null,
        zoneImplantation: school.zoneImplantation ?? null,
        codeIepp: school.codeIepp ?? null,
        codeEtablissementMinisteriel:
          school.codeEtablissementMinisteriel ?? null,
        codeStatmen: school.codeStatmen ?? null,
        typeGestion: school.typeGestion ?? null,
        typeEtablissement: school.typeEtablissement ?? null,
        regime: school.regime ?? null,
        latitude: school.latitude ?? null,
        longitude: school.longitude ?? null,
        statutGeolocalisation: school.statutGeolocalisation ?? null,
        statut: school.statut ?? null,
        updatedAt: school.updatedAt ?? null,
      })),
      classes: sections.map((section) => ({
        id: String(section._id),
        codeEtab: String(section.ecoleId),
        nom: section.nom ?? '',
        niveau: section.niveau ?? '',
        capacite: section.capacite ?? null,
        anneeScolaire: section.anneeScol ?? null,
        updatedAt: section.updatedAt ?? null,
      })),
      effectifsAgreges: effectifs.map((row) => ({
        codeEtab: String(row._id.ecoleId),
        classeId: row._id.sectionId ? String(row._id.sectionId) : null,
        genre: row._id.genre,
        count: row.count,
      })),
    };
  }

  /** Convertit le payload en CSV (UTF-8 BOM, séparateur point-virgule FR). */
  async toCsv(anneeScol: string): Promise<string> {
    const { etablissements } = await this.getApercu(anneeScol);
    if (etablissements.length === 0) return '';

    const headers = Object.keys(etablissements[0]);
    const escape = (v: unknown): string => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      headers.join(';'),
      ...etablissements.map((row) =>
        headers
          .map((h) => escape((row as Record<string, unknown>)[h]))
          .join(';'),
      ),
    ];
    return '﻿' + lines.join('\n');
  }

  /** Convertit en XML avec balisage SIGE. */
  async toXml(anneeScol: string): Promise<string> {
    const payload = await this.getApercu(anneeScol);
    const xmlEsc = (v: unknown): string =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    const etablissementsXml = payload.etablissements
      .map((e) => {
        const fields = Object.entries(e)
          .map(([k, v]) => `      <${k}>${xmlEsc(v)}</${k}>`)
          .join('\n');
        return `    <Etablissement>\n${fields}\n    </Etablissement>`;
      })
      .join('\n');

    return (
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<ExportSIGE format="${payload.meta.format}" anneeScol="${payload.meta.anneeScol}" ` +
      `dateGeneration="${payload.meta.dateGeneration}" emetteur="${payload.meta.emetteur}">\n` +
      `  <Etablissements>\n${etablissementsXml}\n  </Etablissements>\n` +
      `</ExportSIGE>\n`
    );
  }

  // ── Construction d'une ligne par établissement ─────────────────────────────
  private async buildLigneEcole(
    ecole: Record<string, unknown>,
    anneeScol: string,
  ) {
    const ecoleId = ecole._id as { toString(): string };
    const ecoleIdString = ecoleId.toString();
    const filterEcole = { ecoleId };

    const [nbG, nbF, sections, enseignants, moyenne, recouv] =
      await Promise.all([
        this.eleveModel.countDocuments({
          ...filterEcole,
          actif: true,
          genre: 'Garçon',
        } as any),
        this.eleveModel.countDocuments({
          ...filterEcole,
          actif: true,
          genre: 'Fille',
        } as any),
        this.sectionModel
          .find(filterEcole as any)
          .select('niveau')
          .lean(),
        this.userModel.countDocuments({
          ecoleId: ecoleIdString,
          roles: Role.ENSEIGNANT,
        }),
        this.computeMoyenneEcole(ecoleId, anneeScol),
        this.computeRecouvrement(ecoleId, anneeScol),
      ]);

    // Cycles couverts par l'établissement.
    const cyclesSet = new Set<CycleScolaire>();
    for (const s of sections) {
      const cycle =
        NIVEAU_TO_CYCLE[(s as { niveau: keyof typeof NIVEAU_TO_CYCLE }).niveau];
      if (cycle) cyclesSet.add(cycle);
    }

    const total = nbG + nbF;

    return {
      CODE_ETAB: ecoleId.toString(),
      CODE_ETAB_MIN: (ecole.codeEtablissementMinisteriel as string) ?? '',
      CODE_STATMEN: (ecole.codeStatmen as string) ?? '',
      NOM_ETAB: (ecole.nom as string) ?? '',
      VILLE: (ecole.ville as string) ?? '',
      REGION_DRENA: (ecole.regionDrena as string) ?? '',
      DEPARTEMENT: (ecole.departement as string) ?? '',
      SOUS_PREFECTURE: (ecole.sousPrefecture as string) ?? '',
      COMMUNE: (ecole.commune as string) ?? '',
      QUARTIER: (ecole.quartier as string) ?? '',
      ZONE_IMPLANTATION: (ecole.zoneImplantation as string) ?? '',
      TYPE_GESTION: (ecole.typeGestion as string) ?? '',
      TYPE_ETAB: (ecole.typeEtablissement as string) ?? '',
      REGIME: (ecole.regime as string) ?? '',
      CODE_IEPP: (ecole.codeIepp as string) ?? '',
      NUMERO_AGREMENT: (ecole.numeroAgrement as string) ?? '',
      DATE_OUVERTURE: (ecole.dateOuverture as string) ?? '',
      LATITUDE: ecole.latitude ?? null,
      LONGITUDE: ecole.longitude ?? null,
      STATUT_GEOLOCALISATION: (ecole.statutGeolocalisation as string) ?? '',
      STATUT: (ecole.statut as string) ?? '',
      CYCLES_COUVERTS: Array.from(cyclesSet).join('|'),
      NB_ELEVES_TOTAL: total,
      NB_ELEVES_G: nbG,
      NB_ELEVES_F: nbF,
      TAUX_FILLES_PCT: total > 0 ? Math.round((nbF / total) * 1000) / 10 : 0,
      NB_ENSEIGNANTS: enseignants,
      RATIO_E_M:
        enseignants > 0 ? Math.round((total / enseignants) * 10) / 10 : null,
      MOYENNE_GENERALE: moyenne,
      TAUX_RECOUVREMENT_PCT: recouv,
    };
  }

  private async computeMoyenneEcole(
    ecoleId: unknown,
    anneeScol: string,
  ): Promise<number | null> {
    const agg = await this.evaluationModel.aggregate<{
      moyenne: number;
      nb: number;
    }>([
      // Exclut barème ≤ 0 (division par zéro → crash de l'agrégation Mongo)
      // et notes nulles. Sans ce filtre, une seule évaluation à barème 0
      // faisait échouer tout le calcul de MOYENNE_GENERALE.
      {
        $match: {
          ecoleId,
          anneeScol,
          bareme: { $gt: 0 },
          note: { $ne: null },
        },
      },
      {
        $group: {
          _id: null,
          moyenne: {
            $avg: { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
          },
          nb: { $sum: 1 },
        },
      },
    ]);
    if (agg.length === 0 || agg[0].nb < 5) return null;
    return Math.round(agg[0].moyenne * 100) / 100;
  }

  private async computeRecouvrement(
    ecoleId: unknown,
    anneeScol: string,
  ): Promise<number | null> {
    const agg = await this.fraisModel.aggregate<{ du: number; paye: number }>([
      { $match: { ecoleId, anneeScol } },
      {
        $group: {
          _id: null,
          du: { $sum: '$montantDu' },
          paye: { $sum: '$montantPaye' },
        },
      },
    ]);
    if (agg.length === 0 || agg[0].du === 0) return null;
    return Math.round((agg[0].paye / agg[0].du) * 1000) / 10;
  }
}
