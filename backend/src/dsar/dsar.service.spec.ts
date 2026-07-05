import { NotFoundException } from '@nestjs/common';
import { DsarService, DELAI_LEGAL_JOURS } from './dsar.service';
import { Types } from 'mongoose';

const ECOLE = new Types.ObjectId().toHexString();

/** Mock minimal du modèle Mongoose (create / find().sort().lean().exec / findOne). */
function makeModel(docs: Array<Record<string, unknown>> = []) {
  const created: Array<Record<string, unknown>> = [];
  return {
    created,
    create: jest.fn((doc: Record<string, unknown>) => {
      created.push(doc);
      return Promise.resolve(doc);
    }),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(docs),
    }),
    findOne: jest.fn(),
  };
}

describe('DsarService', () => {
  it('crée une demande avec une échéance légale à +30 jours', async () => {
    const model = makeModel();
    const service = new DsarService(model as never);
    await service.creer({
      ecoleId: ECOLE,
      type: 'RECTIFICATION',
      eleveId: 'E1',
      demandeurUserId: 'U1',
      objet: 'prenom',
    });
    expect(model.create).toHaveBeenCalled();
    const echeance = model.created[0].echeanceLegale as Date;
    const jours = Math.round((echeance.getTime() - Date.now()) / 86_400_000);
    expect(jours).toBe(DELAI_LEGAL_JOURS);
  });

  it('calcule jours restants, retard et urgence dans la file', async () => {
    const jour = 86_400_000;
    const model = makeModel([
      {
        _id: 'a',
        type: 'RECTIFICATION',
        statut: 'EN_ATTENTE',
        eleveId: 'E1',
        echeanceLegale: new Date(Date.now() - 2 * jour), // en retard
      },
      {
        _id: 'b',
        type: 'OPPOSITION',
        statut: 'EN_ATTENTE',
        eleveId: 'E2',
        echeanceLegale: new Date(Date.now() + 3 * jour), // urgent (<= 7 j)
      },
      {
        _id: 'c',
        type: 'ACCES',
        statut: 'TRAITEE',
        eleveId: 'E3',
        echeanceLegale: new Date(Date.now() - 10 * jour), // traitée → ni retard ni urgence
      },
    ]);
    const service = new DsarService(model as never);
    const res = await service.listeFile(ECOLE);

    expect(res.synthese.total).toBe(3);
    expect(res.synthese.enAttente).toBe(2);
    expect(res.synthese.enRetard).toBe(1);
    expect(res.synthese.urgents).toBe(1);
    expect(res.demandes.find((d) => d.id === 'c')?.enRetard).toBe(false);
  });

  it('refuse de traiter une demande hors école (cloisonnement)', async () => {
    const model = makeModel();
    model.findOne.mockResolvedValue(null);
    const service = new DsarService(model as never);
    await expect(
      service.traiter(
        new Types.ObjectId().toHexString(),
        ECOLE,
        'TRAITEE',
        'ok',
        'U1',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('clôture une demande appartenant à l’école', async () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const demande: Record<string, unknown> = { statut: 'EN_ATTENTE', save };
    const model = makeModel();
    model.findOne.mockResolvedValue(demande);
    const service = new DsarService(model as never);
    const res = await service.traiter(
      new Types.ObjectId().toHexString(),
      ECOLE,
      'TRAITEE',
      'corrigé',
      'U9',
    );
    expect(save).toHaveBeenCalled();
    expect(res.statut).toBe('TRAITEE');
    expect(demande.traiteePar).toBe('U9');
  });
});
