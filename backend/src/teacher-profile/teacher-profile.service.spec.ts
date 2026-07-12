import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { TeacherProfileService } from './teacher-profile.service';
import { StatutEmploi, NiveauDiplome } from './teacher-profile.schema';

const ECOLE_ID = new Types.ObjectId().toHexString();
const ENS_ID = new Types.ObjectId().toHexString();

const ENSEIGNANT_USER = { roles: ['ENSEIGNANT'], ecoleId: ECOLE_ID };

function userModelReturning(value: Record<string, unknown> | null) {
  return {
    findById: jest.fn().mockReturnValue({
      select: () => ({ lean: () => ({ exec: () => Promise.resolve(value) }) }),
    }),
  };
}

function makeProfileModel() {
  return {
    findOneAndUpdate: jest
      .fn()
      .mockReturnValue({ exec: () => Promise.resolve({ _id: 'p1' }) }),
    findOne: jest.fn().mockReturnValue({
      lean: () => ({ exec: () => Promise.resolve({ _id: 'p1' }) }),
    }),
    find: jest.fn().mockReturnValue({
      lean: () => ({ exec: () => Promise.resolve([{ _id: 'p1' }]) }),
    }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
  };
}

function svc(
  userValue: Record<string, unknown> | null,
  profileModel = makeProfileModel(),
) {
  const service = new TeacherProfileService(
    profileModel as never,
    userModelReturning(userValue) as never,
  );
  return { service, profileModel };
}

const baseDto = {
  enseignantId: ENS_ID,
  statutEmploi: StatutEmploi.CDI,
  diplomes: [],
};

describe('TeacherProfileService.upsert', () => {
  it('refuse un ecoleId invalide (Forbidden)', async () => {
    const { service } = svc(ENSEIGNANT_USER);
    await expect(
      service.upsert('pas-un-objectid', baseDto as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lève NotFound si enseignant introuvable', async () => {
    const { service } = svc(null);
    await expect(
      service.upsert(ECOLE_ID, baseDto as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuse un user sans rôle ENSEIGNANT (BadRequest)', async () => {
    const { service } = svc({ roles: ['PARENT'], ecoleId: ECOLE_ID });
    await expect(
      service.upsert(ECOLE_ID, baseDto as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("refuse un enseignant d'une autre école (Forbidden cross-tenant)", async () => {
    const { service } = svc({
      roles: ['ENSEIGNANT'],
      ecoleId: new Types.ObjectId().toHexString(),
    });
    await expect(
      service.upsert(ECOLE_ID, baseDto as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('dérive diplomePrincipal = diplôme le plus élevé et upsert', async () => {
    const { service, profileModel } = svc(ENSEIGNANT_USER);
    const dto = {
      enseignantId: ENS_ID,
      statutEmploi: StatutEmploi.CDI,
      diplomes: [
        { niveau: NiveauDiplome.BAC },
        { niveau: NiveauDiplome.MASTER },
        { niveau: NiveauDiplome.CAP },
      ],
    };
    await service.upsert(ECOLE_ID, dto as never);
    const update = profileModel.findOneAndUpdate.mock.calls[0][1] as {
      $set: { diplomePrincipal: NiveauDiplome | null };
    };
    expect(update.$set.diplomePrincipal).toBe(NiveauDiplome.MASTER);
    expect(profileModel.findOneAndUpdate.mock.calls[0][2]).toMatchObject({
      upsert: true,
      returnDocument: 'after',
    });
  });

  it('diplomePrincipal = null si aucun diplôme', async () => {
    const { service, profileModel } = svc(ENSEIGNANT_USER);
    await service.upsert(ECOLE_ID, baseDto as never);
    const update = profileModel.findOneAndUpdate.mock.calls[0][1] as {
      $set: { diplomePrincipal: NiveauDiplome | null };
    };
    expect(update.$set.diplomePrincipal).toBeNull();
  });
});

describe('TeacherProfileService — lectures & delete', () => {
  it('findByEnseignant interroge par ecoleId + enseignantId', async () => {
    const { service, profileModel } = svc(ENSEIGNANT_USER);
    await service.findByEnseignant(ECOLE_ID, ENS_ID);
    expect(profileModel.findOne).toHaveBeenCalledTimes(1);
  });

  it('findAllByEcole interroge par ecoleId', async () => {
    const { service, profileModel } = svc(ENSEIGNANT_USER);
    const res = await service.findAllByEcole(ECOLE_ID);
    expect(profileModel.find).toHaveBeenCalledTimes(1);
    expect(res).toHaveLength(1);
  });

  it('delete lève NotFound si aucun document supprimé', async () => {
    const profileModel = {
      ...makeProfileModel(),
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    };
    const { service } = svc(ENSEIGNANT_USER, profileModel);
    await expect(service.delete(ECOLE_ID, ENS_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('delete réussit si un document supprimé', async () => {
    const { service } = svc(ENSEIGNANT_USER);
    await expect(service.delete(ECOLE_ID, ENS_ID)).resolves.toBeUndefined();
  });
});
