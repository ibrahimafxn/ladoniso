import 'reflect-metadata';
import { AppModule } from '../app.module';
import { collectControllers, enumerateRoutes } from './route-graph';

type Ctor = new (...args: never[]) => unknown;

/**
 * Toute route authentifiée doit dire QUI peut l'appeler.
 *
 * La vérification existante ne couvrait que les contrôleurs montés sous
 * `api/v2/` : tout le module d'inscription, le portail famille et la gestion
 * des classes vivent en v1, hors de son regard. Une route ajoutée là sans
 * `@Roles` s'ouvrait donc à n'importe quel compte connecté — un parent
 * pouvait appeler une route de direction sans que rien ne le signale.
 *
 * L'exception, explicite, ce sont les routes de COMPTE PERSONNEL : elles
 * agissent sur `req.user`, jamais sur un identifiant reçu du client. Y poser
 * des rôles n'ajouterait rien et obligerait à les tenir à jour à chaque rôle
 * créé — un oubli fermerait alors la déconnexion à toute une catégorie
 * d'utilisateurs.
 */
const ROUTES_DE_COMPTE_PERSONNEL = new Set<string>([
  'POST api/v1/auth/logout',
  'PATCH api/v1/auth/me',
  'POST api/v1/auth/change-password',
  'POST api/v1/auth/mfa/verify',
  'POST api/v1/auth/mfa/enroll',
  'POST api/v1/auth/mfa/activate',
  'POST api/v1/auth/mfa/disable',
  'POST api/v1/auth/mfa/recovery-codes',
  'GET api/v1/auth/mfa/status',
  'GET api/v1/users/me',
  'GET api/v1/policies/required/me',
  'POST api/v1/policies/accept',
  'GET api/v1/push/subscriptions/me',
  'POST api/v1/push/subscriptions',
  'DELETE api/v1/push/subscriptions',
  'GET api/v2/push/subscriptions/me',
  'POST api/v2/push/subscriptions',
  'DELETE api/v2/push/subscriptions',
  // Retour de paiement mobile : la passerelle renvoie l'usager ici après
  // règlement. Le rôle n'y ajoute rien, la transaction est identifiée par sa
  // référence et rattachée à son école côté service.
  'GET api/v1/paiements-mobile/retour',
  // Jeton de notification de SON appareil, écrit sous `req.user.userId`.
  // Monté hors préfixe de version, contrairement au reste de l'API.
  'POST devices/push-token',
  'DELETE devices/push-token',
  // Grille tarifaire de l'abonnement : une constante du code, identique pour
  // tout le monde et sans donnée d'établissement.
  'GET api/v1/subscriptions/plans',
]);

describe('Complétude RBAC (SEC — toutes versions confondues)', () => {
  const routes = enumerateRoutes(
    collectControllers(AppModule as unknown as Ctor),
  );

  it('énumère bien l’application entière', () => {
    // Garde-fou du garde-fou : une énumération qui se viderait rendrait le
    // test vert sans rien vérifier.
    expect(routes.length).toBeGreaterThan(400);
  });

  it('toute route authentifiée porte des @Roles, hors compte personnel', () => {
    const sansRoles = routes
      .filter((r) => r.guards.includes('JwtAuthGuard') && r.roles.length === 0)
      .map((r) => `${r.method} ${r.fullPath}`)
      .filter((cle) => !ROUTES_DE_COMPTE_PERSONNEL.has(cle))
      .sort();

    expect(sansRoles).toEqual([]);
  });

  it('aucune route de compte personnel n’a disparu de la liste', () => {
    // L'inverse compte aussi : une exception qui ne correspond plus à aucune
    // route est une exception qu'on oublie de retirer, et qui couvrira un
    // jour une route neuve portant le même chemin.
    const existantes = new Set(routes.map((r) => `${r.method} ${r.fullPath}`));
    const obsoletes = [...ROUTES_DE_COMPTE_PERSONNEL].filter(
      (cle) => !existantes.has(cle),
    );

    expect(obsoletes).toEqual([]);
  });
});
