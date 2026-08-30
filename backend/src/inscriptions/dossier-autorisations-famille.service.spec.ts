import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { DossierAutorisationsFamilleService } from './dossier-autorisations-famille.service';

describe('DossierAutorisationsFamilleService', () => {
  const userId = new Types.ObjectId().toString();
  const dossierId = new Types.ObjectId().toString();

  let dossierModel: {
    findOne: jest.Mock;
    updateOne: jest.Mock;
  };
  let service: DossierAutorisationsFamilleService;

  const dossier = () => ({
    _id: new Types.ObjectId(dossierId),
    statut: 'EN_INSTRUCTION' as const,
    eleveId: null,
    autorisations: {
      vaccinationsAJour: null,
      autorisationDoliprane: null,
      droitImage: false,
      activitesSorties: true,
      retraitParPersonnesAutorisees: null,
      initiationIslamique: null,
      reglementInterieurAccepte: null,
    },
  });

  function mockFind(value = dossier()) {
    dossierModel.findOne.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(value),
        }),
      }),
    });
  }

  beforeEach(() => {
    dossierModel = {
      findOne: jest.fn(),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
      }),
    };
    service = new DossierAutorisationsFamilleService(dossierModel as never);
    mockFind();
  });

  it('renvoie uniquement les déclarations utiles à la famille', async () => {
    const vue = await service.lire(userId, dossierId);

    expect(vue.modifiable).toBe(true);
    expect(vue.autorisations.droitImage).toBe(false);
    expect(vue.autorisations.activitesSorties).toBe(true);
    expect(vue.autorisations.autorisationDoliprane).toBeNull();
    expect(dossierModel.findOne).toHaveBeenCalledWith({
      _id: new Types.ObjectId(dossierId),
      comptesFamille: new Types.ObjectId(userId),
    });
  });

  it('conserve un refus explicite et retire le seuil Doliprane', async () => {
    await service.mettreAJour(userId, dossierId, 'Famille — parent@test.ml', {
      autorisationDoliprane: false,
      droitImage: false,
    });

    const [, update] = dossierModel.updateOne.mock.calls[0];
    expect(update.$set).toMatchObject({
      'autorisations.autorisationDoliprane': false,
      'autorisations.seuilTemperatureDoliprane': null,
      'autorisations.droitImage': false,
    });
    expect(update.$push.historique.par).toBe('Famille — parent@test.ml');
    expect(update.$push.historique.motif).toContain('soins d’urgence');
    expect(update.$push.historique.motif).toContain('droit à l’image');
  });

  it('pose le seuil opposable quand les soins sont autorisés', async () => {
    await service.mettreAJour(userId, dossierId, 'Famille', {
      autorisationDoliprane: true,
    });

    const [, update] = dossierModel.updateOne.mock.calls[0];
    expect(update.$set['autorisations.autorisationDoliprane']).toBe(true);
    expect(update.$set['autorisations.seuilTemperatureDoliprane']).toBe(38.5);
  });

  it('initialise les anciennes autorisations null avant de poser une réponse', async () => {
    mockFind({ ...dossier(), autorisations: null });

    await service.mettreAJour(userId, dossierId, 'Famille', {
      droitImage: true,
    });

    expect(dossierModel.updateOne).toHaveBeenCalledTimes(2);
    const [, initialisation] = dossierModel.updateOne.mock.calls[0];
    const [, miseAJour] = dossierModel.updateOne.mock.calls[1];
    expect(initialisation.$set).toEqual({ autorisations: {} });
    expect(miseAJour.$set).toMatchObject({
      'autorisations.droitImage': true,
    });
  });

  it('refuse toute modification après la décision de l’école', async () => {
    mockFind({ ...dossier(), statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT' as const });

    await expect(
      service.mettreAJour(userId, dossierId, 'Famille', { droitImage: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });

  it('refuse un PATCH vide plutôt que de créer une fausse trace', async () => {
    await expect(
      service.mettreAJour(userId, dossierId, 'Famille', {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dossierModel.updateOne).not.toHaveBeenCalled();
  });
});
