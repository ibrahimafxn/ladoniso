import { Drena } from '../referentiel-territorial/drena.schema';
import { Iepp } from '../referentiel-territorial/iepp.schema';
import { UploadService } from '../upload/upload.service';
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { AdminService } from './admin.service';
import { School } from '../schools/school.schema';
import { User } from '../auth/user.schema';
import { Eleve } from '../eleves/eleve.schema';
import { Evaluation } from '../evaluations/evaluation.schema';
import { Frais } from '../frais/frais.schema';
import { AdminAudit } from './admin-audit.schema';
import { AuditCategorie, JournalAcces } from '../logs/journal-acces.schema';

const makeExecQuery = (result: unknown) => ({
  sort: jest.fn().mockReturnThis(),
  limit: jest.fn().mockReturnThis(),
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(result),
});

const makeCountQuery = (result: unknown) => ({
  exec: jest.fn().mockResolvedValue(result),
});

const makeModel = (overrides: Record<string, jest.Mock> = {}) => ({
  countDocuments: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  aggregate: jest.fn().mockResolvedValue([]),
  ...overrides,
});

describe('AdminService', () => {
  let service: AdminService;
  let schoolModel: ReturnType<typeof makeModel>;
  let userModel: ReturnType<typeof makeModel>;
  let eleveModel: ReturnType<typeof makeModel>;
  let evaluationModel: ReturnType<typeof makeModel>;
  let fraisModel: ReturnType<typeof makeModel>;
  let adminAuditModel: ReturnType<typeof makeModel>;
  let journalAccesModel: ReturnType<typeof makeModel>;
  let config: { get: jest.Mock };

  beforeEach(async () => {
    schoolModel = makeModel();
    userModel = makeModel();
    eleveModel = makeModel();
    evaluationModel = makeModel();
    fraisModel = makeModel();
    adminAuditModel = makeModel({ findOne: jest.fn() });
    journalAccesModel = makeModel({ findOne: jest.fn() });
    config = { get: jest.fn().mockReturnValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminService,
        {
          provide: getModelToken(Drena.name),
          useValue: { find: jest.fn().mockReturnValue(makeExecQuery([])) },
        },
        {
          provide: getModelToken(Iepp.name),
          useValue: { find: jest.fn().mockReturnValue(makeExecQuery([])) },
        },
        {
          provide: UploadService,
          useValue: {
            getSignedUrl: jest
              .fn()
              .mockImplementation(
                async (path) => `https://signed.test/${path}`,
              ),
          },
        },
        { provide: getModelToken(School.name), useValue: schoolModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Eleve.name), useValue: eleveModel },
        { provide: getModelToken(Evaluation.name), useValue: evaluationModel },
        { provide: getModelToken(Frais.name), useValue: fraisModel },
        { provide: getModelToken(AdminAudit.name), useValue: adminAuditModel },
        {
          provide: getModelToken(JournalAcces.name),
          useValue: journalAccesModel,
        },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  describe('getDashboard', () => {
    it('retourne le tableau de bord super-admin', async () => {
      schoolModel.countDocuments
        .mockReturnValueOnce(makeCountQuery(20)) // total
        .mockReturnValueOnce(makeCountQuery(10)) // actives
        .mockReturnValueOnce(makeCountQuery(5)) // trial
        .mockReturnValueOnce(makeCountQuery(2)) // suspendues
        .mockReturnValueOnce(makeCountQuery(2)) // trials expirant < 7j
        .mockReturnValueOnce(makeCountQuery(3)); // admin direction inactif
      userModel.countDocuments
        .mockReturnValueOnce(makeCountQuery(100))
        .mockReturnValueOnce(makeCountQuery(97))
        .mockReturnValueOnce(makeCountQuery(3));
      eleveModel.countDocuments.mockReturnValue(makeCountQuery(500));
      schoolModel.find.mockReturnValue(
        makeExecQuery([
          { _id: 's1', nom: 'École A', createdAt: new Date() },
          { _id: 's2', nom: 'École B', createdAt: new Date() },
        ]),
      );

      const result = await service.getDashboard();

      expect(result.ecoles.total).toBe(20);
      expect(result.utilisateurs.total).toBe(100);
      expect(result.utilisateurs.ecoles).toBe(97);
      expect(result.utilisateurs.plateforme).toBe(3);
      expect(result.eleves.total).toBe(500);
      expect(result.ecoles.trial).toBe(5);
      expect(result.ecoles.trialsExpirantBientot).toBe(2);
      expect(result.ecoles.adminInactifs).toBe(3);
      expect(schoolModel.countDocuments).toHaveBeenNthCalledWith(5, {
        isDemo: { $ne: true },
        statut: 'trial',
        trialEndsAt: {
          $gte: expect.any(Date),
          $lte: expect.any(Date),
        },
      });
      // Alertes actionnables : trial expirant (2), admin inactif (3), suspendues (2).
      expect(result.alertes).toHaveLength(3);
      expect(result.alertes.map((a) => a.type)).toEqual([
        'trial_expirant',
        'admin_inactif',
        'ecole_suspendue',
      ]);
      // Tendance sur 8 semaines, ordonnée, avec les 2 écoles de la semaine courante.
      expect(result.tendances.ecolesParSemaine).toHaveLength(8);
      expect(
        result.tendances.ecolesParSemaine[
          result.tendances.ecolesParSemaine.length - 1
        ].count,
      ).toBe(2);
    });
  });

  describe('getEcoles', () => {
    it('enrichit les écoles avec le nombre d’élèves et d’utilisateurs', async () => {
      schoolModel.find.mockReturnValue(
        makeExecQuery([
          {
            _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
            nom: 'École A',
            logoMinioPath:
              'schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/logo.webp',
            loginMarketingMinioPath:
              'schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/login-visual.webp',
          },
        ]),
      );
      eleveModel.aggregate.mockResolvedValue([
        { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', count: 10 },
      ]);
      userModel.aggregate.mockResolvedValue([
        { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', count: 5 },
      ]);
      config.get.mockImplementation((key: string) =>
        key === 'MINIO_PUBLIC_URL' ? 'https://cdn.test' : undefined,
      );

      const result = await service.getEcoles('active');

      expect(result).toEqual([
        {
          _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
          nom: 'École A',
          logoMinioPath: 'schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/logo.webp',
          loginMarketingMinioPath:
            'schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/login-visual.webp',
          logoUrl:
            'https://signed.test/schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/logo.webp',
          loginMarketingUrl:
            'https://signed.test/schools/aaaaaaaaaaaaaaaaaaaaaaaa/branding/login-visual.webp',
          nbEleves: 10,
          nbUtilisateurs: 5,
        },
      ]);
      expect(schoolModel.find).toHaveBeenCalledWith({ statut: 'active' });
    });
  });

  describe('getSchoolKpis', () => {
    it('lève NotFoundException si l’école est introuvable', async () => {
      schoolModel.findById.mockReturnValue(makeExecQuery(null));
      await expect(
        service.getSchoolKpis('ecole-1', '2025-2026'),
      ).rejects.toThrow(NotFoundException);
    });

    it('retourne les KPIs de l’école avec performance et finance', async () => {
      schoolModel.findById.mockReturnValue(
        makeExecQuery({
          _id: 'ecole-1',
          nom: 'École A',
          ville: 'Ville',
          statut: 'active',
          adminCompteActif: true,
        }),
      );
      eleveModel.aggregate.mockResolvedValue([{ count: 200 }]);
      userModel.countDocuments
        .mockReturnValueOnce(makeCountQuery(50))
        .mockReturnValueOnce(makeCountQuery(10));
      evaluationModel.aggregate.mockResolvedValue([
        {
          moyenneAcademique: 12,
          nbEvaluations: 100,
          nbElevesEvalues: 100,
          nbReussites: 60,
        },
      ]);
      fraisModel.aggregate.mockResolvedValue([
        { _id: 'IMPAYE', count: 2, totalDu: 1000, totalPaye: 0 },
        { _id: 'SOLDE', count: 3, totalDu: 1500, totalPaye: 1500 },
      ]);

      const result = await service.getSchoolKpis('ecole-1', '2024-2025');

      expect(result.ecoleId).toBe('ecole-1');
      expect(result.effectifs.elevesActifs).toBe(200);
      expect(result.performance.nbEvaluations).toBe(100);
      expect(result.performance.tauxReussite).toBe(60);
      expect(result.solvabilite.totalDu).toBe(2500);
      expect(result.solvabilite.tauxRecouvrement).toBe(60);
    });
  });

  describe('getSnpeReadiness', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-12T12:00:00.000Z'));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('agrège consentements, PAI stricts et dossiers santé significatifs', async () => {
      schoolModel.find.mockReturnValue(
        makeExecQuery([
          {
            _id: 'ecole-1',
            nom: 'École A',
            ville: 'Ville A',
            statut: 'active',
            typeEtablissement: 'maternelle',
          },
        ]),
      );
      eleveModel.aggregate.mockReturnValue({
        exec: jest.fn().mockResolvedValue([
          {
            _id: 'ecole-1',
            elevesActifs: 10,
            consentementsImageAccordes: 4,
            consentementsImageRefuses: 2,
            consentementsImageRetires: 1,
            dossiersPai: 3,
            dossiersSante: 2,
          },
        ]),
      });
      adminAuditModel.findOne
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(
          makeExecQuery({
            action: 'SCHOOL.CREATE',
            createdAt: new Date('2026-07-12T11:00:00.000Z'),
            currentHash: 'a'.repeat(64),
          }),
        );
      adminAuditModel.countDocuments
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(4);
      journalAccesModel.findOne.mockReturnValue(
        makeExecQuery({
          action: 'ACCESS_SANTE',
          timestamp: new Date('2026-07-12T11:30:00.000Z'),
          currentHash: 'b'.repeat(64),
          categorie: AuditCategorie.DISI,
        }),
      );
      journalAccesModel.countDocuments
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(12)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(1);

      const result = await service.getSnpeReadiness();

      expect(eleveModel.aggregate).toHaveBeenCalledWith(
        expect.arrayContaining([
          {
            $match: { actif: true },
          },
          expect.objectContaining({
            $group: expect.objectContaining({
              dossiersPai: {
                $sum: {
                  $cond: [
                    { $eq: ['$vulnerabilite.amenagementRequis', true] },
                    1,
                    0,
                  ],
                },
              },
              dossiersSante: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $ne: ['$sante.allergies', null] },
                        { $ne: ['$sante.pathologies', null] },
                        { $ne: ['$sante.traitements', null] },
                        { $ne: ['$sante.medecinContact', null] },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            }),
          }),
        ]),
      );
      expect(result.synthese.tauxConsentementImage).toBe(40);
      expect(result.synthese.tauxCompletudeConsentementImage).toBe(70);
      expect(result.synthese.dossiersPai).toBe(3);
      expect(result.synthese.dossiersSante).toBe(2);
      expect(result.ecoles[0]).toMatchObject({
        consentementsImageNonRenseignes: 3,
        tauxCompletudeConsentementImage: 70,
      });
      expect(result.santeApplication.audit).toMatchObject({
        adminAuditTotal30j: 4,
        adminAuditChained30j: 4,
        journalAccesTotal30j: 12,
        journalAccesChained30j: 12,
        journalAccesLegacy30j: 0,
        journalDisi30j: 3,
        journalImpersonations30j: 1,
      });
      expect(result.santeApplication.score).toBe(100);
    });

    it('utilise la preuve opérationnelle la plus récente et signale les dates futures', async () => {
      schoolModel.find.mockReturnValue(makeExecQuery([]));
      eleveModel.aggregate.mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });
      adminAuditModel.findOne
        .mockReturnValueOnce(
          makeExecQuery({
            action: 'PAI.PURGE_ANNUELLE',
            createdAt: new Date('2025-01-01T00:00:00.000Z'),
            metadata: {},
          }),
        )
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null))
        .mockReturnValueOnce(makeExecQuery(null));
      adminAuditModel.countDocuments
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      journalAccesModel.findOne.mockReturnValue(makeExecQuery(null));
      journalAccesModel.countDocuments
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      config.get.mockImplementation((key: string) => {
        if (key === 'PAI_LAST_ANNUAL_PURGE_AT') {
          return '2026-07-01T00:00:00.000Z';
        }
        if (key === 'BACKUP_LAST_SUCCESS_AT') {
          return '2026-07-13T00:00:00.000Z';
        }
        return undefined;
      });

      const result = await service.getSnpeReadiness();

      expect(result.operations.purgePaiAnnuelle).toMatchObject({
        statut: 'stale',
        source: 'PAI.PURGE_ANNUELLE',
      });
      expect(result.operations.sauvegardes).toMatchObject({
        statut: 'missing',
        source: null,
      });
    });
  });

  describe('verifyConsolePassword', () => {
    it('refuse tout déverrouillage quand rien n’est configuré (fail-closed)', () => {
      config.get.mockReturnValue(undefined);
      expect(service.verifyConsolePassword('dady')).toBe(false);
      expect(service.verifyConsolePassword('')).toBe(false);
      expect(service.verifyConsolePassword('nimporte-quoi')).toBe(false);
    });

    it('refuse également une configuration vide ou blanche', () => {
      config.get.mockReturnValue('   ');
      expect(service.verifyConsolePassword('   ')).toBe(false);
      expect(service.verifyConsolePassword('')).toBe(false);
    });

    it('utilise le mot de passe configuré via SUPERVISION_CONSOLE_PASSWORD', () => {
      config.get.mockReturnValue('secret-fort');
      expect(service.verifyConsolePassword('secret-fort')).toBe(true);
      expect(service.verifyConsolePassword('dady')).toBe(false);
    });
  });

  describe('getTrialsExpirantAvant', () => {
    it('renvoie les écoles trial expirant avant la date donnée', async () => {
      schoolModel.find.mockReturnValue(
        makeExecQuery([{ _id: 's1', nom: 'École Trial' }]),
      );

      const result = await service.getTrialsExpirantAvant(
        new Date('2026-06-30'),
      );

      expect(result).toEqual([{ _id: 's1', nom: 'École Trial' }]);
      expect(schoolModel.find).toHaveBeenCalledWith({
        statut: 'trial',
        trialEndsAt: { $lte: new Date('2026-06-30') },
        adminCompteActif: true,
      });
    });
  });
});
