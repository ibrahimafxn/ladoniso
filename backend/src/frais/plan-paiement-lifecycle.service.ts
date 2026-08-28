import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import {
  EngagementFinancier,
  EngagementFinancierDocument,
} from './engagement-financier.schema';
import {
  GrilleTarifaire,
  GrilleTarifaireDocument,
} from './grille-tarifaire.schema';
import { Frais, FraisDocument } from './frais.schema';
import { Paiement, PaiementDocument } from './paiement.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from '../inscriptions/dossier-scolarite.schema';
import { calculerEcheancierLadoniso } from './tarification-ladoniso';

export type ResultatBasculePlan =
  | { etat: 'AUCUN' | 'ANNEE_INACTIVE' }
  | { etat: 'CONFIGURATION'; message: string }
  | { etat: 'BLOQUE'; message: string }
  | {
      etat: 'BASCULE';
      engagementId: string;
      ancienPlan: 'TRIMESTRIEL' | 'ANNUEL';
      creditRepris: number;
      creditRestant: number;
    };

export function dateAbidjan(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Abidjan',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function dateLimiteDepassee(
  dateEcheance: Date | null | undefined,
  maintenant = new Date(),
): boolean {
  if (!dateEcheance) return false;
  return dateEcheance.toISOString().slice(0, 10) < dateAbidjan(maintenant);
}

export function repartirCredit<T extends { code: string; montantNet: number }>(
  lignes: T[],
  credit: number,
) {
  let restant = Math.max(0, credit);
  let repris = 0;
  const result = lignes.map((ligne) => {
    const montant = Math.max(0, ligne.montantNet);
    const creditReprise = Math.min(restant, montant);
    restant -= creditReprise;
    repris += creditReprise;
    return {
      ...ligne,
      creditReprise,
      montantAPayer: Math.max(0, montant - creditReprise),
    };
  });
  return { lignes: result, creditRestant: restant, creditRepris: repris };
}

@Injectable()
export class PlanPaiementLifecycleService {
  private readonly logger = new Logger(PlanPaiementLifecycleService.name);

  constructor(
    @InjectModel(EngagementFinancier.name)
    private readonly engagementModel: Model<EngagementFinancierDocument>,
    @InjectModel(GrilleTarifaire.name)
    private readonly grilleModel: Model<GrilleTarifaireDocument>,
    @InjectModel(Frais.name) private readonly fraisModel: Model<FraisDocument>,
    @InjectModel(Paiement.name)
    private readonly paiementModel: Model<PaiementDocument>,
    @InjectModel(School.name)
    private readonly schoolModel: Model<SchoolDocument>,
    @InjectModel(DossierScolarite.name)
    private readonly dossierModel: Model<DossierScolariteDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async verifierAvantPaiement(
    ecoleId: string,
    fraisIds: string[],
  ): Promise<void> {
    const ids = fraisIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (!ids.length) return;
    const frais = await this.fraisModel
      .find({
        _id: { $in: ids },
        ecoleId: new Types.ObjectId(ecoleId),
        engagementId: { $type: 'objectId' },
      })
      .select('engagementId')
      .lean()
      .exec();
    const engagements = [
      ...new Set(
        frais
          .map((f) => f.engagementId?.toString())
          .filter((id): id is string => !!id),
      ),
    ];

    for (const engagementId of engagements) {
      const r = await this.basculerSiNecessaire(ecoleId, engagementId);
      if (r.etat === 'BASCULE') {
        throw new ConflictException({
          code: 'PLAN_PAIEMENT_RECALCULE',
          message:
            'Le délai du tarif préférentiel est dépassé. Le plan a été recalculé au tarif mensuel. Rechargez les frais avant de payer.',
          engagementId,
          ancienPlan: r.ancienPlan,
          nouveauPlan: 'MENSUEL',
        });
      }
      if (r.etat === 'BLOQUE') {
        throw new ConflictException({
          code: 'PLAN_PAIEMENT_EN_ATTENTE',
          message: r.message,
          engagementId,
        });
      }
      if (r.etat === 'CONFIGURATION') {
        throw new ConflictException({
          code: 'ANNEE_SCOLAIRE_ACTIVE_REQUISE',
          message: r.message,
          engagementId,
        });
      }
    }
  }

  @Cron('5 * * * *')
  async appliquerRetardsAutomatiques(): Promise<void> {
    const ecoles = await this.schoolModel
      .find({ anneeScolaireActive: { $type: 'string' } })
      .select('_id anneeScolaireActive')
      .lean()
      .exec();
    for (const ecole of ecoles) {
      const annee = ecole.anneeScolaireActive?.trim();
      if (!annee) continue;
      const engagements = await this.engagementModel
        .find({
          ecoleId: ecole._id,
          anneeScol: annee,
          statut: 'GENERE',
          planPaiement: { $in: ['TRIMESTRIEL', 'ANNUEL'] },
        })
        .select('_id')
        .lean()
        .exec();
      for (const engagement of engagements) {
        try {
          const r = await this.basculerSiNecessaire(
            ecole._id.toString(),
            engagement._id.toString(),
          );
          if (r.etat === 'BASCULE') {
            this.logger.warn(
              `Engagement ${engagement._id.toString()} : ${r.ancienPlan} → MENSUEL, crédit repris ${r.creditRepris} FCFA`,
            );
          }
        } catch (error) {
          this.logger.error(
            `Bascule automatique impossible pour ${engagement._id.toString()}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
  }

  async basculerSiNecessaire(
    ecoleId: string,
    engagementId: string,
    maintenant = new Date(),
  ): Promise<ResultatBasculePlan> {
    if (
      !Types.ObjectId.isValid(ecoleId) ||
      !Types.ObjectId.isValid(engagementId)
    )
      return { etat: 'AUCUN' };
    const ecoleObjectId = new Types.ObjectId(ecoleId);
    const engagementObjectId = new Types.ObjectId(engagementId);
    const session = await this.connection.startSession();
    let resultat: ResultatBasculePlan = { etat: 'AUCUN' };

    try {
      await session.withTransaction(async () => {
        const engagement = await this.engagementModel
          .findOne({
            _id: engagementObjectId,
            ecoleId: ecoleObjectId,
            statut: 'GENERE',
          })
          .session(session)
          .exec();
        if (
          !engagement ||
          !['TRIMESTRIEL', 'ANNUEL'].includes(engagement.planPaiement)
        ) {
          resultat = { etat: 'AUCUN' };
          return;
        }

        const frais = await this.fraisModel
          .find({ ecoleId: ecoleObjectId, engagementId: engagement._id })
          .session(session)
          .exec();
        const echeance = frais
          .filter(
            (f) =>
              f.type === 'MENSUALITE' &&
              f.statut !== 'SOLDE' &&
              dateLimiteDepassee(f.dateEcheance, maintenant),
          )
          .sort(
            (a, b) =>
              (a.dateEcheance?.getTime() ?? Number.MAX_SAFE_INTEGER) -
              (b.dateEcheance?.getTime() ?? Number.MAX_SAFE_INTEGER),
          )[0];
        if (!echeance) {
          resultat = { etat: 'AUCUN' };
          return;
        }

        const ecole = await this.schoolModel
          .findById(ecoleObjectId)
          .select('anneeScolaireActive')
          .session(session)
          .lean()
          .exec();
        if (!ecole?.anneeScolaireActive?.trim()) {
          resultat = {
            etat: 'CONFIGURATION',
            message:
              "L'année scolaire active n'est pas configurée. Le tarif préférentiel expiré est bloqué par sécurité.",
          };
          return;
        }
        if (ecole.anneeScolaireActive.trim() !== engagement.anneeScol) {
          resultat = { etat: 'ANNEE_INACTIVE' };
          return;
        }
        if (frais.some((f) => !!f.verrouPaiementId)) {
          resultat = {
            etat: 'BLOQUE',
            message:
              'Une transaction en ligne est encore en cours sur cet engagement. Aucun nouveau paiement ne peut être lancé avant son issue.',
          };
          return;
        }

        const grille = await this.grilleModel
          .findOne({
            _id: engagement.grilleTarifaireId,
            ecoleId: ecoleObjectId,
            version: engagement.grilleVersion,
          })
          .session(session)
          .lean()
          .exec();
        if (!grille)
          throw new Error(
            `Grille versionnée ${engagement.grilleVersion} introuvable`,
          );

        const avaitRemiseFratrie = engagement.echeancier.some((ligne) =>
          (ligne.remises ?? []).some((r) => r.type === 'FRATRIE'),
        );
        const seuilFratrie = grille.regles?.remiseFratrie?.seuilEnfants ?? 2;
        const mensuel = calculerEcheancierLadoniso(grille, {
          anneeScol: engagement.anneeScol,
          typeDemande: engagement.typeDemande,
          niveauCode: engagement.niveauCode,
          formule: engagement.formule,
          planPaiement: 'MENSUEL',
          nombreEnfantsFoyerInscrits: avaitRemiseFratrie ? seuilFratrie : 1,
          dateInscription: engagement.signature?.signeLe ?? maintenant,
        });

        const anciens = frais.filter((f) => f.type === 'MENSUALITE');
        const anciensIds = anciens.map((f) => f._id);
        const paiements = anciensIds.length
          ? await this.paiementModel
              .find({
                ecoleId: ecoleObjectId,
                fraisId: { $in: anciensIds },
                $or: [{ statut: 'CONFIRME' }, { statut: { $exists: false } }],
              })
              .session(session)
              .lean()
              .exec()
          : [];
        const dejaPayeScolarite = paiements.reduce(
          (sum, p) => sum + p.montant,
          0,
        );
        const creditAvant = Math.max(0, engagement.creditDisponible ?? 0);
        const repartition = repartirCredit(
          mensuel.lignes.filter((l) => l.typeFrais === 'MENSUALITE'),
          dejaPayeScolarite + creditAvant,
        );
        const motif = `Échéance ${echeance.echeanceCode ?? echeance.libelle} non soldée au ${dateAbidjan(maintenant)} : perte du tarif préférentiel.`;

        for (const ancien of anciens) {
          ancien.montantDu = ancien.montantPaye;
          ancien.statut = 'SOLDE';
          ancien.cloturePlanLe = maintenant;
          ancien.cloturePlanMotif = motif;
          await ancien.save({ session });
        }

        const droit = frais.find((f) => f.echeanceCode === 'DROITS_ENTREE');
        if (droit) {
          droit.planPaiement = 'MENSUEL';
          await droit.save({ session });
        }

        const nouveaux = await this.fraisModel.create(
          repartition.lignes.map((ligne) => ({
            ecoleId: ecoleObjectId,
            eleveId: engagement.eleveId,
            libelle: ligne.libelle,
            type: ligne.typeFrais,
            montantDu: ligne.montantAPayer,
            montantPaye: 0,
            statut: ligne.montantAPayer <= 0 ? 'SOLDE' : 'IMPAYE',
            anneeScol: engagement.anneeScol,
            dateEcheance: ligne.dateEcheance,
            engagementId: engagement._id,
            dossierId: engagement.dossierId ?? null,
            foyerId: engagement.foyerId ?? null,
            grilleTarifaireId: engagement.grilleTarifaireId,
            echeanceCode: ligne.code,
            planPaiement: 'MENSUEL',
            creditReprise: ligne.creditReprise,
            remisesAppliquees: ligne.remises,
            source: 'ENGAGEMENT_FINANCIER',
            periodeDebut: ligne.periodeDebut,
            periodeFin: ligne.periodeFin,
          })),
          { session, ordered: true },
        );

        const fraisParCode = new Map(
          nouveaux.map((f) => [f.echeanceCode, f._id]),
        );
        const ligneDroit = engagement.echeancier.find(
          (l) => l.code === 'DROITS_ENTREE',
        );
        const echeancierAvant = engagement.echeancier.map(
          (l) => (l as any).toObject?.() ?? { ...(l as any) },
        );
        const ancienPlan = engagement.planPaiement as 'TRIMESTRIEL' | 'ANNUEL';
        const totalNetAvant = engagement.totalNet;

        engagement.planPaiementInitial =
          engagement.planPaiementInitial ?? ancienPlan;
        engagement.planPaiement = 'MENSUEL';
        engagement.creditDisponible = repartition.creditRestant;
        engagement.totalCreditsRepris =
          (engagement.totalCreditsRepris ?? 0) + repartition.creditRepris;
        engagement.totalBrut = mensuel.totalBrut;
        engagement.totalRemises = mensuel.totalRemises;
        engagement.totalNet = mensuel.totalNet;
        engagement.echeancier = [
          ...(ligneDroit
            ? [
                {
                  ...((ligneDroit as any).toObject?.() ?? (ligneDroit as any)),
                  genererFrais: true,
                  fraisId: droit?._id ?? ligneDroit.fraisId,
                  creditReprise: 0,
                  montantAPayer: ligneDroit.montantNet,
                },
              ]
            : []),
          ...repartition.lignes.map((ligne) => ({
            ...ligne,
            genererFrais: true,
            fraisId: fraisParCode.get(ligne.code) ?? null,
          })),
        ] as typeof engagement.echeancier;
        engagement.historiquePlans.push({
          ancienPlan,
          nouveauPlan: 'MENSUEL',
          motif,
          echeanceDeclencheuse: echeance.echeanceCode ?? echeance.libelle,
          dateEcheanceDeclencheuse: echeance.dateEcheance ?? null,
          creditRepris: repartition.creditRepris,
          creditRestant: repartition.creditRestant,
          totalNetAvant,
          totalNetApres: mensuel.totalNet,
          echeancierAvant,
          le: maintenant,
          par: 'SYSTEME',
        } as any);
        await engagement.save({ session });

        if (engagement.dossierId) {
          await this.dossierModel
            .updateOne(
              { _id: engagement.dossierId, ecoleId: ecoleObjectId },
              {
                $set: {
                  'financier.modePaiement': 'mensuel',
                  'financier.synchronisationFinanciereRequise': false,
                },
              },
              { session },
            )
            .exec();
        }

        resultat = {
          etat: 'BASCULE',
          engagementId: engagement._id.toString(),
          ancienPlan,
          creditRepris: repartition.creditRepris,
          creditRestant: repartition.creditRestant,
        };
      });
      return resultat;
    } finally {
      await session.endSession();
    }
  }
}
