// Après npm run build : vérifie la vraie bibliothèque et les méthodes compilées,
// sans réseau, sans base de données et sans secrets utilisateur.
const assert = require('node:assert/strict');
const { generateSync, verifySync } = require('otplib');
const { AuthService } = require('../dist/auth/auth.service');
const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const valid = generateSync({ secret });
let invalid = valid;
for (let i = 0; i < 10; i++) {
  const candidate = i + valid.slice(1);
  if (!verifySync({ secret, token: candidate }).valid) {
    invalid = candidate;
    break;
  }
}
assert.notEqual(invalid, valid);
const expired = generateSync({
  secret,
  epoch: Math.floor(Date.now() / 1000) - 300,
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
  for (const code of [invalid, expired, '12345', 'abcdef', '1234567']) {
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
  await service.activateMfa('offline-test', valid);
  await service.disableMfa('offline-test', valid);
  await service.verifyMfaForUser('offline-test', { totp_code: valid });
  assert.equal(updates, 2);
  assert.equal(tokens, 1);
  console.log(
    'TOTP réel : codes incorrects, expirés et malformés refusés ; code valide accepté sur les 4 parcours. Aucune base modifiée.',
  );
})().catch(() => {
  console.error('Échec de la vérification TOTP réelle.');
  process.exitCode = 1;
});
