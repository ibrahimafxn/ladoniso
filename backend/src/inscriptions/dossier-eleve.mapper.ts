import type { ResponsableLegalSubdoc } from '../eleves/eleve.schema';
/**
 * Projection d'un dossier instruit vers la fiche élève.
 *
 * Le dossier est l'acte administratif : daté, opposable, figé après
 * décision. La fiche élève est un objet vivant que l'équipe met à jour au
 * fil de l'année. Ce mapper est le seul point de passage de l'un à l'autre
 * — c'est aussi ce qui rend visible tout champ qu'on oublierait de
 * reporter (ADR-018).
 */

interface Nommee {
  nomComplet?: string | null;
}

/**
 * Découpe un « Prénom Nom » saisi en un seul champ.
 *
 * N'est plus utilisée pour l'enfant ni pour les parents — le dossier les
 * collecte désormais en deux champs distincts. Elle ne survit que pour les
 * personnes habilitées, dont l'identité arrive encore d'une seule chaîne.
 */
export function decouperNomCompletOptionnel(
  nomComplet?: string | null,
): { prenom: string; nom: string } | null {
  const parts = nomComplet?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return null;
  if (parts.length === 1) return { prenom: parts[0], nom: 'Non renseigné' };
  return {
    prenom: parts.slice(0, -1).join(' '),
    nom: parts[parts.length - 1],
  };
}

/** Libellé d'affichage d'une identité en deux champs. */
export function nomAffichage(personne: {
  prenom?: string | null;
  nom?: string | null;
}): string {
  return [personne.prenom, personne.nom]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(' ');
}

interface DossierDechiffre {
  enfant: {
    prenom: string;
    nom: string;
    dateNaissance: string;
    genre: 'Fille' | 'Garçon';
    villeNaissance?: string | null;
    paysNaissance?: string | null;
    nationalite?: string | null;
  };
  formuleHoraire: string;
  responsables?: Array<{
    type?: string;
    userId?: unknown;
    prenom?: string | null;
    nom?: string | null;
    telephone?: string | null;
    email?: string | null;
    adresse?: string | null;
    situationFamiliale?: string | null;
    autoriteParentale?: boolean;
  }>;
  contactsUrgence?: Array<
    Nommee & {
      lien?: string | null;
      telephone?: string | null;
      email?: string | null;
    }
  >;
  personnesAutorisees?: Array<
    Nommee & { lien?: string | null; telephone?: string | null }
  >;
  autorisations?: Record<string, unknown> | null;
  creche?: Record<string, unknown> | null;
}

/**
 * Construit le patch de fiche élève à partir d'un dossier **déjà
 * déchiffré**. Les champs absents du dossier ne sont pas écrits : une
 * réinscription partielle ne doit jamais effacer ce que l'équipe a
 * renseigné en cours d'année.
 */
export function construireElevePatch(
  dossier: DossierDechiffre,
  sectionId: unknown,
): Record<string, unknown> {
  const patch: Record<string, unknown> = { sectionId, actif: true };
  const enfant = dossier.enfant;

  patch.prenom = enfant.prenom.trim();
  patch.nom = enfant.nom.trim();
  patch.dateNaissance = new Date(`${enfant.dateNaissance}T00:00:00.000Z`);
  patch.genre = enfant.genre;
  patch.nationalite = enfant.nationalite || 'Malienne';
  patch.inscritCantine = dossier.formuleHoraire === 'journee_complete_cantine';

  // La fiche élève garde le nom historique `lieuNaissance` pour la ville :
  // la renommer imposerait une migration sur une collection en production,
  // pour un gain purement cosmétique. Le pays, lui, est un champ neuf.
  if (enfant.villeNaissance?.trim()) {
    patch.lieuNaissance = enfant.villeNaissance.trim();
  }
  if (enfant.paysNaissance?.trim()) {
    patch.paysNaissance = enfant.paysNaissance.trim();
  }

  const responsables = (dossier.responsables ?? [])
    .map((r) => {
      const prenom = r.prenom?.trim();
      const nom = r.nom?.trim();
      if (!prenom && !nom) return null;
      return {
        type: r.type ?? 'tuteur',
        userId: r.userId ?? null,
        prenom: prenom || 'Non renseigné',
        nom: nom || 'Non renseigné',
        telephone: r.telephone || null,
        email: r.email || null,
        adresse: r.adresse || null,
        situationFamiliale: r.situationFamiliale || null,
        autoriteParentale: r.autoriteParentale ?? true,
      };
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  if (responsables.length > 0) patch.responsablesLegaux = responsables;

  // Le portail public utilise une seule liste pour les tiers : elle est
  // affichée comme « personnes autorisées au retrait ». Une ligne n'active
  // l'autorisation que si elle contient bien nom + prénom + téléphone.
  // Une liste spécifique renseignée ensuite par la direction garde la priorité.
  const sourcePersonnesAutorisees =
    dossier.personnesAutorisees && dossier.personnesAutorisees.length > 0
      ? dossier.personnesAutorisees
      : (dossier.contactsUrgence ?? []).filter((c) => {
          const identite = c.nomComplet?.trim();
          return (
            !!identite &&
            identite.split(/\s+/).length >= 2 &&
            !!c.telephone?.trim()
          );
        });

  const personnesAutorisees = sourcePersonnesAutorisees
    .map((p) => {
      const nom = decouperNomCompletOptionnel(p.nomComplet);
      const lien = p.lien?.trim() || 'Personne autorisée par la famille';
      if (!nom) return null;
      return {
        prenom: nom.prenom,
        nom: nom.nom,
        lienAvecEnfant: lien,
        telephone: p.telephone || null,
        photoMinioPath: null,
      };
    })
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (personnesAutorisees.length > 0) {
    patch.personnesAutorisees = personnesAutorisees;
  }

  const contactsUrgence = (dossier.contactsUrgence ?? [])
    .filter((c) => c.nomComplet?.trim())
    .map((c) => ({
      nomComplet: c.nomComplet!.trim(),
      telephone: c.telephone || null,
      email: c.email || null,
      lien: c.lien || null,
    }));
  if (contactsUrgence.length > 0) patch.contactsUrgence = contactsUrgence;

  // Les habitudes de crèche quittent le dossier — figé après décision —
  // pour la fiche élève, où l'équipe les tient à jour : un enfant passe des
  // biberons au verre en cours d'année (US-INS-13).
  if (dossier.creche && Object.keys(dossier.creche).length > 0) {
    patch.creche = dossier.creche;
  }

  if (dossier.autorisations) {
    const a = dossier.autorisations as Record<string, boolean | null>;
    patch.consentementImage = {
      accord: a.droitImage === true,
      dateSignature: new Date(),
      dateRetrait: a.droitImage === true ? null : new Date(),
    };
    patch.autorisations = {
      initiationIslamique: a.initiationIslamique ?? null,
      activitesSorties: a.activitesSorties ?? null,
      retraitParPersonnesAutorisees: a.retraitParPersonnesAutorisees ?? null,
      reglementInterieurAccepte: a.reglementInterieurAccepte ?? null,
      dateSignature: new Date(),
    };
  }

  return patch;
}

/**
 * Ce que le dossier a encore le droit d'écrire dans le bloc santé de l'élève.
 *
 * Le dossier ne collecte plus qu'une déclaration de vaccination et une
 * autorisation de soins d'urgence : trois champs, tous booléens ou
 * numériques, donc aucun chiffrement à faire.
 *
 * Le retour est un patch en CHEMINS POINTÉS, et c'est le point important.
 * L'ancienne version remplaçait le sous-document `sante` en entier : à la
 * réinscription suivante, allergies, pathologies, traitements et coordonnées
 * du médecin renseignés par l'équipe en cours d'année étaient écrasés par les
 * `null` du nouveau dossier. Écrire champ par champ rend cet effacement
 * impossible.
 *
 * Rend `null` si le dossier ne porte aucune des trois valeurs — il n'y a
 * alors rien à écrire.
 */
export function construireSantePatch(
  autorisations: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!autorisations) return null;
  const booleen = (v: unknown) => (typeof v === 'boolean' ? v : null);

  const vaccinationsAJour = booleen(autorisations.vaccinationsAJour);
  const autorisationDoliprane = booleen(autorisations.autorisationDoliprane);
  const seuil =
    typeof autorisations.seuilTemperatureDoliprane === 'number'
      ? autorisations.seuilTemperatureDoliprane
      : null;

  const patch: Record<string, unknown> = {};
  if (vaccinationsAJour !== null) {
    patch['sante.vaccinationsAJour'] = vaccinationsAJour;
  }
  if (autorisationDoliprane !== null) {
    patch['sante.autorisationDoliprane'] = autorisationDoliprane;
    patch['sante.seuilTemperatureDoliprane'] = seuil;
  }
  if (Object.keys(patch).length === 0) return null;

  patch['sante.updatedAt'] = new Date();
  return patch;
}

/**
 * Même contenu, en objet imbriqué : à la CRÉATION d'un élève il n'existe
 * aucun sous-document à préserver, et Mongoose n'interprète pas les chemins
 * pointés dans `create()`.
 */
export function construireSanteInitiale(
  autorisations: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  const patch = construireSantePatch(autorisations);
  if (!patch) return null;
  const sante: Record<string, unknown> = {};
  for (const [chemin, valeur] of Object.entries(patch)) {
    sante[chemin.slice('sante.'.length)] = valeur;
  }
  return sante;
}

/** Une omission dans une réinscription ne vaut pas révocation d'un compte lié. */
export function fusionnerResponsables(
  demandes: Record<string, unknown>[],
  actuels: ResponsableLegalSubdoc[],
) {
  const restants = new Set(actuels);
  const resultat = demandes.map((r) => {
    const precedent = [...restants].find(
      (p) =>
        p.type === r.type &&
        ((p.userId && String(p.userId) === String(r.userId)) ||
          (p.prenom === r.prenom &&
            p.nom === r.nom &&
            (p.email ?? '').trim().toLowerCase() ===
              String(r.email ?? '')
                .trim()
                .toLowerCase() &&
            (!p.userId || !r.userId))),
    );
    if (!precedent) return r;
    restants.delete(precedent);
    return { ...r, _id: precedent._id, userId: r.userId ?? precedent.userId };
  });
  return [...resultat, ...[...restants].filter((p) => p.userId)];
}
