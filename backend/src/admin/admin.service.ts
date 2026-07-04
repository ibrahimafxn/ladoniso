import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { School, SchoolDocument } from '../schools/school.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import {
  Evaluation,
  EvaluationDocument,
} from '../evaluations/evaluation.schema';
import { Frais, FraisDocument } from '../frais/frais.schema';
import { Role } from '../common/enums/roles.enum';

function currentSchoolYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  return now.getMonth() >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    @InjectModel(Evaluation.name)
    private evaluationModel: Model<EvaluationDocument>,
    @InjectModel(Frais.name) private fraisModel: Model<FraisDocument>,
  ) {}

  /** Vue d'ensemble plateforme pour le super-admin */
  async getDashboard() {
    const now = new Date();
    const hier = new Date(now);
    hier.setDate(hier.getDate() - 1);
    const dansSeptJours = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [
      totalEcoles,
      ecolesActives,
      ecolesTrial,
      ecolesSuspendues,
      ecolesTrialExpirantSoon,
      totalUsers,
      totalEleves,
      ecolesRecentes,
    ] = await Promise.all([
      this.schoolModel.countDocuments().exec(),
      this.schoolModel.countDocuments({ statut: 'active' }).exec(),
      this.schoolModel.countDocuments({ statut: 'trial' }).exec(),
      this.schoolModel.countDocuments({ statut: 'suspended' }).exec(),
      // Trials qui expirent dans les 7 prochains jours
      this.schoolModel
        .countDocuments({
          statut: 'trial',
          trialEndsAt: { $gte: now, $lte: dansSeptJours },
        })
        .exec(),
      this.userModel.countDocuments().exec(),
      this.eleveModel.countDocuments({ actif: true }).exec(),
      this.schoolModel
        .find()
        .sort({ createdAt: -1 })
        .limit(10)
        .select(
          'nom ville typeEtablissement statut adminEmail trialEndsAt adminCompteActif createdAt',
        )
        .lean()
        .exec(),
    ]);

    return {
      ecoles: {
        total: totalEcoles,
        actives: ecolesActives,
        trial: ecolesTrial,
        suspendues: ecolesSuspendues,
        trialsExpirantBientot: ecolesTrialExpirantSoon,
      },
      utilisateurs: { total: totalUsers },
      eleves: { total: totalEleves },
      ecolesRecentes,
    };
  }

  /** Liste des écoles avec leurs indicateurs */
  async getEcoles(statut?: string) {
    const filter = statut ? { statut } : {};
    const ecoles = await this.schoolModel
      .find(filter)
      .sort({ createdAt: -1 })
      .select('-setupToken -setupTokenExpiresAt')
      .lean()
      .exec();

    // Enrichir avec le compte d'élèves par école
    return Promise.all(
      ecoles.map(async (ecole) => {
        const nbEleves = await this.eleveModel
          .countDocuments({ ecoleId: ecole._id, actif: true })
          .exec();
        const nbUtilisateurs = await this.userModel
          .countDocuments({ ecoleId: ecole._id.toString() })
          .exec();
        return { ...ecole, nbEleves, nbUtilisateurs };
      }),
    );
  }

  /**
   * KPI détaillés d'un établissement pour la console super-admin.
   * Combine effectifs, pédagogie et recouvrement sur une année scolaire.
   */
  async getSchoolKpis(ecoleId: string, anneeScol?: string) {
    const school = await this.schoolModel
      .findById(ecoleId)
      .select('nom ville statut adminCompteActif createdAt updatedAt')
      .lean()
      .exec();

    if (!school) {
      throw new NotFoundException('Établissement introuvable');
    }

    const periode = anneeScol?.trim() || currentSchoolYear();
    const schoolObjectId = school._id;

    const [nbEleves, nbUtilisateurs, nbEnseignants, perfAgg, financeAgg] =
      await Promise.all([
        this.eleveModel
          .countDocuments({ ecoleId: schoolObjectId, actif: true })
          .exec(),
        this.userModel.countDocuments({ ecoleId: ecoleId.toString() }).exec(),
        this.userModel
          .countDocuments({
            ecoleId: ecoleId.toString(),
            roles: Role.ENSEIGNANT,
          })
          .exec(),
        this.evaluationModel.aggregate<{
          _id: null;
          moyenneAcademique: number;
          nbEvaluations: number;
          nbReussites: number;
        }>([
          { $match: { ecoleId: schoolObjectId, anneeScol: periode } },
          {
            $group: {
              _id: null,
              moyenneAcademique: {
                $avg: { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
              },
              nbEvaluations: { $sum: 1 },
              nbReussites: {
                $sum: {
                  $cond: [
                    {
                      $gte: [
                        { $multiply: [{ $divide: ['$note', '$bareme'] }, 20] },
                        10,
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ]),
        this.fraisModel.aggregate<{
          _id: string;
          count: number;
          totalDu: number;
          totalPaye: number;
        }>([
          { $match: { ecoleId: schoolObjectId, anneeScol: periode } },
          {
            $group: {
              _id: '$statut',
              count: { $sum: 1 },
              totalDu: { $sum: '$montantDu' },
              totalPaye: { $sum: '$montantPaye' },
            },
          },
        ]),
      ]);

    const perf = perfAgg[0] ?? null;
    const finance = {
      IMPAYE: { count: 0, totalDu: 0, totalPaye: 0 },
      PARTIEL: { count: 0, totalDu: 0, totalPaye: 0 },
      SOLDE: { count: 0, totalDu: 0, totalPaye: 0 },
    };

    for (const row of financeAgg) {
      if (row._id in finance) {
        finance[row._id as keyof typeof finance] = {
          count: row.count,
          totalDu: row.totalDu,
          totalPaye: row.totalPaye,
        };
      }
    }

    const totalDu = Object.values(finance).reduce(
      (sum, row) => sum + row.totalDu,
      0,
    );
    const totalEncaisse = Object.values(finance).reduce(
      (sum, row) => sum + row.totalPaye,
      0,
    );
    const tauxRecouvrement =
      totalDu > 0 ? Math.round((totalEncaisse / totalDu) * 100) : 0;
    const resteDu = Math.max(0, totalDu - totalEncaisse);
    const tauxReussite =
      perf && perf.nbEvaluations > 0
        ? Math.round((perf.nbReussites / perf.nbEvaluations) * 100)
        : null;

    return {
      ecoleId,
      anneeScol: periode,
      structure: {
        nom: school.nom,
        ville: school.ville,
        statut: school.statut,
        adminCompteActif: school.adminCompteActif,
      },
      effectifs: {
        elevesActifs: nbEleves,
        utilisateurs: nbUtilisateurs,
        enseignants: nbEnseignants,
      },
      performance: {
        moyenneAcademique: perf
          ? Math.round(perf.moyenneAcademique * 100) / 100
          : null,
        nbEvaluations: perf?.nbEvaluations ?? 0,
        tauxReussite,
      },
      solvabilite: {
        totalDu,
        totalEncaisse,
        resteDu,
        tauxRecouvrement,
        impayes: finance.IMPAYE.count,
        partiels: finance.PARTIEL.count,
        soldes: finance.SOLDE.count,
      },
    };
  }

  /** Écoles dont le trial expire bientôt — pour déclencher les relances */
  async getTrialsExpirantAvant(date: Date): Promise<SchoolDocument[]> {
    return this.schoolModel
      .find({
        statut: 'trial',
        trialEndsAt: { $lte: date },
        adminCompteActif: true,
      })
      .lean()
      .exec();
  }
}
