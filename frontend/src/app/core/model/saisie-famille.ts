/**
 * Règles de saisie du formulaire d'inscription, côté navigateur.
 *
 * Miroir exact des validateurs serveur (`telephone-afrique-ouest.validator`,
 * `date-naissance.validator`). Le serveur reste l'autorité — la route est
 * publique, un client bricolé la contourne — mais laisser une famille remplir
 * dix champs pour se voir refuser sur le onzième par un 400 est une façon sûre
 * de la faire abandonner.
 */

/** Tolérant sur la forme : une famille n'a pas à soigner sa mise en page. */
export function normaliserTelephone(valeur: string): string {
  return valeur.replace(/[\s.\-()/]/g, '');
}

/**
 * Mali (+223) : 8 chiffres. Côte d'Ivoire (+225) : 10 depuis 2021. Un numéro
 * local sans indicatif reste accepté — c'est ainsi que les parents l'écrivent.
 */
export function estTelephoneValide(valeur: string): boolean {
  const net = normaliserTelephone(valeur ?? '');
  if (!/^\+?\d+$/.test(net)) return false;
  if (net.startsWith('+')) {
    const chiffres = net.slice(1);
    if (chiffres.startsWith('223')) return chiffres.length === 11;
    if (chiffres.startsWith('225')) return chiffres.length === 13;
    return chiffres.length >= 8 && chiffres.length <= 15;
  }
  return net.length >= 8 && net.length <= 10;
}

/** Volontairement simple : le serveur tranche, l'écran guide. */
export function estEmailValide(valeur: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((valeur ?? '').trim());
}

const AGE_MAX_ANNEES = 25;

/**
 * Une date réelle et passée, pas seulement bien formée : `2023-02-31` et
 * `2099-01-01` passaient le contrôle de format, et cette date détermine la
 * classe proposée comme l'accès au suivi du dossier.
 */
export function estDateNaissanceValide(valeur: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur ?? '');
  if (!m) return false;
  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (
    date.getUTCFullYear() !== annee ||
    date.getUTCMonth() !== mois - 1 ||
    date.getUTCDate() !== jour
  ) {
    return false;
  }
  const maintenant = new Date();
  if (date.getTime() > maintenant.getTime()) return false;
  const limite = new Date(
    Date.UTC(
      maintenant.getUTCFullYear() - AGE_MAX_ANNEES,
      maintenant.getUTCMonth(),
      maintenant.getUTCDate(),
    ),
  );
  return date.getTime() >= limite.getTime();
}

/** Bornes alignées sur celles du serveur, pour éviter un refus après coup. */
export const LONGUEURS_MAX = {
  prenom: 80,
  nom: 80,
  ville: 80,
  pays: 60,
  nationalite: 60,
  nomComplet: 120,
  lien: 60,
  email: 160,
  /**
   * Le serveur ne borne pas le téléphone par une longueur mais par ses règles
   * de composition (15 chiffres au plus, indicatif compris). On garde ici de
   * la marge pour les séparateurs que les familles écrivent.
   */
  telephone: 25,
} as const;
