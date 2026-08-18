import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CalendrierScolaireService } from './calendrier-scolaire.service';

/**
 * Déclencheur cron de `CalendrierScolaireService.projeterRecurrences()`
 * (ADR-013 — champ `recurrenceAnnuelle`, jamais exploité avant ce correctif).
 *
 * Fréquence hebdomadaire plutôt qu'une échéance annuelle fixe (ex. 1er
 * septembre) : l'opération est idempotente et sans effet de bord si la
 * projection existe déjà, donc un rythme plus rapproché rattrape sans
 * intervention un passage manqué (serveur indisponible, déploiement...)
 * au lieu d'attendre un an complet.
 */
@Injectable()
export class CalendrierScolaireRecurrenceService {
  private readonly logger = new Logger(
    CalendrierScolaireRecurrenceService.name,
  );

  constructor(private readonly calendrierScolaire: CalendrierScolaireService) {}

  @Cron(CronExpression.EVERY_WEEK)
  async handleProjectionRecurrences(): Promise<void> {
    const { projetees } = await this.calendrierScolaire.projeterRecurrences();
    if (projetees > 0) {
      this.logger.log(
        `${projetees} période(s) de fermeture récurrente(s) projetée(s) sur l'année scolaire suivante.`,
      );
    }
  }
}
