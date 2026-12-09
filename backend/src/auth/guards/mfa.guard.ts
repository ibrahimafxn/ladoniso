import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '../../common/enums/roles.enum';

/**
 * Rôles dont le second facteur est ÉVALUÉ à chaque requête sensible.
 *
 * Y figurer ne signifie pas « MFA imposée » : c'est `MFA_OPTIONAL_ROLES` qui
 * décide si elle est un choix ou une obligation, et depuis le 19/08/2026 elle
 * est facultative pour les comptes métier. SUPER_ADMIN reste obligatoire par défaut,
 * sauf SUPERVISION_MFA_REQUIRED=false. Cette liste sert au
 * `MfaGuard` : un rôle absent d'ici ne serait jamais challengé, y compris pour
 * un titulaire ayant délibérément activé sa double authentification.
 *
 * Historiquement SEC-08 : MFA imposée aux rôles à fort impact métier ou
 * système. L'obligation a été levée ; l'évaluation, elle, reste.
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

/** MFA facultative pour les comptes métier. Depuis le 9/12/2026, SUPER_ADMIN
 * doit être enrôlé et vérifié avant toute opération de supervision par défaut.
 * L’opérateur peut rendre cet enrôlement facultatif (ADR-026).
 * Le choix des autres rôles est conservé.
 */
export const MFA_OPTIONAL_ROLES: string[] = Object.values(Role).filter(
  (role) => role !== Role.SUPER_ADMIN,
);

/**
 * Vrai si au moins un rôle impose la MFA sans échappatoire. Le rôle le plus
 * strict l'emporte : un compte ADMIN + ENSEIGNANT reste contraint, sans quoi
 * s'ajouter le rôle « au choix » suffirait à se soustraire à l'obligation.
 */
export function isMfaMandatory(roles: readonly string[] = []): boolean {
  return roles.some(
    (r) =>
      MFA_REQUIRED_ROLES.includes(r) &&
      !MFA_OPTIONAL_ROLES.includes(r) &&
      !(
        r === Role.SUPER_ADMIN &&
        process.env.SUPERVISION_MFA_REQUIRED === 'false'
      ),
  );
}

/** Vrai si la MFA est laissée au choix du titulaire, et jamais imposée. */
export function isMfaOptional(roles: readonly string[] = []): boolean {
  return (
    !isMfaMandatory(roles) &&
    roles.some(
      (r) =>
        MFA_OPTIONAL_ROLES.includes(r) ||
        (r === Role.SUPER_ADMIN &&
          process.env.SUPERVISION_MFA_REQUIRED === 'false'),
    )
  );
}

@Injectable()
export class MfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest();

    /*
     * Le régime vient du JETON, pas des rôles.
     *
     * Depuis que la MFA est ouverte à tous les comptes, le rôle ne dit plus
     * si elle s'applique : un parent peut l'avoir activée, un directeur avoir
     * choisi de s'en passer. `mfa_required` est figé à l'émission, là où le
     * compte est connu.
     *
     * Repli sur l'ANCIENNE règle quand la revendication est absente : les
     * jetons émis avant ce changement n'en portent pas, et les lire comme
     * « aucune MFA requise » aurait ouvert une fenêtre de contournement le
     * temps de leur expiration. C'est bien `MFA_REQUIRED_ROLES` qu'il faut
     * consulter ici, la règle sous laquelle ces jetons ont été émis.
     */
    const requiresMfa =
      isMfaMandatory(user?.roles) ||
      (user?.mfaRequired ??
        user?.roles?.some((r: string) => MFA_REQUIRED_ROLES.includes(r)));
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
    if (
      !user?.mfaVerified ||
      (isMfaMandatory(user?.roles) && user?.mfaRequired === false)
    ) {
      throw new ForbiddenException(
        'Reconnectez-vous et saisissez votre code de double authentification pour continuer.',
      );
    }

    return true;
  }
}
