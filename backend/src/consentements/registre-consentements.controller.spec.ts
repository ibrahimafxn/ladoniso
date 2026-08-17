import { BadRequestException } from '@nestjs/common';
import { RegistreConsentementsController } from './registre-consentements.controller';

const ECOLE = 'ecole1';
const ELEVE = '6a4845820000000000000001';

function makeRequete(roles: string[]) {
  return {
    user: { userId: 'u1', email: 'directrice@ecole.ml', roles, ecoleId: ECOLE },
    ip: '127.0.0.1',
    headers: {},
  } as never;
}

const consentementAvecHistorique = {
  type: 'DROIT_IMAGE',
  libelle: "Droit à l'image",
  statut: 'ACCORDE',
  actif: true,
  documentVersion: null,
  dateSignature: new Date(),
  dateRetrait: null,
  motifRetrait: null,
  signataireNom: null,
  parametres: null,
  historique: [
    {
      action: 'ACCORD',
      le: new Date(),
      par: 'directrice@ecole.ml',
      documentVersion: null,
      motif: null,
      preuve: null,
    },
  ],
};

function makeControleur(o: Record<string, unknown> = {}) {
  const registre = {
    lister: jest.fn().mockResolvedValue([consentementAvecHistorique]),
    retirer: jest.fn().mockResolvedValue({ message: 'retiré' }),
    enregistrer: jest.fn().mockResolvedValue({}),
    listerDocuments: jest.fn().mockResolvedValue([]),
    definirDocument: jest.fn().mockResolvedValue({}),
    ...(o.registre as object),
  };
  const consents = { assertAcces: jest.fn().mockResolvedValue(undefined) };
  const logs = { log: jest.fn().mockResolvedValue(undefined) };
  return {
    controleur: new RegistreConsentementsController(
      registre as never,
      consents as never,
      logs as never,
    ),
    registre,
    consents,
  };
}

describe('RegistreConsentementsController', () => {
  beforeEach(() => jest.clearAllMocks());

  it('réapplique le périmètre par élève avant toute lecture', async () => {
    const { controleur, consents } = makeControleur();

    await controleur.lister(ELEVE, ECOLE, makeRequete(['DIRECTEUR']));

    // Le cloisonnement par école ne suffit pas : un parent ne doit voir que
    // son enfant, un enseignant que ses sections.
    expect(consents.assertAcces).toHaveBeenCalledWith(ELEVE, ECOLE, {
      userId: 'u1',
      roles: ['DIRECTEUR'],
    });
  });

  it('masque l’identité des agents dans l’historique rendu à une famille', async () => {
    const { controleur } = makeControleur();

    const vueParent = await controleur.lister(
      ELEVE,
      ECOLE,
      makeRequete(['PARENT']),
    );

    // Une famille voit QUOI et QUAND, pas les adresses professionnelles du
    // personnel de l'école.
    expect(vueParent[0].historique[0].par).toBeNull();
    expect(vueParent[0].historique[0].action).toBe('ACCORD');
  });

  it('conserve l’identité des agents pour le personnel', async () => {
    const { controleur } = makeControleur();

    const vueStaff = await controleur.lister(
      ELEVE,
      ECOLE,
      makeRequete(['DIRECTEUR']),
    );

    // Côté école, savoir qui a agi est le cœur de la traçabilité.
    expect(vueStaff[0].historique[0].par).toBe('directrice@ecole.ml');
  });

  it('rend l’identité au personnel qui est aussi parent d’élève', async () => {
    const { controleur } = makeControleur();

    const vue = await controleur.lister(
      ELEVE,
      ECOLE,
      makeRequete(['PARENT', 'ENSEIGNANT']),
    );

    expect(vue[0].historique[0].par).toBe('directrice@ecole.ml');
  });

  it('refuse un type de consentement inconnu venu de l’URL', async () => {
    const { controleur, registre } = makeControleur();

    await expect(
      controleur.retirer(
        ELEVE,
        'TYPE_INEXISTANT',
        ECOLE,
        {},
        makeRequete(['DIRECTEUR']),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    // Sans ce contrôle, le service produisait un message parlant d'un
    // consentement « undefined ».
    expect(registre.retirer).not.toHaveBeenCalled();
  });

  it('transmet un type valide au registre', async () => {
    const { controleur, registre } = makeControleur();

    await controleur.retirer(
      ELEVE,
      'ACTIVITES_SORTIES',
      ECOLE,
      { motif: 'Demande écrite' },
      makeRequete(['DIRECTEUR']),
    );

    expect(registre.retirer).toHaveBeenCalledWith(
      ECOLE,
      ELEVE,
      'ACTIVITES_SORTIES',
      { motif: 'Demande écrite', par: 'directrice@ecole.ml' },
    );
  });

  it('n’attache le seuil de fièvre qu’au consentement Doliprane', async () => {
    const { controleur, registre } = makeControleur();

    await controleur.enregistrer(
      ECOLE,
      {
        eleveId: ELEVE,
        type: 'DROIT_IMAGE',
        accord: true,
        seuilTemperature: 38.5,
      } as never,
      makeRequete(['DIRECTEUR']),
    );

    // Un seuil de température n'a aucun sens sur un droit à l'image.
    expect(registre.enregistrer.mock.calls[0][0].parametres).toBeUndefined();
  });
});
