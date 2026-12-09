import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import {
  Subscription,
  SubscriptionDocument,
  PlanAbonnement,
  PLANS,
} from './subscription.schema';
import { Payment, PaymentDocument } from './payment.schema';
import { CinetPayService } from './cinetpay.service';
import { FacturesService } from './factures.service';
import { SchoolsService } from '../schools/schools.service';
import { MailService } from '../mail/mail.service';

export interface AdminSubscriptionRow {
  ecoleId: string;
  nom: string;
  ville: string;
  statutEcole: string;
  abonnement: {
    plan: PlanAbonnement;
    statut: string;
    montant: number;
    dateDebut: Date | null;
    dateFin: Date | null;
  } | null;
}

export interface AdminSubscriptionsOverview {
  stats: {
    totalEcoles: number;
    abonnementsActifs: number;
    sansAbonnement: number;
    expirentSousSeptJours: number;
    mrrEstime: number;
    revenuNormalise30Jours: number;
    encaissementsConfirmes: number;
    generatedAt: string;
    definition: string;
    parPlan: { standard: number; premium: number };
  };
  ecoles: AdminSubscriptionRow[];
}

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    private readonly cinetpay: CinetPayService,
    private readonly factures: FacturesService,
    private readonly schools: SchoolsService,
    private readonly mail: MailService,
  ) {}

  // ── Initier un paiement ─────────────────────────────────────────────────
  async initierPaiement(
    ecoleId: string,
    plan: 'standard' | 'premium',
  ): Promise<{ paymentUrl: string; transactionId: string }> {
    const planConfig = PLANS[plan];
    if (!planConfig) throw new BadRequestException('Plan invalide');

    const school = await this.schools.findById(ecoleId);

    const subscription = await this.subscriptionModel.create({
      ecoleId,
      plan,
      statut: 'pending',
      montant: planConfig.montant,
    });

    const transactionId = randomUUID();

    await this.paymentModel.create({
      ecoleId,
      subscriptionId: subscription._id,
      cinetpayTransId: transactionId,
      statut: 'pending',
      montant: planConfig.montant,
    });

    await this.subscriptionModel.findByIdAndUpdate(subscription._id, {
      cinetpayTransId: transactionId,
    });

    const result = await this.cinetpay.initierPaiement({
      transactionId,
      montant: planConfig.montant,
      devise: 'XOF',
      description: `Abonnement DONISO ${planConfig.label} — ${school.nom}`,
      nomClient: school.nom,
      emailClient: school.adminEmail,
    });

    return result;
  }

  // ── Confirmer via webhook CinetPay ─────────────────────────────────────
  async confirmerWebhook(
    transactionId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const found = await this.paymentModel.findOne({
      cinetpayTransId: transactionId,
    });
    if (!found) return;
    return this.schools.withCommercialLock(found.ecoleId, () =>
      this.confirmPaymentLocked(transactionId, payload),
    );
  }

  private async confirmPaymentLocked(
    transactionId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const payment = await this.paymentModel.findOne({
      cinetpayTransId: transactionId,
    });
    if (!payment) {
      this.logger.warn(
        `Webhook reçu pour transactionId inconnu: ${transactionId}`,
      );
      return;
    }

    // Idempotence : CinetPay peut rejouer un IPN déjà traité (retry réseau).
    // Sans cette garde, chaque rejeu repousserait dateFin d'un mois de plus
    // et renverrait facture + email — des mois d'abonnement non payés.
    if (payment.statut !== 'pending') {
      this.logger.log(
        `Webhook déjà traité pour ${transactionId} (statut=${payment.statut}), ignoré`,
      );
      return;
    }

    await this.paymentModel.findByIdAndUpdate(payment._id, {
      webhookPayload: payload,
    });

    // Vérification auprès de CinetPay (ne pas faire confiance au seul webhook)
    let status: string;
    try {
      const check = await this.cinetpay.verifierPaiement(transactionId);
      status = check.status;
    } catch (err) {
      this.logger.error(
        `Erreur vérification CinetPay: ${(err as Error).message}`,
      );
      await this.paymentModel.findByIdAndUpdate(payment._id, {
        statut: 'failed',
      });
      return;
    }

    if (status !== 'ACCEPTED') {
      await this.paymentModel.findByIdAndUpdate(payment._id, {
        statut: status === 'CANCELLED' ? 'cancelled' : 'failed',
      });
      await this.subscriptionModel.findByIdAndUpdate(payment.subscriptionId, {
        statut: 'cancelled',
      });
      return;
    }

    // Paiement confirmé — activer l'abonnement
    const now = new Date();
    const dernier = await this.subscriptionModel
      .findOne({
        ecoleId: payment.ecoleId,
        statut: 'active',
        dateFin: { $gt: now },
      })
      .sort({ dateFin: -1 })
      .exec();
    const debut = dernier?.dateFin ?? now;
    const dateFin = new Date(debut.getTime() + 30 * 86_400_000);
    const numeroFacture = `FAC-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${transactionId.slice(0, 8).toUpperCase()}`;

    const subscription = await this.subscriptionModel
      .findByIdAndUpdate(
        payment.subscriptionId,
        { statut: 'active', dateDebut: debut, dateFin, warningsSent: [] },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();

    await this.paymentModel.findByIdAndUpdate(payment._id, {
      statut: 'success',
    });

    if (!subscription) {
      this.logger.error(`Subscription introuvable pour payment ${payment._id}`);
      return;
    }

    const school = await this.schools.findById(subscription.ecoleId);

    // PDF facture
    try {
      const facturePath = await this.factures.genererEtStocker(
        school,
        subscription as SubscriptionDocument,
        numeroFacture,
      );
      await this.subscriptionModel.findByIdAndUpdate(subscription._id, {
        facturePath,
      });
    } catch (err) {
      this.logger.error(`Erreur génération facture: ${(err as Error).message}`);
    }

    // Email de confirmation
    await this.mail.sendPaiementConfirme({
      to: school.adminEmail,
      nomEcole: school.nom,
      plan: PLANS[subscription.plan].label,
      montant: subscription.montant,
      dateFin,
      numeroFacture,
    });

    // Activer l'école si elle était suspendue
    await this.schools.activateAfterPayment(school._id.toString());
  }

  // ── Statut abonnement courant ──────────────────────────────────────────
  async getStatut(ecoleId: string): Promise<SubscriptionDocument | null> {
    return this.subscriptionModel
      .findOne({
        ecoleId,
        statut: 'active',
        dateDebut: { $lte: new Date() },
        dateFin: { $gt: new Date() },
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  // ── Historique paiements ───────────────────────────────────────────────
  async getHistorique(ecoleId: string): Promise<PaymentDocument[]> {
    return this.paymentModel
      .find({ ecoleId })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  // ── Pour le cron d'expiration ──────────────────────────────────────────
  async getAbonnementsActifsExpirantAvant(
    date: Date,
  ): Promise<SubscriptionDocument[]> {
    return this.subscriptionModel
      .find({ statut: 'active', dateFin: { $lte: date } })
      .lean()
      .exec();
  }

  async marquerWarningEnvoye(
    subscriptionId: string,
    jour: number,
  ): Promise<void> {
    await this.subscriptionModel.findByIdAndUpdate(subscriptionId, {
      $addToSet: { warningsSent: jour },
    });
  }

  async expirer(subscriptionId: string): Promise<void> {
    await this.subscriptionModel.updateOne(
      { _id: subscriptionId, statut: 'active' },
      { $set: { statut: 'expired' } },
    );
  }

  // ── Pilotage super-admin ─────────────────────────────────────────────────

  /**
   * Vue consolidée des abonnements pour la console supervision : dernier
   * abonnement connu par établissement + statistiques agrégées (MRR
   * estimé, répartition par plan, échéances proches).
   */
  async getVueGlobale(): Promise<AdminSubscriptionsOverview> {
    const [schools, allSubs] = await Promise.all([
      this.schools.findAll(),
      this.subscriptionModel.find().sort({ createdAt: -1 }).lean().exec(),
    ]);

    const latestByEcole = new Map<string, SubscriptionDocument>();
    const now = new Date();
    const effective = allSubs.filter(
      (s) =>
        s.statut === 'active' &&
        s.dateDebut &&
        s.dateDebut <= now &&
        s.dateFin &&
        s.dateFin > now,
    );
    const ordered = [...effective, ...allSubs];
    for (const sub of ordered) {
      const key = sub.ecoleId.toString();
      if (!latestByEcole.has(key)) latestByEcole.set(key, sub);
    }

    const ecoles: AdminSubscriptionRow[] = schools
      .filter((s) => !s.isDemo)
      .map((school) => {
        const ecoleId = school._id.toString();
        const sub = latestByEcole.get(ecoleId) ?? null;
        return {
          ecoleId,
          nom: school.nom,
          ville: school.ville,
          statutEcole: school.statut,
          abonnement: sub
            ? {
                plan: sub.plan,
                statut: sub.statut,
                montant: sub.montant,
                dateDebut: sub.dateDebut,
                dateFin: sub.dateFin,
              }
            : null,
        };
      });

    const dansSeptJours = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const actifs = ecoles.filter(
      (e) =>
        e.abonnement?.statut === 'active' &&
        e.abonnement.dateDebut &&
        e.abonnement.dateDebut <= now &&
        e.abonnement.dateFin &&
        e.abonnement.dateFin > now,
    );
    const expirentSousSeptJours = actifs.filter(
      (e) =>
        e.abonnement?.dateFin &&
        new Date(e.abonnement.dateFin) >= now &&
        new Date(e.abonnement.dateFin) <= dansSeptJours,
    ).length;

    const validSchoolIds = ecoles.map((e) => e.ecoleId);
    const payments = await this.paymentModel
      .find({ statut: 'success', ecoleId: { $in: validSchoolIds } })
      .lean()
      .exec();
    const revenuNormalise30Jours = Math.round(
      actifs.reduce((sum, e) => {
        const a = e.abonnement!;
        const days =
          (new Date(a.dateFin!).getTime() - new Date(a.dateDebut!).getTime()) /
          86_400_000;
        return sum + (days > 0 ? (a.montant * 30) / days : 0);
      }, 0),
    );
    return {
      stats: {
        generatedAt: now.toISOString(),
        definition:
          'Couverture effective à la date de calcul ; démonstrations exclues. Revenu normalisé sur 30 jours, sans engagement de récurrence. Encaissements confirmés cumulés.',
        revenuNormalise30Jours,
        encaissementsConfirmes: payments.reduce((sum, p) => sum + p.montant, 0),
        totalEcoles: ecoles.length,
        abonnementsActifs: actifs.length,
        sansAbonnement: ecoles.filter((e) => !e.abonnement).length,
        expirentSousSeptJours,
        mrrEstime: revenuNormalise30Jours,
        parPlan: {
          standard: actifs.filter((e) => e.abonnement?.plan === 'standard')
            .length,
          premium: actifs.filter((e) => e.abonnement?.plan === 'premium')
            .length,
        },
      },
      ecoles,
    };
  }

  /**
   * Octroi manuel d'un abonnement par le SUPER_ADMIN, hors flux CinetPay
   * (partenariat, pilote gratuit, régularisation). Réactive l'école si elle
   * était suspendue.
   */
  async accorderManuel(
    ecoleId: string,
    plan: PlanAbonnement,
    dureeJours: number,
    montant?: number,
  ): Promise<SubscriptionDocument> {
    const planConfig = PLANS[plan];
    if (!planConfig) throw new BadRequestException('Plan invalide');

    if (
      !Number.isInteger(dureeJours) ||
      dureeJours < 1 ||
      dureeJours > 3650 ||
      (montant !== undefined && (!Number.isFinite(montant) || montant < 0))
    )
      throw new BadRequestException('Durée ou montant invalide');
    return this.schools.withCommercialLock(ecoleId, async () => {
      await this.schools.findById(ecoleId);
      const now = new Date();
      const dernier = await this.subscriptionModel
        .findOne({ ecoleId, statut: 'active', dateFin: { $gt: now } })
        .sort({ dateFin: -1 })
        .exec();
      const debut = dernier?.dateFin ?? now;
      const subscription = await this.subscriptionModel.create({
        ecoleId,
        plan,
        statut: 'active',
        montant: montant ?? planConfig.montant,
        dateDebut: debut,
        dateFin: new Date(debut.getTime() + dureeJours * 86_400_000),
        warningsSent: [],
      });
      await this.schools.activateAfterPayment(ecoleId);
      return subscription;
    });
  }

  /** Expiration sous le même verrou que les renouvellements. */
  async expireCoverage(subscription: SubscriptionDocument): Promise<boolean> {
    return this.schools.withCommercialLock(subscription.ecoleId, async () => {
      await this.expirer(subscription._id.toString());
      if (await this.getStatut(subscription.ecoleId)) return false;
      const school = await this.schools.findById(subscription.ecoleId);
      if (school.statut === 'trial' && school.trialEndsAt > new Date())
        return false;
      return this.schools.suspendForBilling(subscription.ecoleId);
    });
  }

  async expireTrialCoverage(ecoleId: string): Promise<void> {
    await this.schools.withCommercialLock(ecoleId, async () => {
      const school = await this.schools.findById(ecoleId);
      if (school.statut !== 'trial' || school.trialEndsAt > new Date()) return;
      if (await this.getStatut(ecoleId))
        await this.schools.activateAfterPayment(ecoleId);
      else await this.schools.suspendForBilling(ecoleId);
    });
  }

  async getLatestCoverageEnd(ecoleId: string): Promise<Date | null> {
    const sub = await this.subscriptionModel
      .findOne({ ecoleId, statut: 'active', dateFin: { $gt: new Date() } })
      .sort({ dateFin: -1 })
      .exec();
    return sub?.dateFin ?? null;
  }

  async claimWarning(subscriptionId: string, jours: number): Promise<boolean> {
    const key = `warningLeases.${jours}`;
    const result = await this.subscriptionModel.updateOne(
      {
        _id: subscriptionId,
        statut: 'active',
        warningsSent: { $ne: jours },
        $or: [{ [key]: null }, { [key]: { $lte: new Date() } }],
      },
      { $set: { [key]: new Date(Date.now() + 120_000) } },
    );
    return result.modifiedCount === 1;
  }

  async releaseWarning(subscriptionId: string, jours: number): Promise<void> {
    await this.subscriptionModel.updateOne(
      { _id: subscriptionId },
      { $unset: { [`warningLeases.${jours}`]: '' } },
    );
  }

  /** Annulation manuelle de l'abonnement actif d'un établissement. */
  async annulerManuel(
    ecoleId: string,
  ): Promise<{ ecoleId: string; statut: 'cancelled' }> {
    return this.schools.withCommercialLock(ecoleId, async () => {
      const result = await this.subscriptionModel.updateMany(
        { ecoleId, statut: 'active' },
        { $set: { statut: 'cancelled' } },
      );
      if (!result.modifiedCount)
        throw new NotFoundException(
          'Aucun abonnement actif pour cet établissement.',
        );
      const school = await this.schools.findById(ecoleId);
      if (!(school.statut === 'trial' && school.trialEndsAt > new Date()))
        await this.schools.suspendForBilling(ecoleId);
      return { ecoleId, statut: 'cancelled' as const };
    });
  }
}
