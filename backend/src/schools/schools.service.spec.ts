import { ReferentielCiService } from '../referentiel-ci/referentiel-ci.service';
import { Section, NiveauSection } from '../sections/section.schema';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import {
  ConflictException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { SchoolsService } from './schools.service';
import { School } from './school.schema';
import { User } from '../auth/user.schema';
import { MailService } from '../mail/mail.service';
import { Role } from '../common/enums/roles.enum';
import { ReferentielTerritorialService } from '../referentiel-territorial/referentiel-territorial.service';
import { UploadService } from '../upload/upload.service';

const VALID_TOKEN = 'valid-uuid-token';
const FUTURE_DATE = new Date(Date.now() + 86_400_000);
const PAST_DATE = new Date(Date.now() - 1000);

function mockSchoolDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: 'school-id-1',
    nom: 'École Test',
    ville: 'Abidjan',
    pays: 'CI',
    typeEtablissement: 'maternelle',
    adminEmail: 'directeur@test.ci',
    statut: 'trial',
    setupToken: VALID_TOKEN,
    setupTokenExpiresAt: FUTURE_DATE,
    adminCompteActif: false,
    ...overrides,
  };
}

describe('SchoolsService', () => {
  let service: SchoolsService;
  let schoolModel: Record<string, jest.Mock>;
  let userModel: Record<string, jest.Mock>;
  let mailService: Record<string, jest.Mock>;
  let referentiel: Record<string, jest.Mock>;
  let uploadService: Record<string, jest.Mock>;

  beforeEach(async () => {
    schoolModel = {
      findOne: jest.fn(),
      create: jest.fn(),
      // genererSlugUnique() : pas de collision de slug par défaut.
      exists: jest.fn().mockResolvedValue(false),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          lean: jest
            .fn()
            .mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
        }),
      }),
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn() }),
      }),
      findByIdAndUpdate: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn() }),
      }),
    };

    Object.assign(schoolModel, {
      db: {
        transaction: (run: (session: object) => unknown) => run({}),
        db: {},
      },
      collection: { name: 'schools' },
      findOneAndUpdate: jest.fn().mockResolvedValue({}),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    userModel = {
      findOne: jest.fn(),
      create: jest.fn(),
    };

    mailService = {
      sendSetupInvitation: jest.fn().mockResolvedValue(undefined),
      sendWelcome: jest.fn().mockResolvedValue(undefined),
    };

    referentiel = {
      resoudreRattachement: jest.fn().mockResolvedValue({
        codeIepp: 'IEPP-TEST',
        regionDrena: 'Abidjan 1',
      }),
    };

    uploadService = {
      getSignedUrl: jest.fn().mockResolvedValue(null),
      uploadFile: jest.fn().mockImplementation(async (path: string) => path),
      objectExists: jest.fn().mockResolvedValue(true),
      deleteSchoolObjects: jest.fn().mockResolvedValue(0),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SchoolsService,
        {
          provide: ReferentielCiService,
          useValue: { bootstrap: jest.fn().mockResolvedValue({}) },
        },
        {
          provide: getModelToken(Section.name),
          useValue: { updateOne: jest.fn().mockResolvedValue({}) },
        },
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: MailService, useValue: mailService },
        { provide: ReferentielTerritorialService, useValue: referentiel },
        { provide: UploadService, useValue: uploadService },
      ],
    }).compile();

    service = module.get<SchoolsService>(SchoolsService);
  });

  // ── setup() ───────────────────────────────────────────────────────────────
  describe('setup()', () => {
    const setupDto = {
      password: 'motdepasse123',
      prenom: 'Ibrahima',
      nom: 'Diallo',
    };

    it('active le compte directeur avec un token valide', async () => {
      schoolModel.findOne.mockResolvedValue(mockSchoolDoc());
      userModel.findOne.mockResolvedValue(null);
      userModel.create.mockResolvedValue({});
      schoolModel.findByIdAndUpdate.mockResolvedValue({});

      const result = await service.setup(VALID_TOKEN, setupDto);

      expect(userModel.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            email: 'directeur@test.ci',
            roles: [Role.DIRECTEUR],
            ecoleId: 'school-id-1',
            prenom: 'Ibrahima',
            nom: 'Diallo',
          }),
        ],
        { session: expect.anything() },
      );
      expect(schoolModel.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: 'school-id-1',
          setupToken: VALID_TOKEN,
        }),
        {
          $set: expect.objectContaining({
            setupToken: null,
            adminCompteActif: true,
          }),
        },
        { session: expect.anything() },
      );
      expect(mailService.sendWelcome).toHaveBeenCalledWith(
        expect.objectContaining({ prenom: 'Ibrahima' }),
      );
      expect(result.message).toMatch(/activ/i);
    });

    it('rejette un token invalide', async () => {
      schoolModel.findOne.mockResolvedValue(null);
      await expect(service.setup('bad-token', setupDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejette un token expiré', async () => {
      schoolModel.findOne.mockResolvedValue(
        mockSchoolDoc({ setupTokenExpiresAt: PAST_DATE }),
      );
      await expect(service.setup(VALID_TOKEN, setupDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejette si le compte est déjà activé', async () => {
      schoolModel.findOne.mockResolvedValue(
        mockSchoolDoc({ adminCompteActif: true }),
      );
      await expect(service.setup(VALID_TOKEN, setupDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejette si un user existe déjà pour cet email', async () => {
      schoolModel.findOne.mockResolvedValue(mockSchoolDoc());
      userModel.findOne.mockResolvedValue({ email: 'directeur@test.ci' });
      await expect(service.setup(VALID_TOKEN, setupDto)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ── findById() ────────────────────────────────────────────────────────────
  describe('findById()', () => {
    it("retourne l'école si elle existe", async () => {
      const school = mockSchoolDoc();
      schoolModel.findById.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(school) }),
      });

      const result = await service.findById('507f1f77bcf86cd799439011');
      expect(result.nom).toBe('École Test');
    });

    it('lève NotFoundException si école introuvable', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });
      await expect(
        service.findById('507f1f77bcf86cd799439011'),
      ).rejects.toThrow(NotFoundException);
    });

    it("lève NotFoundException sans requêter la base si l'id n'est pas un ObjectId (ex. « mena-national »)", async () => {
      schoolModel.findById.mockClear();
      await expect(service.findById('mena-national')).rejects.toThrow(
        NotFoundException,
      );
      expect(schoolModel.findById).not.toHaveBeenCalled();
    });
  });

  describe('getPublicLoginBranding()', () => {
    it('ouvre le portail avec un style autorisé si le style enregistré est désactivé', async () => {
      const school = mockSchoolDoc({
        slug: 'cossef',
        theme: { preset: 'premium-noir-or' },
        allowedThemePresets: ['standard-doniso'],
      });
      schoolModel.findOne.mockReturnValue({
        lean: () => ({ exec: async () => school }),
      });
      await expect(
        service.getPublicLoginBrandingBySlug('cossef'),
      ).resolves.toMatchObject({
        slug: 'cossef',
        theme: { preset: 'standard-doniso' },
      });
    });

    it('renvoie 404 sans CastError pour un portail non rattaché (« mena-national »)', async () => {
      schoolModel.findById.mockClear();
      await expect(
        service.getPublicLoginBranding('mena-national'),
      ).rejects.toThrow(NotFoundException);
      expect(schoolModel.findById).not.toHaveBeenCalled();
    });

    describe('deletePermanently()', () => {
      const schoolId = '507f1f77bcf86cd799439011';

      it('refuse une école non archivée avant de supprimer les fichiers', async () => {
        schoolModel.findById.mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
          }),
        });

        await expect(
          service.deletePermanently(schoolId, 'École Test'),
        ).rejects.toThrow(BadRequestException);
        expect(uploadService.deleteSchoolObjects).not.toHaveBeenCalled();
      });

      it('exige le nom exact avant toute suppression de fichiers', async () => {
        schoolModel.findById.mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue(mockSchoolDoc({ archivedAt: new Date() })),
          }),
        });

        await expect(
          service.deletePermanently(schoolId, 'École test'),
        ).rejects.toThrow(BadRequestException);
        expect(uploadService.deleteSchoolObjects).not.toHaveBeenCalled();
      });

      it('supprime les collections du tenant, les justificatifs et conserve admin_audit', async () => {
        const dossierId = '507f191e810c19729de860ea';
        const deletedCollections: string[] = [];
        const database = {
          collection: jest.fn((name: string) => ({
            find: jest.fn(() => ({
              toArray: jest
                .fn()
                .mockResolvedValue(
                  name === 'dossiers_scolarite' ? [{ _id: dossierId }] : [],
                ),
            })),
            deleteMany: jest.fn(async () => {
              deletedCollections.push(name);
              return { deletedCount: 1 };
            }),
            deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
          })),
          listCollections: jest.fn(() => ({
            toArray: jest
              .fn()
              .mockResolvedValue([
                { name: 'eleves' },
                { name: 'counters' },
                { name: 'admin_audit' },
                { name: 'schools' },
              ]),
          })),
        };
        schoolModel.db.db = database;
        schoolModel.findById.mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue(mockSchoolDoc({ archivedAt: new Date() })),
          }),
        });
        uploadService.deleteSchoolObjects.mockResolvedValue(3);

        await expect(
          service.deletePermanently(schoolId, 'École Test'),
        ).resolves.toEqual({
          schoolName: 'École Test',
          documentsDeleted: 3,
          filesDeleted: 3,
        });
        expect(uploadService.deleteSchoolObjects).toHaveBeenCalledWith(
          schoolId,
          [`justificatifs-versement/${dossierId}/`],
        );
        expect(deletedCollections).toEqual(['eleves', 'counters']);
      });
    });
  });

  describe('uploadBrandingAsset()', () => {
    it('versionne chaque image afin qu’un remplacement ne réutilise pas une ancienne URL en cache', async () => {
      schoolModel.findById.mockReturnValue({
        lean: () => ({ exec: async () => mockSchoolDoc() }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: async () => mockSchoolDoc() }),
      });
      uploadService.uploadFile.mockImplementation(async (path: string) => path);
      await service.uploadBrandingAsset('school-id-1', 'logo', {
        buffer: Buffer.from('image'),
        mimetype: 'image/png',
      } as Express.Multer.File);
      await service.uploadBrandingAsset('school-id-1', 'logo', {
        buffer: Buffer.from('image'),
        mimetype: 'image/png',
      } as Express.Multer.File);
      const first = uploadService.uploadFile.mock.calls[0][0];
      const second = uploadService.uploadFile.mock.calls[1][0];
      expect(first).toMatch(
        /^schools\/school-id-1\/branding\/logo\.[a-f0-9-]+\.png$/,
      );
      expect(second).not.toBe(first);
    });

    it('téléverse un logo école et met à jour le profil', async () => {
      schoolModel.findById
        .mockReturnValueOnce({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
          }),
        })
        .mockReturnValueOnce({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({
              ...mockSchoolDoc(),
              logoMinioPath: 'schools/school-id-1/branding/logo.webp',
            }),
          }),
        });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            ...mockSchoolDoc(),
            logoMinioPath: 'schools/school-id-1/branding/logo.webp',
          }),
        }),
      });
      uploadService.getSignedUrl
        .mockResolvedValueOnce('https://cdn.test/logo.webp')
        .mockResolvedValueOnce('https://cdn.test/logo.webp');

      const result = await service.uploadBrandingAsset('school-id-1', 'logo', {
        buffer: Buffer.from('x'),
        mimetype: 'image/webp',
      } as Express.Multer.File);

      expect(uploadService.uploadFile).toHaveBeenCalled();
      expect(result.url).toBe('https://cdn.test/logo.webp');
      expect(result.school.logoUrl).toBe('https://cdn.test/logo.webp');
    });
  });

  describe('searchPublicDirectory()', () => {
    it('retourne un annuaire public réduit avec logo signé', async () => {
      const exec = jest.fn().mockResolvedValue([
        mockSchoolDoc({
          _id: 'school-a',
          nom: 'Lycée Danané',
          theme: { preset: 'premium-noir-or' },
          allowedThemePresets: ['standard-doniso'],
          ville: 'Danané',
          typeEtablissement: 'lycee',
          logoMinioPath: 'schools/school-a/branding/logo.webp',
          adminCompteActif: true,
          statut: 'active',
        }),
      ]);
      const lean = jest.fn().mockReturnValue({ exec });
      const limit = jest.fn().mockReturnValue({ lean });
      const sort = jest.fn().mockReturnValue({ limit });
      schoolModel.find.mockReturnValue({ sort });
      uploadService.getSignedUrl.mockResolvedValue(
        'https://cdn.test/school-a-logo.webp',
      );

      const result = await service.searchPublicDirectory('Danané');

      expect(schoolModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          adminCompteActif: true,
          statut: { $in: ['active', 'trial'] },
        }),
      );
      expect(result).toEqual([
        expect.objectContaining({
          _id: 'school-a',
          nom: 'Lycée Danané',
          logoUrl: 'https://cdn.test/school-a-logo.webp',
        }),
      ]);
    });

    it('retourne vide si la recherche est trop courte', async () => {
      const result = await service.searchPublicDirectory('a');

      expect(result).toEqual([]);
      expect(schoolModel.find).not.toHaveBeenCalled();
    });
  });

  // ── resendSetupEmail() ────────────────────────────────────────────────────
  describe('resendSetupEmail()', () => {
    it('utilise le même envoi pour les anciennes écoles', async () => {
      schoolModel.findOne.mockResolvedValue(mockSchoolDoc());
      const deliver = jest
        .spyOn(service, 'deliverInvitation')
        .mockResolvedValue(undefined);
      await service.resendSetupEmail('directeur@test.ci');
      expect(schoolModel.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({
          adminCompteActif: false,
          adminEmail: 'directeur@test.ci',
        }),
        { $set: { invitationStatus: 'pending' } },
      );
      expect(deliver).toHaveBeenCalledWith('school-id-1');
    });

    it('répond sans envoyer si le compte est déjà activé', async () => {
      schoolModel.findOne.mockResolvedValue(
        mockSchoolDoc({ adminCompteActif: true }),
      );
      await expect(
        service.resendSetupEmail('directeur@test.ci'),
      ).resolves.toEqual({
        message:
          'Si un compte en attente existe pour cet email, un nouveau lien de configuration a été envoyé.',
      });
      expect(mailService.sendSetupInvitation).not.toHaveBeenCalled();
    });

    it("répond de façon générique si l'école est introuvable", async () => {
      schoolModel.findOne.mockResolvedValue(null);
      await expect(
        service.resendSetupEmail('inconnu@test.ci'),
      ).resolves.toEqual({
        message:
          'Si un compte en attente existe pour cet email, un nouveau lien de configuration a été envoyé.',
      });
      expect(mailService.sendSetupInvitation).not.toHaveBeenCalled();
    });

    it('répond de façon générique si le body ne contient pas un email texte', async () => {
      await expect(service.resendSetupEmail(undefined)).resolves.toEqual({
        message:
          'Si un compte en attente existe pour cet email, un nouveau lien de configuration a été envoyé.',
      });

      expect(schoolModel.findOne).not.toHaveBeenCalled();
      expect(mailService.sendSetupInvitation).not.toHaveBeenCalled();
    });
  });

  // ── updateMonEcole() ────────────────────────────────────────────────────────
  describe('updateMonEcole()', () => {
    it("ne pousse que les clés fournies (pas d'écrasement par undefined)", async () => {
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue(mockSchoolDoc({ nom: 'Nouveau Nom' })),
        }),
      });

      await service.updateMonEcole('school-id-1', {
        nom: 'Nouveau Nom',
        telephone: undefined, // ne doit PAS être propagé
      });

      const callArgs = schoolModel.findByIdAndUpdate.mock.calls[0];
      expect(callArgs[0]).toBe('school-id-1');
      expect(callArgs[1]).toEqual({ $set: { nom: 'Nouveau Nom' } });
      expect(
        (callArgs[1] as { $set: Record<string, unknown> }).$set.telephone,
      ).toBeUndefined();
    });

    it("renvoie l'école courante sans appel update si DTO vide", async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });
      await service.updateMonEcole('507f1f77bcf86cd799439011', {});
      expect(schoolModel.findByIdAndUpdate).not.toHaveBeenCalled();
      expect(schoolModel.findById).toHaveBeenCalledWith(
        '507f1f77bcf86cd799439011',
      );
    });

    it("lève NotFoundException si l'école n'existe plus", async () => {
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest
          .fn()
          .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      });
      await expect(
        service.updateMonEcole('ghost', { nom: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('accepte tous les champs autorisés du DTO', async () => {
      schoolModel.findById.mockReturnValue({
        lean: () => ({ exec: async () => mockSchoolDoc() }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });

      await service.updateMonEcole('school-id-1', {
        nom: 'Lycée Pilote',
        ville: 'Bouaké',
        telephone: '+225 27 00 00 00',
        adresse: 'Quartier Belleville',
        emailEtablissement: 'contact@lycee.ci',
        siteWeb: 'https://lycee.ci',
        typeEtablissement: 'lycee',
        typeGestion: 'prive_catholique',
        codeEtablissementMinisteriel: 'ETAB-CI-BKE-0001',
        codeStatmen: 'STATMEN-BKE-0001',
        numeroAgrement: 'AG-2018-0042',
        dateOuverture: '2018-09-01',
        regime: 'demi_pension',
        codeIepp: 'IEPP-BKE-01',
        regionDrena: 'Bouaké',
        departement: 'Bouaké',
        sousPrefecture: 'Bouaké-SP',
        commune: 'Bouaké',
        quartier: 'Belleville',
        zoneImplantation: 'urbaine',
        directeurNom: 'Awa Coulibaly',
        directeurTelephone: '+225 07 00 00 00 00',
        directeurEmail: 'direction@lycee.ci',
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect(Object.keys($set).length).toBe(23);
      expect($set.typeEtablissement).toBe('lycee');
      expect($set.regionDrena).toBe('Bouaké');
      expect($set.codeEtablissementMinisteriel).toBe('ETAB-CI-BKE-0001');
      expect($set.commune).toBe('Bouaké');
      expect($set.directeurNom).toBe('Awa Coulibaly');
    });

    it('normalise WhatsApp Mali et ne permet pas les champs MENA hors Côte d’Ivoire', async () => {
      schoolModel.findById.mockReturnValue({
        lean: () => ({
          exec: async () =>
            mockSchoolDoc({ pays: 'ML', typeEtablissement: 'fondamental' }),
        }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc({ pays: 'ML' })),
        }),
      });

      await service.updateMonEcole('school-id-1', {
        whatsappNumero: '78 04 50 50',
        numeroAgrement: 'AG-ML-1',
        codeStatmen: 'STATMEN-ML-1',
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect($set.whatsappNumero).toBe('+22378045050');
      expect($set).not.toHaveProperty('numeroAgrement');
      expect($set).not.toHaveProperty('codeStatmen');
    });

    it('soumet la position du directeur à validation même si le DTO demande validée', async () => {
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });

      await service.updateMonEcole('school-id-1', {
        latitude: 5.348404,
        longitude: -4.017107,
        statutGeolocalisation: 'validee',
        sourceGeolocalisation: 'gps_navigateur',
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect($set).toMatchObject({
        latitude: 5.348404,
        longitude: -4.017107,
        statutGeolocalisation: 'a_valider',
        sourceGeolocalisation: 'gps_navigateur',
      });
    });

    it('rejette une latitude sans longitude', async () => {
      await expect(
        service.updateMonEcole('school-id-1', {
          latitude: 5.348404,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('autorise le SUPER_ADMIN à valider une position', async () => {
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });

      await service.updateById('school-id-1', {
        latitude: 5.348404,
        longitude: -4.017107,
        statutGeolocalisation: 'validee',
        sourceGeolocalisation: 'releve_terrain',
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect($set.statutGeolocalisation).toBe('validee');
    });

    it('met à jour les styles autorisés et le style par défaut du tenant', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              allowedThemePresets: ['premium-noir-or'],
              theme: { preset: 'premium-noir-or' },
            }),
          ),
        }),
      });

      await service.updateById('school-id-1', {
        allowedThemePresets: ['premium-noir-or'],
        theme: { preset: 'premium-noir-or' },
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect($set).toMatchObject({
        allowedThemePresets: ['premium-noir-or'],
        theme: { preset: 'premium-noir-or' },
      });
    });

    it('permet à la supervision de partager un style privé avec une autre école', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest
            .fn()
            .mockResolvedValue(
              mockSchoolDoc({ nom: 'École invitée', slug: 'ecole-invitee' }),
            ),
        }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              allowedThemePresets: ['standard-doniso', 'ds-dabo'],
              theme: { preset: 'ds-dabo' },
            }),
          ),
        }),
      });

      await service.updateById('school-id-1', {
        allowedThemePresets: ['standard-doniso', 'ds-dabo'],
        theme: { preset: 'ds-dabo' },
      });

      const $set = (
        schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
          $set: Record<string, unknown>;
        }
      ).$set;
      expect($set).toMatchObject({
        allowedThemePresets: ['standard-doniso', 'ds-dabo'],
        theme: { preset: 'ds-dabo' },
      });
    });

    it('permet à Clair de lune de choisir son style privé sans migration des droits existants', async () => {
      const ownerId = '6b19e6a83e4bb8ed148fda2f';
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              _id: ownerId,
              allowedThemePresets: ['standard-doniso'],
            }),
          ),
        }),
      });
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              _id: ownerId,
              theme: { preset: 'clair-de-lune' },
              allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
            }),
          ),
        }),
      });
      await service.updateMonEcole(ownerId, {
        theme: { preset: 'clair-de-lune' },
      });
      expect(schoolModel.findByIdAndUpdate.mock.calls[0][1].$set).toMatchObject(
        {
          theme: { preset: 'clair-de-lune' },
          allowedThemePresets: ['standard-doniso', 'clair-de-lune'],
        },
      );
    });

    it('empêche la direction de modifier ses propres droits de styles', async () => {
      await expect(
        service.updateMonEcole('school-id-1', {
          allowedThemePresets: ['premium-noir-or'],
        }),
      ).rejects.toThrow('Les styles activés sont gérés par la supervision.');
      expect(schoolModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('rejette un style par défaut désactivé par supervision', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });

      await expect(
        service.updateById('school-id-1', {
          allowedThemePresets: ['standard-doniso'],
          theme: { preset: 'premium-noir-or' },
        }),
      ).rejects.toThrow(BadRequestException);
      expect(schoolModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('annees scolaires', () => {
    it("renvoie une configuration par défaut si l'école n'a pas encore de paramétrage", async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(mockSchoolDoc()),
        }),
      });

      const result = await service.getAnneesScolaires('school-id-1');

      expect(result.anneeScolaireActive).toMatch(/^\d{4}-\d{4}$/);
      expect(result.anneesScolaires.length).toBeGreaterThanOrEqual(3);
      expect(result.anneesScolaires.some((a) => a.statut === 'active')).toBe(
        true,
      );
    });

    it('normalise la liste et force une seule année active', async () => {
      schoolModel.findByIdAndUpdate.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              anneeScolaireActive: '2026-2027',
              anneesScolaires: [
                {
                  code: '2026-2027',
                  statut: 'active',
                  dateDebut: '2026-09-01',
                  dateFin: '2027-07-31',
                  verrouillee: false,
                  periodes: [],
                },
                {
                  code: '2025-2026',
                  statut: 'archivee',
                  dateDebut: '2025-09-01',
                  dateFin: '2026-07-31',
                  verrouillee: true,
                  periodes: [],
                },
              ],
            }),
          ),
        }),
      });

      const result = await service.updateAnneesScolaires('school-id-1', {
        anneeScolaireActive: '2026-2027',
        anneesScolaires: [
          {
            code: '2025-2026',
            statut: 'active',
            dateDebut: '2025-09-01',
            dateFin: '2026-07-31',
            verrouillee: false,
            periodes: [],
          },
          {
            code: '2026-2027',
            statut: 'preparation',
            dateDebut: '2026-09-01',
            dateFin: '2027-07-31',
            verrouillee: false,
            periodes: [],
          },
        ],
      });

      const update = schoolModel.findByIdAndUpdate.mock.calls[0][1] as {
        $set: {
          anneeScolaireActive: string;
          anneesScolaires: Array<{
            code: string;
            statut: string;
            verrouillee: boolean;
          }>;
        };
      };
      expect(update.$set.anneeScolaireActive).toBe('2026-2027');
      expect(
        update.$set.anneesScolaires.find((a) => a.code === '2026-2027')?.statut,
      ).toBe('active');
      expect(
        update.$set.anneesScolaires.find((a) => a.code === '2025-2026')?.statut,
      ).toBe('preparation');
      expect(result.anneeScolaireActive).toBe('2026-2027');
    });

    it('rejette une année qui ne suit pas le format YYYY-YYYY+1', async () => {
      await expect(
        service.updateAnneesScolaires('school-id-1', {
          anneeScolaireActive: '2026-2028',
          anneesScolaires: [
            {
              code: '2026-2028',
              statut: 'active',
              dateDebut: '2026-09-01',
              dateFin: '2028-07-31',
              verrouillee: false,
              periodes: [],
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ── create() ─────────────────────────────────────────────────────────────
  describe('create()', () => {
    beforeEach(() => {
      schoolModel.updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });
      jest.spyOn(service, 'deliverInvitation').mockResolvedValue(undefined);
      jest
        .spyOn(service, 'findById')
        .mockResolvedValue(mockSchoolDoc() as never);
    });
    it('refuse une classe initiale incompatible avec le parcours de CP', async () => {
      await expect(
        service.create({
          nom: 'École pilote',
          ville: 'Bouaké',
          typeEtablissement: 'primaire',
          adminEmail: 'direction@example.invalid',
          cpEnDeuxAns: false,
          initialClasses: [
            { nom: 'CP1 A', niveau: NiveauSection.CP1, capacite: 25 },
          ],
        }),
      ).rejects.toThrow('parcours de CP');
      expect(schoolModel.create).not.toHaveBeenCalled();
    });

    it('attend la validation du cursus avant de créer des classes initiales hors CI et Mali', async () => {
      await expect(
        service.create({
          nom: 'École pilote',
          ville: 'Accra',
          pays: 'GH',
          typeEtablissement: 'primaire',
          cycles: ['primaire'],
          adminEmail: 'direction@example.invalid',
          initialClasses: [
            { nom: 'CP A', niveau: NiveauSection.CP, capacite: 25 },
          ],
        }),
      ).rejects.toThrow(/validation du référentiel de niveaux/);
      expect(schoolModel.create).not.toHaveBeenCalled();
    });

    it('persiste explicitement typeEtablissement et typeGestion', async () => {
      schoolModel.findOne.mockResolvedValue(null);
      userModel.findOne.mockResolvedValue(null);
      schoolModel.create.mockResolvedValue([mockSchoolDoc()]);
      userModel.create.mockResolvedValue({});

      await service.create({
        nom: 'École Pilote',
        ville: 'Yamoussoukro',
        pays: 'CI',
        typeEtablissement: 'college',
        typeGestion: 'public',
        adminEmail: 'admin@pilote.ci',
        adminPassword: 'motdepasse123',
      });

      expect(schoolModel.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            typeEtablissement: 'college',
            typeGestion: 'public',
          }),
        ],
        { session: expect.anything() },
      );
    });

    it('soumet les coordonnées initiales à validation', async () => {
      schoolModel.findOne.mockResolvedValue(null);
      schoolModel.create.mockResolvedValue([mockSchoolDoc()]);

      await service.create({
        nom: 'École Pilote',
        ville: 'Abidjan',
        typeEtablissement: 'primaire',
        adminEmail: 'admin.geo@pilote.ci',
        latitude: 5.348404,
        longitude: -4.017107,
      });

      expect(schoolModel.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            latitude: 5.348404,
            longitude: -4.017107,
            statutGeolocalisation: 'a_valider',
            sourceGeolocalisation: 'saisie_enrolement',
          }),
        ],
        { session: expect.anything() },
      );
    });

    it('persiste le style par défaut et les styles activés à la création', async () => {
      schoolModel.findOne.mockResolvedValue(null);
      schoolModel.create.mockResolvedValue([mockSchoolDoc()]);

      await service.create({
        nom: 'École Premium',
        ville: 'Abidjan',
        typeEtablissement: 'mixte',
        adminEmail: 'admin.premium@pilote.ci',
        allowedThemePresets: ['premium-noir-or'],
        theme: { preset: 'premium-noir-or' },
      });

      expect(schoolModel.create).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            allowedThemePresets: ['premium-noir-or'],
            theme: { preset: 'premium-noir-or' },
          }),
        ],
        { session: expect.anything() },
      );
    });
  });

  /**
   * MANIFESTE PWA — identité de l'application installée.
   *
   * Un parent ayant des enfants dans DEUX écoles DONISO installe deux PWA
   * distinctes : c'est `id` (à défaut `start_url`) qui les différencie.
   *
   * `id` est la clé d'identité des installations DÉJÀ en place chez les
   * familles : la modifier orphelinerait ces installations (plus de mises à
   * jour, seconde icône au lieu d'une mise à jour). Ce test fige donc sa
   * valeur — un échec ici signale un changement à ne PAS publier tel quel.
   */
  describe('getPublicManifest()', () => {
    const APP_URL_ORIGINE = process.env.APP_URL;

    beforeEach(() => {
      process.env.APP_URL = 'https://ladoniso.ci';
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              _id: '6a484582e1b2c3d4e5f60718',
              nom: 'École A',
            }),
          ),
        }),
      });
    });

    afterEach(() => {
      process.env.APP_URL = APP_URL_ORIGINE;
    });

    it('expose un `id` STABLE, aligné sur le start_url historique', async () => {
      const manifest = await service.getPublicManifest(
        '6a484582e1b2c3d4e5f60718',
      );

      // Valeur figée : ne jamais la modifier sans plan de migration des PWA
      // déjà installées.
      expect(manifest.id).toBe(
        'https://ladoniso.ci/login/ecole/6a484582e1b2c3d4e5f60718?audience=family',
      );
      expect(manifest.id).toBe(manifest.start_url);
    });

    it('utilise les icônes DONISO lorsqu’aucun logo école n’est enregistré', async () => {
      const manifest = await service.getPublicManifest(
        '6a484582e1b2c3d4e5f60718',
      );
      expect(manifest.icons[0].src).toBe(
        'https://ladoniso.ci/assets/icons/doniso-icon-192.png',
      );
      expect(manifest.icons[1].src).toBe(
        'https://ladoniso.ci/assets/icons/doniso-icon-512.png',
      );
      expect(manifest.icons[0].type).toBe('image/png');
    });

    it('le logo de l’école reste prioritaire dans le manifeste installé', async () => {
      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              _id: '6a484582e1b2c3d4e5f60718',
              logoMinioPath:
                'schools/6a484582e1b2c3d4e5f60718/branding/logo.webp',
            }),
          ),
        }),
      });
      uploadService.getSignedUrl.mockResolvedValue(
        'https://cdn.test/logo-ecole.webp',
      );
      const manifest = await service.getPublicManifest(
        '6a484582e1b2c3d4e5f60718',
      );
      expect(
        manifest.icons.every(
          (icon) => icon.src === 'https://cdn.test/logo-ecole.webp',
        ),
      ).toBe(true);
      expect(manifest.icons.every((icon) => icon.type === 'image/webp')).toBe(
        true,
      );
    });

    it('donne une identité DIFFÉRENTE à deux écoles (2 PWA installables)', async () => {
      const manifestA = await service.getPublicManifest(
        '6a484582e1b2c3d4e5f60718',
      );

      schoolModel.findById.mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            mockSchoolDoc({
              _id: '6a484582e1b2c3d4e5f60999',
              nom: 'École B',
            }),
          ),
        }),
      });
      const manifestB = await service.getPublicManifest(
        '6a484582e1b2c3d4e5f60999',
      );

      // Sans identités distinctes, le second établissement écraserait
      // l'installation du premier sur le téléphone du parent.
      expect(manifestA.id).not.toBe(manifestB.id);
      expect(manifestA.name).not.toBe(manifestB.name);
    });
  });
});
