import { messageErreurApi } from './message-erreur';

/**
 * Ce qui se joue ici : qu'un refus du serveur ARRIVE à l'écran. Un
 * enregistrement rejeté qui n'affiche rien passe pour un enregistrement
 * silencieux — l'utilisateur croit avoir sauvegardé.
 */
describe('messageErreurApi', () => {
  it('rend le message métier tel quel', () => {
    expect(
      messageErreurApi({ error: { message: 'Campagne déjà close.' } }, 'défaut'),
    ).toBe('Campagne déjà close.');
  });

  it('rend une erreur de validation unique', () => {
    // NestJS renvoie un TABLEAU pour les refus de validation.
    expect(
      messageErreurApi(
        { error: { message: ['property fraisInscription should not exist'] } },
        'défaut',
      ),
    ).toBe('property fraisInscription should not exist');
  });

  it('assemble plusieurs erreurs de validation en une phrase lisible', () => {
    expect(
      messageErreurApi(
        { error: { message: ['anneeScol invalide', 'montant négatif'] } },
        'défaut',
      ),
    ).toBe('anneeScol invalide · montant négatif');
  });

  it('retombe sur le message par défaut quand le serveur ne dit rien', () => {
    expect(messageErreurApi({}, 'défaut')).toBe('défaut');
    expect(messageErreurApi(null, 'défaut')).toBe('défaut');
    expect(messageErreurApi({ error: { message: '   ' } }, 'défaut')).toBe('défaut');
    expect(messageErreurApi({ error: { message: [] } }, 'défaut')).toBe('défaut');
  });
});
