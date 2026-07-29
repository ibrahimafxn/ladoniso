import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { EmploiDuTempsService } from './emploi-du-temps.service';

const ECOLE_ID = new Types.ObjectId().toString();
const SECTION_ID = new Types.ObjectId().toString();

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    create: jest.fn().mockResolvedValue({ _id: 'c1' }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    ...overrides,
  };
}

const baseDto = {
  ecoleId: ECOLE_ID,
  sectionId: SECTION_ID,
  jour: 1,
  heureDebut: '08:00',
  heureFin: '09:00',
  matiere: 'Français',
};

describe('EmploiDuTempsService', () => {
  describe('findBySection', () => {
    it('filtre sur semaine=null quand aucune semaine fournie', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(model as never);
      await service.findBySection(ECOLE_ID, SECTION_ID);
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({ semaine: null }),
      );
    });

    it('combine modèle récurrent + semaine spécifique quand fournie', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(model as never);
      await service.findBySection(ECOLE_ID, SECTION_ID, '2026-S12');
      expect(model.find).toHaveBeenCalledWith(
        expect.objectContaining({
          $or: [{ semaine: null }, { semaine: '2026-S12' }],
        }),
      );
    });
  });

  describe('create', () => {
    it('normalise enseignantId invalide en null', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(model as never);
      await service.create({ ...baseDto, enseignantId: 'not-an-object-id' });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ enseignantId: null }),
      );
    });

    it('convertit un enseignantId valide en ObjectId', async () => {
      const model = makeModel();
      const enseignantId = new Types.ObjectId().toString();
      const service = new EmploiDuTempsService(model as never);
      await service.create({ ...baseDto, enseignantId });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ enseignantId: expect.any(Types.ObjectId) }),
      );
    });

    it('applique la couleur par défaut', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(model as never);
      await service.create(baseDto);
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ couleur: '#1565c0' }),
      );
    });

    it('nettoie salle et semaine vides en null', async () => {
      const model = makeModel();
      const service = new EmploiDuTempsService(model as never);
      await service.create({ ...baseDto, salle: '  ', semaine: '' });
      expect(model.create).toHaveBeenCalledWith(
        expect.objectContaining({ salle: null, semaine: null }),
      );
    });
  });

  describe('getConformiteBySection', () => {
    function creneau(matiere: string, heureDebut: string, heureFin: string) {
      return { matiere, heureDebut, heureFin };
    }

    it('avertit si aucun créneau enregistré', async () => {
      const service = new EmploiDuTempsService(makeModel() as never);
      const result = await service.getConformiteBySection(ECOLE_ID, SECTION_ID);
      expect(result.totalMinutes).toBe(0);
      expect(result.warnings).toContain(
        'Aucun créneau enregistré pour cette semaine.',
      );
    });

    it('classe les matières par domaine et calcule les ratios', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            creneau('Français', '08:00', '09:00'), // 60 min → langues
            creneau('Mathématiques', '09:00', '10:00'), // 60 min → mathsSciences
            creneau('EPS', '10:00', '10:30'), // 30 min → autres
            creneau('Poterie', '10:30', '11:00'), // 30 min → inconnu
          ]),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      const result = await service.getConformiteBySection(ECOLE_ID, SECTION_ID);
      expect(result.totalMinutes).toBe(180);
      expect(result.domaines.langues.minutes).toBe(60);
      expect(result.domaines.mathsSciences.minutes).toBe(60);
      expect(result.domaines.autres.minutes).toBe(30);
      expect(result.domaines.inconnu.minutes).toBe(30);
      expect(result.warnings).toContain('Aucune séance de dictée détectée.');
      expect(result.warnings).toContain(
        'Aucune animation lecture détectée.',
      );
    });

    it('détecte les séances de dictée et de lecture', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            creneau('Dictée', '08:00', '08:30'),
            creneau('Animation lecture', '08:30', '09:00'),
          ]),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      const result = await service.getConformiteBySection(ECOLE_ID, SECTION_ID);
      expect(result.dicteeSessions).toBe(1);
      expect(result.lectureSessions).toBe(1);
      expect(result.warnings).not.toContain('Aucune séance de dictée détectée.');
    });

    it('marque un domaine conforme si le ratio est dans la marge de 10%', async () => {
      // langues=45%, mathsSciences=35%, autres=20% → conforme partout
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            creneau('Français', '08:00', '08:45'), // 45 min
            creneau('Mathématiques', '08:45', '09:20'), // 35 min
            creneau('EPS', '09:20', '09:40'), // 20 min
          ]),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      const result = await service.getConformiteBySection(ECOLE_ID, SECTION_ID);
      expect(result.domaines.langues.compliant).toBe(true);
      expect(result.domaines.mathsSciences.compliant).toBe(true);
      expect(result.domaines.autres.compliant).toBe(true);
    });
  });

  describe('update', () => {
    it('lève ForbiddenException si aucune école associée', async () => {
      const service = new EmploiDuTempsService(makeModel() as never);
      await expect(
        service.update('c1', {}, ''),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lève NotFoundException si id invalide', async () => {
      const service = new EmploiDuTempsService(makeModel() as never);
      await expect(
        service.update('id-invalide', {}, ECOLE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève NotFoundException si créneau inexistant', async () => {
      const service = new EmploiDuTempsService(makeModel() as never);
      await expect(
        service.update(new Types.ObjectId().toString(), {}, ECOLE_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it("lève ForbiddenException si le créneau appartient à une autre école", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
          }),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      await expect(
        service.update(new Types.ObjectId().toString(), {}, ECOLE_ID),
      ).rejects.toThrow(ForbiddenException);
    });

    it('met à jour un créneau dans le périmètre et ignore ecoleId du patch', async () => {
      const creneauId = new Types.ObjectId().toString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue({ ecoleId: new Types.ObjectId(ECOLE_ID) }),
        }),
        findByIdAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({ _id: creneauId, matiere: 'Maths' }),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      const result = await service.update(
        creneauId,
        { matiere: 'Maths', ecoleId: 'autre-ecole', salle: '', enseignantId: 'bad' },
        ECOLE_ID,
      );
      expect(result.matiere).toBe('Maths');
      const patchArg = model.findByIdAndUpdate.mock.calls[0][1] as {
        $set: Record<string, unknown>;
      };
      expect(patchArg.$set).not.toHaveProperty('ecoleId');
      expect(patchArg.$set.salle).toBeNull();
      expect(patchArg.$set.enseignantId).toBeNull();
    });
  });

  describe('remove', () => {
    it('supprime un créneau dans le périmètre', async () => {
      const creneauId = new Types.ObjectId().toString();
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue({ ecoleId: new Types.ObjectId(ECOLE_ID) }),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      const result = await service.remove(creneauId, ECOLE_ID);
      expect(result).toEqual({ deleted: true });
      expect(model.deleteOne).toHaveBeenCalled();
    });

    it("lève ForbiddenException si le créneau appartient à une autre école", async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
          }),
        }),
      });
      const service = new EmploiDuTempsService(model as never);
      await expect(
        service.remove(new Types.ObjectId().toString(), ECOLE_ID),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
