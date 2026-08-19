/**
 * Référentiel de complétude du dossier élève.
 *
 * Un seul score suit l'enfant : alimenté par le dossier d'inscription avant
 * l'admission, par la fiche élève après. Deux scores auraient divergé, et la
 * question « ce dossier est-il tenu ? » n'aurait plus eu de réponse unique.
 *
 * Trois décisions de conception structurent ce fichier, et elles sont
 * délibérées :
 *
 *  1. **Pondérer, ne pas compter.** À comptage égal, remplir « poids » et
 *     « taille » rapporterait autant que rescanner l'acte de naissance qui
 *     bloque l'inscription. Le score monterait pendant que le dossier
 *     resterait inutilisable.
 *
 *  2. **Trois états, pas deux.** `allergies: null` peut vouloir dire « cet
 *     enfant n'a pas d'allergie » ou « personne n'a posé la question ». Sans
 *     un « rien à signaler » explicite, aucun dossier n'atteint jamais 100 %,
 *     et un objectif inatteignable ne motive personne.
 *
 *  3. **Ne jamais réclamer l'inapplicable.** Les habitudes de crèche ne
 *     comptent pas en Petite Section, et la fiche santé n'existe pas encore
 *     tant que l'enfant n'est pas admis. Ce qui ne s'applique pas sort du
 *     dénominateur au lieu de pénaliser.
 */

export type DomaineCompletude =
  | 'IDENTITE'
  | 'ENTOURAGE'
  | 'PIECES'
  | 'SANTE'
  | 'ARTCI'
  | 'CRECHE'
  | 'FINANCES'
  | 'VULNERABILITE';

export const LIBELLES_DOMAINE: Record<DomaineCompletude, string> = {
  IDENTITE: 'Identité',
  ENTOURAGE: 'Entourage',
  PIECES: 'Pièces justificatives',
  SANTE: 'Santé',
  ARTCI: 'Conformité ARTCI',
  CRECHE: 'Habitudes de crèche',
  FINANCES: 'Frais d’inscription',
  VULNERABILITE: 'Situation de l’enfant',
};

/**
 * Barème volontairement NON configurable par école.
 *
 * Un barème que chacun ajuste n'est plus comparable d'un établissement à
 * l'autre : la consolidation nationale perdrait son sens, et « 87 % de
 * complétude » ne voudrait plus rien dire hors de l'école qui l'affiche.
 */
export const POIDS = {
  BLOQUANT: 5,
  IMPORTANT: 2,
  COMPLEMENT: 1,
} as const;

export type NiveauPoids = keyof typeof POIDS;

/** Niveaux où les habitudes de crèche ont un sens. */
const NIVEAUX_CRECHE = ['NIDO', 'NIDO+', 'NIDO_PLUS', 'TPS'];

/**
 * Moment de la vie du dossier auquel le score est calculé.
 *
 * `DOSSIER` : l'enfant n'est pas admis. Ni classe, ni photo, ni compte
 * famille, ni fiche santé détaillée, ni situation de vulnérabilité n'ont
 * d'endroit où être écrits — ces objets n'existent qu'avec la fiche élève.
 * Les compter manquants faisait plafonner tout dossier parfaitement instruit
 * autour de 68 %, et remplissait la liste « à faire » de dix lignes sur
 * lesquelles la direction ne pouvait rien. Un objectif inatteignable
 * n'entraîne aucun comportement : ces points sortent du dénominateur jusqu'à
 * l'admission, où ils entrent tous d'un coup.
 *
 * `ELEVE` : l'enfant est admis, la fiche existe, tout est réclamable.
 */
export type StadeCompletude = 'DOSSIER' | 'ELEVE';

/** Ce que le calcul a besoin de connaître, sans dépendre d'un schéma précis. */
export interface ContexteCompletude {
  /** Par défaut `ELEVE` : la fiche élève est le cas général. */
  stade?: StadeCompletude;
  eleve: {
    lieuNaissance?: string | null;
    paysNaissance?: string | null;
    photoMinioPath?: string | null;
    sectionId?: unknown;
    parentIds?: unknown[];
    responsablesLegaux?: Array<{ telephone?: string | null }>;
    contactsUrgence?: Array<{ nomComplet?: string; telephone?: string | null }>;
    /**
     * Identité en un champ sur le dossier (`nomComplet`), en deux sur la fiche
     * élève (`prenom`/`nom`) : les deux formes sont acceptées ici, sans quoi
     * l'une des deux ne serait jamais reconnue.
     */
    personnesAutorisees?: Array<{
      nomComplet?: string;
      prenom?: string;
      nom?: string;
      telephone?: string | null;
    }>;
    sante?: {
      vaccinationsAJour?: boolean | null;
      autorisationDoliprane?: boolean | null;
      allergies?: string | null;
      pathologies?: string | null;
      traitements?: string | null;
      medecinContact?: string | null;
      numeroAssuranceMaladie?: string | null;
      poids?: string | null;
      taille?: string | null;
    } | null;
    autorisations?: {
      initiationIslamique?: boolean | null;
      activitesSorties?: boolean | null;
      retraitParPersonnesAutorisees?: boolean | null;
      reglementInterieurAccepte?: boolean | null;
    } | null;
    consentementImage?: { dateSignature?: Date | null } | null;
    creche?: Record<string, unknown> | null;
    vulnerabilite?: { miseAJour?: Date | null } | null;
    /** Codes explicitement marqués « rien à signaler ». */
    riensASignaler?: Array<{ code: string }>;
  };
  /**
   * Volet financier du DOSSIER : il n'a pas d'équivalent sur la fiche élève,
   * où l'échéancier de l'année prend le relais.
   */
  financier?: {
    premierVersement?: { montant?: number | null } | null;
  } | null;
  /** Niveau de la classe affectée — décide de l'applicabilité de la crèche. */
  niveau?: string | null;
  /** Pièces obligatoires du dossier, telles que le référentiel les connaît. */
  pieces?: Array<{ libelle: string; validee: boolean }>;
}

export interface ItemCompletude {
  code: string;
  domaine: DomaineCompletude;
  poids: NiveauPoids;
  libelle: string;
  /** Ce que la direction doit faire, formulé à l'impératif. */
  action: string;
  /** L'absence peut-elle être une réponse ? */
  rasPossible: boolean;
  applicable: (c: ContexteCompletude) => boolean;
  renseigne: (c: ContexteCompletude) => boolean;
}

const toujours = () => true;

/**
 * Point qui n'a d'endroit où vivre qu'une fois l'enfant admis.
 *
 * Ce n'est pas une indulgence : le dossier d'inscription ne PORTE pas ces
 * champs — ni le schéma, ni le formulaire, ni l'entretien ne les collectent.
 * Les réclamer avant l'admission revenait à reprocher à la direction de ne
 * pas avoir rempli des cases qui n'existent pas encore.
 */
const apresAdmission = (c: ContexteCompletude): boolean =>
  c.stade !== 'DOSSIER';

/** Une chaîne vide n'est pas une réponse. */
const rempli = (v: unknown): boolean =>
  typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined;

/**
 * Un booléen renseigné, y compris `false`.
 *
 * Un consentement REFUSÉ est une décision opposable, pas un vide : le
 * compter comme manquant reviendrait à harceler la direction pour qu'elle
 * obtienne un accord que la famille a explicitement refusé.
 */
const decide = (v: unknown): boolean => typeof v === 'boolean';

export const ITEMS_COMPLETUDE: ItemCompletude[] = [
  // ── Identité ───────────────────────────────────────────────────────
  {
    code: 'IDENTITE_CLASSE',
    domaine: 'IDENTITE',
    poids: 'BLOQUANT',
    libelle: 'Classe affectée',
    action: 'Affecter l’enfant à une classe',
    rasPossible: false,
    // L'affectation EST l'admission : la réclamer avant reviendrait à
    // demander à la direction de faire ce que le bouton « Inscrire » fait.
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sectionId),
  },
  {
    code: 'IDENTITE_LIEU_NAISSANCE',
    domaine: 'IDENTITE',
    poids: 'COMPLEMENT',
    libelle: 'Ville de naissance',
    action: 'Renseigner la ville de naissance',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => rempli(c.eleve.lieuNaissance),
  },
  {
    code: 'IDENTITE_PAYS_NAISSANCE',
    domaine: 'IDENTITE',
    poids: 'COMPLEMENT',
    libelle: 'Pays de naissance',
    action: 'Renseigner le pays de naissance',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => rempli(c.eleve.paysNaissance),
  },
  {
    code: 'IDENTITE_PHOTO',
    domaine: 'IDENTITE',
    poids: 'COMPLEMENT',
    libelle: 'Photo de l’enfant',
    action: 'Ajouter une photo, ou indiquer qu’il n’y en aura pas',
    rasPossible: true,
    // La photo se dépose sur la fiche élève ; le dossier n'a pas de champ.
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.photoMinioPath),
  },

  // ── Entourage ──────────────────────────────────────────────────────
  {
    code: 'ENTOURAGE_RESPONSABLE',
    domaine: 'ENTOURAGE',
    poids: 'BLOQUANT',
    libelle: 'Responsable légal joignable',
    action: 'Renseigner au moins un responsable avec son téléphone',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) =>
      (c.eleve.responsablesLegaux ?? []).some((r) => rempli(r.telephone)),
  },
  {
    code: 'ENTOURAGE_RETRAIT',
    domaine: 'ENTOURAGE',
    poids: 'BLOQUANT',
    libelle: 'Personne autorisée au retrait',
    action: 'Indiquer qui peut venir chercher l’enfant',
    rasPossible: false,
    applicable: toujours,
    // Les DEUX listes valent réponse. Le dossier n'en collecte qu'une
    // (`contactsUrgence`, où les deux populations ont été fusionnées) ; la
    // fiche élève les sépare à nouveau. N'interroger que la première marquait
    // « manquant » un enfant dont la direction avait pourtant déclaré la
    // nourrice — un bloquant faux, sur le point le plus sensible du dossier.
    renseigne: (c) =>
      (c.eleve.contactsUrgence ?? []).some(
        (u) => rempli(u.nomComplet) && rempli(u.telephone),
      ) ||
      (c.eleve.personnesAutorisees ?? []).some(
        (p) =>
          (rempli(p.nomComplet) || rempli(p.prenom) || rempli(p.nom)) &&
          rempli(p.telephone),
      ),
  },
  {
    code: 'ENTOURAGE_ACCES_FAMILLE',
    domaine: 'ENTOURAGE',
    poids: 'IMPORTANT',
    libelle: 'Accès famille ouvert',
    action: 'Rattacher un compte parent à cet élève',
    rasPossible: false,
    // Les comptes famille sont ouverts PAR l'inscription, en même temps que
    // la fiche : avant, il n'y a rien à rattacher.
    applicable: apresAdmission,
    renseigne: (c) => (c.eleve.parentIds ?? []).length > 0,
  },

  // ── Santé ──────────────────────────────────────────────────────────
  {
    code: 'SANTE_VACCINATIONS',
    domaine: 'SANTE',
    poids: 'BLOQUANT',
    libelle: 'Vaccinations déclarées',
    action: 'Recueillir la déclaration de vaccination à l’entretien',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => decide(c.eleve.sante?.vaccinationsAJour),
  },
  {
    code: 'SANTE_DOLIPRANE',
    domaine: 'SANTE',
    poids: 'BLOQUANT',
    libelle: 'Autorisation de soins d’urgence',
    action: 'Recueillir l’autorisation Doliprane à l’entretien',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => decide(c.eleve.sante?.autorisationDoliprane),
  },
  {
    code: 'SANTE_ALLERGIES',
    domaine: 'SANTE',
    poids: 'IMPORTANT',
    libelle: 'Allergies',
    action: 'Saisir les allergies, ou marquer « aucune »',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sante?.allergies),
  },
  {
    code: 'SANTE_PATHOLOGIES',
    domaine: 'SANTE',
    poids: 'IMPORTANT',
    libelle: 'Pathologies connues',
    action: 'Saisir les pathologies, ou marquer « aucune »',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sante?.pathologies),
  },
  {
    code: 'SANTE_TRAITEMENTS',
    domaine: 'SANTE',
    poids: 'IMPORTANT',
    libelle: 'Traitements en cours',
    action: 'Saisir les traitements, ou marquer « aucun »',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sante?.traitements),
  },
  {
    code: 'SANTE_MEDECIN',
    domaine: 'SANTE',
    poids: 'IMPORTANT',
    libelle: 'Médecin traitant',
    action: 'Renseigner le médecin à joindre en cas d’urgence',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sante?.medecinContact),
  },
  {
    code: 'SANTE_ASSURANCE',
    domaine: 'SANTE',
    poids: 'COMPLEMENT',
    libelle: 'Assurance maladie',
    action: 'Renseigner le numéro d’assurance',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) => rempli(c.eleve.sante?.numeroAssuranceMaladie),
  },
  {
    code: 'SANTE_MESURES',
    domaine: 'SANTE',
    poids: 'COMPLEMENT',
    libelle: 'Poids et taille',
    action: 'Relever le poids et la taille',
    rasPossible: true,
    applicable: apresAdmission,
    renseigne: (c) =>
      rempli(c.eleve.sante?.poids) && rempli(c.eleve.sante?.taille),
  },

  // ── Conformité ARTCI ───────────────────────────────────────────────
  {
    code: 'ARTCI_DROIT_IMAGE',
    domaine: 'ARTCI',
    poids: 'BLOQUANT',
    libelle: 'Droit à l’image',
    action: 'Recueillir l’accord ou le refus, à l’entretien',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => rempli(c.eleve.consentementImage?.dateSignature),
  },
  {
    code: 'ARTCI_REGLEMENT',
    domaine: 'ARTCI',
    poids: 'BLOQUANT',
    libelle: 'Règlement intérieur',
    action: 'Faire accepter le règlement intérieur',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => decide(c.eleve.autorisations?.reglementInterieurAccepte),
  },
  {
    code: 'ARTCI_RETRAIT_TIERS',
    domaine: 'ARTCI',
    poids: 'BLOQUANT',
    libelle: 'Retrait par un tiers',
    action: 'Recueillir l’autorisation de retrait par les personnes habilitées',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) =>
      decide(c.eleve.autorisations?.retraitParPersonnesAutorisees),
  },
  {
    code: 'ARTCI_SORTIES',
    domaine: 'ARTCI',
    poids: 'IMPORTANT',
    libelle: 'Activités et sorties',
    action: 'Recueillir l’accord pour les activités et sorties',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => decide(c.eleve.autorisations?.activitesSorties),
  },
  {
    code: 'ARTCI_INITIATION',
    domaine: 'ARTCI',
    poids: 'IMPORTANT',
    libelle: 'Initiation islamique',
    action: 'Recueillir l’accord ou le refus d’initiation',
    rasPossible: false,
    applicable: toujours,
    renseigne: (c) => decide(c.eleve.autorisations?.initiationIslamique),
  },

  // ── Habitudes de crèche ────────────────────────────────────────────
  ...(
    [
      ['CRECHE_BIBERONS', 'Nombre de biberons', 'nombreBiberons'],
      ['CRECHE_EAU', 'Quantité d’eau et température', 'quantiteEauMl'],
      ['CRECHE_REGIMES', 'Régimes particuliers', 'regimesParticuliers'],
      ['CRECHE_COUCHES', 'Couches', 'couches'],
      ['CRECHE_TOILETTES', 'Passage aux toilettes', 'toilettes'],
    ] as const
  ).map(
    ([code, libelle, champ]): ItemCompletude => ({
      code,
      domaine: 'CRECHE',
      poids: 'COMPLEMENT',
      libelle,
      action: `Renseigner : ${libelle.toLowerCase()}`,
      rasPossible: true,
      // Ne pas réclamer des biberons à un enfant de CM2.
      applicable: (c) => estNiveauCreche(c.niveau),
      renseigne: (c) => rempli(c.eleve.creche?.[champ]),
    }),
  ),

  // ── Frais d'inscription ────────────────────────────────────────────
  {
    code: 'FINANCES_PREMIER_VERSEMENT',
    domaine: 'FINANCES',
    poids: 'BLOQUANT',
    libelle: 'Premier versement des frais d’inscription',
    action: 'Encaisser et enregistrer le premier versement',
    rasPossible: false,
    /*
     * Réclamé PENDANT l'instruction seulement. Une fois l'enfant inscrit,
     * c'est l'échéancier de l'année (`frais`) qui suit les paiements : garder
     * le point ici ferait apparaître deux vérités concurrentes sur la même
     * question, et l'une des deux serait fausse.
     */
    applicable: (c) => c.stade === 'DOSSIER',
    /*
     * BLOQUANT au sens du score — donc rouge, donc en tête de « À faire
     * ensuite », donc visible de la famille — mais l'inscription en classe
     * n'est PAS conditionnée à ce point : `inscrireDepuisDossier` ne le
     * consulte pas. C'est un levier d'incitation, pas un verrou ; une école
     * qui accueille un enfant dont la famille paie en retard doit pouvoir le
     * faire.
     */
    renseigne: (c) => (c.financier?.premierVersement?.montant ?? 0) > 0,
  },

  // ── Situation de l'enfant (pilotage national) ──────────────────────
  {
    code: 'VULNERABILITE_EXAMINEE',
    domaine: 'VULNERABILITE',
    poids: 'COMPLEMENT',
    libelle: 'Situation de vulnérabilité examinée',
    action:
      'Vérifier handicap, orphelinage, déplacement — ou marquer « rien à signaler »',
    rasPossible: true,
    applicable: apresAdmission,
    // Les champs ont tous une valeur par défaut : seule la date de mise à
    // jour dit que quelqu'un les a réellement regardés.
    renseigne: (c) => rempli(c.eleve.vulnerabilite?.miseAJour),
  },
];

export function estNiveauCreche(niveau?: string | null): boolean {
  return !!niveau && NIVEAUX_CRECHE.includes(niveau);
}

/** Index par code, pour valider un « rien à signaler » reçu du client. */
export const ITEMS_PAR_CODE = new Map(
  ITEMS_COMPLETUDE.map((item) => [item.code, item]),
);
