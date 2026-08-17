import type {
  CategorieScolarite,
  TypeDemande,
} from './dossier-scolarite.schema';

/**
 * Référentiel des pièces justificatives.
 *
 * Tout est en fonctions PURES : la génération des pièces attendues ne
 * dépend ni de Mongo ni de MinIO, donc elle se teste exhaustivement
 * (types d'entrée × catégories × personnes rattachées) sans infrastructure.
 *
 * Le référentiel par défaut reproduit les blocs « Documents à fournir » des
 * dossiers papier de l'école. Il ne fait pas loi : une campagne peut le
 * remplacer intégralement (`campagne.piecesRequises`), pour que la direction
 * fasse évoluer sa liste d'une année sur l'autre sans livraison.
 */

export const CODES_PIECE = [
  'EXTRAIT_NAISSANCE',
  'PHOTO_IDENTITE',
  'CARNET_SANTE',
  'CARNET_VACCINATION',
  'PIECE_ID_PARENT',
  'PIECE_ID_PERSONNE_HABILITEE',
  'CERTIFICAT_SCOLARITE',
  'DOSSIER_SCOLAIRE',
  'ATTESTATION_ASSURANCE',
] as const;

export type CodePiece = (typeof CODES_PIECE)[number];

/** À quoi la pièce se rattache : au dossier, ou à une personne nommée. */
export type RattachementPiece =
  | 'DOSSIER'
  | 'RESPONSABLE'
  | 'PERSONNE_AUTORISEE';

export const STATUTS_PIECE = [
  'ATTENDUE',
  'DEPOSEE',
  'VALIDEE',
  'REPORTEE',
] as const;

export type StatutPiece = (typeof STATUTS_PIECE)[number];

/**
 * Il n'y a délibérément pas d'état `REFUSEE`.
 *
 * Un refus n'est pas un état de repos : il RENVOIE la pièce à l'état
 * attendu, avec un motif lisible par la famille. Sans cela, un dossier
 * refusé restait bloqué dans un état dont rien ne le sortait, et le parent
 * ne savait pas qu'on attendait quelque chose de lui.
 */

/** Libellés destinés aux familles — jamais les codes bruts. */
export const LIBELLES_PIECE: Record<CodePiece, string> = {
  EXTRAIT_NAISSANCE: "Extrait d'acte de naissance",
  PHOTO_IDENTITE: "Photo d'identité",
  CARNET_SANTE: 'Carnet de santé',
  CARNET_VACCINATION: 'Carnet de vaccination',
  PIECE_ID_PARENT: "Pièce d'identité du parent",
  PIECE_ID_PERSONNE_HABILITEE:
    "Pièce d'identité de la personne habilitée à récupérer l'enfant",
  CERTIFICAT_SCOLARITE: 'Certificat de scolarité',
  DOSSIER_SCOLAIRE: 'Copie du dossier scolaire',
  ATTESTATION_ASSURANCE: "Attestation d'assurance",
};

/**
 * Pièces qui ne se redemandent pas chaque année.
 *
 * Seul l'extrait d'acte de naissance l'est : c'est un fait d'état civil
 * définitif. Les pièces d'identité en sont volontairement exclues — elles
 * expirent — de même que celles des personnes habilitées, qui changent
 * d'une année sur l'autre.
 */
export const PIECES_PERENNES: CodePiece[] = ['EXTRAIT_NAISSANCE'];

/** Une ligne du référentiel : quel document, combien, obligatoire ou non. */
export interface PieceRequise {
  code: CodePiece;
  obligatoire: boolean;
  quantite: number;
}

/** Une pièce à créer en base pour un dossier donné. */
export interface PieceAGenerer {
  code: CodePiece;
  libelle: string;
  obligatoire: boolean;
  quantiteAttendue: number;
  reportableAnneeSuivante: boolean;
  rattacheA: {
    type: RattachementPiece;
    index: number | null;
    libelle: string | null;
  };
}

/**
 * Référentiel par défaut, tel que décrit dans les dossiers papier.
 *
 * Deux écarts assumés par rapport au document, tous deux commentés :
 *  - le certificat de scolarité et le dossier scolaire sont NON obligatoires
 *    en maternelle : un enfant qui entre en Petite Section n'a jamais été
 *    scolarisé, exiger ces pièces rendrait la complétude inatteignable ;
 *  - la crèche ne les attend pas du tout, pour la même raison.
 */
export function referentielParDefaut(
  typeDemande: TypeDemande,
  categorie: CategorieScolarite,
): PieceRequise[] {
  if (typeDemande === 'REINSCRIPTION') {
    // La réinscription se limite au strict nécessaire : l'école détient
    // déjà le reste du dossier.
    return [
      { code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 2 },
      { code: 'CARNET_SANTE', obligatoire: true, quantite: 1 },
      { code: 'EXTRAIT_NAISSANCE', obligatoire: true, quantite: 1 },
      // Les personnes habilitées changent d'une année sur l'autre : leur
      // pièce est redemandée même en réinscription.
      { code: 'PIECE_ID_PERSONNE_HABILITEE', obligatoire: true, quantite: 1 },
    ];
  }

  const commun: PieceRequise[] = [
    { code: 'EXTRAIT_NAISSANCE', obligatoire: true, quantite: 1 },
    { code: 'PHOTO_IDENTITE', obligatoire: true, quantite: 4 },
    { code: 'CARNET_VACCINATION', obligatoire: true, quantite: 1 },
    { code: 'PIECE_ID_PARENT', obligatoire: true, quantite: 1 },
    // Exigée par le règlement intérieur, une par personne habilitée à
    // récupérer l'enfant. Disparaît d'elle-même si aucune n'est déclarée.
    { code: 'PIECE_ID_PERSONNE_HABILITEE', obligatoire: true, quantite: 1 },
  ];

  if (categorie === 'CRECHE') return commun;

  return [
    ...commun,
    {
      code: 'DOSSIER_SCOLAIRE',
      obligatoire: categorie === 'ELEMENTAIRE',
      quantite: 1,
    },
    {
      code: 'CERTIFICAT_SCOLARITE',
      obligatoire: categorie === 'ELEMENTAIRE',
      quantite: 1,
    },
  ];
}

/**
 * Normalise le référentiel saisi en campagne.
 *
 * La forme riche (`{ code, obligatoire, quantite }`) est la cible, mais on
 * tolère la forme courte (`"PHOTO_IDENTITE"`) pour qu'une configuration
 * écrite à la main reste valide. Un code inconnu est ignoré plutôt que de
 * faire échouer tout le dépôt : une coquille en configuration ne doit pas
 * fermer le portail aux familles.
 *
 * Retourne `null` si rien d'exploitable n'a été fourni — l'appelant retombe
 * alors sur le référentiel par défaut.
 */
export function normaliserReferentiel(brut: unknown): PieceRequise[] | null {
  if (!Array.isArray(brut) || brut.length === 0) return null;

  const normalisees: PieceRequise[] = [];
  for (const entree of brut) {
    const ligne =
      typeof entree === 'string'
        ? { code: entree }
        : ((entree ?? {}) as Record<string, unknown>);

    const code = ligne.code;
    if (typeof code !== 'string') continue;
    if (!(CODES_PIECE as readonly string[]).includes(code)) continue;

    const quantiteBrute = Number(ligne.quantite);
    normalisees.push({
      code: code as CodePiece,
      obligatoire: ligne.obligatoire === undefined ? true : !!ligne.obligatoire,
      quantite:
        Number.isFinite(quantiteBrute) && quantiteBrute > 0
          ? Math.floor(quantiteBrute)
          : 1,
    });
  }

  return normalisees.length > 0 ? normalisees : null;
}

/** Extrait le référentiel d'une campagne pour un couple type × catégorie. */
export function referentielDeCampagne(
  piecesRequises: unknown,
  typeDemande: TypeDemande,
  categorie: CategorieScolarite,
): PieceRequise[] | null {
  if (!piecesRequises || typeof piecesRequises !== 'object') return null;
  const parType = (piecesRequises as Record<string, unknown>)[typeDemande];
  if (!parType || typeof parType !== 'object') return null;
  return normaliserReferentiel((parType as Record<string, unknown>)[categorie]);
}

export interface PersonneRattachee {
  nomComplet: string;
}

/**
 * Construit la liste des pièces attendues d'un dossier.
 *
 * Les pièces d'identité sont DÉMULTIPLIÉES : une par responsable, une par
 * personne habilitée à récupérer l'enfant, chacune nommée. Le règlement
 * intérieur l'exige, et une pièce unique « pièces d'identité » ne permet ni
 * de savoir laquelle manque, ni de relancer la bonne personne.
 *
 * Si aucune personne n'est déclarée, la ligne correspondante disparaît :
 * réclamer la pièce d'identité d'une personne qui n'existe pas rendrait le
 * dossier définitivement incomplet.
 */
export function construirePiecesAttendues(params: {
  typeDemande: TypeDemande;
  categorie: CategorieScolarite;
  referentiel?: PieceRequise[] | null;
  responsables?: PersonneRattachee[];
  personnesAutorisees?: PersonneRattachee[];
}): PieceAGenerer[] {
  const referentiel =
    params.referentiel ??
    referentielParDefaut(params.typeDemande, params.categorie);

  const resultat: PieceAGenerer[] = [];

  for (const requise of referentiel) {
    const base = {
      code: requise.code,
      libelle: LIBELLES_PIECE[requise.code],
      obligatoire: requise.obligatoire,
      quantiteAttendue: requise.quantite,
      reportableAnneeSuivante: PIECES_PERENNES.includes(requise.code),
    };

    if (requise.code === 'PIECE_ID_PARENT') {
      resultat.push(
        ...demultiplier(base, 'RESPONSABLE', params.responsables ?? []),
      );
      continue;
    }
    if (requise.code === 'PIECE_ID_PERSONNE_HABILITEE') {
      resultat.push(
        ...demultiplier(
          base,
          'PERSONNE_AUTORISEE',
          params.personnesAutorisees ?? [],
        ),
      );
      continue;
    }

    resultat.push({
      ...base,
      rattacheA: { type: 'DOSSIER', index: null, libelle: null },
    });
  }

  return resultat;
}

function demultiplier(
  base: Omit<PieceAGenerer, 'rattacheA'>,
  type: RattachementPiece,
  personnes: PersonneRattachee[],
): PieceAGenerer[] {
  return personnes
    .filter((p) => p?.nomComplet?.trim())
    .map((personne, index) => ({
      ...base,
      rattacheA: {
        type,
        index,
        libelle: personne.nomComplet.trim(),
      },
    }));
}

/**
 * Clé d'identité d'une pièce au sein d'un dossier.
 *
 * Le code seul ne suffit plus dès qu'une pièce est démultipliée : trois
 * personnes habilitées produisent trois pièces du même code. La clé inclut
 * donc le rattachement, ce qui la rend utilisable comme index unique.
 */
export function clePiece(piece: {
  code: string;
  rattacheA?: { type?: string | null; index?: number | null } | null;
}): string {
  const type = piece.rattacheA?.type ?? 'DOSSIER';
  const index = piece.rattacheA?.index;
  return index === null || index === undefined
    ? `${piece.code}:${type}`
    : `${piece.code}:${type}:${index}`;
}
