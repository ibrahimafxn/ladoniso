import type { Routes } from '@angular/router';
import { patternMatches } from '../guards/known-paths';
import { sanitizeReturnUrl } from './return-url';

export type LoginAudience = 'institution' | 'family';

export function loginAudience(raw: string | null | undefined): LoginAudience {
  return ['family', 'parent', 'parents', 'eleve', 'student'].includes(
    raw?.trim().toLowerCase() ?? '',
  )
    ? 'family'
    : 'institution';
}

// Ces chemins sont aussi utilisés par les anciens favoris sans préfixe école.
export function destinationAudience(url: string, routes: Routes = []): LoginAudience | null {
  const path = url.split(/[?#]/)[0].replace(/^\/[^/]+\/logiciel\//, '/');
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((part) => part.split(';')[0]);
  const pages = routes.find((route) => route.path === ':schoolSlug/logiciel')?.children;
  const page = pages?.find((route) => route.path && patternMatches(route.path, segments));
  const roles: unknown = page?.data?.['roles'];
  if (Array.isArray(roles) && roles.length) {
    if (!roles.includes('PARENT')) return 'institution';
    return roles.length === 1 ? 'family' : null;
  }
  const segment = segments[0];
  if (
    [
      'parent',
      'parent-dashboard',
      'mon-dossier',
      'mes-dossiers',
      'mes-paiements',
      'mes-droits',
      'bulletins',
      'journal-de-vie',
      'annee-en-chiffres',
      'paiements',
    ].includes(segment)
  )
    return 'family';
  if (
    [
      'dashboard',
      'journal',
      'inscriptions',
      'dossiers',
      'pilotage',
      'utilisateurs',
      'config-ecole',
      'parametres-ecole',
      'tableau-de-bord-enseignant',
    ].includes(segment)
  )
    return 'institution';
  return null;
}

export function schoolLoginParams(
  raw: string | null | undefined,
  target?: string | null,
  routes: Routes = [],
): Record<string, string> {
  const params: Record<string, string> = {};
  const url = sanitizeReturnUrl(target);
  const required = url && destinationAudience(url, routes);
  const audience =
    required ||
    (url && /^\/(?:[^/]+\/logiciel\/)?inscription(?:[/?#]|$)/.test(url) && !raw
      ? 'family'
      : loginAudience(raw));
  if (audience === 'family') params['audience'] = 'family';
  if (url) params['returnUrl'] = url;
  return params;
}
