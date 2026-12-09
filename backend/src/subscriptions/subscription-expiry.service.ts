import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SubscriptionsService } from './subscriptions.service';
import { SchoolsService } from '../schools/schools.service';
import { MailService } from '../mail/mail.service';
import { PLANS } from './subscription.schema';
import type { SubscriptionDocument } from './subscription.schema';

const WARNING_DAYS = [7, 3, 1];

@Injectable()
export class SubscriptionExpiryService {
  private readonly logger = new Logger(SubscriptionExpiryService.name);

  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly schools: SchoolsService,
    private readonly mail: MailService,
  ) {}

  // Tous les jours à 08h00 Abidjan (UTC+0, donc 08:00 UTC)
  @Cron('0 8 * * *', { timeZone: 'Africa/Abidjan' })
  async handleExpiration(): Promise<void> {
    this.logger.log('Vérification expiration abonnements...');

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Abonnements déjà expirés (dateFin < aujourd'hui)
    const expiresToday =
      await this.subscriptionsService.getAbonnementsActifsExpirantAvant(
        new Date(),
      );

    for (const sub of expiresToday) {
      await this.handleSuspension(sub);
    }

    for (const school of await this.schools.findEndedTrials()) {
      try {
        await this.subscriptionsService.expireTrialCoverage(
          school._id.toString(),
        );
      } catch (error) {
        this.logger.error(
          `Expiration d’essai interrompue : ${school._id.toString()}`,
        );
      }
    }

    // Avertissements J-7, J-3, J-1
    for (const jours of WARNING_DAYS) {
      const targetDate = new Date(today);
      targetDate.setUTCDate(today.getUTCDate() + jours);
      targetDate.setUTCHours(23, 59, 59, 999);

      const startDate = new Date(targetDate);
      startDate.setUTCHours(0, 0, 0, 0);

      const expirant =
        await this.subscriptionsService.getAbonnementsActifsExpirantAvant(
          targetDate,
        );

      for (const sub of expirant) {
        // Éviter les abonnements déjà expirés (traités ci-dessus) et les doublons d'alerte
        if (!sub.dateFin || sub.dateFin < startDate || sub.dateFin > targetDate)
          continue;
        if (sub.warningsSent?.includes(jours)) continue;

        let claimed = false;
        try {
          const coverage = await this.subscriptionsService.getStatut(
            sub.ecoleId,
          );
          // Un renouvellement prolonge la couverture : pas de relance de l'ancienne période.
          const later = await this.subscriptionsService.getLatestCoverageEnd(
            sub.ecoleId,
          );
          if (!coverage || (later && later > sub.dateFin)) continue;
          claimed = await this.subscriptionsService.claimWarning(
            sub._id.toString(),
            jours,
          );
          if (!claimed) continue;
          const school = await this.schools.findById(sub.ecoleId);
          await this.mail.sendExpirationAbonnement({
            to: school.adminEmail,
            nomEcole: school.nom,
            joursRestants: jours,
            plan: PLANS[sub.plan].label,
            dateFin: sub.dateFin!,
          });

          await this.subscriptionsService.marquerWarningEnvoye(
            sub._id.toString(),
            jours,
          );
          this.logger.log(
            `Avertissement J-${jours} envoyé à ${school.adminEmail}`,
          );
        } catch (err) {
          if (claimed)
            await this.subscriptionsService.releaseWarning(
              sub._id.toString(),
              jours,
            );
          this.logger.error(
            `Erreur warning J-${jours} pour ecoleId ${sub.ecoleId}: ${(err as Error).message}`,
          );
        }
      }
    }
  }

  private async handleSuspension(sub: SubscriptionDocument): Promise<void> {
    try {
      const school = await this.schools.findById(sub.ecoleId);
      const subId = (
        sub as SubscriptionDocument & { _id: { toString(): string } }
      )._id.toString();

      if (!(await this.subscriptionsService.expireCoverage(sub))) return;

      await this.mail.sendAbonnementSuspendu({
        to: school.adminEmail,
        nomEcole: school.nom,
        plan: PLANS[sub.plan].label,
      });

      this.logger.log(`École ${sub.ecoleId} suspendue (abonnement expiré)`);
    } catch (err) {
      this.logger.error(
        `Erreur suspension ecoleId ${sub.ecoleId}: ${(err as Error).message}`,
      );
    }
  }
}
