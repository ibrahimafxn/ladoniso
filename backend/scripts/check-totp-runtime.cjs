// Après npm run build : vérifie la vraie bibliothèque et les méthodes compilées,
// sans réseau, sans base de données et sans secrets utilisateur.
const assert = require('node:assert/strict');
const { generateSync, verifySync } = require('otplib');
const { AuthService } = require('../dist/auth/auth.service');
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
// Horloge figée pour tester les limites de fenêtre sans course au changement de code.
const epoch = 1700000015;
Date.now = () => epoch * 1000;
assert.equal(generateSync({ secret, epoch: 59, digits: 8 }), '94287082');
const valid = generateSync({ secret, epoch });
let invalid = valid;
for (let i = 0; i < 10; i++) {
  const candidate = i + valid.slice(1);
  if (
    !verifySync({ secret, token: candidate, epoch, epochTolerance: 30 }).valid
  ) {
    invalid = candidate;
    break;
  }
}
assert.notEqual(invalid, valid);
const expired = generateSync({
  secret,
  epoch: epoch - 300,
});
const service = Object.create(AuthService.prototype);
let updates = 0;
let tokens = 0;
service.userModel = {
  findById: async () => ({
    roles: ['ADMIN'],
    mfaSecret: secret,
    pendingMfaSecret: secret,
    mfaEnabled: true,
  }),
  updateOne: async () => {
    updates++;
  },
};
service.issueTokens = async () => {
  tokens++;
  return {};
};
service.revokePresentedRefreshToken = async () => {};
(async () => {
  const tooOld = generateSync({ secret, epoch: epoch - 60 });
  const tooFuture = generateSync({ secret, epoch: epoch + 60 });
  for (const code of [
    invalid,
    expired,
    tooOld,
    tooFuture,
    '12345',
    'abcdef',
    '1234567',
  ]) {
    assert.throws(() => service.verifyTotp({ totp_code: code }, secret));
    await assert.rejects(() => service.activateMfa('offline-test', code));
    await assert.rejects(() => service.disableMfa('offline-test', code));
    await assert.rejects(() =>
      service.verifyMfaForUser('offline-test', { totp_code: code }),
    );
  }
  assert.equal(updates, 0);
  assert.equal(tokens, 0);
  assert.equal(
    service.verifyTotp({ totp_code: valid }, secret).mfaVerified,
    true,
  );
  for (const offset of [-30, 30]) {
    const adjacent = generateSync({ secret, epoch: epoch + offset });
    assert.equal(
      service.verifyTotp({ totp_code: adjacent }, secret).mfaVerified,
      true,
    );
  }
  await service.activateMfa('offline-test', valid);
  await service.disableMfa('offline-test', valid);
  await service.verifyMfaForUser('offline-test', { totp_code: valid });
  assert.equal(updates, 2);
  assert.equal(tokens, 1);
  console.log(
    'TOTP réel : vecteur RFC 6238 confirmé ; codes valides à ±30 s acceptés ; codes incorrects, hors fenêtre et malformés refusés sur les 4 parcours. Aucune base modifiée.',
  );
})().catch(() => {
  console.error('Échec de la vérification TOTP réelle.');
  process.exitCode = 1;
});
