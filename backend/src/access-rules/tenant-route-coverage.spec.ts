import 'reflect-metadata';
import { Role } from '../common/enums/roles.enum';
import { AppModule } from '../app.module';
import {
  Ctor,
  RouteInfo,
  collectControllers,
  enumerateRoutes,
  routeKey,
} from './route-graph';

/**
 * COMPLÉTUDE DU CLOISONNEMENT — « aucune donnée d'une autre école ».
 *
 * Ce test découvre TOUS les contrôleurs à partir du graphe de modules réel
 * (`AppModule` + ses imports, récursivement) — pas une liste codée en dur.
 * Il énumère chaque route clé par un identifiant de RESSOURCE (`:id`,
 * `:eleveId`, `:userId`, `:token`…) — celles que le `TenantGuard` traverse
 * sans rien pouvoir comparer — puis exige que CHACUNE soit classée dans
 * exactement un régime :
 *
 *   PUBLIC    : route volontairement non authentifiée (revue explicitement).
 *   REFERENCE : donnée agnostique à l'école (référentiel statique, notice de
 *               transparence) — authentifiée mais sans dimension tenant.
 *   NATIONAL  : hors périmètre école — réservée SUPER_ADMIN / tutelle, gardée
 *               par RolesGuard, aucun rôle école admis.
 *   TENANT    : cloisonnée à une école — authentifiée (JwtAuthGuard), et le
 *               cloisonnement est assuré soit par le TenantGuard, soit par le
 *               service via une primitive fail-closed (liste SERVICE_SCOPED).
 *
 * Les clés sont NORMALISÉES (préfixe `api/vN/` retiré) pour qu'une route montée
 * en v1 ET v2 ne soit listée qu'une fois. Une route non classée fait ÉCHOUER le
 * test : impossible d'ajouter une route clé par ressource sans la trianger.
 */

// ── Registres de classification ──────────────────────────────────────────────

/** Rôles à portée NON-école (plateforme / tutelle). */
const NATIONAL_ROLES = new Set<Role>([
  Role.SUPER_ADMIN,
  Role.SUPERVISEUR_MENA,
  Role.SUPERVISEUR_DRENA,
  Role.SUPERVISEUR_IEPP,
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
]);

/**
 * Routes PUBLIQUES (non authentifiées) — revues une par une :
 *  - partage d'album : URL-capacité, jeton signé + révocable ;
 *  - dépôt/vérification d'inscription : école résolue par slug, PII chiffrées ;
 *  - dépôt de dossier de scolarité : école résolue par slug, campagne devant
 *    être ouverte, PII chiffrées au champ, clé d'idempotence, et jeton
 *    nominatif à usage unique exigé en réinscription — le dépôt ne peut donc
 *    pas rattacher un dossier à un élève arbitraire ;
 *  - suivi de dossier : exige le COUPLE numéro de dossier + date de naissance
 *    de l'enfant, ce qui interdit l'énumération ; la réponse ne contient que
 *    l'avancement, jamais de donnée de santé ni de coordonnées ;
 *  - campagne publique : année scolaire et périmètre d'ouverture d'une école,
 *    nécessaires au formulaire avant toute saisie ; aucune donnée personnelle ;
 *  - activation d'école : jeton UUID à usage unique, rôle/école forcés ;
 *  - branding/manifest public : données non sensibles d'affichage login.
 */
const PUBLIC_ROUTES = new Set<string>([
  'GET galerie-partage/:token',
  'GET reinscriptions-public/:slug/ping',
  'POST reinscriptions-public/:slug',
  'POST dossiers-public/:slug',
  'GET dossiers-public/:slug/suivi',
  'GET dossiers-public/:slug/campagne',
  // dépôt d'une pièce justificative par la famille : même couple
  // d'autorisation que le suivi (numéro de dossier + date de naissance), ET
  // la pièce doit appartenir à ce dossier — connaître un identifiant de
  // pièce ne donne donc aucun accès. Format et taille filtrés en amont.
  'POST dossiers-public/:slug/pieces/:pieceId',
  // `schools` est aussi monté sous l'alias `etablissements` (v2).
  'POST schools/setup/:token',
  'POST etablissements/setup/:token',
  'GET schools/public/:id/login-branding',
  'GET etablissements/public/:id/login-branding',
  'GET schools/public/by-slug/:slug/login-branding',
  'GET etablissements/public/by-slug/:slug/login-branding',
  'GET schools/public/:id/manifest.webmanifest',
  'GET etablissements/public/:id/manifest.webmanifest',
]);

/**
 * Routes de RÉFÉRENCE : contenu identique pour toutes les écoles, sans donnée
 * personnelle ni école-spécifique. Authentifiées mais hors périmètre tenant.
 *  - registre-ia/:id : notice de transparence d'un traitement IA (contenu
 *    statique codé en dur, cadre ARTCI/RAPDP) — même fiche pour tous.
 */
const REFERENCE_ROUTES = new Set<string>(['GET registre-ia/:id']);

/**
 * Routes TENANT dont le cloisonnement est assuré par le SERVICE (le TenantGuard
 * ne voit pas le `:param`). Chacune appelle une primitive fail-closed
 * (assertCanAccessEleve / assertOwnedByEcole / filtre ecoleId) ET est éprouvée
 * par la matrice cross-tenant e2e. Voir cross-tenant-matrix.e2e-spec.ts.
 */
const SERVICE_SCOPED = new Set<string>([
  'GET eleves/:id/export',
  'GET eleves/:id/export-acquis',
  'PUT agenda/:id',
  'DELETE agenda/:id',
  'POST eleves/:id/photo',
  'GET paiements-mobile/parent/:parentId',
  // BreachNotificationService.findAccessible : fail-closed sur
  // incident.ecoleId vs caller.ecoleId (SUPER_ADMIN bypass explicite).
  'PATCH breach-notifications/:id/notifier-personnes',
  'POST invitations/revoke/:id',
  /*
   * Portail famille : le cloisonnement passe par `dossier.comptesFamille`,
   * pas par l'école. Un parent appartient bien à une école, mais y appartenir
   * ne prouve pas qu'un dossier est le sien — le TenantGuard laisserait donc
   * passer le dossier de l'enfant du voisin. `chargerPourFamille` interroge
   * TOUJOURS `{ _id, comptesFamille: userId }` et rend 404 sinon (même
   * message qu'un dossier inexistant, pour ne pas révéler son existence).
   * Le dépôt connecté, lui, résout l'école par le slug comme la route
   * publique dont il est le doublon.
   */
  // École et parentIds contrôlés dans enfantsReinscription et deposer.
  'GET portail-famille/reinscription/:slug/enfants',
  'POST portail-famille/reinscription/:slug/:eleveId',
  'GET portail-famille/dossiers/:id',
  'GET portail-famille/dossiers/:id/autorisations',
  'GET portail-famille/dossiers/:id/completude',
  'PATCH portail-famille/dossiers/:id',
  'PATCH portail-famille/dossiers/:id/autorisations',
  'POST portail-famille/dossiers/:slug',
  'POST portail-famille/dossiers/:slug/fratrie',
  'POST portail-famille/dossiers/:id/justificatif-versement',
]);

describe('Complétude du cloisonnement tenant (SEC — données inter-écoles)', () => {
  const controllers = collectControllers(AppModule as unknown as Ctor);
  const allRoutes = enumerateRoutes(controllers);

  // Routes clés par un identifiant de RESSOURCE (hors `ecoleId`, que le
  // TenantGuard sait déjà comparer).
  const resourceRoutes = allRoutes.filter(
    (r) => r.params.length > 0 && r.params.some((p) => p !== 'ecoleId'),
  );

  const key = routeKey;

  function classify(
    r: RouteInfo,
  ): 'PUBLIC' | 'REFERENCE' | 'NATIONAL' | 'TENANT' {
    if (PUBLIC_ROUTES.has(key(r))) return 'PUBLIC';
    if (REFERENCE_ROUTES.has(key(r))) return 'REFERENCE';
    // NATIONAL : gardé par RolesGuard et TOUS les rôles admis sont nationaux.
    if (
      r.roles.length > 0 &&
      r.roles.every((role) => NATIONAL_ROLES.has(role))
    ) {
      return 'NATIONAL';
    }
    return 'TENANT';
  }

  it('découvre un graphe de contrôleurs complet', () => {
    expect(controllers.length).toBeGreaterThan(40);
    expect(resourceRoutes.length).toBeGreaterThan(100);
  });

  it('aucune route clé par ressource n’est anonyme hors liste PUBLIC revue', () => {
    const anonymes = resourceRoutes.filter(
      (r) => classify(r) !== 'PUBLIC' && !r.guards.includes('JwtAuthGuard'),
    );
    expect(anonymes.map(key)).toEqual([]);
  });

  it('toute route NATIONALE est gardée par RolesGuard et exclut les rôles école', () => {
    const nationales = resourceRoutes.filter((r) => classify(r) === 'NATIONAL');
    for (const r of nationales) {
      expect(r.guards).toContain('RolesGuard');
      // Aucun rôle école ne doit se glisser dans une route nationale.
      for (const ecole of [
        Role.DIRECTEUR,
        Role.ADMIN,
        Role.ENSEIGNANT,
        Role.ATSEM,
        Role.PARENT,
        Role.SURVEILLANT,
      ]) {
        expect(r.roles).not.toContain(ecole);
      }
    }
  });

  it('toute route TENANT est cloisonnée : TenantGuard OU service fail-closed', () => {
    const tenant = resourceRoutes.filter((r) => classify(r) === 'TENANT');
    const nonCloisonnees = tenant.filter(
      (r) => !r.guards.includes('TenantGuard') && !SERVICE_SCOPED.has(key(r)),
    );
    // Toute entrée ici est une route école clé par ressource SANS barrière :
    // il faut soit ajouter le TenantGuard, soit un contrôle service + l'inscrire
    // dans SERVICE_SCOPED (avec un test cross-tenant e2e correspondant).
    expect(nonCloisonnees.map(key)).toEqual([]);
  });

  it('toute route TENANT est authentifiée (JwtAuthGuard)', () => {
    const tenant = resourceRoutes.filter((r) => classify(r) === 'TENANT');
    const sansAuth = tenant.filter((r) => !r.guards.includes('JwtAuthGuard'));
    expect(sansAuth.map(key)).toEqual([]);
  });

  it('les registres de classification ne contiennent pas de route périmée', () => {
    const reelles = new Set(resourceRoutes.map(key));
    const fantomes = [
      ...SERVICE_SCOPED,
      ...PUBLIC_ROUTES,
      ...REFERENCE_ROUTES,
    ].filter((k) => !reelles.has(k));
    expect(fantomes).toEqual([]);
  });

  it('récapitulatif : chaque route clé par ressource tombe dans exactement un régime', () => {
    const parRegime = { PUBLIC: 0, REFERENCE: 0, NATIONAL: 0, TENANT: 0 };
    const uniques = new Map(resourceRoutes.map((r) => [key(r), r]));
    for (const r of uniques.values()) parRegime[classify(r)]++;
    // Trace lisible dans la sortie de test — utile en revue de sécurité.

    console.log('Régimes de cloisonnement (routes uniques) :', parRegime);
    expect(uniques.size).toBeGreaterThan(80);
  });
});
