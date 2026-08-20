// Les décorateurs s'appuient dessus : hors bootstrap Nest, il faut le
// charger explicitement.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DeposerDossierDto } from './deposer-dossier.dto';
import { DefinirCampagneDto } from './definir-campagne.dto';
import { EnregistrerEntretienDto } from './enregistrer-entretien.dto';

/** Codes d'erreur remontés, à plat, pour pouvoir cibler un champ précis. */
function champsEnErreur(dto: object): string[] {
  const aplatir = (
    erreurs: ReturnType<typeof validateSync>,
    prefixe = '',
  ): string[] =>
    erreurs.flatMap((e) => [
      ...(e.constraints ? [`${prefixe}${e.property}`] : []),
      ...aplatir(e.children ?? [], `${prefixe}${e.property}.`),
    ]);
  return aplatir(validateSync(dto as never, { whitelist: true }));
}

function dossier(overrides: Record<string, unknown> = {}) {
  return plainToInstance(DeposerDossierDto, {
    niveauDemande: 'PS',
    formuleHoraire: 'demi_journee_sans_cantine',
    enfant: {
      prenom: 'Awa',
      nom: 'Coulibaly',
      dateNaissance: '2023-04-12',
      genre: 'Fille',
      villeNaissance: 'Bamako',
      paysNaissance: 'Mali',
      nationalite: 'Malienne',
    },
    parents: {
      pere: {},
      mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22376123456' },
    },
    contactsUrgence: [
      { nomComplet: 'Salif Keïta', lien: 'Oncle', telephone: '+22376123457' },
    ],
    ...overrides,
  });
}

describe('DeposerDossierDto — saisie des familles', () => {
  it('accepte un dossier correctement rempli', () => {
    expect(champsEnErreur(dossier())).toEqual([]);
  });

  /**
   * Le formulaire public envoie toujours l'objet complet : un père non
   * renseigné arrive tout en chaînes vides. Les contrôles de fond ne doivent
   * pas s'y appliquer, sans quoi tout dossier de famille monoparentale — le
   * cas courant — se voit refusé.
   */
  it('accepte un parent laissé entièrement vide par le formulaire', () => {
    const d = dossier({
      parents: {
        pere: { prenom: '', nom: '', telephone: '', email: '' },
        mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22376123456' },
      },
    });
    expect(champsEnErreur(d)).toEqual([]);
  });

  it('conserve la déclaration de mère non renseignée', () => {
    const d = dossier({
      parents: {
        pere: { prenom: 'Adama', nom: 'Coulibaly', telephone: '+22376123455' },
        mere: { prenom: '', nom: '', telephone: '', email: '' },
      },
      mereNonRenseignee: true,
    });

    expect(champsEnErreur(d)).toEqual([]);
    expect(d.mereNonRenseignee).toBe(true);
  });

  it('ne conserve pas les chaînes vides : le champ devient absent', () => {
    const d = dossier({
      parents: {
        pere: { prenom: '  ', email: '' },
        mere: { prenom: 'Mariam', nom: 'Traoré', telephone: '+22376123456' },
      },
    });
    expect(d.parents.pere.prenom).toBeUndefined();
    expect(d.parents.pere.email).toBeUndefined();
  });

  it('accepte un contact d’urgence dont l’e-mail est laissé vide', () => {
    const d = dossier({
      contactsUrgence: [
        {
          nomComplet: 'Salif Keïta',
          lien: 'Oncle',
          telephone: '+22376123457',
          email: '',
        },
      ],
    });
    expect(champsEnErreur(d)).toEqual([]);
  });

  /**
   * `@IsNotEmpty()` laisse passer une chaîne d'espaces : le service rognait
   * ensuite, et l'enfant se retrouvait enregistré sans prénom.
   */
  it('refuse un prénom fait d’espaces au lieu de l’enregistrer vide', () => {
    const d = dossier({
      enfant: { ...dossier().enfant, prenom: '   ' },
    });
    expect(champsEnErreur(d)).toContain('enfant.prenom');
  });

  it('rogne les espaces autour des valeurs saisies', () => {
    const d = dossier({
      enfant: { ...dossier().enfant, prenom: '  Awa  ' },
    });
    expect(champsEnErreur(d)).toEqual([]);
    expect(d.enfant.prenom).toBe('Awa');
  });

  it('refuse une date de naissance impossible ou à venir', () => {
    expect(
      champsEnErreur(
        dossier({
          enfant: { ...dossier().enfant, dateNaissance: '2023-02-31' },
        }),
      ),
    ).toContain('enfant.dateNaissance');
    expect(
      champsEnErreur(
        dossier({
          enfant: { ...dossier().enfant, dateNaissance: '2099-01-01' },
        }),
      ),
    ).toContain('enfant.dateNaissance');
  });

  it('refuse un téléphone qui ne permet pas d’appeler', () => {
    const d = dossier({
      parents: {
        pere: {},
        mere: { prenom: 'M', nom: 'T', telephone: 'à demander' },
      },
    });
    expect(champsEnErreur(d)).toContain('parents.mere.telephone');
  });

  /**
   * Toute la chaîne d'information de la famille repose sur cette adresse :
   * une faute de frappe devient un envoi tracé en échec.
   */
  it('refuse une adresse e-mail invalide', () => {
    const d = dossier({
      parents: {
        pere: {},
        mere: {
          prenom: 'M',
          nom: 'T',
          telephone: '+22376123456',
          email: 'mariam@',
        },
      },
    });
    expect(champsEnErreur(d)).toContain('parents.mere.email');
  });

  /** Route publique : un champ sans borne est une porte ouverte. */
  it('borne la longueur des textes libres', () => {
    const d = dossier({
      enfant: { ...dossier().enfant, prenom: 'a'.repeat(200) },
    });
    expect(champsEnErreur(d)).toContain('enfant.prenom');
  });

  it('refuse un niveau ou une formule hors référentiel', () => {
    expect(champsEnErreur(dossier({ niveauDemande: 'TERMINALE' }))).toContain(
      'niveauDemande',
    );
    expect(champsEnErreur(dossier({ formuleHoraire: 'a_la_carte' }))).toContain(
      'formuleHoraire',
    );
  });

  it('laisse un parent facultatif entièrement vide', () => {
    // Le père n'est pas obligatoire : ses champs absents ne doivent rien
    // déclencher.
    expect(champsEnErreur(dossier())).toEqual([]);
  });
});

describe('DefinirCampagneDto — saisie de la direction', () => {
  const campagne = (o: Record<string, unknown> = {}) =>
    plainToInstance(DefinirCampagneDto, { anneeScol: '2026-2027', ...o });

  it('accepte deux années consécutives', () => {
    expect(champsEnErreur(campagne())).toEqual([]);
  });

  /*
   * Le barème des frais, tel que l'écran de campagne l'envoie.
   *
   * La validation globale refuse toute propriété inconnue
   * (`forbidNonWhitelisted`) : un champ ajouté au formulaire mais absent du
   * DTO ne serait pas ignoré, il ferait échouer TOUT l'enregistrement de la
   * campagne. D'où ces cas, qui figent la charge réellement postée.
   */
  it('accepte le barème des frais d’inscription', () => {
    expect(
      champsEnErreur(
        campagne({
          ouverte: true,
          typesDemandeOuverts: ['INSCRIPTION'],
          fraisInscription: { INSCRIPTION: 50000, REINSCRIPTION: 30000 },
        }),
      ),
    ).toEqual([]);
  });

  it('accepte un barème vidé — l’école retire son tarif', () => {
    expect(champsEnErreur(campagne({ fraisInscription: {} }))).toEqual([]);
  });

  it('refuse un montant négatif', () => {
    expect(
      champsEnErreur(campagne({ fraisInscription: { INSCRIPTION: -1 } })),
    ).not.toEqual([]);
  });

  /**
   * Une campagne « 2026-2030 » ne correspond à l'année d'aucun dossier : le
   * portail refuse tous les dépôts en s'affichant pourtant ouvert.
   */
  it('refuse deux années qui ne se suivent pas', () => {
    expect(champsEnErreur(campagne({ anneeScol: '2026-2030' }))).toContain(
      'anneeScol',
    );
    expect(champsEnErreur(campagne({ anneeScol: '2027-2026' }))).toContain(
      'anneeScol',
    );
  });

  it('refuse un niveau hors référentiel', () => {
    // Mal orthographié, il n'ouvrirait aucune inscription sans le dire.
    expect(
      champsEnErreur(campagne({ niveauxOuverts: ['PS', 'PETITE_SECTION'] })),
    ).toContain('niveauxOuverts');
    expect(champsEnErreur(campagne({ niveauxOuverts: ['PS', 'MS'] }))).toEqual(
      [],
    );
  });
});

describe('EnregistrerEntretienDto — saisie de la direction', () => {
  const entretien = (o: Record<string, unknown> = {}) =>
    plainToInstance(EnregistrerEntretienDto, {
      droitImage: true,
      initiationIslamique: false,
      activitesSorties: true,
      retraitParPersonnesAutorisees: true,
      reglementInterieurAccepte: true,
      vaccinationsAJour: true,
      autorisationDoliprane: true,
      modePaiement: 'mensuel',
      engagementAccepte: true,
      ...o,
    });

  it('accepte un entretien complet', () => {
    expect(champsEnErreur(entretien())).toEqual([]);
  });

  /**
   * Une réponse manquante n'est plus un refus.
   *
   * Le DTO accepte l'omission et le `null` : c'est ce qui permet à la
   * direction d'enregistrer un brouillon en cours d'entretien, sans que le
   * dossier prétende détenir des accords qu'elle n'a pas obtenus. L'exigence
   * ARTCI d'un registre opposable n'est pas relâchée — elle est vérifiée à la
   * VALIDATION, côté service (`DossiersService.enregistrerEntretien`).
   */
  it('accepte un consentement encore sans réponse (brouillon)', () => {
    expect(champsEnErreur(entretien({ droitImage: undefined }))).toEqual([]);
    expect(champsEnErreur(entretien({ droitImage: null }))).toEqual([]);
  });

  it('refuse toujours une réponse qui n’est pas un booléen', () => {
    expect(champsEnErreur(entretien({ droitImage: 'oui' }))).toContain(
      'droitImage',
    );
  });

  it('refuse un mode de paiement inconnu', () => {
    expect(champsEnErreur(entretien({ modePaiement: 'à la carte' }))).toContain(
      'modePaiement',
    );
  });
});
