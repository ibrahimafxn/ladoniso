import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { FamilleService, AccountCaller } from './famille.service';
import { Role } from '../common/enums/roles.enum';

/**
 * SEC — Régression sur l'administration de comptes (`/api/v1/users/:userId`).
 *
 * Ces routes sont indexées par `:userId` : le TenantGuard n'y voit aucun
 * `ecoleId` et les laisse passer intégralement. Le cloisonnement repose donc
 * ENTIÈREMENT sur le service. Avant correctif, un DIRECTEUR pouvait :
 *   - se PATCHer lui-même en SUPER_ADMIN (élévation de privilèges, puis accès
 *     à toutes les écoles car le TenantGuard laisse passer un SUPER_ADMIN) ;
 *   - réinitialiser le mot de passe de n'importe quel compte de la plateforme ;
 *   - supprimer n'importe quel compte.
 *
 * On instancie le VRAI service (aucun mock du contrôle d'accès) : seuls les
 * modèles Mongo et la blocklist sont simulés.
 */

const ECOLE_A = new Types.ObjectId().toString();
const ECOLE_B = new Types.ObjectId().toString();

const DIRECTEUR_A: AccountCaller = {
  userId: new Types.ObjectId().toString(),
  roles: [Role.DIRECTEUR],
  ecoleId: ECOLE_A,
};

const SUPER_ADMIN: AccountCaller = {
  userId: new Types.ObjectId().toString(),
  roles: [Role.SUPER_ADMIN],
  ecoleId: null,
};

interface FakeUser {
  _id: Types.ObjectId;
  ecoleId: string | null;
  roles: string[];
  email?: string;
}

function buildService(
  target: FakeUser | null,
  options: { findOneResult?: FakeUser | null; updateError?: unknown } = {},
) {
  const findByIdAndUpdate = jest.fn().mockReturnValue({
    select: () => ({
      lean: () => ({
        exec: () =>
          options.updateError
            ? Promise.reject(options.updateError)
            : Promise.resolve(target),
      }),
    }),
    lean: () => ({
      exec: () =>
        options.updateError
          ? Promise.reject(options.updateError)
          : Promise.resolve(target),
    }),
  });
  const findByIdAndDelete = jest
    .fn()
    .mockReturnValue({ exec: () => Promise.resolve(target) });

  const userModel = {
    findById: jest.fn().mockReturnValue({
      exec: () => Promise.resolve(target),
    }),
    findOne: jest.fn().mockResolvedValue(options.findOneResult ?? null),
    findByIdAndUpdate,
    findByIdAndDelete,
  };

  const blocklist = {
    revokeAllForUser: jest.fn().mockResolvedValue(undefined),
  };

  const service = new FamilleService(
    avecTransactions({}),
    userModel as never,
    {} as never, // crypto
    {} as never, // uploadService
    {} as never, // eleveAccess
    blocklist as never,
    {
      updateMany: jest
        .fn()
        .mockReturnValue({ exec: async () => ({ matchedCount: 1 }) }),
    } as never,
  );

  return {
    service,
    userModel,
    blocklist,
    findByIdAndUpdate,
    findByIdAndDelete,
  };
}

function userInEcole(
  ecoleId: string | null,
  roles: string[] = [Role.PARENT],
): FakeUser {
  return { _id: new Types.ObjectId(), ecoleId, roles };
}

describe('FamilleService — cloisonnement de l’administration de comptes', () => {
  describe('updateUser', () => {
    it("REFUSE qu'un DIRECTEUR s'attribue SUPER_ADMIN (élévation de privilèges)", async () => {
      const self = userInEcole(ECOLE_A, [Role.DIRECTEUR]);
      const { service, findByIdAndUpdate } = buildService(self);

      await expect(
        service.updateUser(
          self._id.toString(),
          { roles: [Role.SUPER_ADMIN] },
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ForbiddenException);

      // Aucune écriture ne doit avoir eu lieu.
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it("REFUSE qu'un DIRECTEUR attribue un rôle de tutelle (SUPERVISEUR_MENA)", async () => {
      const target = userInEcole(ECOLE_A, [Role.ENSEIGNANT]);
      const { service, findByIdAndUpdate } = buildService(target);

      await expect(
        service.updateUser(
          target._id.toString(),
          { roles: [Role.SUPERVISEUR_MENA] },
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it("REFUSE qu'un DIRECTEUR de l'école A modifie un compte de l'école B", async () => {
      const target = userInEcole(ECOLE_B, [Role.ENSEIGNANT]);
      const { service, findByIdAndUpdate } = buildService(target);

      await expect(
        service.updateUser(
          target._id.toString(),
          { nom: 'Pirate' },
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('REFUSE de modifier un compte avec un email déjà utilisé', async () => {
      const target = userInEcole(ECOLE_A, [Role.PARENT]);
      target.email = 'parent@ecole.ci';
      const duplicate = userInEcole(ECOLE_A, [Role.ENSEIGNANT]);
      duplicate.email = 'ibrahima.fxn@gmail.com';
      const { service, userModel, findByIdAndUpdate } = buildService(target, {
        findOneResult: duplicate,
      });

      await expect(
        service.updateUser(
          target._id.toString(),
          { email: '  Ibrahima.FXN@gmail.com  ' },
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ConflictException);

      expect(userModel.findOne).toHaveBeenCalledWith({
        email: 'ibrahima.fxn@gmail.com',
        ecoleId: target.ecoleId,
        _id: { $ne: target._id },
      });
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('convertit le doublon Mongo E11000 en ConflictException', async () => {
      const target = userInEcole(ECOLE_A, [Role.PARENT]);
      target.email = 'parent@ecole.ci';
      const { service, findByIdAndUpdate } = buildService(target, {
        findOneResult: null,
        updateError: {
          code: 11000,
          keyPattern: { email: 1 },
          keyValue: { email: 'ibrahima.fxn@gmail.com' },
        },
      });

      await expect(
        service.updateUser(
          target._id.toString(),
          { email: 'ibrahima.fxn@gmail.com' },
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ConflictException);
      expect(findByIdAndUpdate).toHaveBeenCalled();
    });

    it('AUTORISE un DIRECTEUR à attribuer un rôle école dans SA propre école', async () => {
      const target = userInEcole(ECOLE_A, [Role.PARENT]);
      const { service, findByIdAndUpdate, blocklist } = buildService(target);

      await service.updateUser(
        target._id.toString(),
        { roles: [Role.ENSEIGNANT] },
        DIRECTEUR_A,
      );

      expect(findByIdAndUpdate).toHaveBeenCalled();
      // Un changement de rôle doit couper les sessions : les rôles voyagent
      // dans le JWT, sinon la rétrogradation ne prendrait effet qu'à
      // l'expiration du token.
      expect(blocklist.revokeAllForUser).toHaveBeenCalledWith(
        target._id.toString(),
      );
    });

    it('AUTORISE un SUPER_ADMIN à attribuer SUPER_ADMIN', async () => {
      const target = userInEcole(ECOLE_B, [Role.DIRECTEUR]);
      const { service, findByIdAndUpdate } = buildService(target);

      await service.updateUser(
        target._id.toString(),
        { roles: [Role.SUPER_ADMIN] },
        SUPER_ADMIN,
      );

      expect(findByIdAndUpdate).toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it("REFUSE qu'un DIRECTEUR réinitialise le mot de passe d'un compte d'une AUTRE école", async () => {
      const target = userInEcole(ECOLE_B, [Role.PARENT]);
      const { service, findByIdAndUpdate } = buildService(target);

      await expect(
        service.resetPassword(
          target._id.toString(),
          'motdepasse123',
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it("REFUSE qu'un DIRECTEUR réinitialise le mot de passe d'un SUPER_ADMIN de sa propre école", async () => {
      const target = userInEcole(ECOLE_A, [Role.SUPER_ADMIN]);
      const { service, findByIdAndUpdate } = buildService(target);

      await expect(
        service.resetPassword(
          target._id.toString(),
          'motdepasse123',
          DIRECTEUR_A,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('AUTORISE la réinitialisation dans sa propre école ET révoque les sessions', async () => {
      const target = userInEcole(ECOLE_A, [Role.PARENT]);
      const { service, blocklist } = buildService(target);

      await service.resetPassword(
        target._id.toString(),
        'MotDePasse123',
        DIRECTEUR_A,
      );

      // Une réinitialisation fait suite à une perte/compromission : laisser
      // vivre les sessions ouvertes laisserait l'attaquant en place.
      expect(blocklist.revokeAllForUser).toHaveBeenCalledWith(
        target._id.toString(),
      );
    });
  });

  describe('deleteUser', () => {
    it("REFUSE qu'un DIRECTEUR supprime un compte d'une AUTRE école", async () => {
      const target = userInEcole(ECOLE_B, [Role.ENSEIGNANT]);
      const { service, findByIdAndDelete } = buildService(target);

      await expect(
        service.deleteUser(target._id.toString(), DIRECTEUR_A),
      ).rejects.toThrow(ForbiddenException);
      expect(findByIdAndDelete).not.toHaveBeenCalled();
    });

    it('supprime le compte ET révoque ses sessions', async () => {
      const target = userInEcole(ECOLE_A, [Role.ENSEIGNANT]);
      const { service, findByIdAndDelete, blocklist } = buildService(target);

      await service.deleteUser(target._id.toString(), DIRECTEUR_A);

      expect(findByIdAndDelete).toHaveBeenCalled();
      expect(blocklist.revokeAllForUser).toHaveBeenCalledWith(
        target._id.toString(),
      );
    });

    it('lève NotFoundException si le compte cible est introuvable', async () => {
      const { service } = buildService(null);

      await expect(
        service.deleteUser(new Types.ObjectId().toString(), DIRECTEUR_A),
      ).rejects.toThrow(NotFoundException);
    });
  });
});

function avecTransactions(model: object): never {
  return {
    updateMany: jest
      .fn()
      .mockReturnValue({ exec: async () => ({ matchedCount: 1 }) }),
    ...model,
    db: {
      transaction: async (operation: (session: object) => Promise<unknown>) =>
        operation({}),
    },
  } as never;
}
