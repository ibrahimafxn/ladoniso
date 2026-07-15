/**
 * Valide une cible de redirection post-connexion (`?returnUrl=`).
 *
 * Le paramètre est fourni par l'URL, donc contrôlable par un tiers : un lien
 * `…/login?returnUrl=https://evil.example` transformerait notre écran de
 * connexion en tremplin de phishing (open redirect). On n'accepte donc QUE des
 * chemins internes :
 *
 *  - doit commencer par `/`
 *  - jamais `//host` ni `/\host` (URL protocol-relative → domaine externe)
 *  - jamais de schéma explicite (`http:`, `javascript:`…)
 *  - jamais la page de connexion elle-même (boucle)
 *
 * Renvoie `null` si la cible est absente ou refusée : l'appelant retombe alors
 * sur l'atterrissage canonique du rôle.
 */
export function sanitizeReturnUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;

  let candidate = raw.trim();
  if (!candidate.startsWith('/')) return null;

  // `//evil.com` et `/\evil.com` sont interprétés comme des URL absolues.
  if (candidate.startsWith('//') || candidate.startsWith('/\\')) return null;

  // Un schéma ne peut pas apparaître dans un chemin interne légitime.
  if (/^[a-z][a-z0-9+.-]*:/i.test(candidate.slice(1))) return null;

  // Repartir sur /login après s'être connecté rebouclerait.
  const path = candidate.split(/[?#]/)[0];
  if (path === '/login' || path.startsWith('/login/')) return null;

  // Défense en profondeur : si le navigateur y voit un autre hôte, on refuse.
  if (typeof window !== 'undefined' && window.location) {
    try {
      const resolved = new URL(candidate, window.location.origin);
      if (resolved.origin !== window.location.origin) return null;
      candidate = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    } catch {
      return null;
    }
  }

  return candidate;
}
