import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Eleve, EleveDocument } from './eleve.schema';
import { Role } from '../common/enums/roles.enum';
import { SectionAccessService } from '../sections/section-access.service';

/** Sous-ensemble d'un élève suffisant pour le contrôle de périmètre. */
export interface EleveScopeFields {
  ecoleId: Types.ObjectId;
  sectionId?: Types.ObjectId | null;
  parentIds?: Types.ObjectId[];
}

export interface ScopedCaller {
  userId: string;
  roles: string[];
}

/**
 * Contrôle de périmètre sur un élève, partagé par tous les modules qui
 * exposent une route indexée par un identifiant d'élève (`/eleves/:id/…`).
 *
 * Le `TenantGuard` ne sait vérifier qu'un `ecoleId` explicitement présent
 * dans la requête (query, body, params). Une route dont la clé est un
 * identifiant de ressource le traverse donc sans aucun contrôle : c'est au
 * service de refermer le cloisonnement. Centraliser la règle ici évite que
 * chaque module en réimplémente une variante — la divergence entre modules
 * est précisément ce qui a ouvert les fuites cross-tenant sur /export et
 * /famille.
 */
@Injectable()
export class EleveAccessService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private sectionAccess: SectionAccessService,
  ) {}

  /**
   * Vérifie qu'un élève est dans le périmètre de l'appelant :
   *  - bonne école ;
   *  - PARENT : uniquement ses propres enfants ;
   *  - ENSEIGNANT/ATSEM : uniquement les élèves de leurs sections.
   * Lève `ForbiddenException` sinon.
   *
   * Fail-closed sur `ecoleId` : un argument absent REFUSE, il ne saute pas la
   * vérification d'école. L'ancien `if (ecoleId && …)` la court-circuitait
   * silencieusement quand l'école manquait — pour un rôle non-parent /
   * non-enseignant (SURVEILLANT, ADMIN) cela ouvrait un accès à N'IMPORTE quel
   * élève par id. Tous les appelants légitimes fournissent l'école ; rendre le
   * saut impossible aligne cette primitive sur `assertCanAccessEleve` et
   * supprime le risque latent.
   */
  async assertScopedAccess(
    eleve: EleveScopeFields,
    user: ScopedCaller,
    ecoleId?: string,
  ): Promise<void> {
    if (!ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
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
  }

  /**
   * Charge un élève et vérifie le périmètre de l'appelant dans la foulée.
   * À utiliser par toute route `/eleves/:id/…` avant de lire ou d'écrire
   * quoi que ce soit sur le dossier.
   */
  async assertCanAccessEleve(
    eleveId: string,
    user: ScopedCaller,
    ecoleId?: string,
  ): Promise<void> {
    // Fail-closed : un `ecoleId` absent REFUSE, il ne saute pas le contrôle.
    // `assertScopedAccess` ignore silencieusement la vérification d'école quand
    // l'argument est vide (comportement hérité) — un appelant qui oublierait de
    // le transmettre rouvrirait donc la faille en croyant l'avoir fermée. Les
    // routes concernées sont toutes scopées à une école ; seul le SUPER_ADMIN
    // n'en a pas, et aucune ne lui est ouverte (cf. @Roles).
    if (!ecoleId) {
      throw new ForbiddenException('Aucune école associée à ce compte');
    }
    if (!Types.ObjectId.isValid(eleveId)) {
      throw new NotFoundException('Élève introuvable');
    }
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select('ecoleId sectionId parentIds')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    const scopedEleve = eleve as EleveScopeFields;
    await this.assertScopedAccess(scopedEleve, user, ecoleId);
  }
}
