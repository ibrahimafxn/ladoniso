import { UserJourneyService } from './user-journey.service';

describe('UserJourneyService', () => {
  const service = new UserJourneyService();

  it('oriente le parent vers un menu simple centré sur le suivi enfant', () => {
    expect(service.homeRouteFor(['PARENT'])).toBe('/parent/dashboard');

    const solo = service.soloLinksFor(['PARENT']);
    const groups = service.menuGroupsFor(['PARENT']);
    const routes = groups.flatMap((group) => group.links.map((link) => link.route));

    expect(solo).toEqual([{ route: '/parent/dashboard', icon: '🏡', labelKey: 'menu.accueil' }]);
    expect(routes).toEqual(
      expect.arrayContaining([
        '/journal-de-vie',
        '/messages',
        '/mes-paiements',
        '/bulletins',
        '/agenda',
      ]),
    );
  });

  it('adapte le bulletin parent pour le secondaire', () => {
    const routes = service
      .menuGroupsFor(['PARENT'], { parentSecondaryOnly: true })
      .flatMap((group) => group.links.map((link) => link.route));

    expect(routes).toContain('/bulletin-trimestre');
    expect(routes).not.toContain('/bulletins');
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
        '/cantine',
        '/pilotage',
        '/alerte-decrochage',
        '/registre-ia',
        '/residence-donnees',
        '/file-dsar',
      ]),
    );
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

  it('oriente le ministère et les directions centrales vers les interfaces institutionnelles', () => {
    expect(service.homeRouteFor(['MINISTRE'])).toBe('/pilotage-national');
    expect(service.homeRouteFor(['DREN'])).toBe('/pilotage-territorial');
    expect(service.homeRouteFor(['DRH'])).toBe('/institutionnel');

    const dtsiRoutes = service.soloLinksFor(['DTSI']).map((link) => link.route);
    expect(dtsiRoutes).toEqual(expect.arrayContaining(['/institutionnel', '/connecteur-sige']));
  });
});
