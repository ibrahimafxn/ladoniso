import { SectionsController } from './sections.controller';
import { SectionsService } from './sections.service';
import { Role } from '../common/enums/roles.enum';
import type { AuthRequest } from '../auth/interfaces/auth-request.interface';

describe('SectionsController.findByEcole', () => {
  const userId = '64b000000000000000000001';
  let findByEcole: jest.Mock;
  let controller: SectionsController;

  beforeEach(() => {
    findByEcole = jest.fn();
    controller = new SectionsController({ findByEcole } as unknown as SectionsService);
  });

  function requestWithRoles(roles: Role[]): AuthRequest {
    return { user: { userId, roles } } as unknown as AuthRequest;
  }

  it('laisse la direction consulter toutes les classes même avec un rôle enseignant', () => {
    controller.findByEcole(
      'school-id',
      requestWithRoles([Role.DIRECTEUR, Role.ENSEIGNANT]),
    );

    expect(findByEcole).toHaveBeenCalledWith('school-id', undefined, undefined);
  });

  it('limite un compte enseignant sans rôle de direction à ses classes affectées', () => {
    controller.findByEcole(
      'school-id',
      requestWithRoles([Role.ENSEIGNANT]),
    );

    expect(findByEcole).toHaveBeenCalledWith('school-id', undefined, { enseignantId: userId });
  });
});
