import { FinancesDossierService } from './finances-dossier.service';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import {
  DossierScolarite,
  DossierScolariteDocument,
} from './dossier-scolarite.schema';
import { User, UserDocument } from '../auth/user.schema';
import { Role } from '../common/enums/roles.enum';
import {
  NotificationBusinessEventType,
  NotificationRulesService,
} from '../notifications/notification-rules.service';
import { NotificationsFamilleService } from './notifications-famille.service';

/** Ancienneté d'un dossier accepté impayé avant la première relance. */
export const DELAI_RELANCE_JOURS = 15;

/** Intervalle minimal entre deux relances d'une même famille. */
export const INTERVALLE_RELANCE_JOURS = 15;

/**
 * Relance des dossiers acceptés dont les frais d'inscription n'ont pas été
 * versés.
 *
 * Un dossier accepté sous réserve de paiement pouvait rester en l'état
 * indéfiniment : la place est retenue, la classe se remplit, et personne ne
 * rappelle rien à la famille. C'est précisément le trou que le point de
 * complétude « premier versement » rend visible sans le combler — il informe
 * qui ouvre le dossier, il n'atteint pas qui ne l'ouvre pas.
 *
 * Deux destinataires, deux logiques :
 *  - la FAMILLE reçoit un courriel, au plus une fois tous les quinze jours ;
 *  - la DIRECTION reçoit UNE notification récapitulative par école, et non
 *    une par dossier : trente alertes le même matin ne se lisent pas.
 */
@Injectable()
export class RelancesInscriptionService {
  private readonly logger = new Logger(RelancesInscriptionService.name);

  constructor(
    @InjectModel(DossierScolarite.name)
    private readonly dossierModel: Model<DossierScolariteDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly notificationsFamille: NotificationsFamilleService,
    private readonly notificationRules: NotificationRulesService,
    private readonly finances: FinancesDossierService,
  ) {}

  /**
   * Lundi 9 h, heure d'Abidjan.
   *
   * Décalé d'une heure des rappels d'impayés de scolarité : deux campagnes de
   * courriels simultanées se font concurrence dans la même boîte, et la
   * seconde se lit comme du bruit.
   */
  @Cron('0 9 * * 1', { timeZone: 'Africa/Abidjan' })
  async relancesHebdomadaires(): Promise<void> {
    this.logger.log('Relances des frais d’inscription — démarrage');
    try {
      const ecoles = await this.dossierModel.distinct('ecoleId', {
        statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
      });
      for (const ecoleId of ecoles) {
        await this.relancerEcole(new Types.ObjectId(String(ecoleId))).catch(
          (erreur) =>
            this.logger.error(
              `Relances échouées pour l'école ${String(ecoleId)} : ${String(erreur)}`,
            ),
        );
      }
    } catch (erreur) {
      this.logger.error(`Relances interrompues : ${String(erreur)}`);
    }
    this.logger.log('Relances des frais d’inscription — terminé');
  }

  /**
   * Relance une école, et rend le compte de ce qui est parti.
   *
   * Publique pour être déclenchable à la main depuis la direction — un cron
   * qu'on ne peut pas rejouer est un cron qu'on ne peut pas déboguer.
   */
  async relancerEcole(
    ecoleId: Types.ObjectId,
    filtres: {
      anneeScol?: string;
      typeDemande?: 'INSCRIPTION' | 'REINSCRIPTION';
    } = {},
  ): Promise<{
    dossiers: number;
    famillesRelancees: number;
  }> {
    const seuil = new Date(
      Date.now() - DELAI_RELANCE_JOURS * 24 * 60 * 60 * 1000,
    );

    const dossiers = await this.dossierModel
      .find({
        ecoleId,
        statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT',
        ...(filtres.anneeScol ? { anneeScol: filtres.anneeScol } : {}),
        ...(filtres.typeDemande ? { typeDemande: filtres.typeDemande } : {}),
        // Aucun versement encaissé : le point de complétude est bloquant.
        $or: [
          { 'financier.premierVersement': null },
          { 'financier.premierVersement': { $exists: false } },
        ],
        justificatifsVersement: { $not: { $elemMatch: { motifRefus: null } } },
        updatedAt: { $lt: seuil },
      })
      .select(
        '_id ecoleId niveauDemande numeroDossier anneeScol typeDemande campagneId notificationsFamille enfant',
      )
      .lean()
      .exec();

    if (dossiers.length === 0) return { dossiers: 0, famillesRelancees: 0 };

    let famillesRelancees = 0;
    let enAttente = 0;
    for (const dossier of dossiers) {
      const montant = await this.finances.montantAttendu(dossier);
      if (montant === 0) continue;
      enAttente += 1;
      if (RelancesInscriptionService.relanceRecente(dossier)) continue;
      const { envoyes } = await this.notificationsFamille.relancerPaiement(
        dossier._id,
        montant,
      );
      if (envoyes > 0) famillesRelancees += 1;
    }

    if (enAttente) await this.recapitulerALaDirection(ecoleId, enAttente);
    return { dossiers: enAttente, famillesRelancees };
  }

  /**
   * Une famille déjà relancée récemment ne l'est pas deux fois.
   *
   * La trace vit sur le dossier — c'est elle que la direction lit avant de
   * décrocher son téléphone, et c'est donc elle qui fait foi ici plutôt qu'un
   * compteur tenu à part, qui divergerait.
   */
  private static relanceRecente(dossier: {
    notificationsFamille?: Array<{
      moment: string;
      le?: Date;
      succes: boolean;
    }>;
  }): boolean {
    const limite = Date.now() - INTERVALLE_RELANCE_JOURS * 24 * 60 * 60 * 1000;
    return (dossier.notificationsFamille ?? []).some(
      (trace) =>
        trace.moment === 'RELANCE_PAIEMENT' &&
        trace.succes &&
        (trace.le ? new Date(trace.le).getTime() : 0) > limite,
    );
  }

  /**
   * Une seule notification par école, avec le compte.
   *
   * Une par dossier aurait produit trente alertes le même matin — c'est-à-dire
   * aucune information, et un écran de notifications que la direction cesse
   * d'ouvrir.
   */
  private async recapitulerALaDirection(
    ecoleId: Types.ObjectId,
    nombre: number,
  ): Promise<void> {
    try {
      const direction = await this.userModel
        .find({
          ecoleId: ecoleId.toString(),
          roles: { $in: [Role.DIRECTEUR, Role.ADMIN] },
        })
        .select('_id')
        .lean()
        .exec();
      if (direction.length === 0) return;

      const jour = new Date().toISOString().slice(0, 10);
      await this.notificationRules.dispatch({
        ecoleId: ecoleId.toString(),
        eventId: `relance-frais-inscription:${ecoleId.toString()}:${jour}`,
        type: NotificationBusinessEventType.DOSSIER_MODIFIE_FAMILLE,
        recipients: { directionAdmins: direction.map((u) => u._id.toString()) },
        message:
          `${nombre} dossier${nombre > 1 ? 's' : ''} accepté${nombre > 1 ? 's' : ''} ` +
          `depuis plus de ${DELAI_RELANCE_JOURS} jours sans versement enregistré. ` +
          'Les familles concernées ont été relancées par courriel.',
      });
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : String(erreur);
      this.logger.warn(
        `Récapitulatif de relances non envoyé pour l'école ${ecoleId.toString()} : ${message}`,
      );
    }
  }
}
