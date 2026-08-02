import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertOwnedByEcole } from '../common/tenant-scope';
import { Role } from '../common/enums/roles.enum';
import {
  ActiviteExtraScolaire,
  ActiviteExtraScolaireDocument,
} from './extra-scolaire.schema';

export interface ActiviteCaller {
  userId: string;
  roles: string[];
}

/**
 * Cloisonne l'accès du rôle RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE à SA seule
 * activité (voir `ActiviteExtraScolaire.responsableId`), sur le même modèle
 * que `SectionAccessService` pour ENSEIGNANT/ATSEM.
 *
 * Le `TenantGuard` ne vérifie qu'un `ecoleId` explicite (query/body/param
 * `:ecoleId`) — une route `/extra-scolaire/activites/:id/…` le traverse donc
 * sans contrôle. `assertActiviteAllowed` referme cet angle mort ET la
 * restriction "un responsable ne voit que la sienne" en un seul appel.
 */
@Injectable()
export class ActiviteAccessService {
  constructor(
    @InjectModel(ActiviteExtraScolaire.name)
    private readonly activiteModel: Model<ActiviteExtraScolaireDocument>,
  ) {}

  private isResponsable(roles: string[]): boolean {
    return roles.includes(Role.RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE);
  }

  /**
   * Résout l'unique activité affectée à un responsable dans son école.
   * Lève `ForbiddenException` s'il n'a aucune affectation — un responsable
   * non affecté ne doit jamais voir de données par défaut.
   */
  async getOwnActiviteId(userId: string, ecoleId: string): Promise<string> {
    const activite = await this.activiteModel
      .findOne({
        ecoleId: new Types.ObjectId(ecoleId),
        responsableId: new Types.ObjectId(userId),
      })
      .select('_id')
      .lean()
      .exec();
    if (!activite) {
      throw new ForbiddenException(
        'Aucune activité ne vous a été affectée par la direction',
      );
    }
    return activite._id.toString();
  }

  /**
   * Vérifie qu'un appelant peut agir sur `activiteId` :
   *  - toujours : l'activité doit appartenir à l'école de l'appelant ;
   *  - en plus, pour RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE : l'activité doit
   *    être la sienne (son `responsableId`), pas celle d'un collègue.
   * Sans effet supplémentaire pour les autres rôles (DIRECTEUR/ADMIN), déjà
   * cloisonnés par école.
   */
  async assertActiviteAllowed(
    activiteId: string,
    user: ActiviteCaller,
    ecoleId: string,
  ): Promise<void> {
    await assertOwnedByEcole(
      this.activiteModel,
      activiteId,
      ecoleId,
      'Activité',
    );
    if (!this.isResponsable(user.roles)) return;

    const activite = await this.activiteModel
      .findById(activiteId)
      .select('responsableId')
      .lean()
      .exec();
    if (
      !activite?.responsableId ||
      activite.responsableId.toString() !== user.userId
    ) {
      throw new ForbiddenException(
        'Accès refusé : cette activité n’est pas la vôtre',
      );
    }
  }
}
