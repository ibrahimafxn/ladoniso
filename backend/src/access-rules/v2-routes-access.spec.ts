import 'reflect-metadata';
import {
  GUARDS_METADATA,
  PATH_METADATA,
  METHOD_METADATA,
} from '@nestjs/common/constants';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums/roles.enum';
import { PilotageNationalController } from '../pilotage-national/pilotage-national.controller';
import { PilotageTerritorialController } from '../pilotage-territorial/pilotage-territorial.controller';
import { ConnecteurSigeController } from '../connecteur-sige/connecteur-sige.controller';
import { LogsController } from '../logs/logs.controller';
import { PresencesController } from '../presences/presences.controller';
import {
  FacilityController,
  FacilityTutelleController,
} from '../facility/facility.controller';
import { SchoolsController } from '../schools/schools.controller';
import { ReferentielCiController } from '../referentiel-ci/referentiel-ci.controller';
import { UsersListController } from '../famille/famille.controller';
import { AuthController } from '../auth/auth.controller';
import { AcquisController } from '../acquis/acquis.controller';
import { AlertingController } from '../alerting/alerting.controller';
import { ConsentsController } from '../consentements/consentements.controller';
import { DashboardController } from '../dashboard/dashboard.controller';
import { ElevesController } from '../eleves/eleves.controller';
import { EvaluationsController } from '../evaluations/evaluations.controller';
import { MessagesController } from '../messages/messages.controller';
import { NotificationsController } from '../notifications/notifications.controller';
import { PortfolioController } from '../portfolio/portfolio.controller';
import { ReferentielTerritorialController } from '../referentiel-territorial/referentiel-territorial.controller';
import { RgpdController } from '../rgpd/rgpd.controller';
import { SectionsController } from '../sections/sections.controller';
import { StatmenController } from '../statmen/statmen.controller';
import { ObservationsController } from '../carnet-numerique/observations.controller';

type ControllerClass = { prototype: Record<string, unknown> };

function controllerPaths(controller: ControllerClass): string[] {
  const raw = Reflect.getMetadata(PATH_METADATA, controller) as
    | string
    | string[]
    | undefined;
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
}

function guardNames(controller: ControllerClass): string[] {
  const guards = (Reflect.getMetadata(GUARDS_METADATA, controller) ??
    []) as Array<Function>;
  return guards.map((guard) => guard.name);
}

function methodGuardNames(
  controller: ControllerClass,
  methodName: string,
): string[] {
  const guards = (Reflect.getMetadata(
    GUARDS_METADATA,
    controller.prototype[methodName],
  ) ?? []) as Array<Function>;
  return guards.map((guard) => guard.name);
}

function classRoles(controller: ControllerClass): Role[] {
  return (Reflect.getMetadata(ROLES_KEY, controller) ?? []) as Role[];
}

function methodRoles(controller: ControllerClass, methodName: string): Role[] {
  return (Reflect.getMetadata(ROLES_KEY, controller.prototype[methodName]) ??
    []) as Role[];
}

function expectRoles(actual: Role[], expected: Role[]) {
  expect(actual).toEqual(expect.arrayContaining(expected));
}

function expectNoRoles(actual: Role[], denied: Role[]) {
  for (const role of denied) {
    expect(actual).not.toContain(role);
  }
}

describe('V2 route access rules', () => {
  it('réserve incarnation et révocation de tokens au SUPER_ADMIN avec MFA', () => {
    expect(methodRoles(AuthController, 'impersonate')).toEqual([
      Role.SUPER_ADMIN,
    ]);
    expect(methodRoles(AuthController, 'revokeAll')).toEqual([
      Role.SUPER_ADMIN,
    ]);
    expect(methodGuardNames(AuthController, 'impersonate')).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'MfaGuard', 'RolesGuard']),
    );
    expect(methodGuardNames(AuthController, 'revokeAll')).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'MfaGuard', 'RolesGuard']),
    );
  });

  it('expose le pilotage national en API v2 et le réserve aux rôles nationaux', () => {
    expect(controllerPaths(PilotageNationalController)).toContain(
      'api/v2/pilotage-national',
    );
    expect(guardNames(PilotageNationalController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
    );

    const roles = classRoles(PilotageNationalController);
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [
      Role.DREN,
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.ENSEIGNANT,
      Role.PARENT,
    ]);
  });

  it('réserve le pilotage territorial DRENA aux rôles régionaux', () => {
    expect(controllerPaths(PilotageTerritorialController)).toContain(
      'api/v2/pilotage-territorial',
    );
    expect(guardNames(PilotageTerritorialController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
    );

    const drenaRoles = methodRoles(PilotageTerritorialController, 'getByDrena');
    expectRoles(drenaRoles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_DRENA,
      Role.DREN,
    ]);
    expectNoRoles(drenaRoles, [
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
      Role.PARENT,
    ]);

    const ieppRoles = methodRoles(PilotageTerritorialController, 'getByIepp');
    expectRoles(ieppRoles, [Role.SUPER_ADMIN, Role.SUPERVISEUR_IEPP]);
    expectNoRoles(ieppRoles, [Role.DREN, Role.PARENT, Role.ENSEIGNANT]);
  });

  it('réserve les exports SIGE aux rôles nationaux DISI/DPS/DGPE/Ministère', () => {
    expect(controllerPaths(ConnecteurSigeController)).toContain(
      'api/v2/connecteur-sige',
    );
    expect(guardNames(ConnecteurSigeController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
    );

    const roles = classRoles(ConnecteurSigeController);
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [Role.DREN, Role.DIRECTEUR, Role.ADMIN, Role.PARENT]);
  });

  it('protège les observations du carnet numérique (V2-22) : saisie enseignant, validation/suppression direction, lecture parent', () => {
    expect(controllerPaths(ObservationsController)).toContain(
      'api/v2/carnet-numerique',
    );
    expect(guardNames(ObservationsController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard', 'TenantGuard']),
    );

    const create = methodRoles(ObservationsController, 'create');
    expectRoles(create, [Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN]);
    expectNoRoles(create, [Role.PARENT, Role.ATSEM, Role.MINISTRE, Role.DREN]);

    for (const method of ['validate', 'remove']) {
      const roles = methodRoles(ObservationsController, method);
      expectRoles(roles, [Role.DIRECTEUR, Role.ADMIN]);
      expectNoRoles(roles, [Role.PARENT, Role.ENSEIGNANT, Role.ATSEM]);
    }

    const read = methodRoles(ObservationsController, 'findByEleve');
    expectRoles(read, [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectNoRoles(read, [
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
      Role.DREN,
    ]);

    // V2-22-02/03 : dossier longitudinal et son PDF suivent le même verrou.
    for (const method of ['getDossier', 'getDossierPdf']) {
      const roles = methodRoles(ObservationsController, method);
      expectRoles(roles, [
        Role.PARENT,
        Role.ENSEIGNANT,
        Role.DIRECTEUR,
        Role.ADMIN,
      ]);
      expectNoRoles(roles, [
        Role.MINISTRE,
        Role.DGPE,
        Role.DPS,
        Role.DISI,
        Role.DREN,
      ]);
    }
  });

  it('expose la validation de schéma SIGE (V2-S1-06) sous le même verrou national', () => {
    expect(typeof ConnecteurSigeController.prototype.validateSchema).toBe(
      'function',
    );
    // @Roles est posé au niveau classe — la validation hérite du même verrou
    // que les exports : SUPER_ADMIN + tutelle nationale, jamais DREN/école.
    const roles = classRoles(ConnecteurSigeController);
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [
      Role.DREN,
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.PARENT,
      Role.ENSEIGNANT,
    ]);
  });

  it('réserve l’export audit DISI aux rôles ministériels autorisés', () => {
    expect(controllerPaths(LogsController)).toContain('api/v2/logs');
    expect(guardNames(LogsController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
    );

    const roles = methodRoles(LogsController, 'exportDisi');
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [Role.DREN, Role.DIRECTEUR, Role.ADMIN, Role.PARENT]);
  });

  it('réserve la vérification d’intégrité de la chaîne d’audit aux rôles DISI (V2-S1-01)', () => {
    const roles = methodRoles(LogsController, 'verifyChain');
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [
      Role.DREN,
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.PARENT,
      Role.ENSEIGNANT,
    ]);
  });

  it('protège les présences QR par rôle école et tenant', () => {
    expect(controllerPaths(PresencesController)).toContain('api/v2/presences');
    expect(guardNames(PresencesController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard', 'TenantGuard']),
    );

    for (const method of ['generateQr', 'scanQr']) {
      const roles = methodRoles(PresencesController, method);
      expectRoles(roles, [
        Role.ENSEIGNANT,
        Role.ATSEM,
        Role.DIRECTEUR,
        Role.ADMIN,
      ]);
      expectNoRoles(roles, [
        Role.PARENT,
        Role.MINISTRE,
        Role.DGPE,
        Role.DPS,
        Role.DISI,
        Role.DREN,
        Role.SUPERVISEUR_MENA,
      ]);
    }
  });

  it('sépare la synthèse infrastructures tutelle des mutations école', () => {
    // Les vues de tutelle vivent dans un contrôleur SANS TenantGuard : ce guard
    // refuse tout compte sans `ecoleId`, or les rôles de tutelle n'en ont pas.
    // Portées par le contrôleur établissement, ces routes renvoyaient 403 à
    // l'intégralité de leur public (route morte).
    expect(controllerPaths(FacilityTutelleController)).toEqual(
      expect.arrayContaining(['api/v2/infrastructures', 'api/v2/facilities']),
    );
    expect(guardNames(FacilityTutelleController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
    );
    expect(guardNames(FacilityTutelleController)).not.toContain('TenantGuard');

    // …tandis que les mutations école restent, elles, sous TenantGuard.
    expect(guardNames(FacilityController)).toEqual(
      expect.arrayContaining(['JwtAuthGuard', 'RolesGuard', 'TenantGuard']),
    );

    for (const method of ['getNationalSummary', 'getDrenSummary']) {
      const roles = methodRoles(FacilityTutelleController, method);
      expectRoles(roles, [
        Role.SUPER_ADMIN,
        Role.SUPERVISEUR_MENA,
        Role.MINISTRE,
        Role.DGPE,
        Role.DPS,
        Role.DISI,
        Role.SUPERVISEUR_DRENA,
        Role.DREN,
      ]);
      expectNoRoles(roles, [
        Role.PARENT,
        Role.ENSEIGNANT,
        Role.ADMIN,
        Role.DIRECTEUR,
      ]);
    }

    for (const method of ['create', 'update', 'remove']) {
      const roles = methodRoles(FacilityController, method);
      expect(roles).toEqual([Role.DIRECTEUR, Role.ADMIN]);
    }
  });

  it('réserve les pages de configuration école aux directeurs et admins', () => {
    expectRoles(methodRoles(SchoolsController, 'getMonEcole'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(SchoolsController, 'updateMonEcole'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(SchoolsController, 'uploadMonEcoleLogo'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(SchoolsController, 'uploadMonEcoleLoginVisual'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);

    expectRoles(methodRoles(ReferentielCiController, 'upsert'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(ReferentielCiController, 'bootstrap'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(ReferentielCiController, 'remove'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
  });

  it('réserve les mutations utilisateurs aux administrateurs autorisés', () => {
    expectRoles(methodRoles(AuthController, 'register'), [
      Role.ADMIN,
      Role.DIRECTEUR,
      Role.SUPER_ADMIN,
    ]);
    expectRoles(methodRoles(UsersListController, 'resetPassword'), [
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.SUPER_ADMIN,
    ]);
    expectRoles(methodRoles(UsersListController, 'updateUser'), [
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.SUPER_ADMIN,
    ]);
    expectRoles(methodRoles(UsersListController, 'deleteUser'), [
      Role.DIRECTEUR,
      Role.ADMIN,
      Role.SUPER_ADMIN,
    ]);

    expectNoRoles(methodRoles(UsersListController, 'updateUser'), [
      Role.ENSEIGNANT,
      Role.ATSEM,
      Role.PARENT,
    ]);
    expectNoRoles(methodRoles(UsersListController, 'deleteUser'), [
      Role.ENSEIGNANT,
      Role.ATSEM,
      Role.PARENT,
    ]);
  });

  it('réserve les droits RGPD (registre, effacement) aux ADMIN/DIRECTEUR ; opposition exclusivement parent', () => {
    expectRoles(methodRoles(RgpdController, 'effacer'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectNoRoles(methodRoles(RgpdController, 'effacer'), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.ATSEM,
    ]);
    expectRoles(methodRoles(RgpdController, 'opposition'), [Role.PARENT]);
    expectNoRoles(methodRoles(RgpdController, 'opposition'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectRoles(methodRoles(RgpdController, 'getRegistre'), [Role.ADMIN]);
    expectNoRoles(methodRoles(RgpdController, 'getRegistre'), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.DIRECTEUR,
    ]);
  });

  it('réserve le retrait de consentement aux DIRECTEUR/ADMIN', () => {
    expectRoles(methodRoles(ConsentsController, 'revoquerConsentement'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectNoRoles(methodRoles(ConsentsController, 'revoquerConsentement'), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.ATSEM,
    ]);
  });

  it('réserve les mutations carnet numérique (V2-22) aux ENSEIGNANT/DIRECTEUR/ADMIN, lecture parent autorisée', () => {
    expect(controllerPaths(EvaluationsController)).toEqual(
      expect.arrayContaining(['api/v2/evaluations', 'api/v2/carnet-numerique']),
    );
    for (const method of ['create', 'update']) {
      const roles = methodRoles(EvaluationsController, method);
      expectRoles(roles, [Role.ENSEIGNANT, Role.DIRECTEUR, Role.ADMIN]);
      expectNoRoles(roles, [Role.PARENT, Role.ATSEM]);
    }
    expectRoles(methodRoles(EvaluationsController, 'remove'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectNoRoles(methodRoles(EvaluationsController, 'remove'), [
      Role.PARENT,
      Role.ENSEIGNANT,
    ]);
    expectRoles(methodRoles(EvaluationsController, 'getBulletinPdf'), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
  });

  it('réserve le centre de veille (alerting) au concepteur SaaS et aux rôles de tutelle nationale', () => {
    const roles = classRoles(AlertingController);
    expectRoles(roles, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
    ]);
    expectNoRoles(roles, [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.ATSEM,
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
  });

  it('réserve les mutations du référentiel territorial (DRENA/IEPP) au SUPER_ADMIN, lecture aux rôles État', () => {
    for (const method of [
      'createDrena',
      'updateDrena',
      'deleteDrena',
      'createIepp',
      'updateIepp',
      'deleteIepp',
    ]) {
      const roles = methodRoles(ReferentielTerritorialController, method);
      expect(roles).toEqual([Role.SUPER_ADMIN]);
    }
    const read = methodRoles(
      ReferentielTerritorialController,
      'getArborescence',
    );
    expectRoles(read, [
      Role.SUPER_ADMIN,
      Role.SUPERVISEUR_MENA,
      Role.MINISTRE,
      Role.DGPE,
      Role.DPS,
      Role.DISI,
      Role.DREN,
    ]);
    expectNoRoles(read, [Role.PARENT, Role.ENSEIGNANT, Role.ATSEM]);
  });

  it("réserve le dashboard école (compteurs / acquis / vue d'ensemble) aux DIRECTEUR/ADMIN", () => {
    for (const method of [
      'getCompteurs',
      'getSyntheseAcquis',
      'getVueEnsemble',
    ]) {
      const roles = methodRoles(DashboardController, method);
      expectRoles(roles, [Role.DIRECTEUR, Role.ADMIN]);
      expectNoRoles(roles, [Role.PARENT, Role.ENSEIGNANT, Role.ATSEM]);
    }
  });

  it('réserve les rapports statmen / rapports SIGE aux DIRECTEUR/ADMIN (V2-33 amorce)', () => {
    expect(controllerPaths(StatmenController)).toEqual(
      expect.arrayContaining(['api/v2/statmen', 'api/v2/rapports']),
    );
    expectRoles(classRoles(StatmenController), [Role.DIRECTEUR, Role.ADMIN]);
    expectNoRoles(classRoles(StatmenController), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.ATSEM,
    ]);
  });

  it('réserve les mutations journal-vie / portfolio (V2-21) aux ENSEIGNANT+, validation aux DIRECTEUR/ADMIN', () => {
    expect(controllerPaths(PortfolioController)).toEqual(
      expect.arrayContaining(['api/v2/portfolio', 'api/v2/journal-vie']),
    );
    expectRoles(methodRoles(PortfolioController, 'validateItem'), [
      Role.DIRECTEUR,
      Role.ADMIN,
    ]);
    expectNoRoles(methodRoles(PortfolioController, 'validateItem'), [
      Role.PARENT,
      Role.ENSEIGNANT,
      Role.ATSEM,
    ]);
  });
});

/**
 * Garde générique V2-S1-02 : pour chaque contrôleur exposant une route
 * `api/v2/*`, toute méthode-route (annotée `@Get/@Post/@Patch/@Put/@Delete`)
 * doit porter une annotation `@Roles` (au niveau méthode ou classe).
 * Empêche l'introduction silencieuse d'un endpoint sans contrôle RBAC.
 */
const V2_CONTROLLERS: Array<{ name: string; ctrl: ControllerClass }> = [
  { name: 'AcquisController', ctrl: AcquisController },
  { name: 'AlertingController', ctrl: AlertingController },
  { name: 'ConnecteurSigeController', ctrl: ConnecteurSigeController },
  { name: 'ConsentsController', ctrl: ConsentsController },
  { name: 'DashboardController', ctrl: DashboardController },
  { name: 'ElevesController', ctrl: ElevesController },
  { name: 'EvaluationsController', ctrl: EvaluationsController },
  { name: 'FacilityController', ctrl: FacilityController },
  { name: 'LogsController', ctrl: LogsController },
  { name: 'MessagesController', ctrl: MessagesController },
  { name: 'NotificationsController', ctrl: NotificationsController },
  { name: 'PilotageNationalController', ctrl: PilotageNationalController },
  {
    name: 'PilotageTerritorialController',
    ctrl: PilotageTerritorialController,
  },
  { name: 'PortfolioController', ctrl: PortfolioController },
  { name: 'PresencesController', ctrl: PresencesController },
  {
    name: 'ReferentielTerritorialController',
    ctrl: ReferentielTerritorialController,
  },
  { name: 'RgpdController', ctrl: RgpdController },
  { name: 'SchoolsController', ctrl: SchoolsController },
  { name: 'SectionsController', ctrl: SectionsController },
  { name: 'StatmenController', ctrl: StatmenController },
  { name: 'ObservationsController', ctrl: ObservationsController },
];

function isRouteMethod(ctrl: ControllerClass, methodName: string): boolean {
  const fn = ctrl.prototype[methodName] as unknown;
  if (typeof fn !== 'function') return false;
  // NestJS annote les handlers avec METHOD_METADATA (verb HTTP). Si présent,
  // c'est un endpoint exposé.
  return Reflect.getMetadata(METHOD_METADATA, fn) !== undefined;
}

describe('V2 RBAC coverage — every route method has @Roles', () => {
  for (const { name, ctrl } of V2_CONTROLLERS) {
    const paths = controllerPaths(ctrl);
    if (!paths.some((p) => p.startsWith('api/v2/'))) continue;

    describe(name, () => {
      const methodNames = Object.getOwnPropertyNames(ctrl.prototype).filter(
        (m) => m !== 'constructor' && isRouteMethod(ctrl, m),
      );

      it('expose au moins une route', () => {
        expect(methodNames.length).toBeGreaterThan(0);
      });

      for (const methodName of methodNames) {
        it(`${methodName} porte une annotation @Roles (méthode ou classe)`, () => {
          const m = methodRoles(ctrl, methodName);
          const c = classRoles(ctrl);
          expect(m.length + c.length).toBeGreaterThan(0);
        });
      }

      it('protège tous les endpoints par JwtAuthGuard + RolesGuard', () => {
        expect(guardNames(ctrl)).toEqual(
          expect.arrayContaining(['JwtAuthGuard', 'RolesGuard']),
        );
      });
    });
  }
});
