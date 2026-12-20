import { Injectable, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, isValidObjectId } from 'mongoose';
import { Section, SectionDocument } from './section.schema';
import { School, SchoolDocument } from '../schools/school.schema';
import { contexteScolaire } from '../schools/annee-active';
import { Role } from '../common/enums/roles.enum';
import { ecoleObjectId } from '../common/tenant-scope';

/**
 * Centralise le cloisonnement par section des rôles ENSEIGNANT / ATSEM.
 *
 * Modèle métier : un enseignant peut être responsable de PLUSIEURS sections.
 * Toutes les méthodes raisonnent donc sur une liste de sections — jamais sur
 * une section unique — afin d'éviter qu'un enseignant multi-classes ne soit
 * arbitrairement verrouillé hors de l'une de ses sections.
 */
@Injectable()
export class SectionAccessService {
  constructor(
    @InjectModel(Section.name) private sectionModel: Model<SectionDocument>,
    @InjectModel(School.name) private schoolModel: Model<SchoolDocument>,
  ) {}

  private isTeacher(roles: string[]): boolean {
    return roles.includes(Role.ENSEIGNANT) || roles.includes(Role.ATSEM);
  }

  /**
   * Retourne les IDs de toutes les sections assignées à un enseignant/ATSEM.
   * - `null`  : l'utilisateur n'est pas un enseignant → aucune restriction.
   * - `[]`    : enseignant assigné à aucune section → aucun résultat attendu.
   * - `[...]` : sections de l'enseignant.
   */
  async getSectionIdsForUser(
    userId: string,
    roles: string[],
    ecoleId: string,
    anneeScol?: string,
  ): Promise<string[] | null> {
    if (!this.isTeacher(roles)) return null;
    if (!isValidObjectId(userId) || !isValidObjectId(ecoleId)) return [];

    const schoolId = ecoleObjectId(ecoleId);
    // Relire la configuration à chaque décision, y compris après une rentrée.
    const { active } = await contexteScolaire(this.schoolModel, ecoleId);
    if (anneeScol !== undefined && anneeScol !== active) return [];
    const sections = await this.sectionModel
      .find({
        ecoleId: schoolId,
        enseignantId: new Types.ObjectId(userId),
        active: true,
        anneeScol: active,
      })
      .select('_id')
      .lean()
      .exec();

    return sections.map((s) => s._id.toString());
  }

  /**
   * Résout le périmètre de sections autorisé pour une requête de lecture.
   * - Non-enseignant : aucune restriction → `null`, ou `[requestedSectionId]`
   *   si une section précise est demandée.
   * - ENSEIGNANT/ATSEM : restreint à SES sections. Si une section précise est
   *   demandée, elle doit lui appartenir, sinon `ForbiddenException`.
   */
  async resolveAllowedSections(
    userId: string,
    roles: string[],
    ecoleId: string,
    requestedSectionId?: string,
  ): Promise<string[] | null> {
    const owned = await this.getSectionIdsForUser(userId, roles, ecoleId);

    if (owned === null) {
      if (requestedSectionId) {
        await this.assertSectionBelongsToEcole(ecoleId, requestedSectionId);
      }
      return requestedSectionId ? [requestedSectionId] : null;
    }

    if (requestedSectionId) {
      if (!owned.includes(requestedSectionId)) {
        throw new ForbiddenException(
          'Accès refusé : section hors de votre périmètre',
        );
      }
      return [requestedSectionId];
    }

    return owned;
  }

  /**
   * Lève `ForbiddenException` si un enseignant/ATSEM agit sur une section qui
   * n'est pas la sienne. Vérifie aussi que la section appartient à l'école du
   * JWT, y compris pour DIRECTEUR/ADMIN.
   */
  async assertSectionAllowed(
    userId: string,
    roles: string[],
    ecoleId: string,
    sectionId: string,
    anneeScol?: string,
  ): Promise<void> {
    const owned = await this.getSectionIdsForUser(
      userId,
      roles,
      ecoleId,
      anneeScol,
    );
    if (owned === null) {
      return this.assertSectionBelongsToEcole(ecoleId, sectionId);
    }
    if (!sectionId || !owned.includes(sectionId)) {
      throw new ForbiddenException(
        'Accès refusé : section hors de votre périmètre',
      );
    }
  }

  async assertSectionBelongsToEcole(
    ecoleId: string,
    sectionId: string,
  ): Promise<void> {
    if (!isValidObjectId(ecoleId) || !isValidObjectId(sectionId)) {
      throw new ForbiddenException(
        'Accès refusé : section hors de votre établissement',
      );
    }

    const schoolId = ecoleObjectId(ecoleId);
    const section = await this.sectionModel
      .findOne({
        _id: new Types.ObjectId(sectionId),
        ecoleId: schoolId,
      })
      .select('_id')
      .lean()
      .exec();

    if (!section) {
      throw new ForbiddenException(
        'Accès refusé : section hors de votre établissement',
      );
    }
  }
}
