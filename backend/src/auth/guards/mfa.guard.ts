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
 * est un choix pour tout le monde (cf. ci-dessous). Cette liste-ci sert au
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

/**
 * Rôles pour lesquels la MFA est PROPOSÉE et jamais imposée : le titulaire
 * l'active ou la désactive depuis son profil, et ce choix est conservé sur le
 * compte (`User.mfaEnabled`).
 *
 * Depuis le 19/08/2026, TOUS les rôles y figurent — arbitrage produit assumé.
 * La double authentification n'est plus une condition d'entrée : elle est
 * désactivée par défaut sur tous les comptes, et chacun peut l'activer depuis
 * « Sécurité › Double authentification ».
 *
 * Deux conséquences à connaître avant de revenir en arrière :
 *  - un compte DÉJÀ enrôlé garde sa protection. `resolveMfaRegime` exige
 *    `mfaEnabled !== false` : seule une désactivation explicite l'éteint, et
 *    elle réclame un code TOTP valide. Personne ne perd sa MFA du fait de ce
 *    changement ;
 *  - les rôles à portée nationale (ministère, DISI, supervision) et
 *    SUPER_ADMIN ne sont plus contraints. C'est un affaiblissement réel du
 *    dispositif décrit dans le dossier SEC-08 ; le rétablir se fait en
 *    retirant les rôles concernés de cette liste, sans autre modification.
 *
 * Dérivée de l'énumération des rôles plutôt que recopiée : une liste tenue à
 * la main aurait divergé au premier rôle ajouté, et ce rôle-là serait devenu
 * silencieusement obligatoire.
 */
export const MFA_OPTIONAL_ROLES: string[] = Object.values(Role);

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
      user?.mfaRequired ??
      user?.roles?.some((r: string) => MFA_REQUIRED_ROLES.includes(r));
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
