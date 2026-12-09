import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { School, SchoolDocument } from '../schools/school.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { User, UserDocument } from '../auth/user.schema';
import {
  CycleScolaire,
  NIVEAU_TO_CYCLE,
  NiveauSection,
  Section,
  SectionDocument,
} from '../sections/section.schema';
import { Role } from '../common/enums/roles.enum';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { Paiement, PaiementDocument } from '../frais/paiement.schema';
import { Facility, FacilityDocument } from '../facility/facility.schema';
import {
  ActionLog,
  AuditCategorie,
  JournalAcces,
  JournalAccesDocument,
} from '../logs/journal-acces.schema';
import {
  BilanNationalData,
  BilanNationalXlsxFormatter,
} from './bilan-national-xlsx.formatter';

/**
 * Service d'agrégation NATIONALE (toutes les écoles DONISO, sans filtre).
 * Réservé aux SUPERVISEUR_MENA et ADMIN — lecture seule.
 *
 * Différent du PilotageTerritorialService (qui filtre par IEPP/DRENA) :
 * ici on regarde la globalité du système éducatif.
 */
@Injectable()
export class PilotageNationalService {
  /**
   * Nombre minimal de notes pour qu'une moyenne agrégée (par école ou par
   * région) soit jugée statistiquement fiable et affichée. En deçà, on
   * renvoie `null` plutôt qu'un chiffre trompeur. Seuil unique pour toutes
   * les vues afin d'éviter les incohérences.
   */
  private readonly SEUIL_NOTES_FIABLES = 10;

  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name) private paiementModel: Model<PaiementDocument>,
    @InjectModel(Facility.name) private facilityModel: Model<FacilityDocument>,
    private readonly bilanXlsxFormatter: BilanNationalXlsxFormatter,
    @InjectModel(JournalAcces.name)
    private journalModel: Model<JournalAccesDocument>,
  ) {}

  // ── 1. COUVERTURE & ADOPTION ───────────────────────────────────────────────
  async getCouverture() {
    const [totalEcoles, parStatut, parType, parRegion, adoptionParMois] =
      await Promise.all([
        this.schoolModel.countDocuments({}),
        this.schoolModel.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$statut', count: { $sum: 1 } } },
        ]),
        this.schoolModel.aggregate<{ _id: string; count: number }>([
          { $group: { _id: '$typeEtablissement', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),
        this.schoolModel.aggregate<{ _id: string | null; count: number }>([
          { $group: { _id: '$regionDrena', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
        ]),
        this.schoolModel.aggregate<{ _id: string; count: number }>([
          { $match: { createdAt: { $exists: true } } },
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m', date: '$createdAt' },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
      ]);

    return {
      totalEcoles,
      parStatut: this.toRecord(parStatut),
      parType: parType.map((p) => ({ type: p._id, count: p.count })),
      parRegion: parRegion.map((p) => ({
        region: p._id ?? 'Non renseignée',
        count: p.count,
      })),
      adoption: adoptionParMois.map((p) => ({ mois: p._id, count: p.count })),
    };
  }

  // ── 2. DÉMOGRAPHIE SCOLAIRE ────────────────────────────────────────────────
  async getDemographie() {
    const [
      parCycle,
      parGenre,
      totalEnseignants,
      totalActifs,
      enseignantsNonRattaches,
      enseignantsParNiveau,
    ] = await Promise.all([
      this.eleveModel.aggregate<{
        _id: { niveau: NiveauSection };
        count: number;
      }>([
        { $match: { actif: true, sectionId: { $exists: true, $ne: null } } },
        {
          $lookup: {
            from: 'sections',
            localField: 'sectionId',
            foreignField: '_id',
            as: 's',
          },
        },
        { $unwind: '$s' },
        { $group: { _id: { niveau: '$s.niveau' }, count: { $sum: 1 } } },
      ]),
      this.eleveModel.aggregate<{ _id: string; count: number }>([
        { $match: { actif: true } },
        { $group: { _id: '$genre', count: { $sum: 1 } } },
      ]),
      this.userModel.countDocuments({ roles: Role.ENSEIGNANT }),
      this.eleveModel.countDocuments({ actif: true }),
      // Enseignants sans école de rattachement : ils comptent dans le total
      // national mais PAS dans la somme régionale (carte). On les expose pour
      // que les deux vues se réconcilient : national = Σ régions + non rattachés.
      this.userModel.countDocuments({
        roles: Role.ENSEIGNANT,
        $or: [{ ecoleId: null }, { ecoleId: { $exists: false } }],
      }),
      // Enseignants titulaires par niveau (via Section.enseignantId). Permet
      // d'attribuer un cycle à chaque enseignant pour le ratio par cycle.
      // Exact en maternelle/primaire (1 titulaire/classe), approximatif au
      // collège/lycée (professeur principal). On dédoublonne par enseignant.
      this.sectionModel.aggregate<{
        _id: NiveauSection;
        enseignants: Types.ObjectId[];
      }>([
        { $match: { enseignantId: { $ne: null } } },
        {
          $group: {
            _id: '$niveau',
            enseignants: { $addToSet: '$enseignantId' },
          },
        },
      ]),
    ]);

    const cycles: CycleScolaire[] = [
      CycleScolaire.MATERNELLE,
      CycleScolaire.PRIMAIRE,
      CycleScolaire.COLLEGE,
      CycleScolaire.LYCEE,
    ];
    const cycleMap = new Map<CycleScolaire, number>();
    for (const c of cycles) cycleMap.set(c, 0);
    for (const row of parCycle) {
      const cycle = NIVEAU_TO_CYCLE[row._id.niveau];
      if (cycle) cycleMap.set(cycle, (cycleMap.get(cycle) ?? 0) + row.count);
    }

    // Enseignants distincts par cycle (union des titulaires des niveaux du cycle).
    const ensParCycle = new Map<CycleScolaire, Set<string>>();
    for (const c of cycles) ensParCycle.set(c, new Set());
    for (const row of enseignantsParNiveau) {
      const cycle = NIVEAU_TO_CYCLE[row._id];
      if (!cycle) continue;
      const set = ensParCycle.get(cycle)!;
      for (const id of row.enseignants) set.add(id.toString());
    }

    const totalGarcons = parGenre.find((r) => r._id === 'Garçon')?.count ?? 0;
    const totalFilles = parGenre.find((r) => r._id === 'Fille')?.count ?? 0;
    const totalAvecGenre = totalGarcons + totalFilles;
    // Total canonique = élèves actifs — même définition que getInclusion() et
    // getCarteScolaire(), pour que le « nombre d'élèves » soit identique sur
    // tous les écrans. La parité, elle, se calcule sur la base genrée.
    const totalEleves = totalActifs;

    return {
      totalEleves,
      totalGarcons,
      totalFilles,
      tauxFilles:
        totalAvecGenre > 0
          ? Math.round((totalFilles / totalAvecGenre) * 1000) / 10
          : 0,
      totalEnseignants,
      // Réconciliation national ↔ régional : rattachés = total − non rattachés.
      // La somme des enseignants par DRENA (carte) correspond aux rattachés.
      enseignantsRattaches: totalEnseignants - enseignantsNonRattaches,
      enseignantsNonRattaches,
      ratioGlobal:
        totalEnseignants > 0
          ? Math.round((totalEleves / totalEnseignants) * 10) / 10
          : null,
      parCycle: Array.from(cycleMap.entries()).map(([cycle, nbEleves]) => ({
        cycle,
        nbEleves,
      })),
      // Ratio élèves / enseignant titulaire par cycle. `null` si aucun titulaire
      // connu pour le cycle. Indicateur d'encadrement (fiable maternelle/primaire,
      // approché collège/lycée — basé sur les professeurs principaux).
      ratioParCycle: cycles.map((cycle) => {
        const nbEleves = cycleMap.get(cycle) ?? 0;
        const nbEns = ensParCycle.get(cycle)?.size ?? 0;
        return {
          cycle,
          ratio: nbEns > 0 ? Math.round((nbEleves / nbEns) * 10) / 10 : null,
        };
      }),
    };
  }

  // ── 3. RÉSULTATS ACADÉMIQUES ───────────────────────────────────────────────
  async getResultats(anneeScol: string) {
    // Moyennes par matière (toutes écoles confondues), normalisées sur 20.
    const parMatiere = await this.evaluationModel.aggregate<{
      _id: string;
      sommePond: number;
      sommeCoef: number;
      nbNotes: number;
    }>([
      // bareme > 0 : évite la division par zéro (qui ferait échouer toute la
      // requête) et écarte les notes au barème invalide.
      { $match: { anneeScol, bareme: { $gt: 0 } } },
      {
        // Moyenne PONDÉRÉE par coefficient (une composition coef. 3 pèse plus
        // qu'une interrogation coef. 1) : on accumule Σ(note/20 × coef) et Σ(coef),
        // la division se fait ensuite. C'est la vraie moyenne académique.
        $group: {
          _id: '$matiere',
          sommePond: { $sum: this.notePondereeExpr() },
          sommeCoef: { $sum: { $ifNull: ['$coefficient', 1] } },
          nbNotes: { $sum: 1 },
        },
      },
      { $sort: { nbNotes: -1 } },
      { $limit: 25 },
    ]);

    // Distribution des mentions (sur la moyenne /20 de chaque note normalisée)
    const distribution = await this.evaluationModel.aggregate<{
      _id: string;
      count: number;
    }>([
      { $match: { anneeScol, bareme: { $gt: 0 } } },
      {
        $project: {
          mention: {
            $let: {
              vars: {
                m: { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
              },
              in: {
                $switch: {
                  branches: [
                    { case: { $gte: ['$$m', 16] }, then: 'Très Bien' },
                    { case: { $gte: ['$$m', 14] }, then: 'Bien' },
                    { case: { $gte: ['$$m', 12] }, then: 'Assez Bien' },
                    { case: { $gte: ['$$m', 10] }, then: 'Passable' },
                  ],
                  default: 'Insuffisant',
                },
              },
            },
          },
        },
      },
      { $group: { _id: '$mention', count: { $sum: 1 } } },
    ]);

    // Top 10 écoles par moyenne générale agrégée
    const topEcoles = await this.evaluationModel.aggregate<{
      _id: Types.ObjectId;
      moyenneEcole: number;
      nbNotes: number;
    }>([
      { $match: { anneeScol, bareme: { $gt: 0 } } },
      {
        $group: {
          _id: '$ecoleId',
          sommePond: { $sum: this.notePondereeExpr() },
          sommeCoef: { $sum: { $ifNull: ['$coefficient', 1] } },
          nbNotes: { $sum: 1 },
        },
      },
      { $match: { nbNotes: { $gte: this.SEUIL_NOTES_FIABLES } } },
      {
        // Moyenne pondérée = Σ(note/20 × coef) / Σ(coef).
        $addFields: {
          moyenneEcole: {
            $cond: [
              { $gt: ['$sommeCoef', 0] },
              { $divide: ['$sommePond', '$sommeCoef'] },
              0,
            ],
          },
        },
      },
      { $sort: { moyenneEcole: -1 } },
      { $limit: 10 },
    ]);
    const ecolesPourLabels = await this.schoolModel
      .find({ _id: { $in: topEcoles.map((e) => e._id) } })
      .select('nom ville regionDrena')
      .lean()
      .exec();
    const ecoleMap = new Map(
      ecolesPourLabels.map((e) => [e._id.toString(), e]),
    );

    return {
      anneeScol,
      parMatiere: parMatiere.map((m) => ({
        matiere: m._id,
        moyenne: this.moyennePonderee(m.sommePond, m.sommeCoef),
        nbNotes: m.nbNotes,
      })),
      distribution: distribution.map((d) => ({
        mention: d._id,
        count: d.count,
      })),
      topEcoles: topEcoles.map((t) => {
        const ec = ecoleMap.get(t._id.toString());
        return {
          ecoleId: t._id.toString(),
          nom: ec?.nom ?? '—',
          ville: ec?.ville ?? '—',
          region: ec?.regionDrena ?? '—',
          moyenne: Math.round(t.moyenneEcole * 100) / 100,
          nbNotes: t.nbNotes,
        };
      }),
    };
  }

  // ── 4. FLUX FINANCIERS ─────────────────────────────────────────────────────
  async getFinancier(anneeScol: string) {
    const fraisAgg = await this.fraisModel.aggregate<{
      _id: string;
      count: number;
      totalDu: number;
      totalPaye: number;
    }>([
      { $match: { anneeScol } },
      {
        $group: {
          _id: '$statut',
          count: { $sum: 1 },
          totalDu: { $sum: '$montantDu' },
          totalPaye: { $sum: '$montantPaye' },
        },
      },
    ]);
    const totalDu = fraisAgg.reduce((s, x) => s + x.totalDu, 0);
    const totalEncaisse = fraisAgg.reduce((s, x) => s + x.totalPaye, 0);
    const tauxRecouvrement =
      totalDu > 0 ? Math.round((totalEncaisse / totalDu) * 1000) / 10 : 0;

    // Un paiement ne porte pas directement l'année scolaire : le rattachement
    // passe par son frais afin que les vues financières suivent le filtre actif.
    const paiementAnneeScol = [
      {
        $lookup: {
          from: 'frais',
          localField: 'fraisId',
          foreignField: '_id',
          as: 'frais',
        },
      },
      { $unwind: '$frais' },
      { $match: { 'frais.anneeScol': anneeScol } },
    ];

    const parMode = await this.paiementModel.aggregate<{
      _id: string;
      count: number;
      total: number;
    }>([
      ...paiementAnneeScol,
      {
        $group: {
          _id: '$modePaiement',
          count: { $sum: 1 },
          total: { $sum: '$montant' },
        },
      },
      { $sort: { total: -1 } },
    ]);

    // Volume Mobile Money sur les 6 derniers mois (proxy adoption paiement digital)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const volumeMM = await this.paiementModel.aggregate<{
      _id: string;
      total: number;
      count: number;
    }>([
      {
        $match: { modePaiement: 'MOBILE_MONEY', date: { $gte: sixMonthsAgo } },
      },
      ...paiementAnneeScol,
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$date' } },
          total: { $sum: '$montant' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return {
      anneeScol,
      totalDu,
      totalEncaisse,
      tauxRecouvrement,
      parStatut: fraisAgg.map((x) => ({
        statut: x._id,
        count: x.count,
        totalDu: x.totalDu,
        totalPaye: x.totalPaye,
      })),
      parMode: parMode.map((p) => ({
        mode: p._id,
        count: p.count,
        total: p.total,
      })),
      volumeMobileMoney: volumeMM.map((v) => ({
        mois: v._id,
        total: v.total,
        nbTransactions: v.count,
      })),
    };
  }

  // ── 5. CARTE SCOLAIRE NATIONALE ────────────────────────────────────────────
  /**
   * Agrégation par DRENA pour la carte interactive du ministre.
   * Fournit pour chaque région : effectifs, ratio E/M, performance académique,
   * taux de recouvrement et un score d'alerte (déserts scolaires, sureffectifs).
   */
  async getCarteScolaire(anneeScol: string) {
    const [ecolesParRegion, elevesParRegion, notesParRegion, fraisParRegion] =
      await Promise.all([
        // Nombre d'écoles + type-mix par DRENA
        this.schoolModel.aggregate<{
          _id: string | null;
          nbEcoles: number;
          types: string[];
        }>([
          {
            $group: {
              _id: '$regionDrena',
              nbEcoles: { $sum: 1 },
              types: { $addToSet: '$typeEtablissement' },
            },
          },
        ]),

        // Élèves par DRENA (via école)
        this.eleveModel.aggregate<{
          _id: string | null;
          nbEleves: number;
          nbFilles: number;
        }>([
          { $match: { actif: true } },
          {
            $addFields: {
              ecoleObjectId: {
                $convert: {
                  input: '$ecoleId',
                  to: 'objectId',
                  onError: null,
                  onNull: null,
                },
              },
            },
          },
          {
            $lookup: {
              from: 'schools',
              localField: 'ecoleObjectId',
              foreignField: '_id',
              as: 'ec',
            },
          },
          { $unwind: '$ec' },
          {
            $group: {
              _id: '$ec.regionDrena',
              nbEleves: { $sum: 1 },
              nbFilles: {
                $sum: { $cond: [{ $eq: ['$genre', 'Fille'] }, 1, 0] },
              },
            },
          },
        ]),

        // Moyenne académique /20 par DRENA (pondérée par coefficient)
        this.evaluationModel.aggregate<{
          _id: string | null;
          sommePond: number;
          sommeCoef: number;
          nbNotes: number;
        }>([
          { $match: { anneeScol, bareme: { $gt: 0 } } },
          // Jointure robuste au typage : convertit ecoleId en ObjectId comme
          // pour les élèves, afin de ne pas perdre silencieusement des notes.
          {
            $addFields: {
              ecoleObjectId: {
                $convert: {
                  input: '$ecoleId',
                  to: 'objectId',
                  onError: null,
                  onNull: null,
                },
              },
            },
          },
          {
            $lookup: {
              from: 'schools',
              localField: 'ecoleObjectId',
              foreignField: '_id',
              as: 'ec',
            },
          },
          { $unwind: '$ec' },
          {
            $group: {
              _id: '$ec.regionDrena',
              sommePond: { $sum: this.notePondereeExpr() },
              sommeCoef: { $sum: { $ifNull: ['$coefficient', 1] } },
              nbNotes: { $sum: 1 },
            },
          },
        ]),

        // Recouvrement par DRENA
        this.fraisModel.aggregate<{
          _id: string | null;
          totalDu: number;
          totalPaye: number;
        }>([
          { $match: { anneeScol } },
          {
            $addFields: {
              ecoleObjectId: {
                $convert: {
                  input: '$ecoleId',
                  to: 'objectId',
                  onError: null,
                  onNull: null,
                },
              },
            },
          },
          {
            $lookup: {
              from: 'schools',
              localField: 'ecoleObjectId',
              foreignField: '_id',
              as: 'ec',
            },
          },
          { $unwind: '$ec' },
          {
            $group: {
              _id: '$ec.regionDrena',
              totalDu: { $sum: '$montantDu' },
              totalPaye: { $sum: '$montantPaye' },
            },
          },
        ]),
      ]);

    // Enseignants par DRENA (User + ecoleId)
    const enseignantsAgg = await this.userModel.aggregate<{
      _id: string | null;
      nbEnseignants: number;
    }>([
      {
        $match: {
          roles: Role.ENSEIGNANT,
          ecoleId: { $exists: true, $ne: null },
        },
      },
      {
        $addFields: {
          ecoleObjectId: {
            $convert: {
              input: '$ecoleId',
              to: 'objectId',
              onError: null,
              onNull: null,
            },
          },
        },
      },
      {
        $lookup: {
          from: 'schools',
          localField: 'ecoleObjectId',
          foreignField: '_id',
          as: 'ec',
        },
      },
      { $unwind: '$ec' },
      { $group: { _id: '$ec.regionDrena', nbEnseignants: { $sum: 1 } } },
    ]);

    // Indexation pour jointure mémoire
    const idxEleves = new Map(
      elevesParRegion.map((r) => [r._id ?? '__nul__', r]),
    );
    const idxNotes = new Map(
      notesParRegion.map((r) => [r._id ?? '__nul__', r]),
    );
    const idxFrais = new Map(
      fraisParRegion.map((r) => [r._id ?? '__nul__', r]),
    );
    const idxEnseignants = new Map(
      enseignantsAgg.map((r) => [r._id ?? '__nul__', r]),
    );

    const regions = ecolesParRegion.map((row) => {
      const key = row._id ?? '__nul__';
      const eff = idxEleves.get(key);
      const aca = idxNotes.get(key);
      const fin = idxFrais.get(key);
      const ens = idxEnseignants.get(key);

      const nbEleves = eff?.nbEleves ?? 0;
      const nbFilles = eff?.nbFilles ?? 0;
      const nbEnseignants = ens?.nbEnseignants ?? 0;
      const ratio =
        nbEnseignants > 0
          ? Math.round((nbEleves / nbEnseignants) * 10) / 10
          : null;
      const moyenne =
        aca && aca.nbNotes >= this.SEUIL_NOTES_FIABLES
          ? this.moyennePonderee(aca.sommePond, aca.sommeCoef)
          : null;
      const tauxRecouv =
        fin && fin.totalDu > 0
          ? Math.round((fin.totalPaye / fin.totalDu) * 1000) / 10
          : null;
      const tauxFilles =
        nbEleves > 0 ? Math.round((nbFilles / nbEleves) * 1000) / 10 : null;

      // Alertes : un signal par anomalie détectée.
      const alertes: string[] = [];
      if (ratio !== null && ratio > 50) alertes.push('SUREFFECTIF'); // > 50 élèves/maître
      if (moyenne !== null && moyenne < 10) alertes.push('PERFORMANCE_FAIBLE'); // moyenne < 10/20
      if (tauxRecouv !== null && tauxRecouv < 50)
        alertes.push('RECOUVREMENT_FAIBLE'); // < 50% encaissé
      if (tauxFilles !== null && tauxFilles < 40) alertes.push('PARITE_FAIBLE'); // < 40% de filles
      if (row.nbEcoles < 2) alertes.push('DESERT_SCOLAIRE'); // densité très faible

      return {
        region: row._id ?? 'Non renseignée',
        nbEcoles: row.nbEcoles,
        types: row.types,
        nbEleves,
        nbFilles,
        tauxFilles,
        nbEnseignants,
        ratioElevesEnseignant: ratio,
        moyenneAcademique: moyenne,
        tauxRecouvrement: tauxRecouv,
        alertes,
      };
    });

    // Tri par nombre d'écoles décroissant (les DRENAs les plus actives en haut)
    regions.sort((a, b) => b.nbEcoles - a.nbEcoles);

    return {
      anneeScol,
      regions,
      totaux: {
        nbEcoles: regions.reduce((s, r) => s + r.nbEcoles, 0),
        nbEleves: regions.reduce((s, r) => s + r.nbEleves, 0),
        nbEnseignants: regions.reduce((s, r) => s + r.nbEnseignants, 0),
        nbAlertes: regions.reduce((s, r) => s + r.alertes.length, 0),
      },
    };
  }

  async getCartographieEcoles(regionDrena?: string) {
    const schoolFilter: Record<string, unknown> = {};
    if (regionDrena) schoolFilter.regionDrena = regionDrena;
    const schools = await this.schoolModel
      .find(schoolFilter)
      .select(
        'nom ville regionDrena codeIepp typeEtablissement statut latitude longitude statutGeolocalisation sourceGeolocalisation',
      )
      .lean()
      .exec();
    const schoolIds = schools.map((s) => s._id);
    if (schoolIds.length === 0) {
      return {
        generatedAt: new Date().toISOString(),
        ecoles: [],
        totaux: { ecoles: 0, geolocalisees: 0, alertes: 0 },
      };
    }

    const [eleves, enseignants, facilities] = await Promise.all([
      this.eleveModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ecoleId: {
              $in: [...schoolIds, ...schoolIds.map((id) => id.toString())],
            },
            actif: true,
          },
        },
        { $group: { _id: { $toString: '$ecoleId' }, count: { $sum: 1 } } },
      ]),
      this.userModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            ecoleId: { $in: schoolIds.map((id) => id.toString()) },
            roles: Role.ENSEIGNANT,
          },
        },
        { $group: { _id: '$ecoleId', count: { $sum: 1 } } },
      ]),
      this.facilityModel.aggregate<{
        _id: Types.ObjectId;
        total: number;
        degrade: number;
        urgents: number;
        capaciteClasses: number;
      }>([
        { $match: { ecoleId: { $in: schoolIds }, actif: true } },
        {
          $group: {
            _id: '$ecoleId',
            total: { $sum: 1 },
            degrade: { $sum: { $cond: [{ $eq: ['$etat', 'degrade'] }, 1, 0] } },
            urgents: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      '$besoinUrgent',
                      { $in: ['$niveauUrgence', ['urgent', 'critique']] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            capaciteClasses: {
              $sum: {
                $cond: [
                  { $eq: ['$type', 'salle_classe'] },
                  { $ifNull: ['$capacite', 0] },
                  0,
                ],
              },
            },
          },
        },
      ]),
    ]);

    const elevesMap = new Map(eleves.map((e) => [e._id.toString(), e.count]));
    const enseignantsMap = new Map(enseignants.map((e) => [e._id, e.count]));
    const facilitiesMap = new Map(facilities.map((f) => [f._id.toString(), f]));

    const ecoles = schools.map((school) => {
      const id = school._id.toString();
      const nbEleves = elevesMap.get(id) ?? 0;
      const nbEnseignants = enseignantsMap.get(id) ?? 0;
      const infra = facilitiesMap.get(id);
      const geolocalisee =
        typeof school.latitude === 'number' &&
        typeof school.longitude === 'number';
      const alertes: string[] = [];
      if (!geolocalisee || school.statutGeolocalisation !== 'validee')
        alertes.push('GEOLOCALISATION_A_VALIDER');
      if (infra?.capaciteClasses && nbEleves > infra.capaciteClasses)
        alertes.push('CLASSES_SATUREES');
      if (infra?.degrade) alertes.push('BATIMENTS_DEGRADES');
      if (infra?.urgents) alertes.push('BESOINS_URGENTS');
      if (nbEnseignants > 0 && nbEleves / nbEnseignants > 50)
        alertes.push('SUREFFECTIF');

      return {
        ecoleId: id,
        nom: school.nom,
        ville: school.ville,
        regionDrena: school.regionDrena ?? null,
        codeIepp: school.codeIepp ?? null,
        typeEtablissement: school.typeEtablissement,
        statut: school.statut,
        localisation: {
          latitude: school.latitude ?? null,
          longitude: school.longitude ?? null,
          statut: school.statutGeolocalisation ?? 'non_renseignee',
          source: school.sourceGeolocalisation ?? null,
        },
        indicateurs: {
          nbEleves,
          nbEnseignants,
          ratioElevesEnseignant:
            nbEnseignants > 0
              ? Math.round((nbEleves / nbEnseignants) * 10) / 10
              : null,
          totalLocaux: infra?.total ?? 0,
          locauxDegrades: infra?.degrade ?? 0,
          besoinsUrgents: infra?.urgents ?? 0,
          capaciteClasses: infra?.capaciteClasses ?? 0,
        },
        alertes,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      ecoles,
      totaux: {
        ecoles: ecoles.length,
        geolocalisees: ecoles.filter(
          (e) =>
            e.localisation.latitude !== null &&
            e.localisation.longitude !== null,
        ).length,
        alertes: ecoles.reduce((sum, e) => sum + e.alertes.length, 0),
      },
    };
  }

  // ── 7. INCLUSION & VULNÉRABILITÉ ───────────────────────────────────────────
  /**
   * Tableau de bord national de l'inclusion (engagements CI / UNESCO).
   * Comptages agrégés et anonymes — aucune donnée nominative.
   */
  async getInclusion() {
    const totalEleves = await this.eleveModel.countDocuments({ actif: true });

    const [
      handicap,
      parTypeHandicap,
      amenagement,
      orphelins,
      deplaces,
      refugies,
      risque,
      priseEnCharge,
      parRegion,
    ] = await Promise.all([
      this.eleveModel.countDocuments({
        actif: true,
        'vulnerabilite.situationHandicap': true,
      }),
      this.eleveModel.aggregate<{ _id: string | null; count: number }>([
        { $match: { actif: true, 'vulnerabilite.situationHandicap': true } },
        { $group: { _id: '$vulnerabilite.typeHandicap', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      this.eleveModel.countDocuments({
        actif: true,
        'vulnerabilite.amenagementRequis': true,
      }),
      this.eleveModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            actif: true,
            'vulnerabilite.orphelin': { $in: ['partiel', 'total'] },
          },
        },
        { $group: { _id: '$vulnerabilite.orphelin', count: { $sum: 1 } } },
      ]),
      this.eleveModel.countDocuments({
        actif: true,
        'vulnerabilite.deplaceInterne': true,
      }),
      this.eleveModel.countDocuments({
        actif: true,
        'vulnerabilite.enfantRefugie': true,
      }),
      this.eleveModel.aggregate<{ _id: string; count: number }>([
        {
          $match: {
            actif: true,
            'vulnerabilite.risqueDecrochage': { $in: ['surveille', 'eleve'] },
          },
        },
        {
          $group: {
            _id: '$vulnerabilite.risqueDecrochage',
            count: { $sum: 1 },
          },
        },
      ]),
      this.eleveModel.countDocuments({
        actif: true,
        'vulnerabilite.priseEnChargeSociale': true,
      }),
      // Répartition des élèves vulnérables (≥ 1 marqueur) par DRENA.
      this.eleveModel.aggregate<{ _id: string | null; count: number }>([
        {
          $match: {
            actif: true,
            $or: [
              { 'vulnerabilite.situationHandicap': true },
              { 'vulnerabilite.orphelin': { $in: ['partiel', 'total'] } },
              { 'vulnerabilite.deplaceInterne': true },
              { 'vulnerabilite.enfantRefugie': true },
              {
                'vulnerabilite.risqueDecrochage': {
                  $in: ['surveille', 'eleve'],
                },
              },
            ],
          },
        },
        {
          // Harmonisé avec getCarteScolaire : `ecoleId` n'est pas garanti
          // ObjectId selon l'origine des documents élève ; sans conversion
          // défensive, un lookup direct pourrait échouer silencieusement et
          // faire disparaître ces élèves du $unwind (sous-comptage régional).
          $addFields: {
            ecoleObjectId: {
              $convert: {
                input: '$ecoleId',
                to: 'objectId',
                onError: null,
                onNull: null,
              },
            },
          },
        },
        {
          $lookup: {
            from: 'schools',
            localField: 'ecoleObjectId',
            foreignField: '_id',
            as: 'ec',
          },
        },
        { $unwind: '$ec' },
        { $group: { _id: '$ec.regionDrena', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const orphelinPartiel =
      orphelins.find((o) => o._id === 'partiel')?.count ?? 0;
    const orphelinTotal = orphelins.find((o) => o._id === 'total')?.count ?? 0;
    const risqueSurveille =
      risque.find((r) => r._id === 'surveille')?.count ?? 0;
    const risqueEleve = risque.find((r) => r._id === 'eleve')?.count ?? 0;

    const pct = (n: number) =>
      totalEleves > 0 ? Math.round((n / totalEleves) * 1000) / 10 : 0;

    return {
      totalEleves,
      handicap: {
        total: handicap,
        taux: pct(handicap),
        parType: parTypeHandicap.map((t) => ({
          type: t._id ?? 'non précisé',
          count: t.count,
        })),
        amenagementRequis: amenagement,
      },
      orphelins: {
        partiel: orphelinPartiel,
        total: orphelinTotal,
        taux: pct(orphelinPartiel + orphelinTotal),
      },
      deplacement: {
        deplacesInternes: deplaces,
        refugies,
        taux: pct(deplaces + refugies),
      },
      decrochage: {
        surveille: risqueSurveille,
        eleve: risqueEleve,
        taux: pct(risqueSurveille + risqueEleve),
      },
      priseEnChargeSociale: priseEnCharge,
      parRegion: parRegion.map((r) => ({
        region: r._id ?? 'Non renseignée',
        count: r.count,
      })),
    };
  }

  // ── 8. CONFORMITÉ ARTCI — PRÉ-AUDIT NATIONAL ──────────────────────────────
  /**
   * Tableau de bord conformité destiné au cadrage ARTCI : uniquement des
   * agrégats, aucune donnée nominative enfant. Les statuts "à cadrer" évitent
   * de présenter une certification ou une autorisation non obtenue.
   */
  async getConformiteArtci() {
    const now = new Date();
    const depuis30Jours = new Date(now);
    depuis30Jours.setDate(depuis30Jours.getDate() - 30);

    const nationalRoles = [
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
      Role.SUPER_ADMIN,
    ];

    const [
      totalEleves,
      consentementActif,
      consentementRefus,
      consentementRetire,
      donneesSante,
      comptesPrivilegies,
      comptesPrivilegiesMfa,
      comptesDemoPrivilegies,
      auditTotal30j,
      auditDisi30j,
      exports30j,
      suppressions30j,
      operationsConsentement30j,
      accesSante30j,
    ] = await Promise.all([
      this.eleveModel.countDocuments({ actif: true }),
      this.eleveModel.countDocuments({
        actif: true,
        'consentementImage.accord': true,
        $or: [
          { 'consentementImage.dateRetrait': null },
          { 'consentementImage.dateRetrait': { $exists: false } },
        ],
      }),
      this.eleveModel.countDocuments({
        actif: true,
        'consentementImage.accord': false,
        $or: [
          { 'consentementImage.dateRetrait': null },
          { 'consentementImage.dateRetrait': { $exists: false } },
        ],
      }),
      this.eleveModel.countDocuments({
        actif: true,
        'consentementImage.dateRetrait': { $exists: true, $ne: null },
      }),
      this.eleveModel.countDocuments({
        actif: true,
        sante: { $ne: null },
        $or: [
          { 'sante.allergies': { $exists: true, $ne: null } },
          { 'sante.pathologies': { $exists: true, $ne: null } },
          { 'sante.traitements': { $exists: true, $ne: null } },
          { 'sante.medecinContact': { $exists: true, $ne: null } },
        ],
      }),
      this.userModel.countDocuments({ roles: { $in: nationalRoles } }),
      this.userModel.countDocuments({
        roles: { $in: nationalRoles },
        mfaSecret: { $ne: null },
      }),
      this.userModel.countDocuments({
        roles: { $in: nationalRoles },
        isDemo: true,
      }),
      this.journalModel.countDocuments({ timestamp: { $gte: depuis30Jours } }),
      this.journalModel.countDocuments({
        timestamp: { $gte: depuis30Jours },
        categorie: AuditCategorie.DISI,
      }),
      this.journalModel.countDocuments({
        timestamp: { $gte: depuis30Jours },
        action: ActionLog.EXPORT,
      }),
      this.journalModel.countDocuments({
        timestamp: { $gte: depuis30Jours },
        action: { $in: [ActionLog.DELETE, ActionLog.DELETE_ELEVE] },
      }),
      this.journalModel.countDocuments({
        timestamp: { $gte: depuis30Jours },
        action: {
          $in: [
            ActionLog.ACCESS_CONSENTEMENT,
            ActionLog.CREATE_CONSENTEMENT,
            ActionLog.REVOKE_CONSENTEMENT,
          ],
        },
      }),
      this.journalModel.countDocuments({
        timestamp: { $gte: depuis30Jours },
        action: {
          $in: [
            ActionLog.ACCESS_SANTE,
            ActionLog.CREATE_SANTE,
            ActionLog.UPDATE_SANTE,
          ],
        },
      }),
    ]);

    const consentementDocumente =
      consentementActif + consentementRefus + consentementRetire;
    const consentementNonRenseigne = Math.max(
      0,
      totalEleves - consentementDocumente,
    );
    const pct = (part: number, total: number) =>
      total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
    const tauxMfa = pct(comptesPrivilegiesMfa, comptesPrivilegies);
    const tauxConsentement = pct(consentementDocumente, totalEleves);

    return {
      generatedAt: now.toISOString(),
      statut: {
        label: 'Pré-audit interne',
        regime: 'Autorisation préalable à cadrer avec l’ARTCI',
        certification: 'Non revendiquée',
      },
      consentements: {
        totalEleves,
        documentes: consentementDocumente,
        actifs: consentementActif,
        refus: consentementRefus,
        retraits: consentementRetire,
        nonRenseignes: consentementNonRenseigne,
        tauxDocumentation: tauxConsentement,
      },
      donneesSensibles: {
        elevesAvecSante: donneesSante,
        tauxElevesAvecSante: pct(donneesSante, totalEleves),
        mesure: 'Chiffrement applicatif AES-256-GCM pour les champs santé',
      },
      droitsPersonnes: {
        exports30j,
        effacements30j: suppressions30j,
        operationsConsentement30j,
        base: 'Indicateurs issus du journal d’audit, à compléter par un registre DSAR dédié',
      },
      audit: {
        total30j: auditTotal30j,
        disi30j: auditDisi30j,
        accesSante30j,
        chaine: 'Journal chaîné SHA-256 par tenant, vérifiable par la DISI',
      },
      accesPrivilegies: {
        comptes: comptesPrivilegies,
        mfaActif: comptesPrivilegiesMfa,
        tauxMfa,
        comptesDemo: comptesDemoPrivilegies,
      },
      residenceDonnees: {
        statut: 'À contractualiser / valider',
        engagement:
          'Zéro transfert hors zone sans autorisation et registre des sous-traitants',
      },
      pointsCadrage: [
        'Confirmer le régime exact d’autorisation préalable avec l’ARTCI',
        'Valider le niveau d’anonymisation attendu pour les vues MENA',
        'Contractualiser l’hébergement souverain et les sous-traitants',
        'Ouvrir un registre DSAR dédié aux demandes des personnes',
        'Documenter le registre IA avant toute alerte prédictive nationale',
      ],
    };
  }

  // ── 6. SYNTHÈSE — Toutes les sections d'un coup pour la home ──────────────
  async getSynthese(anneeScol: string) {
    const [couverture, demographie, resultats, financier] = await Promise.all([
      this.getCouverture(),
      this.getDemographie(),
      this.getResultats(anneeScol),
      this.getFinancier(anneeScol),
    ]);
    return { couverture, demographie, resultats, financier };
  }

  /**
   * Bilan national sectoriel (DESPS) — synthèse + métadonnée de période.
   * `periode` ∈ {annuel, semestre_1, semestre_2} : sert d'intitulé documentaire ;
   * les agrégats reflètent l'état consolidé de l'année scolaire à l'édition.
   */
  async getBilan(
    anneeScol: string,
    periode = 'annuel',
  ): Promise<BilanNationalData> {
    const synthese = await this.getSynthese(anneeScol);
    return { anneeScol, periode, ...synthese };
  }

  /** Bilan national au format Excel (document de synthèse DESPS). */
  async exportBilanXlsx(
    anneeScol: string,
    periode = 'annuel',
  ): Promise<Buffer> {
    const bilan = await this.getBilan(anneeScol, periode);
    return this.bilanXlsxFormatter.format(bilan);
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /**
   * Expression d'agrégation : note normalisée /20 multipliée par son coefficient.
   * Sert de numérateur à la moyenne pondérée. À utiliser après un `$match`
   * garantissant `bareme > 0`.
   */
  private notePondereeExpr() {
    return {
      $multiply: [
        { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
        { $ifNull: ['$coefficient', 1] },
      ],
    };
  }

  /** Moyenne pondérée arrondie au centième : Σ(note×coef) / Σ(coef). */
  private moyennePonderee(sommePond: number, sommeCoef: number): number {
    return sommeCoef > 0 ? Math.round((sommePond / sommeCoef) * 100) / 100 : 0;
  }

  private toRecord(
    arr: Array<{ _id: string; count: number }>,
  ): Record<string, number> {
    return arr.reduce(
      (acc, x) => {
        acc[x._id] = x.count;
        return acc;
      },
      {} as Record<string, number>,
    );
  }
}
