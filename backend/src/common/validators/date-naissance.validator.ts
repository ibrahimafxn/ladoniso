import {
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

/**
 * Date de naissance réelle et plausible pour un élève.
 *
 * Le format seul ne suffit pas : `^\d{4}-\d{2}-\d{2}$` accepte `2026-02-31`
 * et `2099-01-01`. Or cette date n'est pas décorative — elle détermine la
 * classe proposée, la catégorie tarifaire, et sert de second facteur au suivi
 * public du dossier. Une date fausse se propage partout.
 *
 * Trois contrôles :
 *   - le jour existe réellement au calendrier (31 février refusé) ;
 *   - la date n'est pas dans l'avenir ;
 *   - l'âge reste dans la plage d'un élève, redoublements compris.
 */
const AGE_MAX_ANNEES = 25;

export function estDateNaissancePlausible(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur);
  if (!m) return false;

  const [annee, mois, jour] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(annee, mois - 1, jour));

  // Aller-retour : seul un jour réellement existant se reconstruit à
  // l'identique. `Date` décale silencieusement le 31 février au 3 mars.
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

export function EstDateNaissancePlausible(options?: ValidationOptions) {
  return function (objet: object, propriete: string) {
    registerDecorator({
      name: 'estDateNaissancePlausible',
      target: objet.constructor,
      propertyName: propriete,
      options,
      validator: {
        validate: (valeur: unknown) => estDateNaissancePlausible(valeur),
        defaultMessage: (args: ValidationArguments) =>
          `${args.property} doit être une date de naissance réelle et passée (AAAA-MM-JJ)`,
      },
    });
  };
}
