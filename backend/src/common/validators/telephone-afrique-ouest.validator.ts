import {
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

/**
 * Numéro de téléphone d'Afrique de l'Ouest.
 *
 * Le téléphone est le SEUL moyen de joindre une famille en urgence : la
 * plupart n'ont pas d'adresse e-mail, et un numéro mal saisi ne se découvre
 * que le jour où l'école doit appeler. `@IsString()` laissait passer
 * « à demander à la maman ».
 *
 * Volontairement tolérant sur la FORME et strict sur le FOND : espaces,
 * points, tirets et parenthèses sont ignorés — une famille qui écrit
 * « 76 12 34 56 » ne doit pas être renvoyée corriger sa mise en page.
 *
 * Deux indicatifs sont reconnus parce que le produit dessert les deux pays :
 *   - Mali (+223) : 8 chiffres
 *   - Côte d'Ivoire (+225) : 10 chiffres depuis la réforme de 2021
 *
 * Un numéro local sans indicatif reste accepté (8 à 10 chiffres) : c'est la
 * façon dont les parents les écrivent, et exiger l'indicatif ferait échouer
 * la majorité des saisies.
 */
const INDICATIFS = { '223': 8, '225': 10 } as const;

export function normaliserTelephone(valeur: string): string {
  return valeur.replace(/[\s.\-()/]/g, '');
}

export function estTelephoneAfriqueOuest(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false;
  const net = normaliserTelephone(valeur);
  if (!/^\+?\d+$/.test(net)) return false;

  if (net.startsWith('+')) {
    const chiffres = net.slice(1);
    for (const [indicatif, longueur] of Object.entries(INDICATIFS)) {
      if (chiffres.startsWith(indicatif)) {
        return chiffres.length === indicatif.length + longueur;
      }
    }
    // Un indicatif étranger reste possible — une famille expatriée, un
    // grand-parent à l'étranger : on borne sans imposer un pays.
    return chiffres.length >= 8 && chiffres.length <= 15;
  }

  return net.length >= 8 && net.length <= 10;
}

export function EstTelephoneAfriqueOuest(options?: ValidationOptions) {
  return function (objet: object, propriete: string) {
    registerDecorator({
      name: 'estTelephoneAfriqueOuest',
      target: objet.constructor,
      propertyName: propriete,
      options,
      validator: {
        validate: (valeur: unknown) => estTelephoneAfriqueOuest(valeur),
        defaultMessage: (args: ValidationArguments) =>
          `${args.property} doit être un numéro joignable (ex. +223 76 12 34 56)`,
      },
    });
  };
}
