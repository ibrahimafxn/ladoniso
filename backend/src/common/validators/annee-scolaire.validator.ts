import {
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

/**
 * Année scolaire : deux années CONSÉCUTIVES, au format AAAA-AAAA.
 *
 * Le contrôle de format seul acceptait « 2026-2030 » ou « 2027-2026 ». Une
 * campagne enregistrée ainsi ne correspond à l'année d'aucun dossier : le
 * portail public refuse tous les dépôts en affichant pourtant une campagne
 * ouverte, et rien dans l'écran de direction ne le signale.
 */
export function estAnneeScolaire(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false;
  const m = /^(\d{4})-(\d{4})$/.exec(valeur);
  if (!m) return false;
  return Number(m[2]) === Number(m[1]) + 1;
}

export function EstAnneeScolaire(options?: ValidationOptions) {
  return function (objet: object, propriete: string) {
    registerDecorator({
      name: 'estAnneeScolaire',
      target: objet.constructor,
      propertyName: propriete,
      options,
      validator: {
        validate: (valeur: unknown) => estAnneeScolaire(valeur),
        defaultMessage: (args: ValidationArguments) =>
          `${args.property} doit désigner deux années consécutives (ex. 2026-2027)`,
      },
    });
  };
}
