import { ResponsablesLiesService } from '../famille/responsables-lies.service';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import {
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { ElevesService } from './eleves.service';
import { Eleve } from './eleve.schema';
import { UploadService } from '../upload/upload.service';
import { SectionAccessService } from '../sections/section-access.service';
import { EleveAccessService } from './eleve-access.service';
import { Role } from '../common/enums/roles.enum';

const mockEleveId = new Types.ObjectId().toString();
const mockEcoleId = new Types.ObjectId().toString();
const mockUserId = new Types.ObjectId().toString();

const mockEleve = {
  _id: mockEleveId,
  ecoleId: { toString: () => mockEcoleId },
  prenom: 'Aminata',
  nom: 'Diallo',
  dateNaissance: new Date('2021-01-01'),
  actif: true,
  parentIds: [],
  photoMinioPath: null,
};

const mockUploadService = {
  getSignedUrl: jest.fn().mockResolvedValue('https://minio/signed-url'),
  uploadFile: jest.fn().mockResolvedValue(undefined),
  deletePhoto: jest.fn().mockResolvedValue(undefined),
};

const mockSectionAccess = {
  getSectionIdsForUser: jest.fn().mockResolvedValue(null), // null = pas de restriction
  assertSectionBelongsToEcole: jest.fn().mockResolvedValue(undefined),
};

const mockEleveAccess = {
  assertScopedAccess: jest.fn().mockResolvedValue(undefined),
};

let mockEleveModel: Record<string, jest.Mock>;

describe('ElevesService', () => {
  let service: ElevesService;

  beforeEach(async () => {
    mockEleveModel = {
      find: jest.fn(),
      findById: jest.fn(),
      findByIdAndUpdate: jest.fn(),
      findOneAndUpdate: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ElevesService,
        {
          provide: ResponsablesLiesService,
          useValue: new ResponsablesLiesService(
            mockEleveModel as never,
            {} as never,
            { encryptIfPresent: () => null } as never,
          ),
        },
        { provide: getModelToken(Eleve.name), useValue: mockEleveModel },
        { provide: UploadService, useValue: mockUploadService },
        { provide: SectionAccessService, useValue: mockSectionAccess },
        { provide: EleveAccessService, useValue: mockEleveAccess },
      ],
    }).compile();

    service = module.get<ElevesService>(ElevesService);
    jest.clearAllMocks();
    mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [] }) });
    mockSectionAccess.getSectionIdsForUser.mockResolvedValue(null);
    mockSectionAccess.assertSectionBelongsToEcole.mockResolvedValue(undefined);
    mockEleveAccess.assertScopedAccess.mockResolvedValue(undefined);
  });

  // ── findAll ───────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('retourne tous les élèves actifs pour DIRECTEUR', async () => {
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [mockEleve] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
        mockEcoleId,
      );
      expect(result).toHaveLength(1);
      expect(result[0].prenom).toBe('Aminata');
    });

    it('ne signe pas une photo résiduelle après le retrait', async () => {
      const fiche = { ...mockEleve, photoMinioPath: 'ancienne.jpg',
        consentementImage: { accord: true, dateRetrait: new Date() } };
      mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [fiche] }) });
      const result = await service.findAll({ userId: mockUserId, roles: [Role.DIRECTEUR] }, mockEcoleId);
      expect(result[0]).toMatchObject({ photoUrl: null, photoMinioPath: null });
      expect(mockUploadService.getSignedUrl).not.toHaveBeenCalled();
    });

    it("retourne l'URL signée quand un élève a une photo", async () => {
      const eleveWithPhoto = {
        ...mockEleve,
        photoMinioPath: 'ecole/eleve/photo.jpg',
        consentementImage: { accord: true, dateRetrait: null },
      };
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [eleveWithPhoto] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
        mockEcoleId,
      );
      expect(result[0].photoUrl).toBe('https://minio/signed-url');
      expect(mockUploadService.getSignedUrl).toHaveBeenCalledWith('ecole/eleve/photo.jpg', 900);
    });

    it('filtre par parentIds pour PARENT', async () => {
      mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [] }) });
      await service.findAll(
        { userId: mockUserId, roles: [Role.PARENT] },
        mockEcoleId,
      );
      expect(mockEleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ parentIds: expect.any(Types.ObjectId) }),
      );
    });

    it('retourne [] si enseignant sans section', async () => {
      mockSectionAccess.getSectionIdsForUser.mockResolvedValue([]); // aucune section
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.ENSEIGNANT] },
        mockEcoleId,
      );
      // Le filtre $in: [] retourne 0 résultats — le find est quand même appelé
      expect(mockEleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({ sectionId: { $in: [] } }),
      );
      // résultat vide (mock par défaut retourne [])
      expect(Array.isArray(result)).toBe(true);
    });

    it('filtre par sectionId pour ENSEIGNANT ayant des sections assignées', async () => {
      const sectionId = new Types.ObjectId().toString();
      mockSectionAccess.getSectionIdsForUser.mockResolvedValue([sectionId]);
      mockEleveModel.find.mockReturnValue({ lean: () => ({ exec: () => [] }) });
      await service.findAll(
        { userId: mockUserId, roles: [Role.ENSEIGNANT] },
        mockEcoleId,
      );
      expect(mockEleveModel.find).toHaveBeenCalledWith(
        expect.objectContaining({
          sectionId: { $in: [expect.any(Types.ObjectId)] },
        }),
      );
    });

    it('retourne une fiche allégée pour le personnel de terrain (ENSEIGNANT)', async () => {
      const eleveComplet = {
        ...mockEleve,
        contactsUrgence: ['secret'],
        vulnerabilite: { amenagementRequis: true, situationHandicap: false },
      };
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [eleveComplet] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.ENSEIGNANT] },
        mockEcoleId,
      );
      expect(result[0]).not.toHaveProperty('contactsUrgence');
      expect(result[0]).not.toHaveProperty('vulnerabilite');
      expect(result[0].amenagementRequis).toBe(true);
    });

    it('ne réduit pas la fiche pour DIRECTEUR même avec vulnerabilite', async () => {
      const eleveComplet = {
        ...mockEleve,
        vulnerabilite: { amenagementRequis: true },
      };
      mockEleveModel.find.mockReturnValue({
        lean: () => ({ exec: () => [eleveComplet] }),
      });
      const result = await service.findAll(
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
        mockEcoleId,
      );
      expect(result[0].vulnerabilite).toEqual({ amenagementRequis: true });
    });
  });

  // ── findOne ───────────────────────────────────────────────────────────────

  describe('findOne', () => {
    it('retourne un élève pour DIRECTEUR', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({ exec: () => mockEleve }),
      });
      const result = await service.findOne(mockEleveId, {
        userId: mockUserId,
        roles: [Role.DIRECTEUR],
      });
      expect(result.prenom).toBe('Aminata');
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({ exec: () => null }),
      });
      await expect(
        service.findOne(mockEleveId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si PARENT accède à un enfant non lié', async () => {
      const otherParentId = new Types.ObjectId();
      mockEleveAccess.assertScopedAccess.mockRejectedValue(
        new ForbiddenException('Accès refusé à cet élève'),
      );
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({
          exec: () => ({ ...mockEleve, parentIds: [otherParentId] }),
        }),
      });
      await expect(
        service.findOne(mockEleveId, {
          userId: mockUserId,
          roles: [Role.PARENT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── create ────────────────────────────────────────────────────────────────

  describe('create', () => {
    const setupModelConstructor = (svc: ElevesService, saveResult: unknown) => {
      const mockDocInstance = { save: jest.fn().mockResolvedValue(saveResult) };
      const ModelConstructor = jest
        .fn()
        .mockImplementation(() => mockDocInstance);
      Object.assign(ModelConstructor, mockEleveModel);
      (svc as unknown as { eleveModel: unknown }).eleveModel = ModelConstructor;
    };

    it('crée un élève sans sectionId', async () => {
      const saveResult = { _id: 'new-id', prenom: 'Fatoumata' };
      setupModelConstructor(service, saveResult);
      const result = await service.create({
        ecoleId: mockEcoleId,
        prenom: 'Fatoumata',
        nom: 'Keita',
        dateNaissance: '2021-01-01',
      });
      expect(result.prenom).toBe('Fatoumata');
    });

    it('crée un élève avec sectionId', async () => {
      const sectionId = new Types.ObjectId().toString();
      const saveResult = { _id: 'new-id', prenom: 'Ibrahima', sectionId };
      setupModelConstructor(service, saveResult);
      const result = await service.create({
        ecoleId: mockEcoleId,
        prenom: 'Ibrahima',
        nom: 'Coulibaly',
        dateNaissance: '2021-01-01',
        sectionId,
      });
      expect(result.prenom).toBe('Ibrahima');
    });
  });

  // ── update ────────────────────────────────────────────────────────────────

  describe('update', () => {
    it("retourne l'élève mis à jour", async () => {
      const updated = { ...mockEleve, prenom: 'Nouveau' };
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: () => updated }),
      });
      const result = await service.update(
        mockEleveId,
        { prenom: 'Nouveau' },
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(result.prenom).toBe('Nouveau');
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.update(mockEleveId, {}, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si ecoleId ne correspond pas', async () => {
      const autreEcole = new Types.ObjectId().toString();
      mockEleveAccess.assertScopedAccess.mockRejectedValue(
        new ForbiddenException('Élève hors périmètre école'),
      );
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          ...mockEleve,
          ecoleId: { toString: () => autreEcole },
        }),
      });
      await expect(
        service.update(mockEleveId, {}, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('retire ecoleId/sectionId/parentIds/actif du patch pour un ENSEIGNANT', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      let patchRecu: Record<string, unknown> | undefined;
      mockEleveModel.findByIdAndUpdate.mockImplementation((_id, patch) => {
        patchRecu = patch as Record<string, unknown>;
        return { lean: () => ({ exec: () => ({ ...mockEleve, ...patch }) }) };
      });
      await service.update(
        mockEleveId,
        {
          prenom: 'Nouveau',
          ecoleId: 'autre-ecole',
          sectionId: 'autre-section',
          parentIds: ['x'],
          actif: false,
        } as never,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.ENSEIGNANT] },
      );
      expect(patchRecu).toEqual({ prenom: 'Nouveau' });
    });

    it('empêche de contourner la trace via le formulaire général', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({ ...mockEleve, sectionId: new Types.ObjectId() }),
      });
      await expect(service.update(mockEleveId, { sectionId: new Types.ObjectId().toString() },
        mockEcoleId, { userId: mockUserId, roles: [Role.DIRECTEUR] }))
        .rejects.toThrow('transfert de classe');
    });

    it('conserve le statut actif dans le patch pour un DIRECTEUR', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      let patchRecu: Record<string, unknown> | undefined;
      mockEleveModel.findByIdAndUpdate.mockImplementation((_id, patch) => {
        patchRecu = patch as Record<string, unknown>;
        return { lean: () => ({ exec: () => ({ ...mockEleve, ...patch }) }) };
      });
      await service.update(
        mockEleveId,
        { actif: false } as never,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(patchRecu).toEqual({ actif: false });
    });
  });

  // ── updateVulnerabilite ──────────────────────────────────────────────────

  describe('updateVulnerabilite', () => {
    it('met à jour les champs fournis avec un horodatage', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      const updateSpy = jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue({ vulnerabilite: { amenagementRequis: true } }),
      });
      mockEleveModel.findByIdAndUpdate = updateSpy;
      const result = await service.updateVulnerabilite(
        mockEleveId,
        { amenagementRequis: true, situationHandicap: undefined },
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(updateSpy).toHaveBeenCalledWith(
        mockEleveId,
        {
          $set: expect.objectContaining({
            'vulnerabilite.amenagementRequis': true,
            'vulnerabilite.miseAJour': expect.any(Date),
          }),
        },
        { returnDocument: 'after' },
      );
      // Les clés `undefined` ne doivent pas être écrites.
      const setArg = updateSpy.mock.calls[0][1].$set;
      expect(setArg).not.toHaveProperty('vulnerabilite.situationHandicap');
      expect(result.vulnerabilite.amenagementRequis).toBe(true);
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.updateVulnerabilite(mockEleveId, {}, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── setCantine ────────────────────────────────────────────────────────────

  describe('setCantine', () => {
    it('inscrit un élève à la cantine', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: () => ({ ...mockEleve, inscritCantine: true }) }),
      });
      const result = await service.setCantine(mockEleveId, true, mockEcoleId, {
        userId: mockUserId,
        roles: [Role.DIRECTEUR],
      });
      expect(result.inscritCantine).toBe(true);
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(
        service.setCantine(mockEleveId, true, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── archive ───────────────────────────────────────────────────────────────

  describe('archive', () => {
    it("archive l'élève (actif = false)", async () => {
      const archived = { ...mockEleve, actif: false };
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(mockEleve),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: () => archived }),
      });
      const result = await service.archive(mockEleveId, mockEcoleId);
      expect(result.actif).toBe(false);
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      await expect(service.archive(mockEleveId, mockEcoleId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lève ForbiddenException si l’élève appartient à une autre école', async () => {
      const autreEcole = new Types.ObjectId().toString();
      mockEleveModel.findById.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest
          .fn()
          .mockResolvedValue({ ecoleId: { toString: () => autreEcole } }),
      });
      await expect(service.archive(mockEleveId, mockEcoleId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ── Personnes autorisées ─────────────────────────────────────────────────

  describe('getPersonnesAutorisees', () => {
    it('résout les URLs de photo des personnes autorisées', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({
          exec: () => ({
            ...mockEleve,
            personnesAutorisees: [
              { prenom: 'Awa', nom: 'Traoré', photoMinioPath: 'p1.jpg' },
              { prenom: 'Sekou', nom: 'Camara', photoMinioPath: null },
            ],
          }),
        }),
      });
      const result = await service.getPersonnesAutorisees(
        mockEleveId,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(result[0].photoUrl).toBe('https://minio/signed-url');
      expect(result[1].photoUrl).toBeNull();
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({
        lean: () => ({ exec: () => null }),
      });
      await expect(
        service.getPersonnesAutorisees(mockEleveId, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('addPersonneAutorisee', () => {
    const dto = {
      prenom: 'Awa',
      nom: 'Traoré',
      telephone: '70000000',
      lienAvecEnfant: 'Tante',
    };

    it('ajoute une personne autorisée sans photo', async () => {
      const doc = {
        ...mockEleve,
        personnesAutorisees: [] as unknown[],
        save: jest.fn().mockResolvedValue(undefined),
      };
      mockEleveModel.findById
        .mockReturnValueOnce({ exec: () => doc })
        .mockReturnValueOnce({ lean: () => ({ exec: () => doc }) });
      const result = await service.addPersonneAutorisee(
        mockEleveId,
        dto,
        undefined,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(doc.personnesAutorisees).toHaveLength(1);
      expect(doc.personnesAutorisees[0]).toMatchObject({
        prenom: 'Awa',
        photoMinioPath: null,
      });
      expect(doc.save).toHaveBeenCalled();
      expect(mockUploadService.uploadFile).not.toHaveBeenCalled();
      expect(Array.isArray(result)).toBe(true);
    });

    it('ajoute une personne autorisée avec photo', async () => {
      const doc = {
        ...mockEleve,
        personnesAutorisees: [] as unknown[],
        save: jest.fn().mockResolvedValue(undefined),
      };
      mockEleveModel.findById
        .mockReturnValueOnce({ exec: () => doc })
        .mockReturnValueOnce({ lean: () => ({ exec: () => doc }) });
      const file = {
        buffer: Buffer.from('photo'),
        mimetype: 'image/png',
      } as Express.Multer.File;
      await service.addPersonneAutorisee(mockEleveId, dto, file, mockEcoleId, {
        userId: mockUserId,
        roles: [Role.DIRECTEUR],
      });
      expect(mockUploadService.uploadFile).toHaveBeenCalledWith(
        expect.stringContaining(`personnes-autorisees/${mockEleveId}/`),
        file.buffer,
        'image/png',
      );
      expect(doc.personnesAutorisees[0].photoMinioPath).toEqual(
        expect.stringContaining('.png'),
      );
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({ exec: () => null });
      await expect(
        service.addPersonneAutorisee(mockEleveId, dto, undefined, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removePersonneAutorisee', () => {
    const personneId = new Types.ObjectId();

    it('supprime la personne et sa photo', async () => {
      const doc = {
        ...mockEleve,
        personnesAutorisees: [
          { _id: personneId, photoMinioPath: 'p1.jpg' },
          { _id: new Types.ObjectId(), photoMinioPath: null },
        ],
        save: jest.fn().mockResolvedValue(undefined),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });
      const result = await service.removePersonneAutorisee(
        mockEleveId,
        personneId.toString(),
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(mockUploadService.deletePhoto).toHaveBeenCalledWith('p1.jpg');
      expect(doc.personnesAutorisees).toHaveLength(1);
      expect(result).toEqual({ deleted: true });
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({ exec: () => null });
      await expect(
        service.removePersonneAutorisee(
          mockEleveId,
          personneId.toString(),
          mockEcoleId,
          { userId: mockUserId, roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('uploadPhotoPersonne', () => {
    const personneId = new Types.ObjectId();
    const file = {
      buffer: Buffer.from('photo'),
      mimetype: 'image/jpeg',
    } as Express.Multer.File;

    it('met à jour la photo de la personne autorisée', async () => {
      const doc = {
        ...mockEleve,
        personnesAutorisees: [{ _id: personneId, photoMinioPath: null }],
        save: jest.fn().mockResolvedValue(undefined),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });
      const result = await service.uploadPhotoPersonne(
        mockEleveId,
        personneId.toString(),
        file,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(doc.save).toHaveBeenCalled();
      expect(result.photoUrl).toBe('https://minio/signed-url');
    });

    it('continue même si la suppression de l’ancienne photo échoue', async () => {
      mockUploadService.deletePhoto.mockRejectedValueOnce(
        new Error('minio down'),
      );
      const doc = {
        ...mockEleve,
        personnesAutorisees: [{ _id: personneId, photoMinioPath: 'old.jpg' }],
        save: jest.fn().mockResolvedValue(undefined),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });
      const result = await service.uploadPhotoPersonne(
        mockEleveId,
        personneId.toString(),
        file,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );
      expect(result.photoUrl).toBe('https://minio/signed-url');
    });

    it('lève NotFoundException si la personne autorisée est introuvable', async () => {
      const doc = { ...mockEleve, personnesAutorisees: [] };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });
      await expect(
        service.uploadPhotoPersonne(
          mockEleveId,
          personneId.toString(),
          file,
          mockEcoleId,
          { userId: mockUserId, roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève NotFoundException si élève inexistant', async () => {
      mockEleveModel.findById.mockReturnValue({ exec: () => null });
      await expect(
        service.uploadPhotoPersonne(
          mockEleveId,
          personneId.toString(),
          file,
          mockEcoleId,
          { userId: mockUserId, roles: [Role.DIRECTEUR] },
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── uploadPhotoEleve ─────────────────────────────────────────────────────

  describe('uploadPhotoEleve', () => {
    const photoFile = {
      buffer: Buffer.from('photo'),
      mimetype: 'image/jpeg',
    } as Express.Multer.File;

    it('remplace la photo si le consentement image est actif', async () => {
      const doc = {
        ...mockEleve,
        consentementImage: { accord: true, dateRetrait: null },
        photoMinioPath: 'old/photo.jpeg',
        save: jest.fn().mockResolvedValue(undefined),
        toObject: jest.fn(function (this: Record<string, unknown>) {
          return { ...this };
        }),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });

      mockEleveModel.findOneAndUpdate.mockReturnValue({ lean: () => ({ exec: async () => doc }) });
      const result = await service.uploadPhotoEleve(
        mockEleveId,
        photoFile,
        mockEcoleId,
        { userId: mockUserId, roles: [Role.DIRECTEUR] },
      );

      expect(mockUploadService.deletePhoto).toHaveBeenCalledWith(
        'old/photo.jpeg',
      );
      expect(mockUploadService.uploadFile).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`${mockEcoleId}/eleves/${mockEleveId}/profil-[a-f0-9]{24}\\.jpeg`),
        ),
        photoFile.buffer,
        'image/jpeg',
      );
      expect(mockEleveModel.findOneAndUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ 'consentementImage.accord': true, 'consentementImage.dateRetrait': null }),
        expect.anything(), expect.anything(),
      );
      expect(result.photoUrl).toBe('https://minio/signed-url');
    });

    it('supprime le nouveau fichier sans le signer si le droit change pendant le transfert', async () => {
      const doc = { ...mockEleve, consentementImage: { accord: true, dateRetrait: null } };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });
      mockEleveModel.findOneAndUpdate.mockReturnValue({ lean: () => ({ exec: async () => null }) });
      await expect(service.uploadPhotoEleve(mockEleveId, photoFile, mockEcoleId,
        {userId:mockUserId,roles:[Role.DIRECTEUR]})).rejects.toThrow('Actualisez la fiche');
      expect(mockUploadService.deletePhoto).toHaveBeenCalledWith(mockUploadService.uploadFile.mock.calls[0][0]);
      expect(mockUploadService.getSignedUrl).not.toHaveBeenCalled();
    });

    it('refuse la photo sans consentement image actif', async () => {
      const doc = {
        ...mockEleve,
        consentementImage: null,
        save: jest.fn(),
      };
      mockEleveModel.findById.mockReturnValue({ exec: () => doc });

      await expect(
        service.uploadPhotoEleve(mockEleveId, photoFile, mockEcoleId, {
          userId: mockUserId,
          roles: [Role.DIRECTEUR],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockUploadService.uploadFile).not.toHaveBeenCalled();
    });
  });

  // ── mettreAJourFiche ──────────────────────────────────────────────────────

  /**
   * Tenue de la fiche par la direction.
   *
   * Deux invariants portent tout le reste : n'écrire que ce qui est transmis,
   * et fusionner les listes par `_id`. Le second n'est pas cosmétique — un
   * responsable porte `userId`, le lien vers le compte famille, et une
   * personne habilitée porte la photo qui sert à la reconnaître à la sortie.
   * Remplacer les listes en bloc couperait l'accès des parents à leur propre
   * enfant et ferait disparaître la photo, sans un mot.
   */
  describe('mettreAJourFiche', () => {
    const RESP_ID = new Types.ObjectId();
    const PERS_ID = new Types.ObjectId();
    const direction = { userId: mockUserId, roles: [Role.DIRECTEUR] };

    const ficheEnBase = {
      ...mockEleve,
      responsablesLegaux: [
        {
          _id: RESP_ID,
          type: 'mere',
          prenom: 'Mariam',
          nom: 'Traoré',
          telephone: '+22370000001',
          userId: new Types.ObjectId(),
        },
      ],
      personnesAutorisees: [
        {
          _id: PERS_ID,
          prenom: 'Awa',
          nom: 'Diarra',
          lienAvecEnfant: 'nourrice',
          telephone: null,
          photoMinioPath: 'ecole/personnes/awa.jpg',
        },
      ],
      contactsUrgence: [],
      creche: { nombreBiberons: '3', couches: 'journee' },
      autorisations: null,
    };

    /** Prépare la lecture préalable et la mise à jour, et rend le patch écrit. */
    function preparer(fiche: Record<string, unknown> | null = ficheEnBase) {
      mockEleveModel.findById.mockReturnValue({
        select: () => ({ lean: () => ({ exec: async () => fiche }) }),
      });
      mockEleveModel.findByIdAndUpdate.mockReturnValue({
        lean: () => ({ exec: async () => (fiche ? { ...fiche } : null) }),
      });
    }

    function patchEcrit(): Record<string, unknown> {
      const [, ordre] = mockEleveModel.findByIdAndUpdate.mock.calls[0];
      return (ordre as { $set: Record<string, unknown> }).$set;
    }

    it('n’écrit que les clés transmises', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        { lieuNaissance: 'Ségou' },
        mockEcoleId,
        direction,
      );

      expect(Object.keys(patchEcrit())).toEqual(['lieuNaissance']);
    });

    it('conserve le compte famille rattaché à un responsable', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        {
          responsablesLegaux: [
            {
              _id: RESP_ID.toString(),
              type: 'mere',
              prenom: 'Mariam',
              nom: 'Traoré',
              telephone: '+22370000099',
            },
          ],
        },
        mockEcoleId,
        direction,
      );

      const responsables = patchEcrit().responsablesLegaux as Array<
        Record<string, unknown>
      >;
      expect(responsables[0]._id).toEqual(RESP_ID);
      expect(responsables[0].userId).toBeTruthy();
      expect(responsables[0].telephone).toBe('+22370000099');
    });

    it('ne prête à un responsable neuf aucun compte famille', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        {
          responsablesLegaux: [
            { type: 'tuteur', prenom: 'Adama', nom: 'Coulibaly' },
          ],
        },
        mockEcoleId,
        direction,
      );

      const responsables = patchEcrit().responsablesLegaux as Array<
        Record<string, unknown>
      >;
      expect(responsables[0].userId).toBeNull();
      expect(responsables[0]._id).toBeUndefined();
    });

    it('préserve la photo d’une personne habilitée déjà connue', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        {
          personnesAutorisees: [
            {
              _id: PERS_ID.toString(),
              prenom: 'Awa',
              nom: 'Diarra',
              lienAvecEnfant: 'grand-mère',
            },
          ],
        },
        mockEcoleId,
        direction,
      );

      const personnes = patchEcrit().personnesAutorisees as Array<
        Record<string, unknown>
      >;
      expect(personnes[0].photoMinioPath).toBe('ecole/personnes/awa.jpg');
      expect(personnes[0].lienAvecEnfant).toBe('grand-mère');
    });

    it('fusionne les habitudes de crèche sans effacer les autres', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        { creche: { nombreBiberons: '4' } },
        mockEcoleId,
        direction,
      );

      expect(patchEcrit().creche).toEqual({
        nombreBiberons: '4',
        couches: 'journee',
      });
    });

    /**
     * Un consentement daté vaut recueil : la date atteste que la question a
     * été posée, là où un booléen seul ne dit pas quand ni par qui.
     */
    it('horodate le recueil des autorisations', async () => {
      preparer();

      await service.mettreAJourFiche(
        mockEleveId,
        { autorisations: { activitesSorties: true } },
        mockEcoleId,
        direction,
      );

      const autorisations = patchEcrit().autorisations as Record<
        string,
        unknown
      >;
      expect(autorisations.activitesSorties).toBe(true);
      expect(autorisations.dateSignature).toBeInstanceOf(Date);
    });

    it('refuse un élève hors périmètre', async () => {
      preparer();
      mockEleveAccess.assertScopedAccess.mockRejectedValueOnce(
        new ForbiddenException(),
      );

      await expect(
        service.mettreAJourFiche(
          mockEleveId,
          { lieuNaissance: 'Ségou' },
          mockEcoleId,
          direction,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockEleveModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('refuse un élève introuvable', async () => {
      preparer(null);

      await expect(
        service.mettreAJourFiche(
          mockEleveId,
          { lieuNaissance: 'Ségou' },
          mockEcoleId,
          direction,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
