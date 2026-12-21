import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AcquisService } from './acquis.service';
import { NiveauMaitrise } from './acquis.schema';
import { Role } from '../common/enums/roles.enum';
import { Types } from 'mongoose';

const ELEVE_ID = new Types.ObjectId().toString();
const ECOLE_ID = new Types.ObjectId().toString();
const USER = { userId: 'user-1', roles: ['DIRECTEUR'] };

function makeModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    findByIdAndDelete: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(undefined),
    }),
    bulkWrite: jest.fn().mockResolvedValue({ ok: 1 }),
    countDocuments: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(0),
    }),
    ...overrides,
  };
}

function makeEleveModel(overrides: Partial<Record<string, jest.Mock>> = {}) {
  return {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({
        _id: ELEVE_ID,
        ecoleId: new Types.ObjectId(ECOLE_ID),
        parentIds: [],
      }),
    }),
    findOne: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    ...overrides,
  };
}

function makeNotifService() {
  return { create: jest.fn().mockResolvedValue(undefined) };
}

function makeSectionAccess() {
  return { getSectionIdsForUser: jest.fn().mockResolvedValue(null) };
}

describe('AcquisService', () => {
  describe('findByEleve', () => {
    it("retourne les acquis d'un élève", async () => {
      const docs = [
        { competence: 'Lire les lettres', niveau: NiveauMaitrise.ACQUIS },
      ];
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(docs),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.findByEleve(ELEVE_ID, ECOLE_ID, USER);
      expect(result).toHaveLength(1);
    });

    it('filtre par periode si fournie', async () => {
      const model = makeModel();
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await service.findByEleve(ELEVE_ID, ECOLE_ID, USER, '2026-2027-T1');
      const filter = model.find.mock.calls[0][0] as Record<string, unknown>;
      expect(filter.periode).toBe('2026-2027-T1');
      expect(filter.ecoleId?.toString()).toBe(ECOLE_ID);
    });
  });

  describe('upsert', () => {
    it('crée ou met à jour un acquis', async () => {
      const updated = {
        competence: "Compter jusqu'à 10",
        niveau: NiveauMaitrise.EN_COURS,
      };
      const model = makeModel({
        findOneAndUpdate: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(updated),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.upsert(
        {
          ecoleId: ECOLE_ID,
          eleveId: ELEVE_ID,
          competence: "Compter jusqu'à 10",
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2026-2027-T1',
        },
        USER,
      );
      expect(result?.niveau).toBe(NiveauMaitrise.EN_COURS);
    });

    it('passe saisiPar dans le $set', async () => {
      const model = makeModel();
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await service.upsert(
        {
          ecoleId: ECOLE_ID,
          eleveId: ELEVE_ID,
          competence: 'test',
          niveau: NiveauMaitrise.ACQUIS,
          periode: '2026-2027-T1',
        },
        { userId: 'user-xyz', roles: ['DIRECTEUR'] },
      );
      const updateArg = model.findOneAndUpdate.mock.calls[0][1] as {
        $set: { saisiPar: string };
      };
      expect(updateArg.$set.saisiPar).toBe('user-xyz');
    });
  });

  describe('getSynthese', () => {
    it("retourne zéros si pas d'acquis", async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getSynthese(
        ELEVE_ID,
        '2026-2027-T1',
        ECOLE_ID,
        USER,
      );
      expect(result.total).toBe(0);
      expect(result.parDomaine).toEqual({});
    });

    it("calcule le taux d'acquis par domaine", async () => {
      const items = [
        { domaine: 'Langage', niveau: NiveauMaitrise.ACQUIS },
        { domaine: 'Langage', niveau: NiveauMaitrise.EN_COURS },
        { domaine: 'Maths', niveau: NiveauMaitrise.ACQUIS },
      ];
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(items),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getSynthese(
        ELEVE_ID,
        '2026-2027-T1',
        ECOLE_ID,
        USER,
      );
      expect(result.total).toBe(3);
      expect(result.parDomaine['Langage'].acquis).toBe(1);
      expect(result.parDomaine['Langage'].total).toBe(2);
      expect(result.parDomaine['Maths'].acquis).toBe(1);
    });

    it('groupe dans "Général" si domaine absent', async () => {
      const items = [{ domaine: null, niveau: NiveauMaitrise.ACQUIS }];
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue(items),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getSynthese(
        ELEVE_ID,
        '2026-2027-T1',
        ECOLE_ID,
        USER,
      );
      expect(result.parDomaine['Général']).toBeDefined();
    });
  });

  // ── assertAccesEleve (via findByEleve) ──────────────────────────────────

  describe('contrôle de périmètre (assertAccesEleve)', () => {
    it('lève NotFoundException si élève inexistant', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(null),
          }),
        }) as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.findByEleve(ELEVE_ID, ECOLE_ID, USER),
      ).rejects.toThrow(NotFoundException);
    });

    it('lève ForbiddenException si école ne correspond pas', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ecoleId: new Types.ObjectId(),
              parentIds: [],
            }),
          }),
        }) as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.findByEleve(ELEVE_ID, ECOLE_ID, USER),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lève ForbiddenException si PARENT hors périmètre', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ecoleId: new Types.ObjectId(ECOLE_ID),
              parentIds: [new Types.ObjectId()],
            }),
          }),
        }) as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.findByEleve(ELEVE_ID, ECOLE_ID, {
          userId: 'un-autre-parent',
          roles: [Role.PARENT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('autorise PARENT propriétaire', async () => {
      const parentId = new Types.ObjectId();
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ecoleId: new Types.ObjectId(ECOLE_ID),
              parentIds: [parentId],
            }),
          }),
        }) as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.findByEleve(ELEVE_ID, ECOLE_ID, {
          userId: parentId.toHexString(),
          roles: [Role.PARENT],
        }),
      ).resolves.toEqual([]);
    });

    it('lève ForbiddenException si ENSEIGNANT hors périmètre de section', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              ecoleId: new Types.ObjectId(ECOLE_ID),
              parentIds: [],
              sectionId: new Types.ObjectId(),
            }),
          }),
        }) as never,
        makeNotifService() as never,
        {
          getSectionIdsForUser: jest
            .fn()
            .mockResolvedValue([new Types.ObjectId().toString()]),
        } as never,
      );
      await expect(
        service.findByEleve(ELEVE_ID, ECOLE_ID, {
          userId: 'ens-1',
          roles: [Role.ENSEIGNANT],
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── remove ────────────────────────────────────────────────────────────

  describe('remove', () => {
    it('supprime un acquis dans le périmètre', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(ECOLE_ID),
            eleveId: new Types.ObjectId(ELEVE_ID),
          }),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.remove('acq-1', ECOLE_ID, USER);
      expect(result).toEqual({ deleted: true });
      expect(model.findByIdAndDelete).toHaveBeenCalledWith('acq-1');
    });

    it('lève NotFoundException si acquis inexistant', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(service.remove('acq-1', ECOLE_ID, USER)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lève ForbiddenException si acquis appartient à une autre école', async () => {
      const model = makeModel({
        findById: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue({
            ecoleId: new Types.ObjectId(),
            eleveId: new Types.ObjectId(ELEVE_ID),
          }),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(service.remove('acq-1', ECOLE_ID, USER)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ── upsert : notification parent ────────────────────────────────────────

  describe('upsert — notification parent', () => {
    it('notifie uniquement le parent encore autorisé pour un nouvel acquis', async () => {
      const parentId = new Types.ObjectId();
      const revoked = new Types.ObjectId();
      const notifService = makeNotifService();
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findOne: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue({
              _id: ELEVE_ID,
              prenom: 'Aya',
              nom: 'Kouamé',
              ecoleId: new Types.ObjectId(ECOLE_ID),
              parentIds: [parentId, revoked],
              parentIdsRevoques: [revoked],
            }),
          }),
        }) as never,
        notifService as never,
        makeSectionAccess() as never,
      );
      await service.upsert(
        {
          ecoleId: ECOLE_ID,
          eleveId: ELEVE_ID,
          competence: 'Compter jusqu’à 10',
          niveau: NiveauMaitrise.ACQUIS,
          periode: '2026-2027-T1',
        },
        USER,
      );
      expect(notifService.create).toHaveBeenCalledTimes(1);
      expect(notifService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          destinataireId: parentId.toString(),
          ressourceId: ELEVE_ID,
        }),
      );
    });

    it('ne notifie personne si niveau != ACQUIS', async () => {
      const notifService = makeNotifService();
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel() as never,
        notifService as never,
        makeSectionAccess() as never,
      );
      await service.upsert(
        {
          ecoleId: ECOLE_ID,
          eleveId: ELEVE_ID,
          competence: 'test',
          niveau: NiveauMaitrise.EN_COURS,
          periode: '2026-2027-T1',
        },
        USER,
      );
      expect(notifService.create).not.toHaveBeenCalled();
    });
  });

  // ── applyFromReferentiel / repairDomaines ────────────────────────────────

  describe('applyFromReferentiel', () => {
    it('crée les acquis manquants via bulkWrite ($setOnInsert)', async () => {
      const model = makeModel();
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await service.applyFromReferentiel(
        ECOLE_ID,
        ELEVE_ID,
        [{ libelle: 'Compter', domaine: 'Maths' }],
        '2026-2027-T1',
        'user-1',
      );
      expect(model.bulkWrite).toHaveBeenCalledWith([
        expect.objectContaining({
          updateOne: expect.objectContaining({
            update: expect.objectContaining({
              $setOnInsert: expect.objectContaining({ competence: 'Compter' }),
            }),
          }),
        }),
      ]);
    });
  });

  describe('repairDomaines', () => {
    it('ne fait rien si aucune entrée référentiel', async () => {
      const model = makeModel();
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.repairDomaines(ECOLE_ID, []);
      expect(result).toEqual({ fixed: 0 });
      expect(model.bulkWrite).not.toHaveBeenCalled();
    });

    it('répare les acquis à domaine null connus du référentiel', async () => {
      const acquisId = new Types.ObjectId();
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([{ _id: acquisId, competence: 'Compter' }]),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.repairDomaines(ECOLE_ID, [
        { libelle: 'Compter', domaine: 'Maths' },
      ]);
      expect(result).toEqual({ fixed: 1 });
      expect(model.bulkWrite).toHaveBeenCalledWith([
        expect.objectContaining({
          updateOne: expect.objectContaining({
            filter: { _id: acquisId },
            update: { $set: { domaine: 'Maths' } },
          }),
        }),
      ]);
    });

    it('ne répare rien si aucune correspondance', async () => {
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { _id: new Types.ObjectId(), competence: 'Autre' },
            ]),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.repairDomaines(ECOLE_ID, [
        { libelle: 'Compter', domaine: 'Maths' },
      ]);
      expect(result).toEqual({ fixed: 0 });
      expect(model.bulkWrite).not.toHaveBeenCalled();
    });
  });

  // ── getSyntheseSection / getRadarSection ─────────────────────────────────

  describe('getSyntheseSection', () => {
    it('retourne un résultat vide si aucun élève', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([]),
          }),
        }) as never,
        makeNotifService() as never,
        {
          resolveAllowedSections: jest.fn().mockResolvedValue(null),
          getSectionIdsForUser: jest.fn().mockResolvedValue(null),
        } as never,
      );
      const result = await service.getSyntheseSection(
        ECOLE_ID,
        '2026-2027-T1',
        USER,
      );
      expect(result.eleves).toEqual([]);
      expect(result.totaux.total).toBe(0);
    });

    it('retourne vide si aucune section autorisée pour un enseignant', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        {
          resolveAllowedSections: jest.fn().mockResolvedValue([]),
          getSectionIdsForUser: jest.fn().mockResolvedValue([]),
        } as never,
      );
      const result = await service.getSyntheseSection(
        ECOLE_ID,
        '2026-2027-T1',
        {
          userId: 'ens-1',
          roles: [Role.ENSEIGNANT],
        },
      );
      expect(result.eleves).toEqual([]);
    });

    it('agrège correctement acquis/enCours/nonEvalue par élève', async () => {
      const eleveObjId = new Types.ObjectId();
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            { eleveId: eleveObjId, niveau: NiveauMaitrise.ACQUIS },
            { eleveId: eleveObjId, niveau: NiveauMaitrise.EN_COURS },
          ]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest
            .fn()
            .mockResolvedValue([
              { _id: eleveObjId, prenom: 'Aya', nom: 'K.', sectionId: null },
            ]),
        }),
      });
      const service = new AcquisService(
        model as never,
        eleveModel as never,
        makeNotifService() as never,
        {
          resolveAllowedSections: jest.fn().mockResolvedValue(null),
          getSectionIdsForUser: jest.fn().mockResolvedValue(null),
        } as never,
      );
      const result = await service.getSyntheseSection(
        ECOLE_ID,
        '2026-2027-T1',
        USER,
      );
      expect(eleveModel.find).toHaveBeenCalledWith({
        ecoleId: new Types.ObjectId(ECOLE_ID),
        actif: true,
      });
      expect(model.find).toHaveBeenCalledWith({
        ecoleId: new Types.ObjectId(ECOLE_ID),
        eleveId: { $in: [eleveObjId] },
        periode: '2026-2027-T1',
      });
      expect(result.eleves).toHaveLength(1);
      expect(result.eleves[0].acquis).toBe(1);
      expect(result.eleves[0].enCours).toBe(1);
      expect(result.eleves[0].pct).toBe(50);
      expect(result.totaux.total).toBe(2);
    });
  });

  describe('getRadarSection', () => {
    it('retourne vide si aucun élève', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue([]),
          }),
        }) as never,
        makeNotifService() as never,
        {
          resolveAllowedSections: jest.fn().mockResolvedValue(null),
        } as never,
      );
      const result = await service.getRadarSection(
        ECOLE_ID,
        '2026-2027-T1',
        USER,
      );
      expect(result.domaines).toEqual([]);
      expect(result.nbEleves).toBe(0);
    });

    it('regroupe par domaine avec pourcentage', async () => {
      const eleveObjId = new Types.ObjectId();
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            { domaine: 'Langage', niveau: NiveauMaitrise.ACQUIS },
            { domaine: 'Langage', niveau: NiveauMaitrise.NON_EVALUE },
            { domaine: null, niveau: NiveauMaitrise.EN_COURS },
          ]),
        }),
      });
      const eleveModel = makeEleveModel({
        find: jest.fn().mockReturnValue({
          select: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([{ _id: eleveObjId }]),
        }),
      });
      const service = new AcquisService(
        model as never,
        eleveModel as never,
        makeNotifService() as never,
        {
          resolveAllowedSections: jest.fn().mockResolvedValue(null),
        } as never,
      );
      const result = await service.getRadarSection(
        ECOLE_ID,
        '2026-2027-T1',
        USER,
      );
      expect(result.nbEleves).toBe(1);
      const langage = result.domaines.find((d) => d.domaine === 'Langage')!;
      expect(langage.acquis).toBe(1);
      expect(langage.total).toBe(2);
      expect(result.domaines.some((d) => d.domaine === 'Général')).toBe(true);
    });
  });

  describe('countByCompetenceLibelle', () => {
    it('compte les occurrences pour une école', async () => {
      const model = makeModel({
        countDocuments: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(7),
        }),
      });
      const service = new AcquisService(
        model as never,
        makeEleveModel() as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.countByCompetenceLibelle(
        ECOLE_ID,
        'Compter',
      );
      expect(result).toBe(7);
    });
  });

  // ── getAssistantPedagogique ───────────────────────────────────────────────

  describe('getAssistantPedagogique', () => {
    it('lève NotFoundException si élève introuvable', async () => {
      const service = new AcquisService(
        makeModel() as never,
        makeEleveModel({
          findById: jest
            .fn()
            .mockReturnValueOnce({
              select: jest.fn().mockReturnThis(),
              lean: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue({
                ecoleId: new Types.ObjectId(ECOLE_ID),
                parentIds: [],
              }),
            })
            .mockReturnValueOnce({
              select: jest.fn().mockReturnThis(),
              lean: jest.fn().mockReturnThis(),
              exec: jest.fn().mockResolvedValue(null),
            }),
        }) as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      await expect(
        service.getAssistantPedagogique(
          ELEVE_ID,
          '2026-2027-T1',
          ECOLE_ID,
          USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('construit un résumé et des suggestions à partir des acquis', async () => {
      const eleveDoc = {
        ecoleId: new Types.ObjectId(ECOLE_ID),
        parentIds: [],
        prenom: 'Aya',
        nom: 'Kouamé',
      };
      const model = makeModel({
        find: jest.fn().mockReturnValue({
          sort: jest.fn().mockReturnThis(),
          lean: jest.fn().mockReturnThis(),
          exec: jest.fn().mockResolvedValue([
            {
              competence: 'Compter',
              domaine: 'Maths',
              niveau: NiveauMaitrise.ACQUIS,
            },
            {
              competence: 'Découper',
              domaine: 'Arts',
              niveau: NiveauMaitrise.EN_COURS,
              commentaire: 'à consolider',
            },
          ]),
        }),
      });
      const eleveModel = makeEleveModel({
        findById: jest
          .fn()
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(eleveDoc),
          })
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(eleveDoc),
          }),
      });
      const service = new AcquisService(
        model as never,
        eleveModel as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getAssistantPedagogique(
        ELEVE_ID,
        '2026-2027-T1',
        ECOLE_ID,
        USER,
      );
      expect(result.progression.total).toBe(2);
      expect(result.progression.acquis).toBe(1);
      expect(result.progression.pct).toBe(50);
      expect(result.priorites).toHaveLength(1);
      expect(result.suggestions).toHaveLength(1);
      expect(result.resume).toContain('Aya Kouamé');
    });

    it('renvoie un résumé "pas encore d’évaluation" si aucun acquis', async () => {
      const eleveDoc = {
        ecoleId: new Types.ObjectId(ECOLE_ID),
        parentIds: [],
        prenom: 'Aya',
        nom: 'Kouamé',
      };
      const eleveModel = makeEleveModel({
        findById: jest
          .fn()
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(eleveDoc),
          })
          .mockReturnValueOnce({
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockReturnThis(),
            exec: jest.fn().mockResolvedValue(eleveDoc),
          }),
      });
      const service = new AcquisService(
        makeModel() as never,
        eleveModel as never,
        makeNotifService() as never,
        makeSectionAccess() as never,
      );
      const result = await service.getAssistantPedagogique(
        ELEVE_ID,
        '2026-2027-T1',
        ECOLE_ID,
        USER,
      );
      expect(result.resume).toContain("n'a pas encore d'évaluation");
    });
  });
});
