import { Injectable } from '@nestjs/common';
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
    const [y1, y2] = anneeScol.split('-').map((y) => parseInt(y, 10));
    const debut = new Date(Date.UTC(y1, 8, 1)); // 1er septembre
    const fin = new Date(Date.UTC(y2, 7, 31, 23, 59, 59)); // 31 août
    return { debut, fin };
  }

  /**
   * Évalue le risque de décrochage de tous les élèves actifs d'un établissement.
   * Couvre tous les cycles (préscolaire → lycée), au-delà du périmètre DOB
   * Connect (secondaire seul) — c'est l'apport différenciant de DONISO.
   */
  async evaluerEcole(ecoleId: string, anneeScol: string) {
    const ecoleObjId = new Types.ObjectId(ecoleId);
    const { debut, fin } = this.bornesAnnee(anneeScol);
    const now = Date.now();
    const debutRecent = new Date(
      Math.max(debut.getTime(), now - FENETRE_RECENTE_JOURS * 86_400_000),
    );

    const [eleves, sections, presences, notes, impayes] = await Promise.all([
      this.eleveModel
        .find({ ecoleId: ecoleObjId, actif: true })
        .select('prenom nom sectionId vulnerabilite')
        .lean(),
      this.sectionModel
        .find({ ecoleId: ecoleObjId })
        .select('niveau')
        .lean<Array<{ _id: Types.ObjectId; niveau: string }>>(),
      this.aggregatePresences(ecoleObjId, debut, fin, debutRecent),
      this.aggregateNotes(ecoleObjId, anneeScol, debutRecent),
      this.aggregateImpayes(ecoleObjId, anneeScol),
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
        moyenneGenerale: note?.moyenne ?? null,
        moyenneRecente: note?.moyenneRecente ?? null,
        nbFraisImpayes: impayes.get(id) ?? 0,
        vulnerabilites: this.libellesVulnerabilite(el.vulnerabilite),
      };
      return scorerEleve(signaux);
    });

    evaluations.sort((a, b) => b.score - a.score);

    return {
      meta: {
        format: 'DONISO-EWS-v1',
        ecoleId,
        anneeScol,
        generatedAt: new Date().toISOString(),
        fenetreRecenteJours: FENETRE_RECENTE_JOURS,
        nbEleves: evaluations.length,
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
          CYCLES_SECONDAIRE.includes(e.cycle) && e.niveauRisque !== 'aucun',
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
      }
    >
  > {
    const rows = await this.presenceModel.aggregate<{
      _id: Types.ObjectId;
      total: number;
      absent: number;
      totalRecent: number;
      absentRecent: number;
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
        },
      },
    ]);
    return new Map(rows.map((r) => [String(r._id), r]));
  }

  private async aggregateNotes(
    ecoleId: Types.ObjectId,
    anneeScol: string,
    debutRecent: Date,
  ): Promise<
    Map<string, { moyenne: number | null; moyenneRecente: number | null }>
  > {
    const rows = await this.evaluationModel.aggregate<{
      _id: Types.ObjectId;
      sumNote: number;
      nb: number;
      sumNoteRecent: number;
      nbRecent: number;
    }>([
      { $match: { ecoleId, anneeScol } },
      {
        $group: {
          _id: '$eleveId',
          sumNote: {
            $sum: { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
          },
          nb: { $sum: 1 },
          sumNoteRecent: {
            $sum: {
              $cond: [
                { $gte: ['$dateEval', debutRecent] },
                { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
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
          // Au moins 3 notes pour une moyenne significative.
          moyenne: r.nb >= 3 ? round1(r.sumNote / r.nb) : null,
          moyenneRecente:
            r.nbRecent >= 2 ? round1(r.sumNoteRecent / r.nbRecent) : null,
        },
      ]),
    );
  }

  private async aggregateImpayes(
    ecoleId: Types.ObjectId,
    anneeScol: string,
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
        };
      })
      .filter((c) => c.nbEleves > 0);

    return {
      eleve: compter(evaluations, 'eleve'),
      surveille: compter(evaluations, 'surveille'),
      aucun: compter(evaluations, 'aucun'),
      parCycle,
    };
  }
}
