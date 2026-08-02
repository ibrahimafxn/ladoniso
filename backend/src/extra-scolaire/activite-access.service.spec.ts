import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ActiviteAccessService } from './activite-access.service';

describe('ActiviteAccessService', () => {
  const ecoleId = new Types.ObjectId().toHexString();
  const autreEcoleId = new Types.ObjectId().toHexString();
  const responsableId = new Types.ObjectId().toHexString();
  const activiteId = new Types.ObjectId().toHexString();

  function makeModel(doc: Record<string, unknown> | null) {
    const chain = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(doc),
    };
    return {
      findById: jest.fn().mockReturnValue(chain),
      findOne: jest.fn().mockReturnValue(chain),
    } as any;
  }

  describe('assertActiviteAllowed', () => {
    it('autorise le responsable sur sa propre activité', async () => {
      const model = makeModel({
        _id: activiteId,
        ecoleId: new Types.ObjectId(ecoleId),
        responsableId: new Types.ObjectId(responsableId),
      });
      const service = new ActiviteAccessService(model);
      await expect(
        service.assertActiviteAllowed(
          activiteId,
          {
            userId: responsableId,
            roles: ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'],
          },
          ecoleId,
        ),
      ).resolves.toBeUndefined();
    });

    it("rejette le responsable sur l'activité d'un collègue de la même école", async () => {
      const model = makeModel({
        _id: activiteId,
        ecoleId: new Types.ObjectId(ecoleId),
        responsableId: new Types.ObjectId(), // affectée à un AUTRE responsable
      });
      const service = new ActiviteAccessService(model);
      await expect(
        service.assertActiviteAllowed(
          activiteId,
          {
            userId: responsableId,
            roles: ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'],
          },
          ecoleId,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it("rejette le responsable sur une activité d'une autre école", async () => {
      const model = makeModel({
        _id: activiteId,
        ecoleId: new Types.ObjectId(autreEcoleId),
        responsableId: new Types.ObjectId(responsableId),
      });
      const service = new ActiviteAccessService(model);
      await expect(
        service.assertActiviteAllowed(
          activiteId,
          {
            userId: responsableId,
            roles: ['RESPONSABLE_ACTIVITE_EXTRA_SCOLAIRE'],
          },
          ecoleId,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('laisse toujours passer DIRECTEUR/ADMIN sur une activité de leur école', async () => {
      const model = makeModel({
        _id: activiteId,
        ecoleId: new Types.ObjectId(ecoleId),
        responsableId: new Types.ObjectId(responsableId),
      });
      const service = new ActiviteAccessService(model);
      await expect(
        service.assertActiviteAllowed(
          activiteId,
          { userId: new Types.ObjectId().toHexString(), roles: ['DIRECTEUR'] },
          ecoleId,
        ),
      ).resolves.toBeUndefined();
    });

    it("rejette DIRECTEUR sur une activité d'une autre école (angle mort TenantGuard)", async () => {
      const model = makeModel({
        _id: activiteId,
        ecoleId: new Types.ObjectId(autreEcoleId),
        responsableId: null,
      });
      const service = new ActiviteAccessService(model);
      await expect(
        service.assertActiviteAllowed(
          activiteId,
          { userId: new Types.ObjectId().toHexString(), roles: ['DIRECTEUR'] },
          ecoleId,
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('getOwnActiviteId', () => {
    it('retourne l’id de l’activité affectée au responsable', async () => {
      const model = makeModel({ _id: activiteId });
      const service = new ActiviteAccessService(model);
      await expect(
        service.getOwnActiviteId(responsableId, ecoleId),
      ).resolves.toBe(activiteId.toString());
    });

    it('rejette si aucune activité ne lui est affectée', async () => {
      const model = makeModel(null);
      const service = new ActiviteAccessService(model);
      await expect(
        service.getOwnActiviteId(responsableId, ecoleId),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
