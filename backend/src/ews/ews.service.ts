import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Section,
  SectionDocument,
  NIVEAU_TO_CYCLE,
} from '../sections/section.schema';
import { Presence, PresenceDocument } from '../presences/presence.schema';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import {
  scorerEleve,
  EvaluationRisque,
  CycleEleve,
  SignauxEleve,
  NiveauRisque,
} from './ews-scorer';

/** Fenêtre « récente » pour la détection de tendance (jours). */
const FENETRE_RECENTE_JOURS = 30;
const RETARD_IMPAYE_JOURS = 30;
const VERSION_MODELE = 'DONISO-EWS-RULES-v2';

/** Cycles relevant du secondaire général (périmètre DOB Connect). */
const CYCLES_SECONDAIRE: CycleEleve[] = ['college', 'lycee'];

@Injectable()
export class EwsService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
  ) {}

  /** Bornes calendaires d'une année scolaire "2025-2026" (1er sept → 31 août). */
  private bornesAnnee(anneeScol: string): { debut: Date; fin: Date } {
    if (!/^\d{4}-\d{4}$/.test(anneeScol)) {
      throw new BadRequestException(
        'Année scolaire invalide : format attendu YYYY-YYYY',
      );
    }
    const [y1, y2] = anneeScol.split('-').map((y) => parseInt(y, 10));
    if (y2 !== y1 + 1) {
      throw new BadRequestException(
        "Année scolaire invalide : l'année de fin doit suivre l'année de début",
      );
    }
    const debut = new Date(Date.UTC(y1, 8, 1)); // 1er septembre
    const fin = new Date(Date.UTC(y2, 7, 31, 23, 59, 59)); // 31 août
    return { debut, fin };
  }

  /**
   * Évalue le risque de décrochage de tous les élèves actifs d'un établissement.
   * Couvre tous les cycles (préscolaire → lycée), au-delà du périmètre DOB
   * Connect (secondaire seul) — c'est l'apport différenciant de Doniso.
   */
  async evaluerEcole(ecoleId: string, anneeScol: string) {
    const ecoleObjId = new Types.ObjectId(ecoleId);
    const { debut, fin } = this.bornesAnnee(anneeScol);
    const now = Date.now();
    const finEffective = new Date(Math.min(fin.getTime(), now));
    if (finEffective < debut) {
      throw new BadRequestException(
        "Impossible d'évaluer une année scolaire future",
      );
    }
    const debutRecent = new Date(
      Math.max(
        debut.getTime(),
        finEffective.getTime() - FENETRE_RECENTE_JOURS * 86_400_000,
      ),
    );
    const limiteImpayes = new Date(
      finEffective.getTime() - RETARD_IMPAYE_JOURS * 86_400_000,
    );

    const sections = await this.sectionModel
      .find({ ecoleId: ecoleObjId, anneeScol })
      .select('niveau')
      .lean<Array<{ _id: Types.ObjectId; niveau: string }>>();
    const sectionIds = sections.map((section) => section._id);

    const [eleves, presences, notes, impayes] = await Promise.all([
      this.eleveModel
        .find({
          ecoleId: ecoleObjId,
          actif: true,
          sectionId: { $in: sectionIds },
        })
        .select('prenom nom sectionId vulnerabilite')
        .lean(),
      this.aggregatePresences(ecoleObjId, debut, finEffective, debutRecent),
      this.aggregateNotes(
        ecoleObjId,
        anneeScol,
        debut,
        finEffective,
        debutRecent,
      ),
      this.aggregateImpayes(ecoleObjId, anneeScol, limiteImpayes),
    ]);

    const cycleParSection = new Map<string, CycleEleve>();
    for (const sec of sections) {
      const cycle =
        NIVEAU_TO_CYCLE[sec.niveau as keyof typeof NIVEAU_TO_CYCLE] ?? null;
      cycleParSection.set(String(sec._id), cycle);
    }

    const evaluations: EvaluationRisque[] = eleves.map((el) => {
      const id = String(el._id);
      const pres = presences.get(id);
      const note = notes.get(id);
      const cycle = el.sectionId
        ? (cycleParSection.get(String(el.sectionId)) ?? null)
        : null;

      const signaux: SignauxEleve = {
        eleveId: id,
        nom: `${el.prenom ?? ''} ${el.nom ?? ''}`.trim(),
        cycle,
        sessionsTotal: pres?.total ?? 0,
        sessionsAbsent: pres?.absent ?? 0,
        sessionsTotalRecent: pres?.totalRecent ?? 0,
        sessionsAbsentRecent: pres?.absentRecent ?? 0,
        sessionsCantine: pres?.cantine ?? 0,
        sessionsCantineRecent: pres?.cantineRecent ?? 0,
        nbNotes: note?.nb ?? 0,
        nbNotesRecent: note?.nbRecent ?? 0,
        moyenneGenerale: note?.moyenne ?? null,
        moyenneReference: note?.moyenneReference ?? null,
        moyenneRecente: note?.moyenneRecente ?? null,
        nbFraisImpayes: impayes.get(id) ?? 0,
        vulnerabilites: this.libellesVulnerabilite(el.vulnerabilite),
        risqueDeclare:
          el.vulnerabilite?.risqueDecrochage === 'surveille' ||
          el.vulnerabilite?.risqueDecrochage === 'eleve'
            ? el.vulnerabilite.risqueDecrochage
            : 'aucun',
      };
      return scorerEleve(signaux);
    });

    evaluations.sort((a, b) => b.score - a.score);

    return {
      meta: {
        format: 'DONISO-EWS-v2',
        versionModele: VERSION_MODELE,
        ecoleId,
        anneeScol,
        generatedAt: new Date().toISOString(),
        fenetreRecenteJours: FENETRE_RECENTE_JOURS,
        retardImpayesJours: RETARD_IMPAYE_JOURS,
        nbEleves: evaluations.length,
        nbElevesEvalues: evaluations.filter(
          (e) => e.niveauRisque !== 'indetermine',
        ).length,
        nbDonneesInsuffisantes: evaluations.filter(
          (e) => e.niveauRisque === 'indetermine',
        ).length,
      },
      resume: this.resumer(evaluations),
      eleves: evaluations,
    };
  }

  /**
   * Payload d'interopérabilité DOB Connect (US-IA-11) — secondaire général,
   * élèves à risque uniquement. Pseudonymisé : aucun nom n'est transmis ;
   * la transmission nominative effective requiert une base légale (mission
   * MENA / consentement) et n'est donc pas réalisée ici.
   */
  async buildDobConnectPayload(ecoleId: string, anneeScol: string) {
    const { eleves } = await this.evaluerEcole(ecoleId, anneeScol);
    const signalements = eleves
      .filter(
        (e) =>
          CYCLES_SECONDAIRE.includes(e.cycle) &&
          (e.niveauRisque === 'surveille' || e.niveauRisque === 'eleve'),
      )
      .map((e) => ({
        refEleve: e.eleveId, // identifiant technique, non nominatif
        cycle: e.cycle,
        score: e.score,
        niveauRisque: e.niveauRisque,
        facteurs: e.facteurs.map((f) => f.code),
      }));

    return {
      meta: {
        format: 'DOB-CONNECT-EWS-v1',
        ecoleId,
        anneeScol,
        generatedAt: new Date().toISOString(),
        perimetre: 'secondaire_general',
        nbSignalements: signalements.length,
        avertissement:
          'Pseudonymisé. Transmission nominative subordonnée à une base légale (mission MENA / consentement).',
      },
      signalements,
    };
  }

  // ── Agrégations ─────────────────────────────────────────────────────────

  private async aggregatePresences(
    ecoleId: Types.ObjectId,
    debut: Date,
    fin: Date,
    debutRecent: Date,
  ): Promise<
    Map<
      string,
      {
        total: number;
        absent: number;
        totalRecent: number;
        absentRecent: number;
        cantine: number;
        cantineRecent: number;
      }
    >
  > {
    const rows = await this.presenceModel.aggregate<{
      _id: Types.ObjectId;
      total: number;
      absent: number;
      totalRecent: number;
      absentRecent: number;
      cantine: number;
      cantineRecent: number;
    }>([
      { $match: { ecoleId, date: { $gte: debut, $lte: fin } } },
      {
        $group: {
          _id: '$eleveId',
          total: { $sum: 1 },
          absent: {
            $sum: { $cond: [{ $eq: ['$statut', 'absent'] }, 1, 0] },
          },
          totalRecent: {
            $sum: { $cond: [{ $gte: ['$date', debutRecent] }, 1, 0] },
          },
          absentRecent: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$statut', 'absent'] },
                    { $gte: ['$date', debutRecent] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          cantine: {
            $sum: { $cond: [{ $eq: ['$statut', 'cantine'] }, 1, 0] },
          },
          cantineRecent: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ['$statut', 'cantine'] },
                    { $gte: ['$date', debutRecent] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
  }

  private async aggregateNotes(
    ecoleId: Types.ObjectId,
    anneeScol: string,
    debut: Date,
    fin: Date,
    debutRecent: Date,
  ): Promise<
    Map<
      string,
      {
        nb: number;
        nbRecent: number;
        moyenne: number | null;
        moyenneReference: number | null;
        moyenneRecente: number | null;
      }
    >
  > {
    const rows = await this.evaluationModel.aggregate<{
      _id: Types.ObjectId;
      sumPonderee: number;
      sommeCoefficients: number;
      nb: number;
      sumPondereeReference: number;
      sommeCoefficientsReference: number;
      sumPondereeRecent: number;
      sommeCoefficientsRecent: number;
      nbRecent: number;
    }>([
      {
        $match: {
          ecoleId,
          anneeScol,
          dateEval: { $gte: debut, $lte: fin },
          bareme: { $gt: 0 },
        },
      },
      {
        $set: {
          _ewsCoefficient: {
            $cond: [
              { $gt: [{ $ifNull: ['$coefficient', 1] }, 0] },
              { $ifNull: ['$coefficient', 1] },
              1,
            ],
          },
          _ewsNote20: { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
        },
      },
      {
        $group: {
          _id: '$eleveId',
          sumPonderee: {
            $sum: { $multiply: ['$_ewsNote20', '$_ewsCoefficient'] },
          },
          sommeCoefficients: { $sum: '$_ewsCoefficient' },
          nb: { $sum: 1 },
          sumPondereeReference: {
            $sum: {
              $cond: [
                { $lt: ['$dateEval', debutRecent] },
                { $multiply: ['$_ewsNote20', '$_ewsCoefficient'] },
                0,
              ],
            },
          },
          sommeCoefficientsReference: {
            $sum: {
              $cond: [
                { $lt: ['$dateEval', debutRecent] },
                '$_ewsCoefficient',
                0,
              ],
            },
          },
          sumPondereeRecent: {
            $sum: {
              $cond: [
                { $gte: ['$dateEval', debutRecent] },
                { $multiply: ['$_ewsNote20', '$_ewsCoefficient'] },
                0,
              ],
            },
          },
          sommeCoefficientsRecent: {
            $sum: {
              $cond: [
                { $gte: ['$dateEval', debutRecent] },
                '$_ewsCoefficient',
                0,
              ],
            },
          },
          nbRecent: {
            $sum: { $cond: [{ $gte: ['$dateEval', debutRecent] }, 1, 0] },
          },
        },
      },
    ]);
    const round1 = (n: number) => Math.round(n * 10) / 10;
    return new Map(
      rows.map((r) => [
        String(r._id),
        {
          nb: r.nb,
          nbRecent: r.nbRecent,
          // Au moins 3 notes pour une moyenne significative.
          moyenne:
            r.nb >= 3 && r.sommeCoefficients > 0
              ? round1(r.sumPonderee / r.sommeCoefficients)
              : null,
          moyenneReference:
            r.nb - r.nbRecent >= 3 && r.sommeCoefficientsReference > 0
              ? round1(r.sumPondereeReference / r.sommeCoefficientsReference)
              : null,
          moyenneRecente:
            r.nbRecent >= 2 && r.sommeCoefficientsRecent > 0
              ? round1(r.sumPondereeRecent / r.sommeCoefficientsRecent)
              : null,
        },
      ]),
    );
  }

  private async aggregateImpayes(
    ecoleId: Types.ObjectId,
    anneeScol: string,
    limiteImpayes: Date,
  ): Promise<Map<string, number>> {
    const rows = await this.fraisModel.aggregate<{
      _id: Types.ObjectId;
      nb: number;
    }>([
      {
        $match: {
          ecoleId,
          anneeScol,
          statut: { $in: ['IMPAYE', 'PARTIEL'] },
          dateEcheance: { $ne: null, $lte: limiteImpayes },
        },
      },
      { $group: { _id: '$eleveId', nb: { $sum: 1 } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r.nb]));
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private libellesVulnerabilite(
    v: EleveDocument['vulnerabilite'] | null | undefined,
  ): string[] {
    if (!v) return [];
    const out: string[] = [];
    if (v.orphelin && v.orphelin !== 'non')
      out.push(`Orphelin (${v.orphelin})`);
    if (v.deplaceInterne) out.push('Déplacé interne');
    if (v.enfantRefugie) out.push('Réfugié');
    if (v.situationHandicap && !v.amenagementRequis)
      out.push('Handicap sans aménagement');
    return out;
  }

  private resumer(evaluations: EvaluationRisque[]) {
    const compter = (arr: EvaluationRisque[], niveau: NiveauRisque): number =>
      arr.filter((e) => e.niveauRisque === niveau).length;

    const cycles: CycleEleve[] = ['maternelle', 'primaire', 'college', 'lycee'];
    const parCycle = cycles
      .map((cycle) => {
        const arr = evaluations.filter((e) => e.cycle === cycle);
        return {
          cycle,
          nbEleves: arr.length,
          eleve: compter(arr, 'eleve'),
          surveille: compter(arr, 'surveille'),
          aucun: compter(arr, 'aucun'),
          indetermine: compter(arr, 'indetermine'),
        };
      })
      .filter((c) => c.nbEleves > 0);

    return {
      eleve: compter(evaluations, 'eleve'),
      surveille: compter(evaluations, 'surveille'),
      aucun: compter(evaluations, 'aucun'),
      indetermine: compter(evaluations, 'indetermine'),
      qualiteDonnees: {
        complete: evaluations.filter((e) => e.qualiteDonnees === 'complete')
          .length,
        partielle: evaluations.filter((e) => e.qualiteDonnees === 'partielle')
          .length,
        insuffisante: evaluations.filter(
          (e) => e.qualiteDonnees === 'insuffisante',
        ).length,
      },
      parCycle,
    };
  }
}
