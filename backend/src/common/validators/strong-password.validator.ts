import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';

/**
 * Politique de mot de passe — audit sécurité AUDIT-INTERNE-2026-001 (point 4) :
 * une longueur minimale seule ne couvre pas la question 26 du dossier ARTCI
 * (« structure, longueur min, validité »). Exige au moins 10 caractères,
 * une majuscule, une minuscule et un chiffre.
 */
export const STRONG_PASSWORD_MIN_LENGTH = 10;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,}$/;

/** Vérification hors class-validator (services, réinitialisations manuelles). */
export function isStrongPassword(value: unknown): value is string {
  return typeof value === 'string' && STRONG_PASSWORD_REGEX.test(value);
}

export function IsStrongPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isStrongPassword',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return typeof value === 'string' && STRONG_PASSWORD_REGEX.test(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} doit contenir au moins ${STRONG_PASSWORD_MIN_LENGTH} caractères, avec une majuscule, une minuscule et un chiffre`;
        },
      },
    });
  };
}
