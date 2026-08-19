import { calculerCompletude } from './completude.calcul';
import { ContexteCompletude } from './completude-referentiel';

/** Dossier vide : tout est à faire, rien n'est marqué. */
function contexteVide(
  overrides: Partial<ContexteCompletude> = {},
): ContexteCompletude {
  return { eleve: {}, niveau: 'PS', pieces: [], ...overrides };
}

/** Dossier idéalement tenu, hors crèche. */
function contexteComplet(
  overrides: Partial<ContexteCompletude['eleve']> = {},
): ContexteCompletude {
  return {
    niveau: 'PS',
    pieces: [{ libelle: 'Extrait de naissance', validee: true }],
    eleve: {
      sectionId: 's1',
      lieuNaissance: 'Bamako',
      paysNaissance: 'Mali',
      photoMinioPath: 'eleves/1.jpg',
      parentIds: ['u1'],
      responsablesLegaux: [{ telephone: '+22370000001' }],
      contactsUrgence: [
        { nomComplet: 'Salif Keïta', telephone: '+22370000010' },
      ],
      sante: {
        vaccinationsAJour: true,
        autorisationDoliprane: true,
        allergies: 'arachide',
        pathologies: 'asthme',
        traitements: 'ventoline',
        medecinContact: 'Dr Traoré',
        numeroAssuranceMaladie: 'AM-42',
        poids: '14',
        taille: '95',
      },
      autorisations: {
        initiationIslamique: false,
        activitesSorties: true,
        retraitParPersonnesAutorisees: true,
        reglementInterieurAccepte: true,
      },
      consentementImage: { dateSignature: new Date() },
      vulnerabilite: { miseAJour: new Date() },
      ...overrides,
    },
  };
}

describe('calculerCompletude', () => {
  it('rend 100 % sur un dossier entièrement tenu', () => {
    expect(calculerCompletude(contexteComplet()).score).toBe(100);
  });

  it('rend un score bas et compte les bloquants sur un dossier vide', () => {
    const res = calculerCompletude(contexteVide());

    expect(res.score).toBe(0);
    expect(res.bloquants).toBeGreaterThan(0);
    expect(res.manquants.length).toBeGreaterThan(0);
  });

  /**
   * Le cœur du modèle : à comptage égal, un bloquant doit peser plus que
   * cinq compléments. Sans cela, la direction remplirait le facile.
   */
  it('fait peser un bloquant plus lourd qu’un complément', () => {
    const base = contexteVide();
    const avecBloquant = calculerCompletude({
      ...base,
      eleve: { ...base.eleve, sectionId: 's1' },
    });
    const avecComplement = calculerCompletude({
      ...base,
      eleve: { ...base.eleve, lieuNaissance: 'Bamako' },
    });

    expect(avecBloquant.score).toBeGreaterThan(avecComplement.score);
  });

  /**
   * Sans « rien à signaler », un enfant sans allergie ne pourrait jamais
   * atteindre 100 % — et un objectif inatteignable ne motive personne.
   */
  it('compte un « rien à signaler » comme renseigné', () => {
    const sans = contexteComplet({
      sante: { vaccinationsAJour: true, autorisationDoliprane: true },
    });
    const avecRas = contexteComplet({
      sante: { vaccinationsAJour: true, autorisationDoliprane: true },
      riensASignaler: [
        { code: 'SANTE_ALLERGIES' },
        { code: 'SANTE_PATHOLOGIES' },
        { code: 'SANTE_TRAITEMENTS' },
        { code: 'SANTE_MEDECIN' },
        { code: 'SANTE_ASSURANCE' },
        { code: 'SANTE_MESURES' },
      ],
    });

    expect(calculerCompletude(sans).score).toBeLessThan(100);
    expect(calculerCompletude(avecRas).score).toBe(100);
  });

  it('n’accepte pas un « rien à signaler » sur un point qui l’interdit', () => {
    const res = calculerCompletude(
      contexteComplet({
        sante: { autorisationDoliprane: true },
        riensASignaler: [{ code: 'SANTE_VACCINATIONS' }],
      }),
    );

    // Une déclaration de vaccination ne se contourne pas par un « rien à
    // signaler » : elle engage l'école.
    expect(res.manquants.map((m) => m.code)).toContain('SANTE_VACCINATIONS');
  });

  /**
   * Un consentement REFUSÉ est une décision opposable, pas un vide. Le
   * compter comme manquant reviendrait à réclamer un accord que la famille
   * a explicitement refusé.
   */
  it('compte un consentement refusé comme renseigné', () => {
    const res = calculerCompletude(
      contexteComplet({
        autorisations: {
          initiationIslamique: false,
          activitesSorties: false,
          retraitParPersonnesAutorisees: false,
          reglementInterieurAccepte: false,
        },
      }),
    );

    expect(res.manquants.filter((m) => m.domaine === 'ARTCI')).toHaveLength(0);
  });

  describe('applicabilité', () => {
    it('ne réclame pas de biberons en Petite Section', () => {
      const res = calculerCompletude(contexteVide({ niveau: 'PS' }));

      expect(res.manquants.filter((m) => m.domaine === 'CRECHE')).toHaveLength(
        0,
      );
      const creche = res.domaines.find((d) => d.domaine === 'CRECHE')!;
      // « Sans objet », et non « zéro » : le domaine sort du dénominateur.
      expect(creche.score).toBeNull();
    });

    it('les réclame en crèche', () => {
      const res = calculerCompletude(contexteVide({ niveau: 'NIDO' }));

      expect(res.manquants.filter((m) => m.domaine === 'CRECHE').length).toBe(
        5,
      );
    });

    /**
     * Un enfant de CM2 ne doit pas être pénalisé pour ce qu'on ne lui
     * demandera jamais : à dossier également tenu, son score doit égaler
     * celui d'un enfant de crèche dont les habitudes sont saisies.
     */
    it('ne pénalise pas l’inapplicable', () => {
      const maternelle = calculerCompletude(contexteComplet());
      const creche = calculerCompletude({
        ...contexteComplet(),
        niveau: 'NIDO',
        eleve: {
          ...contexteComplet().eleve,
          creche: {
            nombreBiberons: '3',
            quantiteEauMl: '90',
            regimesParticuliers: 'aucun',
            couches: 'journee',
            toilettes: 'accompagne',
          },
        },
      });

      expect(maternelle.score).toBe(100);
      expect(creche.score).toBe(100);
    });
  });

  describe('pièces justificatives', () => {
    it('compte chaque pièce obligatoire pour elle-même', () => {
      const uneManque = calculerCompletude({
        ...contexteComplet(),
        pieces: [
          { libelle: 'Extrait de naissance', validee: true },
          { libelle: 'Carnet de vaccination', validee: false },
        ],
      });
      const deuxManquent = calculerCompletude({
        ...contexteComplet(),
        pieces: [
          { libelle: 'Extrait de naissance', validee: false },
          { libelle: 'Carnet de vaccination', validee: false },
        ],
      });

      // La direction doit voir la différence entre « il en manque une » et
      // « il en manque cinq ».
      expect(uneManque.score).toBeGreaterThan(deuxManquent.score);
    });

    it('nomme la pièce dans l’action, pas un code', () => {
      const res = calculerCompletude({
        ...contexteComplet(),
        pieces: [{ libelle: 'Carnet de vaccination', validee: false }],
      });

      expect(res.manquants[0].action).toContain('Carnet de vaccination');
    });
  });

  describe('restitution', () => {
    it('classe les manquants du plus lourd au plus léger', () => {
      const res = calculerCompletude(contexteVide());
      const poids = res.manquants.map((m) => m.poids);

      expect([...poids].sort((a, b) => b - a)).toEqual(poids);
    });

    /**
     * Le gain affiché doit être celui que la direction constatera vraiment,
     * sinon l'indicateur ment et perd sa force d'entraînement.
     */
    it('annonce un gain conforme à ce que l’action rapporte', () => {
      const avant = calculerCompletude(contexteVide());
      const point = avant.manquants.find((m) => m.code === 'IDENTITE_CLASSE')!;

      const apres = calculerCompletude({
        ...contexteVide(),
        eleve: { sectionId: 's1' },
      });

      expect(apres.score - avant.score).toBe(point.gain);
    });

    it('rend 100 % quand il n’y a rien à réclamer', () => {
      // Aucun item applicable : le cas ne se produit pas en pratique, mais
      // une division par zéro rendrait NaN et casserait toute la vue école.
      const res = calculerCompletude({ eleve: {}, niveau: null, pieces: [] });
      expect(Number.isFinite(res.score)).toBe(true);
    });
  });
  /**
   * Le stade décide de ce qui est RÉCLAMABLE, pas de ce qui est souhaitable.
   *
   * Avant l'admission, ni la classe, ni la photo, ni le compte famille, ni la
   * santé détaillée, ni la situation de l'enfant n'ont d'endroit où être
   * écrits — le schéma du dossier ne les porte pas. Les laisser au
   * dénominateur plafonnait tout dossier parfaitement instruit vers 68 %, avec
   * une liste « à faire » que la direction ne pouvait pas traiter.
   */
  describe('stade du calcul', () => {
    /** Ce qu'un dossier d'inscription peut réellement contenir, au complet. */
    function contexteDossierComplet(
      overrides: Partial<ContexteCompletude> = {},
    ): ContexteCompletude {
      return {
        stade: 'DOSSIER',
        niveau: 'PS',
        pieces: [{ libelle: 'Extrait de naissance', validee: true }],
        eleve: {
          lieuNaissance: 'Bamako',
          paysNaissance: 'Mali',
          responsablesLegaux: [{ telephone: '+22370000001' }],
          contactsUrgence: [
            { nomComplet: 'Salif Keïta', telephone: '+22370000010' },
          ],
          sante: { vaccinationsAJour: true, autorisationDoliprane: true },
          autorisations: {
            initiationIslamique: false,
            activitesSorties: true,
            retraitParPersonnesAutorisees: true,
            reglementInterieurAccepte: true,
          },
          consentementImage: { dateSignature: new Date() },
        },
        // Le premier versement des frais fait partie de ce qu'un dossier
        // complet porte : sans lui, le dossier reste bloquant.
        financier: { premierVersement: { montant: 50_000 } },
        ...overrides,
      };
    }

    it('atteint 100 % sur un dossier instruit de bout en bout', () => {
      expect(calculerCompletude(contexteDossierComplet()).score).toBe(100);
    });

    it('ne réclame pas ce que le dossier ne peut pas porter', () => {
      const codes = calculerCompletude(
        contexteDossierComplet({ eleve: {} }),
      ).manquants.map((m) => m.code);

      for (const inapplicable of [
        'IDENTITE_CLASSE',
        'IDENTITE_PHOTO',
        'ENTOURAGE_ACCES_FAMILLE',
        'SANTE_ALLERGIES',
        'SANTE_MESURES',
        'VULNERABILITE_EXAMINEE',
      ]) {
        expect(codes).not.toContain(inapplicable);
      }
    });

    /**
     * Le même dossier, une fois l'enfant admis, DOIT redescendre : la fiche
     * élève ouvre une dizaine de points neufs. Un score qui resterait à 100 %
     * ferait croire qu'il n'y a plus rien à faire au moment précis où le
     * travail commence.
     */
    it('rouvre les points d’après-admission une fois l’élève créé', () => {
      const auDossier = calculerCompletude(contexteDossierComplet());
      const surLaFiche = calculerCompletude({
        ...contexteDossierComplet(),
        stade: 'ELEVE',
      });

      expect(auDossier.score).toBe(100);
      expect(surLaFiche.score).toBeLessThan(100);
      expect(surLaFiche.manquants.map((m) => m.code)).toContain(
        'IDENTITE_CLASSE',
      );
    });

    /*
     * Le premier versement compte comme point BLOQUANT du dossier — c'est ce
     * qui le rend visible en tête de « À faire ensuite », côté direction comme
     * côté famille. Il n'empêche pour autant jamais l'inscription en classe :
     * cette garantie-là se teste dans `dossiers.service.int.spec.ts`.
     */
    it('compte le premier versement comme point bloquant du dossier', () => {
      const impaye = calculerCompletude(
        contexteDossierComplet({ financier: null }),
      );

      expect(impaye.score).toBeLessThan(100);
      expect(impaye.bloquants).toBe(1);
      expect(impaye.manquants.map((m) => m.code)).toContain(
        'FINANCES_PREMIER_VERSEMENT',
      );
    });

    it('cesse de réclamer le versement une fois l’enfant admis', () => {
      // L'échéancier de l'année prend le relais : deux vérités concurrentes
      // sur la même question en donneraient forcément une fausse.
      const surLaFiche = calculerCompletude({
        ...contexteDossierComplet({ financier: null }),
        stade: 'ELEVE',
      });

      expect(surLaFiche.manquants.map((m) => m.code)).not.toContain(
        'FINANCES_PREMIER_VERSEMENT',
      );
    });

    it('traite l’absence de stade comme une fiche élève', () => {
      const implicite = calculerCompletude(contexteComplet());
      const explicite = calculerCompletude({
        ...contexteComplet(),
        stade: 'ELEVE',
      });

      expect(implicite.score).toBe(explicite.score);
    });
  });

  /**
   * Le point s'intitule « personne autorisée au retrait » : une personne
   * habilitée déclarée y répond, même sans contact d'urgence. N'interroger
   * que `contactsUrgence` marquait bloquant un dossier dont la direction
   * avait pourtant renseigné la nourrice.
   */
  it('accepte une personne habilitée comme réponse au retrait', () => {
    const res = calculerCompletude({
      ...contexteVide(),
      eleve: {
        personnesAutorisees: [
          { prenom: 'Awa', nom: 'Diarra', telephone: '+22370000020' },
        ],
      },
    });

    expect(res.manquants.map((m) => m.code)).not.toContain('ENTOURAGE_RETRAIT');
  });
});
