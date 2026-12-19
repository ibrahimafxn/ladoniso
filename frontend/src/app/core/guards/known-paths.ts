import { Route, Routes } from '@angular/router';

/** Les trois coquilles qui portent les pages de l'application. */
const SHELL_PATHS = ['', 'ministere', ':schoolSlug/logiciel'];

/**
 * Vrai si `pattern` (ex. `eleves/:id`) décrit `segments` (ex. `['eleves','42']`).
 * Un segment `:param` accepte n'importe quelle valeur.
 */
export function patternMatches(pattern: string, segments: readonly string[]): boolean {
  const attendus = pattern.split('/').filter(Boolean);
  if (attendus.length !== segments.length) return false;
  return attendus.every((att, i) => att.startsWith(':') || att === segments[i]);
}

/**
 * Vrai si le chemin à plat demandé correspond à une PAGE RÉELLE de
 * l'application (enfant de l'une des coquilles), et non à une typo.
 *
 * Sert à trancher, pour un visiteur NON authentifié tombé sur le filet `**` :
 *
 *  - `/dashboard` → page réelle, simplement pas encore préfixée : c'est un lien
 *    hérité légitime (icône PWA déjà installée, favori). On l'envoie se
 *    connecter en mémorisant la cible.
 *  - `/dashboarddd` → ne correspond à rien : URL erronée → 404.
 *
 * Sans cette distinction, il fallait choisir entre casser les raccourcis PWA
 * existants et laisser n'importe quelle URL bidon atterrir sur la page de
 * connexion.
 */
export function isKnownAppPath(routes: Routes, path: string): boolean {
  const segments = path.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  const shells = routes.filter((r) => SHELL_PATHS.includes(r.path ?? ''));

  const enfants: Route[] = shells.flatMap((shell) => shell.children ?? []);

  return enfants.some((enfant) => {
    const p = enfant.path;
    if (!p) return false;
    return patternMatches(p, segments);
  });
}
