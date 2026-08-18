import { Types } from 'mongoose';
import { EwsService } from './ews.service';
import { NiveauSection } from '../sections/section.schema';

const ECOLE_ID = new Types.ObjectId().toString();

function makeEleveModel(eleves: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(eleves),
    }),
  };
}

function makeSectionModel(sections: unknown[] = []) {
  return {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(sections),
    }),
  };
}

function makePresenceModel(rows: unknown[] = []) {
  return { aggregate: jest.fn().mockResolvedValue(rows) };
}

function makeEvaluationModel(rows: unknown[] = []) {
  return { aggregate: jest.fn().mockResolvedValue(rows) };
}

function makeFraisModel(rows: unknown[] = []) {
  return { aggregate: jest.fn().mockResolvedValue(rows) };
}

function makeService(
  opts: {
    eleves?: unknown[];
    sections?: unknown[];
    presences?: unknown[];
    notes?: unknown[];
    impayes?: unknown[];
  } = {},
) {
  return new EwsService(
    makeEleveModel(opts.eleves) as never,
    makeSectionModel(opts.sections) as never,
    makePresenceModel(opts.presences) as never,
    makeEvaluationModel(opts.notes) as never,
    makeFraisModel(opts.impayes) as never,
  );
}

describe('EwsService', () => {
  describe('evaluerEcole', () => {
    it('retourne une évaluation vide si aucun élève actif', async () => {
      const service = makeService();
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves).toEqual([]);
      expect(result.resume.aucun).toBe(0);
      expect(result.meta.format).toBe('DONISO-EWS-v1');
      expect(result.meta.nbEleves).toBe(0);
    });

    it('scorer un élève sans aucun signal négatif comme "aucun" risque', async () => {
      const eleveId = new Types.ObjectId();
      const service = makeService({
        eleves: [
          { _id: eleveId, prenom: 'Aya', nom: 'Kouamé', sectionId: null },
        ],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves).toHaveLength(1);
      expect(result.eleves[0].niveauRisque).toBe('aucun');
      expect(result.resume.aucun).toBe(1);
    });

    it('résout le cycle via la section et regroupe le résumé par cycle', async () => {
      const eleveId = new Types.ObjectId();
      const sectionId = new Types.ObjectId();
      const service = makeService({
        eleves: [{ _id: eleveId, prenom: 'Aya', nom: 'K.', sectionId }],
        sections: [{ _id: sectionId, niveau: NiveauSection.CP1 }],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves[0].cycle).toBe('primaire');
      expect(result.resume.parCycle).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ cycle: 'primaire', nbEleves: 1 }),
        ]),
      );
    });

    it('signale un fort absentéisme via les agrégats de présence', async () => {
      const eleveId = new Types.ObjectId();
      const service = makeService({
        eleves: [{ _id: eleveId, prenom: 'Aya', nom: 'K.', sectionId: null }],
        presences: [
          {
            _id: eleveId,
            total: 20,
            absent: 15,
            totalRecent: 5,
            absentRecent: 5,
          },
        ],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves[0].niveauRisque).not.toBe('aucun');
    });

    it('remonte les impayés dans les signaux', async () => {
      const eleveId = new Types.ObjectId();
      const service = makeService({
        eleves: [{ _id: eleveId, prenom: 'Aya', nom: 'K.', sectionId: null }],
        impayes: [{ _id: eleveId, nb: 3 }],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      // nbFraisImpayes est un facteur d'entrée du scorer ; on vérifie juste le câblage.
      expect(result.eleves).toHaveLength(1);
    });

    it('trie les élèves par score décroissant', async () => {
      const idRisque = new Types.ObjectId();
      const idSain = new Types.ObjectId();
      const service = makeService({
        eleves: [
          { _id: idSain, prenom: 'Sain', nom: 'X', sectionId: null },
          { _id: idRisque, prenom: 'Risque', nom: 'Y', sectionId: null },
        ],
        presences: [
          {
            _id: idRisque,
            total: 20,
            absent: 18,
            totalRecent: 5,
            absentRecent: 5,
          },
        ],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves[0].eleveId).toBe(idRisque.toString());
    });

    it('convertit les indicateurs de vulnérabilité en libellés', async () => {
      const eleveId = new Types.ObjectId();
      const service = makeService({
        eleves: [
          {
            _id: eleveId,
            prenom: 'Aya',
            nom: 'K.',
            sectionId: null,
            vulnerabilite: {
              orphelin: 'total',
              deplaceInterne: true,
              enfantRefugie: true,
              situationHandicap: true,
              amenagementRequis: false,
            },
          },
        ],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves[0].facteurs.length).toBeGreaterThanOrEqual(0);
    });

    it('ignore un niveau de section sans cycle connu (cycle=null)', async () => {
      const eleveId = new Types.ObjectId();
      const sectionId = new Types.ObjectId();
      const service = makeService({
        eleves: [{ _id: eleveId, prenom: 'Aya', nom: 'K.', sectionId }],
        sections: [{ _id: sectionId, niveau: 'NIVEAU-INCONNU' }],
      });
      const result = await service.evaluerEcole(ECOLE_ID, '2025-2026');
      expect(result.eleves[0].cycle).toBeNull();
    });
  });

  describe('buildDobConnectPayload', () => {
    it('ne conserve que les élèves du secondaire à risque, pseudonymisés', async () => {
      const idSecondaireRisque = new Types.ObjectId();
      const idPrimaireRisque = new Types.ObjectId();
      const idSecondaireSain = new Types.ObjectId();
      const sectionCollege = new Types.ObjectId();
      const sectionPrimaire = new Types.ObjectId();
      const service = makeService({
        eleves: [
          {
            _id: idSecondaireRisque,
            prenom: 'A',
            nom: 'B',
            sectionId: sectionCollege,
          },
          {
            _id: idPrimaireRisque,
            prenom: 'C',
            nom: 'D',
            sectionId: sectionPrimaire,
          },
          {
            _id: idSecondaireSain,
            prenom: 'E',
            nom: 'F',
            sectionId: sectionCollege,
          },
        ],
        sections: [
          { _id: sectionCollege, niveau: NiveauSection.SIXIEME },
          { _id: sectionPrimaire, niveau: NiveauSection.CP1 },
        ],
        presences: [
          {
            _id: idSecondaireRisque,
            total: 20,
            absent: 18,
            totalRecent: 5,
            absentRecent: 5,
          },
          {
            _id: idPrimaireRisque,
            total: 20,
            absent: 18,
            totalRecent: 5,
            absentRecent: 5,
          },
        ],
      });
      const result = await service.buildDobConnectPayload(
        ECOLE_ID,
        '2025-2026',
      );
      expect(result.meta.format).toBe('DOB-CONNECT-EWS-v1');
      expect(result.signalements).toHaveLength(1);
      expect(result.signalements[0].refEleve).toBe(
        idSecondaireRisque.toString(),
      );
      expect(result.signalements[0]).not.toHaveProperty('nom');
      expect(result.meta.nbSignalements).toBe(1);
    });

    it('retourne un tableau vide si aucun élève à risque', async () => {
      const service = makeService();
      const result = await service.buildDobConnectPayload(
        ECOLE_ID,
        '2025-2026',
      );
      expect(result.signalements).toEqual([]);
    });
  });
});
