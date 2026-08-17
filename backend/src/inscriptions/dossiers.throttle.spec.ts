import 'reflect-metadata';
import { DossiersPublicController } from './dossiers.controller';

/**
 * Garde les limites de débit des routes PUBLIQUES de dépôt de dossier.
 *
 * Le throttler global est dimensionné pour une SPA authentifiée
 * (600 req/min/IP). Appliqué tel quel à une route anonyme qui CRÉE des
 * documents, il autorise 600 dossiers par minute et par IP. Ces limites
 * dédiées sont donc la seule protection réelle — d'où ce test, qui les
 * fige comme le fait déjà `auth.throttle.spec.ts` pour l'authentification.
 *
 * @nestjs/throttler v6 stocke ses métadonnées avec des clés concaténées
 * `THROTTLER:LIMIT<name>` et `THROTTLER:TTL<name>`.
 */
const KEY_LIMIT = 'THROTTLER:LIMIT';
const KEY_TTL = 'THROTTLER:TTL';

describe('DossiersPublicController — rate limits des routes anonymes', () => {
  function lireThrottle(
    method: string,
    name = 'default',
  ): { limit: number; ttl: number } {
    const handler = (
      DossiersPublicController.prototype as unknown as Record<string, unknown>
    )[method];
    const limit = Reflect.getMetadata(KEY_LIMIT + name, handler!) as
      | number
      | (() => number)
      | undefined;
    const ttl = Reflect.getMetadata(KEY_TTL + name, handler!) as
      | number
      | (() => number)
      | undefined;
    return {
      limit: typeof limit === 'function' ? limit() : (limit ?? -1),
      ttl: typeof ttl === 'function' ? ttl() : (ttl ?? -1),
    };
  }

  it('POST /:slug : 5 dépôts / 60 s — une famille remplit un dossier, pas cent', () => {
    expect(lireThrottle('deposer')).toEqual({ limit: 5, ttl: 60_000 });
  });

  it('GET /:slug/suivi : 20 requêtes / 60 s — rend le balayage de dates impraticable', () => {
    expect(lireThrottle('suivre')).toEqual({ limit: 20, ttl: 60_000 });
  });

  it('GET /:slug/campagne : 60 requêtes / 60 s — lecture non sensible mais bornée', () => {
    expect(lireThrottle('campagne')).toEqual({ limit: 60, ttl: 60_000 });
  });

  it('POST /:slug/pieces/:pieceId : 20 dépôts / 60 s — un dossier complet, c’est une dizaine de fichiers', () => {
    expect(lireThrottle('deposerPiece')).toEqual({ limit: 20, ttl: 60_000 });
  });

  it('aucune route publique ne retombe sur la limite globale de 600/min', () => {
    // Énumération du contrôleur RÉEL plutôt qu'une liste recopiée : c'est ce
    // qui fait échouer le test quand une route publique est ajoutée sans
    // limite propre — le cas qu'on veut attraper.
    const routes = Object.getOwnPropertyNames(
      DossiersPublicController.prototype,
    ).filter((nom) => nom !== 'constructor');

    expect(routes.length).toBeGreaterThanOrEqual(4);
    for (const route of routes) {
      const { limit } = lireThrottle(route);
      expect([route, limit > 0 && limit < 600]).toEqual([route, true]);
    }
  });
});
