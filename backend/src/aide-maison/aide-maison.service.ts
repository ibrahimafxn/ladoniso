import { FamilyPublicationsService } from '../notifications/family-publications.service';
import { NotificationBusinessEventType } from '../notifications/notification-rules.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Acquis,
  AcquisDocument,
  NiveauMaitrise,
} from '../acquis/acquis.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Evaluation,
  EvaluationDocument,
  Trimestre,
} from '../evaluations/evaluation.schema';
import {
  Presence,
  PresenceDocument,
  StatutPresence,
} from '../presences/presence.schema';
import { Role } from '../common/enums/roles.enum';
import { Section, SectionDocument } from '../sections/section.schema';
import { SectionAccessService } from '../sections/section-access.service';
import { AiPromptService } from './ai-prompt.service';
import {
  FeedbackAideMaison,
  FeedbackAideMaisonDocument,
  GuidePedagogique,
  GuidePedagogiqueDocument,
  RecommandationParentale,
  RecommandationParentaleDocument,
  SourceDiagnosticPedagogique,
  StatutFeedbackAideMaison,
  StatutGuidePedagogique,
  StatutRecommandationParentale,
} from './aide-maison.schema';
import { ObjectifAssistantIa } from './dto/assistant-ia.dto';
import { CreateGuideDto } from './dto/create-guide.dto';
import { FeedbackAideMaisonDto } from './dto/feedback-aide-maison.dto';
import { IaGatewayService } from './ia-gateway.service';
import {
  AcquisLite,
  PrioritePedagogique,
  buildPrioritesPedagogiques,
  competencesPrioritaires,
  computeFiabilite,
  microActivitesPour,
} from './competency-recommender';

interface RequestUser {
  userId: string;
  roles: string[];
}

interface AssistantIaUserInput extends RequestUser {
  objectif?: ObjectifAssistantIa;
  question?: string | null;
}

interface EleveScopeFields {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  sectionId?: Types.ObjectId | null;
  parentIds?: Types.ObjectId[];
}

interface CandidateInput {
  eleveId: string;
  ecoleId: string;
  source: SourceDiagnosticPedagogique;
  domaine: string;
  matiere?: string | null;
  competence?: string | null;
  motif: string;
  scorePriorite: number;
}

interface EvaluationLean {
  _id: Types.ObjectId;
  ecoleId: Types.ObjectId;
  eleveId: Types.ObjectId;
  sectionId: Types.ObjectId;
  matiere: string;
  note: number;
  bareme: number;
  coefficient: number;
  trimestre: Trimestre;
  anneeScol: string;
  dateEval: Date;
}

type RecommandationWithGuide = RecommandationParentale & {
  _id: Types.ObjectId;
  guideId?:
    | (GuidePedagogique & { _id: Types.ObjectId })
    | Types.ObjectId
    | null;
};

@Injectable()
export class AideMaisonService {
  constructor(
    @InjectModel(GuidePedagogique.name)
    private guideModel: Model<GuidePedagogiqueDocument>,
    @InjectModel(RecommandationParentale.name)
    private recoModel: Model<RecommandationParentaleDocument>,
    @InjectModel(FeedbackAideMaison.name)
    private feedbackModel: Model<FeedbackAideMaisonDocument>,
    @InjectModel(Acquis.name) private acquisModel: Model<AcquisDocument>,
    @InjectModel(Evaluation.name) private evalModel: Model<EvaluationDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Presence.name) private presenceModel: Model<PresenceDocument>,
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    private sectionAccess: SectionAccessService,
    private aiPrompt: AiPromptService,
    private iaGateway: IaGatewayService,
    private readonly publications: FamilyPublicationsService,
  ) {}

  async createGuide(ecoleId: string, userId: string, dto: CreateGuideDto) {
    return this.guideModel.create({
      ecoleId: new Types.ObjectId(ecoleId),
      titre: dto.titre,
      domaine: dto.domaine ?? null,
      matiere: dto.matiere ?? null,
      competence: dto.competence ?? null,
      langue: dto.langue ?? 'FR',
      dureeMinutes: dto.dureeMinutes ?? 15,
      materiel: dto.materiel ?? [],
      objectifParent: dto.objectifParent,
      activites: dto.activites.map((a) => ({
        titre: a.titre,
        consigne: a.consigne,
        dureeMinutes: a.dureeMinutes ?? 10,
      })),
      statut: StatutGuidePedagogique.BROUILLON,
      creePar: new Types.ObjectId(userId),
      validePar: null,
      valideLe: null,
    });
  }

  async listGuides(ecoleId: string, statut?: StatutGuidePedagogique) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (statut) filter.statut = statut;
    return this.guideModel.find(filter).sort({ updatedAt: -1 }).lean().exec();
  }

  async validateGuide(id: string, ecoleId: string, userId: string) {
    const guide = await this.guideModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), ecoleId: new Types.ObjectId(ecoleId) },
        {
          $set: {
            statut: StatutGuidePedagogique.VALIDE,
            validePar: new Types.ObjectId(userId),
            valideLe: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!guide) throw new NotFoundException('Guide introuvable');
    return guide;
  }

  async runDiagnosticsForEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const [acquis, evaluations] = await Promise.all([
      this.acquisModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
        })
        .sort({ updatedAt: -1 })
        .lean()
        .exec(),
      this.evalModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
        })
        .sort({ dateEval: -1 })
        .lean()
        .exec(),
    ]);

    const candidates = [
      ...this.buildAcquisCandidates(ecoleId, eleveId, acquis),
      ...this.buildEvaluationCandidates(ecoleId, eleveId, evaluations),
    ];
    const saved = [];
    for (const candidate of candidates) {
      saved.push(await this.upsertCandidate(candidate));
    }
    return {
      eleveId,
      candidates: saved,
      total: saved.length,
      generatedAt: new Date().toISOString(),
    };
  }

  async buildProfilEleveIa(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, user);
    const eleve = await this.eleveModel
      .findOne({
        _id: new Types.ObjectId(eleveId),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .select('_id prenom nom genre dateNaissance sectionId')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');

    const sectionId = eleve.sectionId?.toString();
    const [section, evaluations, acquis, presences] = await Promise.all([
      sectionId
        ? this.sectionModel
            .findById(sectionId)
            .select('_id nom niveau anneeScol')
            .lean()
            .exec()
        : Promise.resolve(null),
      this.evalModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
        })
        .sort({ dateEval: 1 })
        .lean()
        .exec(),
      this.acquisModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
        })
        .sort({ updatedAt: -1 })
        .lean()
        .exec(),
      this.presenceModel
        .find({
          ecoleId: new Types.ObjectId(ecoleId),
          eleveId: new Types.ObjectId(eleveId),
        })
        .sort({ date: 1 })
        .lean()
        .exec(),
    ]);

    const evaluationRows = evaluations as EvaluationLean[];
    const notesParMatiere = this.buildNotesParMatiere(evaluationRows);
    const evolution = this.buildEvolutionTroisPeriodes(evaluationRows);
    const assiduite = this.buildAssiduite(presences);
    const classement = await this.buildClassementClasse(
      ecoleId,
      eleveId,
      sectionId,
      evaluationRows,
    );
    const acquisSynthese = this.buildAcquisSynthese(acquis);
    const tendances = this.buildTendances(
      notesParMatiere,
      assiduite,
      evolution,
    );
    const alertes = this.buildAlertesProfil(
      notesParMatiere,
      assiduite,
      evolution,
    );
    const chutesBrutales = this.buildChutesBrutales(notesParMatiere, evolution);
    const correlation = this.buildIndiceCorrelationNotesAbsences(
      notesParMatiere,
      assiduite,
    );
    const acquisLite: AcquisLite[] = acquis.map((item) => ({
      competence: item.competence,
      domaine: item.domaine ?? null,
      niveau: item.niveau,
      periode: item.periode,
    }));
    const prioritesPedagogiques = buildPrioritesPedagogiques(
      notesParMatiere,
      acquisLite,
      {
        tauxAbsence: assiduite.tauxAbsence,
        tauxRetard: assiduite.tauxRetard,
        correlationNiveau: correlation.niveau,
      },
    );
    const fiabilite = computeFiabilite(
      evaluationRows.length,
      evolution.length,
      acquis.length,
    );

    return {
      version: 'profil-eleve-ia.v1',
      generatedAt: new Date().toISOString(),
      dataPolicy: {
        minimisation: true,
        santeIncluse: false,
        financesIncluses: false,
        donneesDirectesIa: false,
        usage:
          'Préparation backend contrôlée avant génération de conseils parentaux.',
      },
      identite: {
        eleveId,
        prenom: eleve.prenom,
        initiales:
          `${eleve.prenom?.[0] ?? ''}${eleve.nom?.[0] ?? ''}`.toUpperCase(),
        genre: eleve.genre,
        section: section
          ? {
              id: section._id.toString(),
              nom: section.nom,
              niveau: section.niveau,
              anneeScol: section.anneeScol,
            }
          : null,
      },
      notes: {
        moyenneGenerale: this.round(
          this.weightedAverage(
            evaluationRows.map((row) => ({
              value: this.noteSur20(row),
              weight: row.coefficient || 1,
            })),
          ),
        ),
        nbEvaluations: evaluationRows.length,
        parMatiere: notesParMatiere,
        evolutionTroisPeriodes: evolution,
        classementClasse: classement,
      },
      assiduite,
      acquis: {
        ...acquisSynthese,
        competencesPrioritaires: competencesPrioritaires(acquisLite),
      },
      fiabilite,
      diagnostic: {
        matieresFortes: notesParMatiere
          .filter((m) => m.moyenne >= 14 && m.nbNotes >= 2)
          .map((m) => m.matiere),
        matieresFragiles: notesParMatiere
          .filter((m) => m.moyenne < 10 || m.notesFaibles >= 2)
          .map((m) => m.matiere),
        tendances,
        indiceCorrelationNotesAbsences: correlation,
        prioritesPedagogiques,
        chutesBrutales,
        alertes,
      },
    };
  }

  async genererConseilIaParent(
    eleveId: string,
    ecoleId: string,
    input: AssistantIaUserInput,
  ) {
    const objectif = input.objectif ?? ObjectifAssistantIa.AIDE_PARENT;
    const profil = await this.buildProfilEleveIa(eleveId, ecoleId, input);
    const prompt = this.aiPrompt.buildParentSupportPrompt(profil, {
      objectif,
      question: input.question,
    });
    const fallback = this.buildFallbackConseilParent(profil, objectif);
    const result = await this.iaGateway.generateStructuredJson(
      prompt,
      fallback,
    );
    return {
      eleveId,
      objectif,
      generatedAt: new Date().toISOString(),
      provider: result.provider,
      externalCall: result.externalCall,
      configured: result.configured,
      dataPolicy: {
        minimisation: true,
        profilBackendControle: true,
        appelExterneAutorise: this.iaGateway.isExternalEnabled(),
        donneesDirectesIa: false,
      },
      reponse: result.content,
    };
  }

  async listRecommendations(
    ecoleId: string,
    user: RequestUser,
    eleveId?: string,
    statut?: StatutRecommandationParentale,
  ) {
    const filter: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
    };
    if (eleveId) {
      await this.assertAccesEleve(eleveId, ecoleId, user);
      filter.eleveId = new Types.ObjectId(eleveId);
    } else {
      await this.applySectionScopeFilter(filter, ecoleId, user);
    }
    if (statut) filter.statut = statut;
    return this.recoModel
      .find(filter)
      .populate('guideId')
      .sort({ scorePriorite: -1, updatedAt: -1 })
      .lean()
      .exec();
  }

  async validateRecommendation(
    id: string,
    ecoleId: string,
    userId: string,
    publish = false,
  ) {
    const reco = await this.recoModel
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .lean()
      .exec();
    if (!reco) throw new NotFoundException('Recommandation introuvable');
    if (!reco.guideId) {
      throw new BadRequestException('Aucun guide validé associé');
    }
    const guide = await this.guideModel
      .findOne({
        _id: reco.guideId,
        ecoleId: new Types.ObjectId(ecoleId),
        statut: StatutGuidePedagogique.VALIDE,
      })
      .lean()
      .exec();
    if (!guide)
      throw new BadRequestException('Guide non validé ou introuvable');

    const updated = await this.recoModel
      .findByIdAndUpdate(
        id,
        {
          $set: {
            statut: publish
              ? StatutRecommandationParentale.PUBLIEE
              : StatutRecommandationParentale.VALIDEE,
            validePar: new Types.ObjectId(userId),
            valideLe: new Date(),
            publieLe: publish ? new Date() : reco.publieLe,
            motifRefus: null,
          },
        },
        { returnDocument: 'after' },
      )
      .populate('guideId')
      .lean()
      .exec();
    if (
      publish &&
      updated &&
      !reco.publieLe &&
      reco.statut !== StatutRecommandationParentale.PUBLIEE
    ) {
      await this.publications.notify(ecoleId, String(updated._id), {
        type: NotificationBusinessEventType.DEVOIR_AJOUTE,
        eleveId: String(reco.eleveId),
      });
    }
    return updated;
  }

  async publishRecommendation(id: string, ecoleId: string, userId: string) {
    return this.validateRecommendation(id, ecoleId, userId, true);
  }

  async refuseRecommendation(
    id: string,
    ecoleId: string,
    motif: string | null | undefined,
  ) {
    const reco = await this.recoModel
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), ecoleId: new Types.ObjectId(ecoleId) },
        {
          $set: {
            statut: StatutRecommandationParentale.REFUSEE,
            motifRefus: motif ?? null,
          },
        },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!reco) throw new NotFoundException('Recommandation introuvable');
    return reco;
  }

  async listForParent(eleveId: string, ecoleId: string, parentId: string) {
    await this.assertParentEleve(eleveId, ecoleId, parentId);
    const recos = (await this.recoModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        statut: StatutRecommandationParentale.PUBLIEE,
        guideId: { $ne: null },
      })
      .populate('guideId')
      .sort({ publieLe: -1, updatedAt: -1 })
      .lean()
      .exec()) as RecommandationWithGuide[];

    const feedback = await this.feedbackModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        eleveId: new Types.ObjectId(eleveId),
        parentId: new Types.ObjectId(parentId),
        recommandationId: { $in: recos.map((r) => r._id) },
      })
      .lean()
      .exec();
    const feedbackByReco = new Map(
      feedback.map((f) => [f.recommandationId.toString(), f]),
    );

    return recos
      .map((reco) => {
        const guide = this.isPopulatedGuide(reco.guideId) ? reco.guideId : null;
        if (!guide) return null;
        return {
          _id: reco._id,
          domaine: reco.domaine,
          matiere: reco.matiere,
          competence: reco.competence,
          motifParent: this.toParentFriendlyMotif(reco),
          publieLe: reco.publieLe,
          guide: {
            _id: guide._id,
            titre: guide.titre,
            objectifParent: guide.objectifParent,
            dureeMinutes: guide.dureeMinutes,
            materiel: guide.materiel,
            langue: guide.langue,
            activites: guide.activites,
          },
          feedback: feedbackByReco.get(reco._id.toString()) ?? null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }

  async recordFeedback(
    recommandationId: string,
    ecoleId: string,
    parentId: string,
    dto: FeedbackAideMaisonDto,
  ) {
    const reco = await this.recoModel
      .findOne({
        _id: new Types.ObjectId(recommandationId),
        ecoleId: new Types.ObjectId(ecoleId),
        statut: StatutRecommandationParentale.PUBLIEE,
      })
      .select('eleveId')
      .lean()
      .exec();
    if (!reco) throw new NotFoundException('Guide parent introuvable');
    await this.assertParentEleve(reco.eleveId.toString(), ecoleId, parentId);

    return this.feedbackModel
      .findOneAndUpdate(
        {
          ecoleId: new Types.ObjectId(ecoleId),
          recommandationId: new Types.ObjectId(recommandationId),
          parentId: new Types.ObjectId(parentId),
          statut: dto.statut,
        },
        {
          $set: {
            eleveId: reco.eleveId,
            commentaire: dto.commentaire ?? null,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  async impact(ecoleId: string) {
    const ecole = new Types.ObjectId(ecoleId);
    const [published, feedback] = await Promise.all([
      this.recoModel.countDocuments({
        ecoleId: ecole,
        statut: StatutRecommandationParentale.PUBLIEE,
      }),
      this.feedbackModel
        .aggregate<{
          _id: StatutFeedbackAideMaison;
          total: number;
        }>([
          { $match: { ecoleId: ecole } },
          { $group: { _id: '$statut', total: { $sum: 1 } } },
        ])
        .exec(),
    ]);
    const byStatus = Object.fromEntries(feedback.map((f) => [f._id, f.total]));
    return {
      guidesPublies: published,
      guidesVus: byStatus[StatutFeedbackAideMaison.VU] ?? 0,
      activitesTerminees: byStatus[StatutFeedbackAideMaison.TERMINE] ?? 0,
      guidesJugesUtiles: byStatus[StatutFeedbackAideMaison.UTILE] ?? 0,
      guidesDifficiles: byStatus[StatutFeedbackAideMaison.DIFFICILE] ?? 0,
      generatedAt: new Date().toISOString(),
    };
  }

  private buildNotesParMatiere(evaluations: EvaluationLean[]) {
    const grouped = new Map<string, EvaluationLean[]>();
    for (const evaluation of evaluations) {
      grouped.set(evaluation.matiere, [
        ...(grouped.get(evaluation.matiere) ?? []),
        evaluation,
      ]);
    }
    return [...grouped.entries()]
      .map(([matiere, rows]) => {
        const values = rows.map((row) => ({
          value: this.noteSur20(row),
          weight: row.coefficient || 1,
        }));
        const notesSur20 = rows.map((row) => this.noteSur20(row));
        return {
          matiere,
          moyenne: this.round(this.weightedAverage(values)),
          nbNotes: rows.length,
          derniereNote: this.round(notesSur20[notesSur20.length - 1] ?? 0),
          notesFaibles: notesSur20.filter((note) => note < 10).length,
          tendance: this.computeTrend(notesSur20),
        };
      })
      .sort((a, b) => a.moyenne - b.moyenne);
  }

  private buildEvolutionTroisPeriodes(evaluations: EvaluationLean[]) {
    const grouped = new Map<string, EvaluationLean[]>();
    for (const evaluation of evaluations) {
      const key = `${evaluation.anneeScol}:${evaluation.trimestre}`;
      grouped.set(key, [...(grouped.get(key) ?? []), evaluation]);
    }
    return [...grouped.entries()]
      .map(([key, rows]) => {
        const [anneeScol, trimestre] = key.split(':') as [string, Trimestre];
        return {
          anneeScol,
          trimestre,
          moyenne: this.round(
            this.weightedAverage(
              rows.map((row) => ({
                value: this.noteSur20(row),
                weight: row.coefficient || 1,
              })),
            ),
          ),
          nbNotes: rows.length,
        };
      })
      .sort(
        (a, b) =>
          this.periodRank(a.anneeScol, a.trimestre) -
          this.periodRank(b.anneeScol, b.trimestre),
      )
      .slice(-3);
  }

  private buildAssiduite(presences: Array<Presence & { _id: Types.ObjectId }>) {
    const total = presences.length;
    const absent = presences.filter(
      (p) => p.statut === StatutPresence.ABSENT,
    ).length;
    const retard = 0;
    const justifie = presences.filter(
      (p) => p.statut === StatutPresence.JUSTIFIE,
    ).length;
    const cantine = presences.filter(
      (p) => p.statut === StatutPresence.CANTINE,
    ).length;
    const present = presences.filter(
      (p) => p.statut === StatutPresence.PRESENT,
    ).length;
    const absencesTotales = absent + justifie;
    return {
      totalSessions: total,
      presents: present,
      absences: absencesTotales,
      absencesNonJustifiees: absent,
      retards: retard,
      absencesJustifiees: justifie,
      cantine,
      tauxAbsence: total > 0 ? this.round((absencesTotales / total) * 100) : 0,
      tauxRetard: total > 0 ? this.round((retard / total) * 100) : 0,
      tauxPresence:
        total > 0
          ? this.round(((present + retard + cantine) / total) * 100)
          : 0,
    };
  }

  private async buildClassementClasse(
    ecoleId: string,
    eleveId: string,
    sectionId: string | undefined,
    evaluations: EvaluationLean[],
  ) {
    const latest = evaluations[evaluations.length - 1];
    if (!sectionId || !latest) return null;
    const rows = (await this.evalModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: new Types.ObjectId(sectionId),
        anneeScol: latest.anneeScol,
        trimestre: latest.trimestre,
      })
      .select('eleveId note bareme coefficient')
      .lean()
      .exec()) as Array<EvaluationLean>;
    const grouped = new Map<string, EvaluationLean[]>();
    for (const row of rows) {
      grouped.set(row.eleveId.toString(), [
        ...(grouped.get(row.eleveId.toString()) ?? []),
        row,
      ]);
    }
    const rankings = [...grouped.entries()]
      .map(([id, notes]) => ({
        eleveId: id,
        moyenne: this.round(
          this.weightedAverage(
            notes.map((note) => ({
              value: this.noteSur20(note),
              weight: note.coefficient || 1,
            })),
          ),
        ),
        nbNotes: notes.length,
      }))
      .filter((row) => row.nbNotes > 0)
      .sort((a, b) => b.moyenne - a.moyenne);
    const index = rankings.findIndex((row) => row.eleveId === eleveId);
    if (index === -1) return null;
    return {
      rang: index + 1,
      effectifClasse: rankings.length,
      trimestre: latest.trimestre,
      anneeScol: latest.anneeScol,
    };
  }

  private buildAcquisSynthese(acquis: Array<Acquis & { _id: Types.ObjectId }>) {
    const byLevel = {
      acquis: acquis.filter((item) => item.niveau === NiveauMaitrise.ACQUIS)
        .length,
      enCours: acquis.filter((item) => item.niveau === NiveauMaitrise.EN_COURS)
        .length,
      nonEvalue: acquis.filter(
        (item) => item.niveau === NiveauMaitrise.NON_EVALUE,
      ).length,
    };
    const domaines = new Map<
      string,
      { acquis: number; enCours: number; nonEvalue: number }
    >();
    for (const item of acquis) {
      const domaine = item.domaine ?? 'Compétences';
      const current = domaines.get(domaine) ?? {
        acquis: 0,
        enCours: 0,
        nonEvalue: 0,
      };
      if (item.niveau === NiveauMaitrise.ACQUIS) current.acquis += 1;
      if (item.niveau === NiveauMaitrise.EN_COURS) current.enCours += 1;
      if (item.niveau === NiveauMaitrise.NON_EVALUE) current.nonEvalue += 1;
      domaines.set(domaine, current);
    }
    return {
      total: acquis.length,
      parNiveau: byLevel,
      domaines: [...domaines.entries()].map(([domaine, values]) => ({
        domaine,
        ...values,
      })),
    };
  }

  private buildTendances(
    notesParMatiere: ReturnType<AideMaisonService['buildNotesParMatiere']>,
    assiduite: ReturnType<AideMaisonService['buildAssiduite']>,
    evolution: ReturnType<AideMaisonService['buildEvolutionTroisPeriodes']>,
  ) {
    return {
      generale:
        evolution.length >= 2
          ? this.computeTrend(evolution.map((item) => item.moyenne))
          : 'insuffisant',
      parMatiere: notesParMatiere.map((item) => ({
        matiere: item.matiere,
        tendance: item.tendance,
      })),
      assiduite:
        assiduite.tauxAbsence >= 15 || assiduite.tauxRetard >= 15
          ? 'a_surveiller'
          : 'stable',
    };
  }

  private buildAlertesProfil(
    notesParMatiere: ReturnType<AideMaisonService['buildNotesParMatiere']>,
    assiduite: ReturnType<AideMaisonService['buildAssiduite']>,
    evolution: ReturnType<AideMaisonService['buildEvolutionTroisPeriodes']>,
  ) {
    const alertes: Array<{
      code: string;
      niveau: 'info' | 'attention';
      message: string;
    }> = [];
    for (const matiere of notesParMatiere) {
      if (matiere.moyenne < 10 || matiere.notesFaibles >= 2) {
        alertes.push({
          code: 'MATIERE_A_RENFORCER',
          niveau: 'attention',
          message: `${matiere.matiere}: moyenne ${matiere.moyenne}/20 avec ${matiere.notesFaibles} note(s) faible(s).`,
        });
      }
    }
    if (assiduite.tauxAbsence >= 15) {
      alertes.push({
        code: 'ABSENCES_REPETEES',
        niveau: 'attention',
        message: `Taux d'absence ${assiduite.tauxAbsence}%.`,
      });
    }
    if (assiduite.tauxRetard >= 15) {
      alertes.push({
        code: 'RETARDS_REPETES',
        niveau: 'attention',
        message: `Taux de retard ${assiduite.tauxRetard}%.`,
      });
    }
    if (evolution.length >= 2) {
      const first = evolution[0].moyenne;
      const last = evolution[evolution.length - 1].moyenne;
      if (first - last >= 3) {
        alertes.push({
          code: 'CHUTE_MOYENNE',
          niveau: 'attention',
          message: `Baisse de ${this.round(first - last)} point(s) sur les périodes observées.`,
        });
      }
    }
    if (alertes.length === 0) {
      alertes.push({
        code: 'AUCUNE_ALERTE_FORTE',
        niveau: 'info',
        message: 'Aucune alerte forte détectée sur les données disponibles.',
      });
    }
    return alertes;
  }

  private buildIndiceCorrelationNotesAbsences(
    notesParMatiere: ReturnType<AideMaisonService['buildNotesParMatiere']>,
    assiduite: ReturnType<AideMaisonService['buildAssiduite']>,
  ) {
    const matieresFragiles = notesParMatiere.filter(
      (matiere) => matiere.moyenne < 10 || matiere.notesFaibles >= 2,
    );
    if (notesParMatiere.length === 0 || assiduite.totalSessions === 0) {
      return {
        niveau: 'insuffisant',
        message:
          "Données insuffisantes pour rapprocher les notes et l'assiduité.",
      };
    }
    const assiduiteDegradee =
      assiduite.tauxAbsence >= 10 || assiduite.tauxRetard >= 10;
    if (assiduiteDegradee && matieresFragiles.length > 0) {
      return {
        niveau: 'possible',
        message:
          'Des difficultés scolaires et des absences/retards élevés apparaissent ensemble; une revue humaine est nécessaire.',
      };
    }
    if (assiduiteDegradee) {
      return {
        niveau: 'assiduite_a_surveiller',
        message:
          "L'assiduité est à surveiller, sans baisse nette détectée dans les notes disponibles.",
      };
    }
    return {
      niveau: 'non_detecte',
      message:
        "Aucun rapprochement préoccupant entre notes faibles et assiduité n'est détecté.",
    };
  }

  private buildChutesBrutales(
    notesParMatiere: ReturnType<AideMaisonService['buildNotesParMatiere']>,
    evolution: ReturnType<AideMaisonService['buildEvolutionTroisPeriodes']>,
  ) {
    const chutes = notesParMatiere
      .filter(
        (matiere) => matiere.tendance === 'baisse' && matiere.moyenne < 10,
      )
      .map((matiere) => ({
        niveau: 'matiere',
        cible: matiere.matiere,
        message: `${matiere.matiere}: tendance en baisse avec moyenne ${matiere.moyenne}/20.`,
      }));
    if (evolution.length >= 2) {
      const first = evolution[0].moyenne;
      const last = evolution[evolution.length - 1].moyenne;
      if (first - last >= 3) {
        chutes.push({
          niveau: 'generale',
          cible: 'moyenne_generale',
          message: `Baisse globale de ${this.round(first - last)} point(s) sur les périodes observées.`,
        });
      }
    }
    return chutes;
  }

  private buildFallbackConseilParent(
    profil: Record<string, unknown>,
    objectif: ObjectifAssistantIa,
  ): Record<string, unknown> {
    const diagnostic = this.asRecord(profil.diagnostic);
    const notes = this.asRecord(profil.notes);
    const assiduite = this.asRecord(profil.assiduite);
    const matieresFragiles = this.asStringArray(diagnostic.matieresFragiles);
    const matieresFortes = this.asStringArray(diagnostic.matieresFortes);
    const alertes = this.asRecordArray(diagnostic.alertes);
    const moyenneGenerale =
      typeof notes.moyenneGenerale === 'number' ? notes.moyenneGenerale : null;
    const tauxAbsence =
      typeof assiduite.tauxAbsence === 'number' ? assiduite.tauxAbsence : 0;
    const tauxRetard =
      typeof assiduite.tauxRetard === 'number' ? assiduite.tauxRetard : 0;
    const priorites = this.asRecordArray(
      diagnostic.prioritesPedagogiques,
    ) as unknown as PrioritePedagogique[];
    const ciblesPrioritaires = priorites
      .map((priorite) => priorite.cible)
      .filter((cible): cible is string => typeof cible === 'string')
      .slice(0, 3);
    const cibles =
      ciblesPrioritaires.length > 0
        ? ciblesPrioritaires
        : matieresFragiles.length > 0
          ? matieresFragiles.slice(0, 3)
          : ['lecture'];

    return {
      resume: this.buildFallbackResume(objectif, moyenneGenerale, cibles),
      forces:
        matieresFortes.length > 0
          ? matieresFortes.map((matiere) => `${matiere}: point d'appui.`)
          : ['Encourager les efforts réguliers et valoriser chaque progrès.'],
      pointsAttention: [
        ...matieresFragiles.map(
          (matiere) => `${matiere}: prévoir un entraînement court et régulier.`,
        ),
        ...(tauxAbsence >= 10
          ? [`Assiduité: taux d'absence ${tauxAbsence}%.`]
          : []),
        ...(tauxRetard >= 10
          ? [`Ponctualité: taux de retard ${tauxRetard}%.`]
          : []),
      ],
      conseilsParent: this.buildFallbackActions(objectif, cibles, priorites),
      planEtude7Jours: this.buildFallbackPlanEtude(cibles),
      alertes: alertes.map((alerte) => ({
        niveau: alerte.niveau ?? 'info',
        message: alerte.message ?? 'Point à revoir avec l’école.',
        actionRecommandee:
          alerte.code === 'AUCUNE_ALERTE_FORTE'
            ? 'Continuer le suivi régulier.'
            : "Échanger avec l'enseignant avant de conclure.",
      })),
      prochainsPas: this.buildFallbackProchainsPas(objectif, cibles),
      preuvesUtilisees: this.buildFallbackPreuves(
        moyenneGenerale,
        matieresFragiles,
        matieresFortes,
        tauxAbsence,
        tauxRetard,
      ),
      messageParentPret: this.buildFallbackMessageParent(cibles),
      brouillonGuide: this.buildFallbackBrouillonGuide(objectif, cibles),
      limites: [
        'Réponse générée par le moteur DONISO sans appel IA externe.',
        "Les conseils ne remplacent pas la validation de l'enseignant ou de la direction.",
      ],
    };
  }

  private buildFallbackResume(
    objectif: ObjectifAssistantIa,
    moyenneGenerale: number | null,
    cibles: string[],
  ): string {
    const moyenne =
      moyenneGenerale === null ? '' : ` Moyenne: ${moyenneGenerale}/20.`;
    if (objectif === ObjectifAssistantIa.ANALYSE_BULLETIN) {
      return `Analyse courte du bulletin: concentrer l'accompagnement sur ${cibles.join(', ')}.${moyenne}`;
    }
    if (objectif === ObjectifAssistantIa.PLAN_ETUDE) {
      return `Plan d'étude simple sur 7 jours, centré sur ${cibles.join(', ')}.${moyenne}`;
    }
    if (objectif === ObjectifAssistantIa.RESUME_ENSEIGNANT) {
      return `Résumé enseignant: cibler ${cibles.join(', ')} et préparer une remédiation courte.${moyenne}`;
    }
    if (objectif === ObjectifAssistantIa.PRIORITES_DIRECTION) {
      return `Priorités direction: valider les aides liées à ${cibles.join(', ')} et suivre les signaux sensibles.${moyenne}`;
    }
    return `Aide parent personnalisée: travailler ${cibles.join(', ')} par petites séances régulières.${moyenne}`;
  }

  private buildFallbackActions(
    objectif: ObjectifAssistantIa,
    cibles: string[],
    priorites: PrioritePedagogique[] = [],
  ) {
    // Objectifs orientés parent : activités concrètes issues du catalogue,
    // ancrées sur la compétence/matière réellement prioritaire.
    const objectifsParent: ObjectifAssistantIa[] = [
      ObjectifAssistantIa.AIDE_PARENT,
      ObjectifAssistantIa.PLAN_ETUDE,
      ObjectifAssistantIa.ANALYSE_BULLETIN,
    ];
    if (objectifsParent.includes(objectif) && priorites.length > 0) {
      return priorites.slice(0, 3).map((priorite) => {
        const activite = microActivitesPour(priorite.domaine)[0];
        const focusCompetence = priorite.type === 'competence';
        return {
          titre: focusCompetence
            ? `${activite.titre} — ${priorite.cible}`
            : `${activite.titre} (${priorite.domaine})`,
          action: focusCompetence
            ? `Travailler « ${priorite.cible} » : ${activite.action}`
            : activite.action,
          dureeMinutes: activite.dureeMinutes,
          frequence:
            objectif === ObjectifAssistantIa.PLAN_ETUDE
              ? '1 séance dans le plan 7 jours'
              : activite.frequence,
          materiel: activite.materiel,
        };
      });
    }
    if (objectif === ObjectifAssistantIa.RESUME_ENSEIGNANT) {
      return cibles.map((matiere) => ({
        titre: `Remédiation ciblée en ${matiere}`,
        action: `Prévoir une mini-séance: rappeler la notion, faire un exemple guidé, puis demander à l'élève d'expliquer sa démarche.`,
        dureeMinutes: 12,
        frequence: '2 fois cette semaine',
        materiel: ['cahier élève', 'exercice récent', 'grille d’observation'],
      }));
    }
    if (objectif === ObjectifAssistantIa.PRIORITES_DIRECTION) {
      return cibles.map((matiere) => ({
        titre: `Décision sur l’aide ${matiere}`,
        action: `Faire vérifier le guide par l’enseignant, valider si le libellé est simple et publier au parent avec suivi dans 7 jours.`,
        dureeMinutes: 10,
        frequence: 'revue hebdomadaire',
        materiel: [
          'recommandation DONISO',
          'guide maison',
          'retour enseignant',
        ],
      }));
    }
    if (objectif === ObjectifAssistantIa.ANALYSE_BULLETIN) {
      return cibles.map((matiere) => ({
        titre: `Comprendre ${matiere}`,
        action: `Repérer avec l’enfant un exercice réussi et un exercice difficile, puis refaire seulement une consigne proche.`,
        dureeMinutes: 15,
        frequence: '3 fois par semaine',
        materiel: ['bulletin', 'ancien devoir', 'cahier'],
      }));
    }
    return cibles.map((matiere) => ({
      titre: `Renforcer ${matiere}`,
      action:
        matiere === 'lecture'
          ? "Lire ensemble un texte court puis demander à l'enfant de raconter avec ses mots."
          : `Reprendre une notion simple de ${matiere}, faire 3 exercices courts, puis corriger calmement.`,
      dureeMinutes: 15,
      frequence:
        objectif === ObjectifAssistantIa.PLAN_ETUDE
          ? '1 séance dans le plan 7 jours'
          : '4 fois par semaine',
      materiel: ['cahier', 'crayon', 'ancien exercice ou manuel'],
    }));
  }

  private buildFallbackPlanEtude(cibles: string[]) {
    return Array.from({ length: 7 }, (_, index) => {
      const matiere = cibles[index % cibles.length];
      return {
        jour: `Jour ${index + 1}`,
        activite:
          index === 6
            ? 'Relire les exercices de la semaine et féliciter les progrès observés.'
            : `Séance courte en ${matiere}: revoir une notion, faire un exemple, puis laisser l'enfant expliquer.`,
        dureeMinutes: index === 6 ? 10 : 15,
      };
    });
  }

  private buildFallbackProchainsPas(
    objectif: ObjectifAssistantIa,
    cibles: string[],
  ) {
    const cible = cibles[0] ?? 'lecture';
    if (objectif === ObjectifAssistantIa.PRIORITES_DIRECTION) {
      return [
        {
          acteur: 'direction',
          action: `Relire la recommandation ${cible} et vérifier que le guide est compréhensible par un parent.`,
          echeance: 'Aujourd’hui',
          critereReussite:
            'Décision validée, corrigée ou refusée avec motif traçable.',
        },
        {
          acteur: 'enseignant',
          action:
            'Ajouter une observation courte si les données ne suffisent pas.',
          echeance: 'Sous 48 h',
          critereReussite:
            'La direction dispose d’un élément pédagogique exploitable.',
        },
        {
          acteur: 'parent',
          action: 'Recevoir uniquement une aide validée et courte.',
          echeance: 'Après publication',
          critereReussite:
            'Retour parent vu, terminé, utile ou difficile enregistré.',
        },
      ];
    }
    if (objectif === ObjectifAssistantIa.RESUME_ENSEIGNANT) {
      return [
        {
          acteur: 'enseignant',
          action: `Prévoir une mini-remédiation sur ${cible}.`,
          echeance: 'Prochain cours',
          critereReussite:
            'L’élève réussit un exercice proche avec aide limitée.',
        },
        {
          acteur: 'direction',
          action:
            'Valider le guide maison seulement si la consigne parent est simple.',
          echeance: 'Cette semaine',
          critereReussite:
            'Guide prêt à publier sans surcharge pour la famille.',
        },
      ];
    }
    return [
      {
        acteur: 'parent',
        action: `Faire une activité courte sur ${cible}.`,
        echeance: 'Ce soir ou demain',
        critereReussite: 'L’enfant explique ce qu’il a compris avec ses mots.',
      },
      {
        acteur: 'enseignant',
        action: 'Observer si la difficulté diminue après quelques séances.',
        echeance: 'Dans 7 jours',
        critereReussite: 'Un progrès ou un blocage est noté dans DONISO.',
      },
    ];
  }

  private buildFallbackPreuves(
    moyenneGenerale: number | null,
    matieresFragiles: string[],
    matieresFortes: string[],
    tauxAbsence: number,
    tauxRetard: number,
  ): string[] {
    return [
      moyenneGenerale === null
        ? ''
        : `Moyenne générale observée: ${moyenneGenerale}/20.`,
      matieresFragiles.length > 0
        ? `Matières fragiles détectées: ${matieresFragiles.slice(0, 3).join(', ')}.`
        : '',
      matieresFortes.length > 0
        ? `Points d’appui: ${matieresFortes.slice(0, 2).join(', ')}.`
        : '',
      tauxAbsence > 0 ? `Taux d’absence observé: ${tauxAbsence}%.` : '',
      tauxRetard > 0 ? `Taux de retard observé: ${tauxRetard}%.` : '',
    ].filter(Boolean);
  }

  private buildFallbackMessageParent(cibles: string[]): string {
    const cible = cibles[0] ?? 'lecture';
    return `Bonjour, l’école propose une activité courte pour aider votre enfant en ${cible}. Faites-la calmement pendant 10 à 15 minutes, puis notez si l’activité était facile, utile ou difficile.`;
  }

  private buildFallbackBrouillonGuide(
    objectif: ObjectifAssistantIa,
    cibles: string[],
  ) {
    const cible = cibles[0] ?? 'lecture';
    const titre =
      objectif === ObjectifAssistantIa.PLAN_ETUDE
        ? `Plan court ${cible}`
        : `Renforcer ${cible} à la maison`;
    return {
      titre,
      objectifParent: `Aider l’enfant à reprendre ${cible} avec une activité simple et non stressante.`,
      dureeMinutes: 15,
      materiel: ['cahier', 'crayon', 'ancien exercice ou manuel'],
      activites: [
        {
          titre: `Réviser ${cible}`,
          consigne: `Demandez à l’enfant de relire ou refaire un petit exercice de ${cible}, puis de dire ce qu’il a compris.`,
          dureeMinutes: 10,
        },
        {
          titre: 'Encourager et noter',
          consigne:
            'Félicitez l’effort, notez ce qui reste difficile et partagez le retour avec l’école.',
          dureeMinutes: 5,
        },
      ],
    };
  }

  private asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private asRecordArray(value: unknown): Array<Record<string, unknown>> {
    return Array.isArray(value)
      ? value
          .filter(
            (item) => item && typeof item === 'object' && !Array.isArray(item),
          )
          .map((item) => item as Record<string, unknown>)
      : [];
  }

  private asStringArray(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  }

  private noteSur20(row: Pick<EvaluationLean, 'note' | 'bareme'>): number {
    return row.bareme > 0 ? (row.note / row.bareme) * 20 : 0;
  }

  private weightedAverage(
    items: Array<{ value: number; weight: number }>,
  ): number {
    const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
    if (items.length === 0 || totalWeight <= 0) return 0;
    return (
      items.reduce((sum, item) => sum + item.value * item.weight, 0) /
      totalWeight
    );
  }

  private computeTrend(
    values: number[],
  ): 'hausse' | 'baisse' | 'stagnation' | 'insuffisant' {
    if (values.length < 2) return 'insuffisant';
    const midpoint = Math.floor(values.length / 2);
    const start = values.slice(0, midpoint);
    const end = values.slice(midpoint);
    const startAvg =
      start.reduce((sum, value) => sum + value, 0) / start.length;
    const endAvg = end.reduce((sum, value) => sum + value, 0) / end.length;
    const diff = endAvg - startAvg;
    if (diff >= 1) return 'hausse';
    if (diff <= -1) return 'baisse';
    return 'stagnation';
  }

  private periodRank(anneeScol: string, trimestre: Trimestre): number {
    const order: Record<Trimestre, number> = {
      [Trimestre.T1]: 1,
      [Trimestre.T2]: 2,
      [Trimestre.T3]: 3,
    };
    const year = Number(anneeScol.split('-')[0]) || 0;
    return year * 10 + order[trimestre];
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private buildAcquisCandidates(
    ecoleId: string,
    eleveId: string,
    acquis: Array<
      Acquis & {
        _id: Types.ObjectId;
        updatedAt?: Date;
      }
    >,
  ): CandidateInput[] {
    const grouped = new Map<string, typeof acquis>();
    for (const item of acquis) {
      if (item.niveau === NiveauMaitrise.ACQUIS) continue;
      const key = item.domaine ?? 'Compétences';
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return [...grouped.entries()].map(([domaine, items]) => {
      const nonEvalue = items.filter(
        (item) => item.niveau === NiveauMaitrise.NON_EVALUE,
      ).length;
      const enCours = items.length - nonEvalue;
      const main = items[0];
      return {
        ecoleId,
        eleveId,
        source: SourceDiagnosticPedagogique.ACQUIS,
        domaine,
        matiere: null,
        competence: main.competence,
        motif: `${items.length} compétence(s) à renforcer dans ${domaine} (${enCours} en cours, ${nonEvalue} non évaluée(s)).`,
        scorePriorite: Math.min(95, 45 + enCours * 12 + nonEvalue * 8),
      };
    });
  }

  private buildEvaluationCandidates(
    ecoleId: string,
    eleveId: string,
    evaluations: Array<Evaluation & { _id: Types.ObjectId }>,
  ): CandidateInput[] {
    const grouped = new Map<string, typeof evaluations>();
    for (const evaluation of evaluations) {
      grouped.set(evaluation.matiere, [
        ...(grouped.get(evaluation.matiere) ?? []),
        evaluation,
      ]);
    }
    const candidates: CandidateInput[] = [];
    for (const [matiere, rows] of grouped.entries()) {
      if (rows.length < 2) continue;
      const notesSur20 = rows.map((row) => (row.note / row.bareme) * 20);
      const moyenne =
        notesSur20.reduce((sum, note) => sum + note, 0) / notesSur20.length;
      const faibles = notesSur20.filter((note) => note < 10).length;
      if (faibles < 2 && moyenne >= 10) continue;
      candidates.push({
        ecoleId,
        eleveId,
        source: SourceDiagnosticPedagogique.EVALUATION,
        domaine: matiere,
        matiere,
        competence: null,
        motif: `${faibles} évaluation(s) sous 10/20 en ${matiere}; moyenne récente ${moyenne.toFixed(1)}/20.`,
        scorePriorite: Math.min(95, 55 + faibles * 12 + (moyenne < 8 ? 12 : 0)),
      });
    }
    return candidates;
  }

  private async upsertCandidate(candidate: CandidateInput) {
    const guide = await this.findBestGuide(candidate);
    const identity = {
      ecoleId: new Types.ObjectId(candidate.ecoleId),
      eleveId: new Types.ObjectId(candidate.eleveId),
      source: candidate.source,
      domaine: candidate.domaine,
      matiere: candidate.matiere ?? null,
      competence: candidate.competence ?? null,
      statut: {
        $in: [
          StatutRecommandationParentale.CANDIDATE,
          StatutRecommandationParentale.VALIDEE,
        ],
      },
    };
    const update = {
      $set: {
        motif: candidate.motif,
        scorePriorite: candidate.scorePriorite,
        guideId: guide?._id ?? null,
      },
      $setOnInsert: {
        ecoleId: new Types.ObjectId(candidate.ecoleId),
        eleveId: new Types.ObjectId(candidate.eleveId),
        source: candidate.source,
        domaine: candidate.domaine,
        matiere: candidate.matiere ?? null,
        competence: candidate.competence ?? null,
        statut: StatutRecommandationParentale.CANDIDATE,
        validePar: null,
        valideLe: null,
        publieLe: null,
        motifRefus: null,
      },
    };
    return this.recoModel
      .findOneAndUpdate(identity, update, {
        upsert: true,
        returnDocument: 'after',
      })
      .populate('guideId')
      .lean()
      .exec();
  }

  private async findBestGuide(candidate: CandidateInput) {
    const base = {
      ecoleId: new Types.ObjectId(candidate.ecoleId),
      statut: StatutGuidePedagogique.VALIDE,
    };
    const filters: Array<Record<string, unknown>> = [];
    if (candidate.competence) {
      filters.push({ ...base, competence: candidate.competence });
    }
    if (candidate.matiere)
      filters.push({ ...base, matiere: candidate.matiere });
    filters.push({ ...base, domaine: candidate.domaine });
    for (const filter of filters) {
      const guide = await this.guideModel.findOne(filter).lean().exec();
      if (guide) return guide;
    }
    return null;
  }

  private async assertAccesEleve(
    eleveId: string,
    ecoleId: string,
    user: RequestUser,
  ): Promise<EleveScopeFields> {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }
    if (user.roles.includes(Role.PARENT)) {
      const owned = (eleve.parentIds ?? []).some(
        (p) => p.toString() === user.userId,
      );
      if (!owned) throw new ForbiddenException('Accès refusé');
    }
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const sid = eleve.sectionId?.toString();
      if (!sid || !sectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre de section',
        );
      }
    }
    return eleve;
  }

  private async assertParentEleve(
    eleveId: string,
    ecoleId: string,
    parentId: string,
  ) {
    await this.assertAccesEleve(eleveId, ecoleId, {
      userId: parentId,
      roles: [Role.PARENT],
    });
  }

  private async applySectionScopeFilter(
    filter: Record<string, unknown>,
    ecoleId: string,
    user: RequestUser,
  ) {
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds === null) return;
    if (sectionIds.length === 0) {
      filter.eleveId = { $in: [] };
      return;
    }
    const eleves = await this.eleveModel
      .find({
        ecoleId: new Types.ObjectId(ecoleId),
        sectionId: { $in: sectionIds.map((id) => new Types.ObjectId(id)) },
      })
      .select('_id')
      .lean()
      .exec();
    filter.eleveId = { $in: eleves.map((e) => e._id) };
  }

  private toParentFriendlyMotif(reco: RecommandationParentale): string {
    const target = reco.matiere ?? reco.domaine;
    if (reco.source === SourceDiagnosticPedagogique.EVALUATION) {
      return `Un petit entraînement en ${target} peut aider votre enfant à reprendre confiance.`;
    }
    return `Cette activité permet de pratiquer ${target} à la maison, à un rythme simple.`;
  }

  private isPopulatedGuide(
    value:
      | (GuidePedagogique & { _id: Types.ObjectId })
      | Types.ObjectId
      | null
      | undefined,
  ): value is GuidePedagogique & { _id: Types.ObjectId } {
    return Boolean(value) && !(value instanceof Types.ObjectId);
  }
}
