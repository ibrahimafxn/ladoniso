import { BadRequestException } from '@nestjs/common';
import { assertSchoolSlug } from './slug.util';

describe('Identifiant du portail saisi en supervision', () => {
  it.each(['clair-de-lune', 'ecole-2026', 'abc'])('accepte %s', (slug) => {
    expect(() => assertSchoolSlug(slug)).not.toThrow();
  });
  it.each([
    'login',
    'supervision',
    'api',
    'securite',
    'Clair-De-Lune',
    '../ecole',
    'clair de lune',
    '-ecole',
    'ecole-',
    'ab',
    '',
    null,
    'a'.repeat(81),
  ])('refuse un identifiant ambigu, réservé ou invalide : %s', (slug) => {
    expect(() => assertSchoolSlug(slug)).toThrow(BadRequestException);
  });
});
