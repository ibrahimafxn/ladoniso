import { Test, TestingModule } from '@nestjs/testing';
import { ElevesController } from './eleves.controller';
import { ElevesService } from './eleves.service';
import { ElevesImportService } from './eleves-import.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MfaGuard } from '../auth/guards/mfa.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

const mockElevesService = {
  findAll: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  archive: jest.fn(),
};

const mockImportService = {
  genererTemplate: jest.fn(),
  analyser: jest.fn(),
};

const mockUser = { userId: 'uid1', roles: ['DIRECTEUR'] };

describe('ElevesController', () => {
  let controller: ElevesController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ElevesController],
      providers: [
        { provide: ElevesService, useValue: mockElevesService },
        { provide: ElevesImportService, useValue: mockImportService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(MfaGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<ElevesController>(ElevesController);
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('appelle elevesService.findAll avec user et ecoleId', async () => {
      mockElevesService.findAll.mockResolvedValueOnce([]);
      const req = { user: mockUser };
      await controller.findAll(req, 'ecole-id');
      expect(mockElevesService.findAll).toHaveBeenCalledWith(
        mockUser,
        'ecole-id',
      );
    });
  });

  describe('findOne', () => {
    it('appelle elevesService.findOne avec id et user', async () => {
      const eleve = { _id: 'id1', prenom: 'Test' };
      mockElevesService.findOne.mockResolvedValueOnce(eleve);
      const req = { user: mockUser };
      const result = await controller.findOne('id1', req);
      expect(result).toEqual(eleve);
    });
  });

  describe('create', () => {
    it('appelle elevesService.create', async () => {
      const dto = {
        prenom: 'Ali',
        nom: 'Coulibaly',
        dateNaissance: '2021-01-01',
        genre: 'Garçon' as const,
      };
      mockElevesService.create.mockResolvedValueOnce({
        _id: 'new-id',
        ...dto,
        ecoleId: 'eid',
      });
      await controller.create(dto, 'eid');
      expect(mockElevesService.create).toHaveBeenCalledWith({
        ...dto,
        ecoleId: 'eid',
      });
    });
  });

  describe('update', () => {
    it('appelle elevesService.update avec ecoleId et user', async () => {
      mockElevesService.update.mockResolvedValueOnce({ _id: 'id1' });
      const req = { user: mockUser };
      await controller.update('id1', { prenom: 'Nouveau' }, 'ecole-id', req);
      expect(mockElevesService.update).toHaveBeenCalledWith(
        'id1',
        { prenom: 'Nouveau' },
        'ecole-id',
        mockUser,
      );
    });
  });

  describe('archive', () => {
    it('appelle elevesService.archive avec ecoleId', async () => {
      mockElevesService.archive.mockResolvedValueOnce(undefined);
      await controller.archive('id1', 'ecole-id');
      expect(mockElevesService.archive).toHaveBeenCalledWith('id1', 'ecole-id');
    });
  });
});
