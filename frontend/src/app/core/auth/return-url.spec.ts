import { sanitizeReturnUrl } from './return-url';

describe('sanitizeReturnUrl', () => {
  it('accepte un chemin interne', () => {
    expect(sanitizeReturnUrl('/ecole-a/logiciel/messages/42')).toBe(
      '/ecole-a/logiciel/messages/42',
    );
  });

  it('conserve la query string et le fragment', () => {
    expect(sanitizeReturnUrl('/ecole-a/logiciel/eleves?section=cp1#haut')).toBe(
      '/ecole-a/logiciel/eleves?section=cp1#haut',
    );
  });

  it('renvoie null si absent', () => {
    expect(sanitizeReturnUrl(null)).toBeNull();
    expect(sanitizeReturnUrl(undefined)).toBeNull();
    expect(sanitizeReturnUrl('')).toBeNull();
  });

  // ── Open redirect ────────────────────────────────────────────────────────
  // Le paramètre vient de l'URL : un lien `…/login?returnUrl=…` transformerait
  // notre écran de connexion en tremplin de phishing s'il acceptait un domaine
  // externe.
  it('REFUSE une URL absolue vers un domaine externe', () => {
    expect(sanitizeReturnUrl('https://evil.example/phishing')).toBeNull();
    expect(sanitizeReturnUrl('http://evil.example')).toBeNull();
  });

  it('REFUSE une URL protocol-relative (//evil.example)', () => {
    expect(sanitizeReturnUrl('//evil.example/phishing')).toBeNull();
  });

  it('REFUSE la variante antislash (/\\evil.example)', () => {
    expect(sanitizeReturnUrl('/\\evil.example')).toBeNull();
  });

  it('REFUSE un pseudo-schéma javascript:', () => {
    expect(sanitizeReturnUrl('javascript:alert(1)')).toBeNull();
  });

  it('REFUSE une cible qui reboucle sur la page de connexion', () => {
    expect(sanitizeReturnUrl('/login')).toBeNull();
    expect(sanitizeReturnUrl('/login/ecole-a')).toBeNull();
  });
});
