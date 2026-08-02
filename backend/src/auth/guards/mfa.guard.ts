import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '../../common/enums/roles.enum';

/**
 * SEC-08 : MFA obligatoire pour les rôles à fort impact métier ou
 * système. Concerne :
 *   - SUPER_ADMIN : concepteur SaaS (peut tout suspendre, exporter SIGE…)
 *   - ADMIN       : administrateur d'école (peut créer/supprimer des comptes)
 *   - DIRECTEUR   : chef d'établissement (signe les bulletins, valide les notes)
 *   - ENSEIGNANT/ATSEM/SURVEILLANT : accès quotidien aux données enfants
 *   - GESTIONNAIRE_CANTINE : saisie quotidienne, par élève, de l'état des repas
 */
export const MFA_REQUIRED_ROLES: string[] = [
  Role.SUPER_ADMIN,
  Role.MINISTRE,
  Role.DGPE,
  Role.DPS,
  Role.DISI,
  Role.DREN,
  Role.DRH,
  Role.DAFP,
  Role.DESPS,
  Role.DPFC,
  Role.DECO,
  Role.DELC,
  Role.DOB,
  Role.DMOSS,
  Role.DVS,
  Role.DTSI,
  Role.SUPERVISEUR_MENA,
  Role.SUPERVISEUR_DRENA,
  Role.SUPERVISEUR_IEPP,
  Role.ADMIN,
  Role.DIRECTEUR,
  Role.ENSEIGNANT,
  Role.ATSEM,
  Role.SURVEILLANT,
  Role.GESTIONNAIRE_CANTINE,
];

@Injectable()
export class MfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest();

    const requiresMfa = user?.roles?.some((r: string) =>
      MFA_REQUIRED_ROLES.includes(r),
    );
    if (requiresMfa && (user?.mfaSetupRequired || !user?.mfaVerified)) {
      throw new ForbiddenException('MFA requis pour ce rôle');
    }

    return true;
  }
}
