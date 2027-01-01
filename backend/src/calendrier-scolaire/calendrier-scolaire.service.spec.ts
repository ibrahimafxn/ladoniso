import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { CalendrierScolaireService } from './calendrier-scolaire.service';
import { OrigineFermeture, TypeFermeture } from './periode-fermeture.schema';
import { TypeEvenement } from '../agenda/evenement.schema';

const ECOLE_A = new Types.ObjectId();
const ECOLE_B = new Types.ObjectId();
const USER_ID = new Types.ObjectId();
const PERIODE_ID = new Types.ObjectId();
const EVENEMENT_ID = new Types.ObjectId();

function makeDoc(overrides: Record<string, unknown> = {}) {
  const doc: Record<string, unknown> = {
    _id: PERIODE_ID,
    ecoleId: ECOLE_A,
    anneeScolaireCode: '2026-2027',
    libelle: 'Vacances de Pâques',
    type: TypeFermeture.VACANCES,
    dateDebut: new Date('2026-04-06'),
    dateFin: new Date('2026-04-20'),
    recurrenceAnnuelle: false,
    excluPresences: true,
    visibleAgenda: true,
    origine: OrigineFermeture.SAISIE_DIRECTION,
    evenementId: null,
    creePar: USER_ID,
    ...overrides,
  };
  doc.save = jest.fn().mockResolvedValue(doc);
  doc.toObject = jest.fn().mockReturnValue(doc);
  return doc;
}

function makePeriodeModel(existing: Record<string, unknown> | null = null) {
  const doc = existing ?? makeDoc();
  return {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([doc]),
    }),
    exists: jest.fn().mockResolvedValue(null),
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(doc),
    }),
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(doc),
    }),
    findOneAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(doc) }),
    countDocuments: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(0) }),
    findOne: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(null),
    }),
    create: jest
      .fn()
      .mockImplementation(async (data: Record<string, unknown>) =>
        makeDoc(data),
      ),
  };
}

function makeEvenementModel() {
  return {
    create: jest
      .fn()
      .mockResolvedValue({ _id: EVENEMENT_ID, type: TypeEvenement.CONGE }),
    findOneAndUpdate: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    findOneAndDelete: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
  };
}

describe('CalendrierScolaireService', () => {
  describe('create', () => {
    it('projette un Evenement(CONGE) quand visibleAgenda=true', async () => {
      const periodeModel = makePeriodeModel();
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await service.create(
        {
          anneeScolaireCode: '2026-2027',
          libelle: 'Vacances de Pâques',
          type: TypeFermeture.VACANCES,
          dateDebut: '2026-04-06',
          dateFin: '2026-04-20',
        },
        ECOLE_A.toHexString(),
        USER_ID.toHexString(),
      );

      expect(evenementModel.create).toHaveBeenCalledTimes(1);
      const created = (evenementModel.create as jest.Mock).mock.calls[0][0];
      expect(created.type).toBe(TypeEvenement.CONGE);
      expect(created.visibleParents).toBe(true);
    });

    it('rejette une plage inversée (dateFin < dateDebut)', async () => {
      const periodeModel = makePeriodeModel();
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await expect(
        service.create(
          {
            anneeScolaireCode: '2026-2027',
            libelle: 'Plage invalide',
            type: TypeFermeture.VACANCES,
            dateDebut: '2026-04-20',
            dateFin: '2026-04-06',
          },
          ECOLE_A.toHexString(),
          USER_ID.toHexString(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(periodeModel.create).not.toHaveBeenCalled();
    });

    it('ne crée aucun Evenement quand visibleAgenda=false', async () => {
      const periodeModel = makePeriodeModel();
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await service.create(
        {
          anneeScolaireCode: '2026-2027',
          libelle: 'Fermeture interne',
          type: TypeFermeture.FERMETURE_EXCEPTIONNELLE,
          dateDebut: '2026-04-06',
          dateFin: '2026-04-06',
          visibleAgenda: false,
        },
        ECOLE_A.toHexString(),
        USER_ID.toHexString(),
      );

      expect(evenementModel.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('propage titre/dates vers l’Evenement projeté existant', async () => {
      const existing = makeDoc({ evenementId: EVENEMENT_ID });
      const periodeModel = makePeriodeModel(existing);
      const updated = makeDoc({
        evenementId: EVENEMENT_ID,
        libelle: 'Vacances de Pâques (reportées)',
      });
      periodeModel.findOneAndUpdate = jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(updated) });
      (periodeModel.findById as jest.Mock).mockImplementation(() => ({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(existing),
      }));

      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await service.update(
        PERIODE_ID.toHexString(),
        { libelle: 'Vacances de Pâques (reportées)' },
        ECOLE_A.toHexString(),
      );

      expect(evenementModel.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: EVENEMENT_ID, ecoleId: ECOLE_A, type: 'CONGE' },
        expect.objectContaining({ titre: 'Vacances de Pâques (reportées)' }),
      );
    });

    it('rejette une mise à jour rendant la plage invalide vis-à-vis de la date existante', async () => {
      // existing : dateDebut 2026-04-06, dateFin 2026-04-20 (valeurs par défaut de makeDoc)
      const existing = makeDoc({ evenementId: EVENEMENT_ID });
      const periodeModel = makePeriodeModel(existing);
      (periodeModel.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(existing),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await expect(
        service.update(
          PERIODE_ID.toHexString(),
          { dateDebut: '2026-05-01' }, // > dateFin existante (2026-04-20), non fournie ici
          ECOLE_A.toHexString(),
        ),
      ).rejects.toThrow(BadRequestException);
      expect(periodeModel.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('rejette la mise à jour depuis une autre école (cloisonnement)', async () => {
      const existing = makeDoc({ ecoleId: ECOLE_A });
      const periodeModel = makePeriodeModel(existing);
      (periodeModel.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(existing),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await expect(
        service.update(
          PERIODE_ID.toHexString(),
          { libelle: 'Tentative école B' },
          ECOLE_B.toHexString(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('supprime la période et l’Evenement projeté associé', async () => {
      const existing = makeDoc({ evenementId: EVENEMENT_ID });
      const periodeModel = makePeriodeModel(existing);
      (periodeModel.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(existing),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await service.remove(PERIODE_ID.toHexString(), ECOLE_A.toHexString());

      expect(evenementModel.findOneAndDelete).toHaveBeenCalledWith({
        _id: EVENEMENT_ID,
        ecoleId: ECOLE_A,
        type: 'CONGE',
      });
      expect(periodeModel.findOneAndDelete).toHaveBeenCalledWith({
        _id: PERIODE_ID.toHexString(),
        ecoleId: ECOLE_A,
      });
    });

    it('rejette la suppression pour une ressource introuvable', async () => {
      const periodeModel = makePeriodeModel();
      (periodeModel.findById as jest.Mock).mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(null),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await expect(
        service.remove(PERIODE_ID.toHexString(), ECOLE_A.toHexString()),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getFermetureDuJour', () => {
    it('renvoie le libellé et les bornes de la période couvrant la date', async () => {
      const periodeModel = makePeriodeModel();
      periodeModel.findOne = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue({
          libelle: 'Vacances de Pâques',
          dateDebut: new Date('2026-03-31'),
          dateFin: new Date('2026-04-12'),
        }),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.getFermetureDuJour(
        ECOLE_A.toHexString(),
        new Date('2026-04-10'),
      );

      expect(result).toEqual({
        libelle: 'Vacances de Pâques',
        dateDebut: new Date('2026-03-31'),
        dateFin: new Date('2026-04-12'),
      });
    });

    it('renvoie null hors période de fermeture', async () => {
      const periodeModel = makePeriodeModel();
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.getFermetureDuJour(
        ECOLE_A.toHexString(),
        new Date('2026-05-15'),
      );

      expect(result).toBeNull();
    });
  });

  // Non-régression : `recurrenceAnnuelle` était stocké mais jamais lu — cocher
  // « récurrence annuelle » n'avait aucun effet à la rentrée suivante.
  describe('projeterRecurrences', () => {
    it("ne fait rien s'il n'y a aucune période récurrente", async () => {
      const periodeModel = makePeriodeModel();
      periodeModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.projeterRecurrences();

      expect(result).toEqual({ projetees: 0 });
      expect(periodeModel.create).not.toHaveBeenCalled();
    });

    it("recrée une période récurrente sur l'année scolaire suivante, dates décalées d'un an", async () => {
      const source = makeDoc({
        recurrenceAnnuelle: true,
        anneeScolaireCode: '2025-2026',
        libelle: 'Vacances de Noël',
        dateDebut: new Date('2025-12-20'),
        dateFin: new Date('2026-01-04'),
        visibleAgenda: false,
      });
      const periodeModel = makePeriodeModel(source);
      periodeModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([source]),
      });
      periodeModel.exists = jest.fn().mockResolvedValue(null);
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.projeterRecurrences();

      expect(result).toEqual({ projetees: 1 });
      expect(periodeModel.exists).toHaveBeenCalledWith({
        recreeDepuisId: PERIODE_ID,
      });
      expect(periodeModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          anneeScolaireCode: '2026-2027',
          libelle: 'Vacances de Noël',
          dateDebut: new Date('2026-12-20'),
          dateFin: new Date('2027-01-04'),
          recreeDepuisId: PERIODE_ID,
        }),
      );
    });

    it('ne recrée pas une période déjà projetée (idempotence)', async () => {
      const source = makeDoc({
        recurrenceAnnuelle: true,
        anneeScolaireCode: '2025-2026',
      });
      const periodeModel = makePeriodeModel(source);
      periodeModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([source]),
      });
      periodeModel.exists = jest
        .fn()
        .mockResolvedValue({ _id: new Types.ObjectId() });
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.projeterRecurrences();

      expect(result).toEqual({ projetees: 0 });
      expect(periodeModel.create).not.toHaveBeenCalled();
    });

    it("projette aussi l'événement d'agenda si la période source est visible", async () => {
      const source = makeDoc({
        recurrenceAnnuelle: true,
        anneeScolaireCode: '2025-2026',
        visibleAgenda: true,
      });
      const periodeModel = makePeriodeModel(source);
      periodeModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([source]),
      });
      periodeModel.exists = jest.fn().mockResolvedValue(null);
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      await service.projeterRecurrences();

      expect(evenementModel.create).toHaveBeenCalled();
    });

    it('continue avec les autres sources si une période a un code année scolaire malformé', async () => {
      const invalide = makeDoc({
        _id: new Types.ObjectId(),
        recurrenceAnnuelle: true,
        anneeScolaireCode: 'pas-un-code',
      });
      const valide = makeDoc({
        _id: new Types.ObjectId(),
        recurrenceAnnuelle: true,
        anneeScolaireCode: '2025-2026',
      });
      const periodeModel = makePeriodeModel(valide);
      periodeModel.find = jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([invalide, valide]),
      });
      periodeModel.exists = jest.fn().mockResolvedValue(null);
      const evenementModel = makeEvenementModel();
      const service = new CalendrierScolaireService(
        periodeModel as any,
        evenementModel as any,
      );

      const result = await service.projeterRecurrences();

      expect(result).toEqual({ projetees: 1 });
      expect(periodeModel.create).toHaveBeenCalledTimes(1);
    });
  });
});
