/**
 * Chiffrement au champ du dossier de scolarité.
 *
 * Le modèle précédent sérialisait l'intégralité du dossier et le chiffrait
 * dans un champ unique (`donneesChiffrees`). La protection était réelle,
 * mais le coût fonctionnel total : impossible de rechercher, de compter,
 * de corriger partiellement, de purger un champ au titre du droit à
 * l'effacement, et impossible de minimiser ce qu'on expose à l'écran
 * d'instruction — tout était déchiffré à chaque consultation.
 *
 * La règle de classement retenue (ADR-018) : est chiffré ce qui identifie
 * une personne dans sa vie privée ou sa santé ; reste en clair ce qui sert
 * à instruire, filtrer et compter.
 */

/** Interface minimale attendue du CryptoService, pour rester testable. */
export interface ChiffreurChamp {
  encryptIfPresent(value: string | null | undefined): string | null;
  decryptIfPresent(value: string | null | undefined): string | null;
}

/**
 * Coordonnées de tiers et de responsables légaux.
 *
 * Il n'y a plus de bloc médical à chiffrer : le dossier ne collecte plus de
 * donnée de santé, ce qui supprime la catégorie la plus sensible du dossier
 * ARTCI plutôt que de la protéger. Seuls subsistent des consentements
 * booléens, requêtables et non identifiants.
 */
const CHAMPS_CONTACT_SENSIBLES = ['telephone', 'email'] as const;

const CHAMPS_RESPONSABLE_SENSIBLES = [
  'telephone',
  'email',
  'adresse',
  'situationFamiliale',
] as const;

/**
 * Destinataire d'une information envoyée à la famille.
 *
 * C'est la MÊME adresse que `responsables[].email`, recopiée au moment de
 * l'envoi : la laisser en clair ici annulerait le chiffrement d'à côté, pour
 * la seule commodité d'une trace.
 */
const CHAMPS_NOTIFICATION_SENSIBLES = ['destinataire'] as const;

type Enregistrement = Record<string, unknown>;

function transformerChamps(
  cible: Enregistrement | null | undefined,
  champs: readonly string[],
  transformer: (valeur: string | null | undefined) => string | null,
): Enregistrement | null {
  if (!cible) return null;
  const resultat: Enregistrement = { ...cible };
  for (const champ of champs) {
    const valeur = resultat[champ];
    resultat[champ] =
      typeof valeur === 'string' || valeur === null || valeur === undefined
        ? transformer(valeur)
        : valeur;
  }
  return resultat;
}

function transformerListe(
  liste: Enregistrement[] | null | undefined,
  champs: readonly string[],
  transformer: (valeur: string | null | undefined) => string | null,
): Enregistrement[] {
  return (liste ?? []).map(
    (item) => transformerChamps(item, champs, transformer) as Enregistrement,
  );
}

/**
 * Applique le chiffrement (ou le déchiffrement) aux seuls champs sensibles
 * d'un dossier. Le reste — niveau, formule, statut, identité de l'enfant,
 * consentements — est laissé intact.
 */
function transformerDossier(
  dossier: Enregistrement,
  transformer: (valeur: string | null | undefined) => string | null,
): Enregistrement {
  return {
    ...dossier,
    responsables: transformerListe(
      dossier.responsables as Enregistrement[],
      CHAMPS_RESPONSABLE_SENSIBLES,
      transformer,
    ),
    contactsUrgence: transformerListe(
      dossier.contactsUrgence as Enregistrement[],
      CHAMPS_CONTACT_SENSIBLES,
      transformer,
    ),
    personnesAutorisees: transformerListe(
      dossier.personnesAutorisees as Enregistrement[],
      CHAMPS_CONTACT_SENSIBLES,
      transformer,
    ),
    notificationsFamille: transformerListe(
      dossier.notificationsFamille as Enregistrement[],
      CHAMPS_NOTIFICATION_SENSIBLES,
      transformer,
    ),
  };
}

export function chiffrerDossier(
  dossier: Enregistrement,
  crypto: ChiffreurChamp,
): Enregistrement {
  return transformerDossier(dossier, (v) => crypto.encryptIfPresent(v));
}

/**
 * Déchiffre un dossier pour instruction.
 *
 * Un champ illisible ne fait pas échouer la consultation : il ressort à
 * `null`, comme le faisait déjà `detailReinscription()` au grain du
 * dossier entier. La direction voit le reste du dossier plutôt qu'une
 * page en erreur.
 */
export function dechiffrerDossier(
  dossier: Enregistrement,
  crypto: ChiffreurChamp,
): Enregistrement {
  return transformerDossier(dossier, (v) => {
    try {
      return crypto.decryptIfPresent(v);
    } catch {
      return null;
    }
  });
}

/**
 * Projection « résumé » : ce qui suffit à lister et instruire, sans
 * déchiffrer quoi que ce soit. C'est la minimisation exigée par le dossier
 * ARTCI — l'écran de liste ne doit jamais toucher aux coordonnées.
 */
export const CHAMPS_RESUME_DOSSIER = [
  '_id',
  'ecoleId',
  'anneeScol',
  'groupeFratrieId',
  'numeroDossier',
  'typeDemande',
  'categorie',
  'niveauDemande',
  'formuleHoraire',
  'enfant',
  'statut',
  'eleveId',
  'sectionAffecteeId',
  'synchronisationAdmissionRequise',
  'financier.premierVersement.montant',
  'justificatifsVersement.deposeLe',
  'justificatifsVersement.motifRefus',
  'motifDecision',
  'decideLe',
  'decidePar',
  'createdAt',
  'updatedAt',
].join(' ');
