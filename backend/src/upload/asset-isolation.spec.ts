import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { SchoolsService } from '../schools/schools.service';
import { AgendaService } from '../agenda/agenda.service';
import { TypeEvenement } from '../agenda/evenement.schema';
import { isSchoolAssetPath } from './school-asset-path';

const schoolId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const foreignId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const userId = 'cccccccccccccccccccccccc';
const foreignPath = `portfolio/${foreignId}/eleve/prive.pdf`;
const query = (value: unknown) => ({
  lean: () => ({ exec: async () => value }),
});

describe('Fichiers — isolation par école ET usage', () => {
  it.each([
    `schools/${foreignId}/branding/logo.png`,
    foreignPath,
    `schools/${schoolId}/branding/../../prive.png`,
    `schools/${schoolId}/branding/%2e%2e/logo.png`,
    `schools/${schoolId}/branding/logo.png/extra.png`,
    `agenda/${schoolId}/${userId}/photo.png`,
  ])('refuse un logo non autorisé : %s', (path) => {
    expect(isSchoolAssetPath(path, schoolId, 'logo')).toBe(false);
  });

  it.each(['logoMinioPath', 'loginMarketingMinioPath'])(
    'refuse %s avant toute écriture',
    async (field) => {
      const model = { findByIdAndUpdate: jest.fn() };
      const service = new SchoolsService(
        model as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await expect(
        service.updateMonEcole(schoolId, { [field]: foreignPath }),
      ).rejects.toThrow(ForbiddenException);
      expect(model.findByIdAndUpdate).not.toHaveBeenCalled();
    },
  );

  it('ne signe pas un ancien logo pointant sur un fichier privé ou une autre école', async () => {
    const school = {
      _id: schoolId,
      nom: 'A',
      slug: 'ecole-a',
      logoMinioPath: foreignPath,
    };
    const upload = { getSignedUrl: jest.fn(), objectExists: jest.fn() };
    const service = new SchoolsService(
      { findOne: () => query(school) } as never,
      {} as never,
      {} as never,
      {} as never,
      upload as never,
      {} as never,
      {} as never,
    );
    expect(
      (await service.getPublicLoginBrandingBySlug('ecole-a')).logoUrl,
    ).toBeNull();
    expect(upload.getSignedUrl).not.toHaveBeenCalled();
    expect(upload.objectExists).not.toHaveBeenCalled();
  });

  it('préserve les images légitimes et les imports historiques de la même école', () => {
    expect(
      isSchoolAssetPath(
        `schools/${schoolId}/branding/logo.webp`,
        schoolId,
        'logo',
      ),
    ).toBe(true);
    expect(
      isSchoolAssetPath(
        `agenda/${schoolId}/${userId}/123-cover.png`,
        schoolId,
        'agenda',
      ),
    ).toBe(true);
    expect(
      isSchoolAssetPath(`${schoolId}/agenda/rentree.svg`, schoolId, 'agenda'),
    ).toBe(true);
    expect(
      isSchoolAssetPath(
        `schools/${schoolId}/branding/logo.webp`,
        schoolId,
        'agenda',
      ),
    ).toBe(false);
  });

  it('refuse une couverture étrangère avant la création d’un événement', async () => {
    const model = { create: jest.fn() };
    const service = new AgendaService(
      model as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.create(
        {
          ecoleId: schoolId,
          titre: 'Test',
          dateDebut: '2026-12-10',
          dateFin: '2026-12-11',
          type: TypeEvenement.REUNION,
          coverMinioPath: foreignPath,
        },
        { userId, roles: ['DIRECTEUR'] },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(model.create).not.toHaveBeenCalled();
  });

  it('ne signe pas une couverture étrangère déjà enregistrée', async () => {
    const event = {
      ecoleId: new Types.ObjectId(schoolId),
      coverMinioPath: foreignPath,
    };
    const upload = { getSignedUrl: jest.fn() };
    const service = new AgendaService(
      { findById: () => query(event) } as never,
      {} as never,
      { getSectionIdsForUser: async () => null } as never,
      upload as never,
      {} as never,
    );
    expect(
      (
        await service.findById('event-id', schoolId, {
          userId,
          roles: ['DIRECTEUR'],
        })
      ).coverUrl,
    ).toBeNull();
    expect(upload.getSignedUrl).not.toHaveBeenCalled();
  });
});
