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

/**
 * Rôles pour lesquels la MFA est PROPOSÉE et non imposée : le titulaire
 * l'active ou la désactive depuis son profil, et ce choix est conservé sur
 * le compte (`User.mfaEnabled`).
 *
 * Ces rôles restent volontairement présents dans MFA_REQUIRED_ROLES : le
 * MfaGuard doit continuer à les évaluer, sinon un compte ayant CHOISI la MFA
 * ne serait plus jamais challengé sur les routes sensibles. C'est la
 * résolution du régime (AuthService.resolveMfaRegime) qui décide, à
 * l'émission du jeton, si la contrainte s'applique réellement.
 */
export const MFA_OPTIONAL_ROLES: string[] = [Role.ADMIN, Role.DIRECTEUR];

/**
 * Vrai si au moins un rôle impose la MFA sans échappatoire. Le rôle le plus
 * strict l'emporte : un compte ADMIN + ENSEIGNANT reste contraint, sans quoi
 * s'ajouter le rôle « au choix » suffirait à se soustraire à l'obligation.
 */
export function isMfaMandatory(roles: readonly string[] = []): boolean {
  return roles.some(
    (r) => MFA_REQUIRED_ROLES.includes(r) && !MFA_OPTIONAL_ROLES.includes(r),
  );
}

/** Vrai si la MFA est laissée au choix du titulaire, et jamais imposée. */
export function isMfaOptional(roles: readonly string[] = []): boolean {
  return (
    !isMfaMandatory(roles) && roles.some((r) => MFA_OPTIONAL_ROLES.includes(r))
  );
}

@Injectable()
export class MfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest();

    const requiresMfa = user?.roles?.some((r: string) =>
      MFA_REQUIRED_ROLES.includes(r),
    );
    if (!requiresMfa) return true;

    // Le message distingue les deux causes de blocage — sans ça, « MFA
    // requis pour ce rôle » laissait penser au RÔLE CIBLE (ex. le compte
    // qu'on est en train de créer) alors que c'est toujours le rôle de
    // L'APPELANT qui est évalué ici.
    if (user?.mfaSetupRequired) {
      throw new ForbiddenException(
        'Configurez la double authentification de votre compte avant de continuer.',
      );
    }
    // Enrôlée (mfaSecret configuré) mais pas encore vérifiée sur CETTE
    // session : l'activation ne marque pas le jeton courant comme vérifié,
    // il faut se reconnecter et saisir un code TOTP (POST /auth/mfa/verify).
    if (!user?.mfaVerified) {
      throw new ForbiddenException(
        'Reconnectez-vous et saisissez votre code de double authentification pour continuer.',
      );
    }

    return true;
  }
}
