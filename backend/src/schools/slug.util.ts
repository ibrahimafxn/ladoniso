import { BadRequestException } from '@nestjs/common';
import { Model } from 'mongoose';
import { SchoolDocument } from './school.schema';

/**
 * Segments d'URL réservés par le routeur applicatif — un slug d'école ne
 * doit jamais entrer en collision avec un chemin statique (console
 * super-admin, portail ministère, pages publiques, utilitaires transverses).
 * Cf. SUPERVISION_ROADMAP / module de redirection multi-tenant.
 */
export const RESERVED_SCHOOL_SLUGS = new Set([
  'login',
  'supervision',
  'ministere',
  'nouvelle-ecole',
  'referentiel-territorial',
  'confidentialite',
  'partage-album',
  'paiements',
  'securite',
  'profil',
  'super-admin',
  'api',
  'assets',
  'registre-ia',
  'residence-donnees',
  'utilisateurs',
  'alertes',
  'logiciel',
  'manifest',
  'favicon',
  'ecole',
]);

/** Normalise un nom d'établissement en segment d'URL lisible et sûr. */
export function slugifyNom(nom: string): string {
  const base =
    (nom ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // retire les accents
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'ecole';
  return RESERVED_SCHOOL_SLUGS.has(base) ? `${base}-ecole` : base;
}

/**
 * Génère un slug unique (suffixe incrémental en cas de collision) pour un
 * établissement. Partagé entre `SchoolsService` (création/enrôlement) et
 * `AuthService` (backfill paresseux au login pour les écoles historiques
 * créées avant l'introduction du champ `slug`).
 */
export async function genererSlugUniqueUtil(
  schoolModel: Model<SchoolDocument>,
  nom: string,
): Promise<string> {
  const base = slugifyNom(nom);
  let slug = base;
  let n = 1;
  while (await schoolModel.exists({ slug })) {
    slug = `${base}-${++n}`;
  }
  return slug;
}

/** Un slug saisi doit être explicite : aucune normalisation silencieuse d’un lien choisi. */
export function assertSchoolSlug(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length < 3 ||
    value.length > 80 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ||
    RESERVED_SCHOOL_SLUGS.has(value)
  )
    throw new BadRequestException(
      'Identifiant du portail invalide ou réservé : utilisez 3 à 80 lettres minuscules, chiffres et tirets.',
    );
}
