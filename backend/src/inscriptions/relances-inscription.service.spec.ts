import { Types } from 'mongoose';
import {
  DELAI_RELANCE_JOURS,
  RelancesInscriptionService,
} from './relances-inscription.service';

/**
 * Relance des dossiers acceptés impayés.
 *
 * Ce qui se joue ici n'est pas l'envoi — le service de courriel a ses propres
 * tests — mais QUI est relancé, et surtout qui ne l'est pas : une famille déjà
 * relancée la semaine dernière, une famille dont le versement est arrivé, une
 * direction noyée sous une alerte par dossier.
 */
describe('RelancesInscriptionService', () => {
  const ECOLE = new Types.ObjectId();

  function jours(n: number): Date {
    return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
  }

  function dossier(overrides: Record<string, unknown> = {}) {
    return {
      _id: new Types.ObjectId(),
      numeroDossier: 'INS-2026-00042',
      anneeScol: '2026-2027',
      typeDemande: 'INSCRIPTION',
      campagneId: null,
      notificationsFamille: [],
      enfant: { prenom: 'Awa', nom: 'Coulibaly' },
      ...overrides,
    };
  }

  function creer(dossiers: Array<Record<string, unknown>>, tarif = 50_000) {
    const dossierModel = {
      distinct: jest.fn().mockResolvedValue([ECOLE]),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(dossiers),
      }),
    };
    const userModel = {
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([{ _id: new Types.ObjectId() }]),
      }),
    };
    const notificationsFamille = {
      relancerPaiement: jest.fn().mockResolvedValue({ envoyes: 1 }),
    };
    const notificationRules = { dispatch: jest.fn().mockResolvedValue({}) };

    const service = new RelancesInscriptionService(
      dossierModel as never,
      userModel as never,
      notificationsFamille as never,
      notificationRules as never,
      { montantAttendu: jest.fn(async () => tarif) } as never,
    );
    return { service, notificationsFamille, notificationRules, dossierModel };
  }

  it('relance une famille dont le dossier est accepté sans versement', async () => {
    const { service, notificationsFamille } = creer([dossier()]);

    const bilan = await service.relancerEcole(ECOLE);

    expect(bilan).toEqual({ dossiers: 1, famillesRelancees: 1 });
    expect(notificationsFamille.relancerPaiement).toHaveBeenCalledTimes(1);
  });

  it('ne relance ni la famille ni la direction lorsque les droits sont gratuits', async () => {
    const { service, notificationsFamille, notificationRules } = creer(
      [dossier()],
      0,
    );
    expect(await service.relancerEcole(ECOLE)).toEqual({
      dossiers: 0,
      famillesRelancees: 0,
    });
    expect(notificationsFamille.relancerPaiement).not.toHaveBeenCalled();
    expect(notificationRules.dispatch).not.toHaveBeenCalled();
  });

  it('ne relance pas deux fois de suite la même famille', async () => {
    // La trace vit sur le dossier : c'est elle que la direction lit avant de
    // décrocher son téléphone, et donc elle qui fait foi ici.
    const { service, notificationsFamille } = creer([
      dossier({
        notificationsFamille: [
          { moment: 'RELANCE_PAIEMENT', succes: true, le: jours(3) },
        ],
      }),
    ]);

    const bilan = await service.relancerEcole(ECOLE);

    expect(notificationsFamille.relancerPaiement).not.toHaveBeenCalled();
    // Le dossier reste compté : la direction doit le voir dans son récapitulatif.
    expect(bilan.dossiers).toBe(1);
    expect(bilan.famillesRelancees).toBe(0);
  });

  it('relance de nouveau une famille dont la relance est ancienne', async () => {
    const { service, notificationsFamille } = creer([
      dossier({
        notificationsFamille: [
          { moment: 'RELANCE_PAIEMENT', succes: true, le: jours(40) },
        ],
      }),
    ]);

    await service.relancerEcole(ECOLE);

    expect(notificationsFamille.relancerPaiement).toHaveBeenCalledTimes(1);
  });

  it('ignore une relance dont l’envoi avait échoué', async () => {
    // Un courriel non parti n'a prévenu personne : le compter comme une
    // relance faite condamnerait la famille au silence.
    const { service, notificationsFamille } = creer([
      dossier({
        notificationsFamille: [
          { moment: 'RELANCE_PAIEMENT', succes: false, le: jours(1) },
        ],
      }),
    ]);

    await service.relancerEcole(ECOLE);

    expect(notificationsFamille.relancerPaiement).toHaveBeenCalledTimes(1);
  });

  it('transmet le montant attendu quand la campagne en porte un', async () => {
    const { service, notificationsFamille } = creer([
      dossier({ campagneId: new Types.ObjectId() }),
    ]);

    await service.relancerEcole(ECOLE);

    expect(notificationsFamille.relancerPaiement).toHaveBeenCalledWith(
      expect.anything(),
      50_000,
    );
  });

  it('n’adresse qu’un seul récapitulatif à la direction', async () => {
    // Une alerte par dossier, c'est trente notifications le même matin : plus
    // personne n'ouvre l'écran.
    const { service, notificationRules } = creer([
      dossier(),
      dossier(),
      dossier(),
    ]);

    await service.relancerEcole(ECOLE);

    expect(notificationRules.dispatch).toHaveBeenCalledTimes(1);
    const evenement = notificationRules.dispatch.mock.calls[0][0] as {
      message: string;
    };
    expect(evenement.message).toContain('3 dossiers');
    expect(evenement.message).toContain(String(DELAI_RELANCE_JOURS));
  });

  it('ne dérange personne quand aucun dossier n’est en retard', async () => {
    const { service, notificationsFamille, notificationRules } = creer([]);

    const bilan = await service.relancerEcole(ECOLE);

    expect(bilan).toEqual({ dossiers: 0, famillesRelancees: 0 });
    expect(notificationsFamille.relancerPaiement).not.toHaveBeenCalled();
    expect(notificationRules.dispatch).not.toHaveBeenCalled();
  });

  it('poursuit les autres écoles quand l’une échoue', async () => {
    // Un incident sur un établissement ne doit pas priver les autres de leurs
    // relances : le cron passe une fois par semaine.
    const { service, dossierModel } = creer([dossier()]);
    dossierModel.distinct.mockResolvedValue([ECOLE, new Types.ObjectId()]);
    const relancerEcole = jest
      .spyOn(service, 'relancerEcole')
      .mockRejectedValueOnce(new Error('mongo indisponible'))
      .mockResolvedValueOnce({ dossiers: 1, famillesRelancees: 1 });

    await expect(service.relancesHebdomadaires()).resolves.toBeUndefined();
    expect(relancerEcole).toHaveBeenCalledTimes(2);
  });
  it('limite les relances manuelles à l’année et au type demandés', async () => {
    const { service, dossierModel } = creer([]);
    await service.relancerEcole(ECOLE, {
      anneeScol: '2027-2028',
      typeDemande: 'REINSCRIPTION',
    });
    expect(dossierModel.find).toHaveBeenCalledWith(
      expect.objectContaining({
        ecoleId: ECOLE,
        anneeScol: '2027-2028',
        typeDemande: 'REINSCRIPTION',
      }),
    );
  });
});
