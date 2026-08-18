import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AlertingService } from './alerting.service';

function makeSchoolModel(ecoles: unknown[] = []) {
  return {
    find: jest
      .fn()
      .mockReturnValue({ lean: jest.fn().mockResolvedValue(ecoles) }),
  };
}

function makeAggModel(rows: unknown[] = []) {
  return { aggregate: jest.fn().mockResolvedValue(rows) };
}

function makeTraitementModel(
  overrides: Partial<Record<string, jest.Mock>> = {},
) {
  return {
    find: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue([]) }),
    deleteMany: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    updateOne: jest.fn().mockResolvedValue({}),
    deleteOne: jest.fn().mockResolvedValue({}),
    ...overrides,
  };
}

function makeService(
  opts: {
    ecoles?: unknown[];
    eleves?: unknown[];
    enseignants?: unknown[];
    notes?: unknown[];
    frais?: unknown[];
    absences?: unknown[];
    traitements?: unknown[];
  } = {},
) {
  return new AlertingService(
    makeSchoolModel(opts.ecoles) as never,
    makeAggModel(opts.eleves) as never,
    makeAggModel(opts.enseignants) as never,
    makeAggModel(opts.notes) as never,
    makeAggModel(opts.frais) as never,
    makeAggModel(opts.absences) as never,
    makeTraitementModel({
      find: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue(opts.traitements ?? []),
      }),
    }) as never,
  );
}

function ecole(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    _id: new Types.ObjectId(),
    nom: 'EPP Doniso',
    statut: 'active',
    regionDrena: 'Bamako',
    ...overrides,
  };
}

describe('AlertingService', () => {
  describe('detecterAnomalies — cycle de vie SaaS', () => {
    it('détecte un essai expiré', async () => {
      const e = ecole({
        statut: 'trial',
        trialEndsAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find((a) => a.type === 'TRIAL_EXPIRE');
      expect(anomalie?.severite).toBe('critique');
    });

    it('détecte un essai bientôt terminé', async () => {
      const e = ecole({
        statut: 'trial',
        trialEndsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(
        result.anomalies.some((a) => a.type === 'TRIAL_EXPIRE_BIENTOT'),
      ).toBe(true);
    });

    it('détecte un compte admin non activé', async () => {
      const e = ecole({ adminCompteActif: false });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies.some((a) => a.type === 'ADMIN_INACTIF')).toBe(
        true,
      );
    });

    it('détecte une école active sans élèves ni enseignants', async () => {
      const e = ecole();
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies.some((a) => a.type === 'ECOLE_SANS_ELEVES')).toBe(
        true,
      );
      expect(
        result.anomalies.some((a) => a.type === 'ECOLE_SANS_ENSEIGNANT'),
      ).toBe(true);
    });

    it('ignore les écoles suspendues pour élèves/enseignants manquants', async () => {
      const e = ecole({ statut: 'suspended' });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies.some((a) => a.type === 'ECOLE_SANS_ELEVES')).toBe(
        false,
      );
    });
  });

  describe('detecterAnomalies — couverture / pédagogie / financier', () => {
    it('détecte un sureffectif (ratio > 50)', async () => {
      const e = ecole();
      const id = e._id.toString();
      const service = makeService({
        ecoles: [e],
        eleves: [{ _id: e._id, count: 120 }],
        enseignants: [{ _id: e._id, count: 2 }],
      });
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find((a) => a.type === 'SUREFFECTIF');
      expect(anomalie?.cible.id).toBe(id);
    });

    it('détecte une performance académique faible (≥10 notes, moyenne <10)', async () => {
      const e = ecole();
      const service = makeService({
        ecoles: [e],
        notes: [{ _id: e._id, moyenne: 8.5, nb: 15 }],
      });
      const result = await service.detecterAnomalies('2025-2026');
      expect(
        result.anomalies.some((a) => a.type === 'PERFORMANCE_FAIBLE'),
      ).toBe(true);
    });

    it('ignore la performance faible si moins de 10 notes', async () => {
      const e = ecole();
      const service = makeService({
        ecoles: [e],
        notes: [{ _id: e._id, moyenne: 5, nb: 3 }],
      });
      const result = await service.detecterAnomalies('2025-2026');
      expect(
        result.anomalies.some((a) => a.type === 'PERFORMANCE_FAIBLE'),
      ).toBe(false);
    });

    it('détecte un recouvrement financier faible (<50%)', async () => {
      const e = ecole();
      const service = makeService({
        ecoles: [e],
        frais: [{ _id: e._id, du: 1_000_000, paye: 200_000 }],
      });
      const result = await service.detecterAnomalies('2025-2026');
      expect(
        result.anomalies.some((a) => a.type === 'RECOUVREMENT_FAIBLE'),
      ).toBe(true);
    });

    it('détecte un désert scolaire (région avec 1 seul établissement)', async () => {
      const e = ecole({ regionDrena: 'Région Isolée' });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies.some((a) => a.type === 'DESERT_SCOLAIRE')).toBe(
        true,
      );
    });

    it("n'alerte pas désert scolaire pour la région non renseignée", async () => {
      const e = ecole({ regionDrena: undefined });
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies.some((a) => a.type === 'DESERT_SCOLAIRE')).toBe(
        false,
      );
    });
  });

  describe('detecterAnomalies — absences anormales', () => {
    it('détecte des absences anormales et relie le nom de l’école', async () => {
      const e = ecole();
      const eleveId = new Types.ObjectId();
      const service = makeService({
        ecoles: [e],
        absences: [
          {
            _id: { eleveId, ecoleId: e._id },
            absences: 9,
            joursSemaine: [2],
          },
        ],
      });
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find(
        (a) => a.type === 'ABSENCES_ANORMALES',
      );
      expect(anomalie?.severite).toBe('critique'); // >= 8
      expect(anomalie?.description).toContain('EPP Doniso');
      expect(anomalie?.description).toContain('même jour de semaine');
    });

    it('classe en avertissement si absences entre 5 et 7', async () => {
      const e = ecole();
      const eleveId = new Types.ObjectId();
      const service = makeService({
        ecoles: [e],
        absences: [
          {
            _id: { eleveId, ecoleId: e._id },
            absences: 6,
            joursSemaine: [1, 3],
          },
        ],
      });
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find(
        (a) => a.type === 'ABSENCES_ANORMALES',
      );
      expect(anomalie?.severite).toBe('avertissement');
    });

    it('ignore une absence anormale si l’école associée est introuvable', async () => {
      const eleveId = new Types.ObjectId();
      const ecoleFantome = new Types.ObjectId();
      const service = makeService({
        ecoles: [],
        absences: [
          {
            _id: { eleveId, ecoleId: ecoleFantome },
            absences: 6,
            joursSemaine: [1],
          },
        ],
      });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.anomalies).toHaveLength(0);
    });
  });

  describe('detecterAnomalies — traitement humain', () => {
    it('attache un traitement valide (description inchangée)', async () => {
      const e = ecole({ adminCompteActif: false });
      const description = `« ${e.nom} » n'a pas encore de compte administrateur actif.`;
      const service = makeService({
        ecoles: [e],
        traitements: [
          {
            anomalieId: `ADMIN_INACTIF:${e._id.toString()}`,
            descriptionTraitee: description,
            statut: 'resolue',
            acteurEmail: 'admin@doniso.ci',
            note: 'traité',
            traiteLe: new Date('2026-01-01').toISOString(),
          },
        ],
      });
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find((a) => a.type === 'ADMIN_INACTIF');
      expect(anomalie?.traitement).toMatchObject({
        statut: 'resolue',
        acteurEmail: 'admin@doniso.ci',
      });
      expect(result.parStatut.resolues).toBe(1);
    });

    it('purge un traitement périmé (description différente) et redevient active', async () => {
      const e = ecole({ adminCompteActif: false });
      const traitementModel = makeTraitementModel({
        find: jest.fn().mockReturnValue({
          lean: jest.fn().mockResolvedValue([
            {
              anomalieId: `ADMIN_INACTIF:${e._id.toString()}`,
              descriptionTraitee: 'ancienne description périmée',
              statut: 'resolue',
              acteurEmail: 'admin@doniso.ci',
              traiteLe: new Date().toISOString(),
            },
          ]),
        }),
      });
      const service = new AlertingService(
        makeSchoolModel([e]) as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        traitementModel as never,
      );
      const result = await service.detecterAnomalies('2025-2026');
      const anomalie = result.anomalies.find((a) => a.type === 'ADMIN_INACTIF');
      expect(anomalie?.traitement).toBeNull();
      expect(traitementModel.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          anomalieId: { $in: [`ADMIN_INACTIF:${e._id.toString()}`] },
        }),
      );
    });

    it('compte parSeverite/parCategorie/parStatut correctement', async () => {
      const e = ecole({ adminCompteActif: false }); // info/saas
      const service = makeService({ ecoles: [e] });
      const result = await service.detecterAnomalies('2025-2026');
      expect(result.parStatut.actives).toBe(result.total);
      expect(result.parCategorie.saas).toBeGreaterThan(0);
    });
  });

  describe('traiter', () => {
    const validInput = {
      anomalieId: 'TRIAL_EXPIRE:e1',
      statut: 'resolue' as const,
      description: 'desc',
      acteurEmail: 'a@a.ml',
      acteurId: 'u1',
    };

    it('rejette un statut invalide', async () => {
      const service = makeService();
      await expect(
        service.traiter({ ...validInput, statut: 'invalide' as never }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejette si anomalieId ou description manquant', async () => {
      const service = makeService();
      await expect(
        service.traiter({ ...validInput, anomalieId: '' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.traiter({ ...validInput, description: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('upsert le traitement et retourne le statut', async () => {
      const traitementModel = makeTraitementModel();
      const service = new AlertingService(
        makeSchoolModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        traitementModel as never,
      );
      const result = await service.traiter(validInput);
      expect(result).toEqual({
        anomalieId: 'TRIAL_EXPIRE:e1',
        statut: 'resolue',
      });
      expect(traitementModel.updateOne).toHaveBeenCalledWith(
        { anomalieId: 'TRIAL_EXPIRE:e1' },
        expect.objectContaining({
          $set: expect.objectContaining({ statut: 'resolue', note: null }),
        }),
        { upsert: true },
      );
    });
  });

  describe('reouvrir', () => {
    it('rejette si anomalieId manquant', async () => {
      const service = makeService();
      await expect(service.reouvrir('')).rejects.toThrow(BadRequestException);
    });

    it('supprime le traitement et retourne le statut actif', async () => {
      const traitementModel = makeTraitementModel();
      const service = new AlertingService(
        makeSchoolModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        makeAggModel() as never,
        traitementModel as never,
      );
      const result = await service.reouvrir('ANOM-1');
      expect(result).toEqual({ anomalieId: 'ANOM-1', statut: 'active' });
      expect(traitementModel.deleteOne).toHaveBeenCalledWith({
        anomalieId: 'ANOM-1',
      });
    });
  });
});
