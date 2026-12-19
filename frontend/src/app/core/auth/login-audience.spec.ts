import { loginAudience, schoolLoginParams } from './login-audience';
describe('Choix du portail école', () => {
  it('utilise le personnel par défaut', () => {
    for (const value of [null, '', 'institution', 'inconnu'])
      expect(loginAudience(value)).toBe('institution');
  });
  it('conserve les liens historiques explicites', () => {
    for (const value of ['family', 'parent', 'parents', 'eleve', 'student'])
      expect(loginAudience(value)).toBe('family');
  });
  it('distingue inscription individuelle, instruction et journal de direction', () => {
    for (const path of [
      'inscription',
      'mon-dossier/1',
      'parent/dashboard',
      'journal-de-vie',
      'mes-droits',
    ]) {
      const returnUrl = '/test/logiciel/' + path;
      expect(schoolLoginParams(null, returnUrl)).toEqual({ audience: 'family', returnUrl });
    }
    for (const path of ['inscriptions', 'inscriptions/1', 'dashboard', 'journal']) {
      const returnUrl = '/test/logiciel/' + path;
      expect(schoolLoginParams('family', returnUrl)).toEqual({ returnUrl });
    }
    expect(schoolLoginParams('institution', '/test/logiciel/inscription')).toEqual({
      returnUrl: '/test/logiciel/inscription',
    });
  });
  it('applique les rôles déclarés aux nouvelles pages et aux liens partagés', () => {
    const routes = [
      {
        path: ':schoolSlug/logiciel',
        children: [
          { path: 'suivi/:id', data: { roles: ['PARENT'] } },
          { path: 'pilotage-test', data: { roles: ['DIRECTEUR'] } },
          { path: 'messages', data: { roles: ['PARENT', 'DIRECTEUR'] } },
        ],
      },
    ];
    expect(schoolLoginParams(null, '/demo/logiciel/suivi/2', routes)['audience']).toBe('family');
    expect(
      schoolLoginParams('family', '/demo/logiciel/pilotage-test', routes)['audience'],
    ).toBeUndefined();
    expect(schoolLoginParams('family', '/demo/logiciel/messages', routes)['audience']).toBe(
      'family',
    );
  });
  it('écarte les retours externes', () =>
    expect(schoolLoginParams(null, 'https://example.invalid')).toEqual({}));
});
