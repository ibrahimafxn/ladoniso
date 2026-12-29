import { UserJourneyService } from './user-journey.service';

describe('UserJourneyService', () => {
  const service = new UserJourneyService();

  it("oriente le parent vers l'accueil normal et garde le dossier accessible", () => {
    expect(service.homeRouteFor(['PARENT'])).toBe('/parent/dashboard');

    const solo = service.soloLinksFor(['PARENT']);
    const groups = service.menuGroupsFor(['PARENT']);
    const routes = groups.flatMap((group) => group.links.map((link) => link.route));

    expect(routes).not.toContain('/cahier');
    expect(routes).not.toContain('/emploi-du-temps');
    expect(solo).toEqual([{ route: '/parent/dashboard', icon: '🏠', labelKey: 'menu.accueil' }]);
    expect(routes).toEqual(
      expect.arrayContaining([
        '/mon-dossier',
        '/journal-de-vie',
        '/messages',
        '/mes-paiements',
        '/bulletins',
        '/agenda',
      ]),
    );
  });

  it('donne accès aux notes du secondaire via le carnet parent', () => {
    const routes = service
      .menuGroupsFor(['PARENT'])
      .flatMap((group) => group.links.map((link) => link.route));

    expect(routes).toContain('/parent/carnet');
    expect(routes).not.toContain('/bulletin-trimestre');
    expect(routes).toContain('/bulletins');
  });

  it('traite ATSEM comme un parcours classe et non comme une direction', () => {
    expect(service.homeRouteFor(['ATSEM'])).toBe('/tableau-de-bord-enseignant');

    const routes = service
      .menuGroupsFor(['ATSEM'])
      .flatMap((group) => group.links.map((link) => link.route));

    expect(routes).toEqual(
      expect.arrayContaining(['/presences', '/suivi-journalier', '/acquis', '/sante-classe']),
    );
    expect(routes).not.toContain('/frais');
  });

  it('oriente SURVEILLANT vers le pointage, les élèves, alertes et messages', () => {
    expect(service.homeRouteFor(['SURVEILLANT'])).toBe('/surveillance');
    expect(service.soloLinksFor(['SURVEILLANT']).map((link) => link.route)).toEqual([
      '/surveillance',
    ]);

    const routes = service
      .menuGroupsFor(['SURVEILLANT'])
      .flatMap((group) => group.links.map((link) => link.route));

    expect(routes).toEqual(['/pointage', '/eleves', '/notifications', '/messages']);
  });

  it('donne au directeur les entrées de pilotage, base école et finances', () => {
    expect(service.homeRouteFor(['DIRECTEUR'])).toBe('/dashboard');

    const soloRoutes = service.soloLinksFor(['DIRECTEUR']).map((link) => link.route);
    const groupRoutes = service
      .menuGroupsFor(['DIRECTEUR'])
      .flatMap((group) => group.links.map((link) => link.route));

    expect(soloRoutes).toEqual(['/dashboard']);
    expect(groupRoutes).toEqual(
      expect.arrayContaining([
        '/eleves',
        '/sections',
        '/utilisateurs',
        '/frais',
        '/grilles-tarifaires',
        '/cantine',
        '/pilotage',
        '/alerte-decrochage',
        '/registre-ia',
        '/residence-donnees',
        '/file-dsar',
      ]),
    );
    const abonnementLink = service
      .menuGroupsFor(['DIRECTEUR'])
      .flatMap((group) => group.links)
      .find((link) => link.route === '/abonnement');
    expect(abonnementLink).toMatchObject({ disabled: true });
  });

  it('priorise le parcours direction si un compte cumule direction et classe', () => {
    expect(service.homeRouteFor(['DIRECTEUR', 'ENSEIGNANT'])).toBe('/dashboard');
    expect(service.soloLinksFor(['DIRECTEUR', 'ENSEIGNANT']).map((link) => link.route)).toEqual([
      '/dashboard',
    ]);
  });

  it('limite le super-admin aux entrées plateforme', () => {
    const routes = service.soloLinksFor(['SUPER_ADMIN']).map((link) => link.route);

    expect(service.homeRouteFor(['SUPER_ADMIN'])).toBe('/supervision');
    expect(routes).toEqual(
      expect.arrayContaining([
        '/supervision',
        '/nouvelle-ecole',
        '/supervision/utilisateurs',
        '/supervision/alertes',
        '/referentiel-territorial',
      ]),
    );
    expect(service.menuGroupsFor(['SUPER_ADMIN'])).toEqual([]);
  });

  it('n’affiche « Mon activité » qu’une seule fois pour un responsable d’activité extra-scolaire', () => {
    expect(service.homeRouteFor(['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'])).toBe('/mon-activite');
    expect(
      service.soloLinksFor(['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE']).map((l) => l.route),
    ).toEqual(['/mon-activite']);
    // Aucun groupe : sinon /mon-activite apparaît une seconde fois (doublon
    // visuel — lien direct + groupe contenant le même unique lien).
    expect(service.menuGroupsFor(['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'])).toEqual([]);
  });

  it('n’affiche « Repas » qu’une seule fois pour un gestionnaire cantine', () => {
    const soloRoutes = service.soloLinksFor(['GESTIONNAIRE_CANTINE']).map((l) => l.route);
    const groupRoutes = service
      .menuGroupsFor(['GESTIONNAIRE_CANTINE'])
      .flatMap((group) => group.links.map((link) => link.route));

    expect(soloRoutes).toEqual(['/cantine-repas']);
    // /cantine-repas est déjà le lien solo — ne doit pas être répété dans un groupe.
    expect(groupRoutes).not.toContain('/cantine-repas');
    expect(groupRoutes).toContain('/cantine');
  });

  it('oriente le ministère et les directions centrales vers les interfaces institutionnelles', () => {
    expect(service.homeRouteFor(['MINISTRE'])).toBe('/pilotage-national');
    expect(service.homeRouteFor(['DREN'])).toBe('/pilotage-territorial');
    expect(service.homeRouteFor(['DRH'])).toBe('/institutionnel');

    const dtsiRoutes = service.soloLinksFor(['DTSI']).map((link) => link.route);
    expect(dtsiRoutes).toEqual(expect.arrayContaining(['/institutionnel', '/connecteur-sige']));
  });
});

/**
 * Atterrissage canonique DIRECT.
 *
 * `homeRouteFor` renvoie une route à plat (`/dashboard`). Naviguer dessus après
 * connexion faisait passer chaque utilisateur par le filet `**`, qui la
 * réécrivait en `/{slug}/logiciel/dashboard` : le « filet de compatibilité
 * legacy » était en réalité le chemin nominal de toute navigation post-login.
 */
describe('UserJourneyService — canonicalHomeRouteFor', () => {
  const service = new UserJourneyService();

  it('préfixe la route école avec le slug de l’établissement', () => {
    expect(service.canonicalHomeRouteFor({ roles: ['DIRECTEUR'], ecoleSlug: 'ecole-a' })).toBe(
      '/ecole-a/logiciel/dashboard',
    );
  });

  it('préfixe aussi le parent', () => {
    expect(service.canonicalHomeRouteFor({ roles: ['PARENT'], ecoleSlug: 'ecole-a' })).toBe(
      '/ecole-a/logiciel/parent/dashboard',
    );
  });

  it('ne double PAS le préfixe du super-admin (/supervision est déjà son espace)', () => {
    expect(service.canonicalHomeRouteFor({ roles: ['SUPER_ADMIN'] })).toBe('/supervision');
  });

  it('place un compte tutelle sous /ministere', () => {
    expect(service.canonicalHomeRouteFor({ roles: ['SUPERVISEUR_MENA'] })).toBe(
      '/ministere/pilotage-national',
    );
  });

  it('retombe sur la route à plat si aucun espace canonique (slug absent)', () => {
    expect(service.canonicalHomeRouteFor({ roles: ['DIRECTEUR'], ecoleSlug: null })).toBe(
      '/dashboard',
    );
  });
});

it('ouvre les outils pédagogiques aux enseignants sans étendre les droits ATSEM', () => {
  const service = new UserJourneyService();
  const liens = (role: 'ENSEIGNANT' | 'ATSEM') =>
    service.menuGroupsFor([role]).flatMap((g) => g.links.map((l) => l.route));
  for (const route of [
    '/groupes',
    '/evaluations',
    '/bulletin-trimestre',
    '/emploi-du-temps',
    '/cahier',
    '/aide-maison',
  ])
    expect(liens('ENSEIGNANT')).toContain(route);
  expect(liens('ENSEIGNANT')).not.toContain('/suivi-journalier');
  for (const role of ['ENSEIGNANT', 'ATSEM'] as const) {
    expect(liens(role)).toContain('/pointage');
    expect(liens(role)).not.toContain('/gestion-sorties');
  }
  expect(liens('ATSEM')).not.toContain('/evaluations');
  expect(liens('ATSEM')).not.toContain('/groupes');
});

it('aligne le menu initial sur l’accueil professionnel des comptes mixtes', () => {
  const service = new UserJourneyService();
  for (const role of ['ENSEIGNANT', 'DIRECTEUR'] as const) {
    const roles = [role, 'PARENT'] as const;
    expect(service.soloLinksFor(roles)[0].route).toBe(service.homeRouteFor(roles));
    expect(service.menuGroupsFor(roles)).toEqual(service.menuGroupsFor([role]));
  }
});
