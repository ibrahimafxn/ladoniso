// Exécution après compilation. Base et serveurs éphémères ; aucun .env privé lu.
process.env.NODE_ENV = 'test';
Object.assign(process.env, {
  JWT_SECRET: 'mfa-e2e-fixture-secret-at-least-32-characters',
  ENCRYPTION_KEY: 'ab'.repeat(32),
  REDIS_ENABLED: 'false',
  SMS_ENABLED: 'false',
  FCM_ENABLED: 'false',
  WEB_PUSH_ENABLED: 'false',
  SUPERVISION_ENV_ACCOUNT_ENABLED: 'false',
  SUPERVISION_MFA_REQUIRED: 'true',
  MINIO_ENDPOINT: 'localhost',
  MINIO_PORT: '9000',
  MINIO_USE_SSL: 'false',
  MINIO_ACCESS_KEY: 'fixture',
  MINIO_SECRET_KEY: 'fixture-secret',
  MINIO_BUCKET_PHOTOS: 'fixture',
});
require('reflect-metadata');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const { getModelToken } = require('@nestjs/mongoose');
const { getStorageToken } = require('@nestjs/throttler');
const { hash } = require('bcryptjs');
const { generateSync, verifySync } = require('otplib');
const request = require('supertest');
const build = process.env.DONISO_TOTP_BUILD_DIR || '../dist';
const { AppModule } = require(build + '/app.module');
const { UploadService } = require(build + '/upload/upload.service');
const { MailService } = require(build + '/mail/mail.service');
const { MfaSecurityService } = require(build + '/auth/mfa-security.service');
const { AuthService } = require(build + '/auth/auth.service');
const { JwtService } = require('@nestjs/jwt');
const { JwtStrategy } = require(build + '/auth/strategies/jwt.strategy');
const { verifyWsAccessToken } = require(build + '/auth/ws-token.util');
const password = 'Synthetic-MFA-fixture-Password-2026';
const legacySecret = 'JBSWY3DPEHPK3PXP';
let app, mongo;
function invalidCode(secret) {
  for (let i = 0; i < 100; i++) {
    const code = String(i).padStart(6, '0');
    if (!verifySync({ secret, token: code, epochTolerance: 30 }).valid)
      return code;
  }
  throw Error('Invalid fixture generation failed');
}
(async () => {
  mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  process.env.MONGO_URI = mongo.getUri();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(UploadService)
    .useValue({ onModuleInit: async () => {} })
    .overrideProvider(MailService)
    .useValue({ onModuleInit: async () => {} })
    // La limitation des tentatives est couverte séparément ; ce scénario enchaîne plusieurs comptes sur la même IP.
    .overrideProvider(getStorageToken())
    .useValue({
      increment: async () => ({
        totalHits: 1,
        timeToExpire: 60,
        isBlocked: false,
        timeToBlockExpire: 0,
      }),
    })
    .compile();
  app = module.createNestApplication({ logger: false });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  const users = module.get(getModelToken('User'));
  const schools = module.get(getModelToken('School'));
  const passwordHash = await hash(password, 4);
  const legacy = await users.create({
    email: 'legacy@example.invalid',
    passwordHash,
    roles: ['SUPER_ADMIN'],
    mfaEnabled: true,
    mfaSecret: legacySecret,
  });
  const schoolA = await schools.create({
    nom: 'MFA A',
    slug: 'mfa-a',
    ville: 'Abidjan',
    adminEmail: 'a@example.invalid',
    typeEtablissement: 'primaire',
    statut: 'active',
  });
  const schoolB = await schools.create({
    nom: 'MFA B',
    slug: 'mfa-b',
    ville: 'Abidjan',
    adminEmail: 'b@example.invalid',
    typeEtablissement: 'primaire',
    statut: 'active',
  });
  const owner = await users.create({
    email: 'owner@example.invalid',
    passwordHash,
    roles: ['SUPER_ADMIN'],
  });
  const adminA = await users.create({
    email: 'a@example.invalid',
    passwordHash,
    roles: ['ADMIN'],
    ecoleId: String(schoolA._id),
  });
  const adminB = await users.create({
    email: 'b@example.invalid',
    passwordHash,
    roles: ['ADMIN'],
    ecoleId: String(schoolB._id),
  });
  await app.init();
  const security = module.get(MfaSecurityService);
  const migrated = await users.findById(legacy._id);
  assert.match(migrated.mfaSecret, /^mfa:v1:/);
  assert.equal(
    security.reveal(String(legacy._id), migrated.mfaSecret),
    legacySecret,
  );
  const server = app.getHttpServer();
  const login = async (email) => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password });
    assert.equal(
      response.status,
      200,
      'Password login must succeed for synthetic account',
    );
    return response.body;
  };
  const pending = await login(owner.email);
  const enroll = await request(server)
    .post('/api/v1/auth/mfa/enroll')
    .auth(pending.access_token, { type: 'bearer' })
    .send({})
    .expect(200);
  assert.equal(enroll.headers['cache-control'], 'no-store');
  const uri = new URL(enroll.body.otpauthUrl);
  const secret = uri.searchParams.get('secret');
  assert.equal(uri.searchParams.get('issuer'), 'Doniso');
  assert.equal(secret, enroll.body.manualKey);
  assert.notEqual(secret, legacySecret);
  const storedPending = (await users.findById(owner._id)).pendingMfaSecret;
  assert.match(storedPending, /^mfa:v1:/);
  assert.equal(storedPending.includes(secret), false);
  assert.throws(() => security.reveal(String(adminA._id), storedPending));
  const secondEnroll = await request(server)
    .post('/api/v1/auth/mfa/enroll')
    .auth(pending.access_token, { type: 'bearer' })
    .send({})
    .expect(200);
  assert.equal(secondEnroll.body.manualKey, secret);
  await request(server)
    .post('/api/v1/auth/mfa/activate')
    .auth(pending.access_token, { type: 'bearer' })
    .send({ code: invalidCode(secret) })
    .expect(400);
  await request(server)
    .post('/api/v1/auth/mfa/activate')
    .auth(pending.access_token, { type: 'bearer' })
    .send({ code: 'abcdef' })
    .expect(400);
  const activated = await request(server)
    .post('/api/v1/auth/mfa/activate')
    .auth(pending.access_token, { type: 'bearer' })
    .send({ code: generateSync({ secret }) })
    .expect(200);
  assert.equal(activated.body.recoveryCodes.length, 10);
  const stored = await users.findById(owner._id);
  assert.match(stored.mfaSecret, /^mfa:v1:/);
  assert.equal(stored.pendingMfaSecret ?? null, null);
  assert.equal(stored.mfaRecoveryHashes.length, 10);
  assert.equal(
    JSON.stringify(stored).includes(activated.body.recoveryCodes[0]),
    false,
  );
  // La révocation globale utilise un cutoff en millisecondes et les JWT un iat en secondes.
  await delay(1100);
  const challenge = await login(owner.email);
  const status = await request(server)
    .get('/api/v1/auth/mfa/status')
    .auth(challenge.access_token, { type: 'bearer' })
    .expect(200);
  assert.equal(status.body.enabled, true);
  await request(server)
    .post('/api/v1/auth/mfa/enroll')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({})
    .expect(403);
  await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({ totp_code: invalidCode(secret) })
    .expect(400);
  const verified = await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({
      totp_code: generateSync({ secret }),
      refresh_token: challenge.refresh_token,
    })
    .expect(200);
  assert.equal(
    module.get(JwtService).decode(verified.body.access_token).mfa_verified,
    true,
  );
  const code = activated.body.recoveryCodes[0];
  const recovered = await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({ recovery_code: code })
    .expect(200);
  assert.equal(
    module.get(JwtService).decode(recovered.body.access_token).mfa_verified,
    true,
  );
  await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({ recovery_code: code })
    .expect(401);
  const legacyChallenge = await login(legacy.email);
  await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(legacyChallenge.access_token, { type: 'bearer' })
    .send({ recovery_code: activated.body.recoveryCodes[1] })
    .expect(401);
  const concurrent = await Promise.allSettled([
    security.consumeRecoveryCode(
      String(owner._id),
      activated.body.recoveryCodes[2],
    ),
    security.consumeRecoveryCode(
      String(owner._id),
      activated.body.recoveryCodes[2],
    ),
  ]);
  assert.equal(
    concurrent.filter((value) => value.status === 'fulfilled').length,
    1,
  );
  const regenerated = await request(server)
    .post('/api/v1/auth/mfa/recovery-codes')
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ code: generateSync({ secret }) })
    .expect(200);
  assert.equal(regenerated.body.recoveryCodes.length, 10);
  await request(server)
    .post('/api/v1/auth/mfa/verify')
    .auth(challenge.access_token, { type: 'bearer' })
    .send({ recovery_code: activated.body.recoveryCodes[3] })
    .expect(401);
  const tokenA = await login(adminA.email),
    tokenB = await login(adminB.email);
  await request(server)
    .get('/api/v1/auth/mfa/status')
    .auth(tokenA.access_token, { type: 'bearer' })
    .expect(200);
  await request(server)
    .patch('/api/v1/schools/' + schoolA._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ mfaRequiredRoles: ['ADMIN', 'DIRECTEUR'] })
    .expect(200);
  const support = await request(server)
    .post('/api/v1/auth/impersonate/' + schoolA._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ readOnly: true, motif: 'Vérification synthétique du support MFA' })
    .expect(200);
  await request(server)
    .get('/api/v1/schools/mon-ecole')
    .auth(support.body.access_token, { type: 'bearer' })
    .expect(200);
  await request(server)
    .patch('/api/v1/schools/mon-ecole')
    .auth(support.body.access_token, { type: 'bearer' })
    .send({ nom: 'Forbidden support write' })
    .expect(403);
  const strategy = module.get(JwtStrategy),
    jwt = module.get(JwtService);
  const policyA = await strategy.validate(jwt.decode(tokenA.access_token));
  assert.equal(policyA.mfaRequired, true);
  assert.equal(policyA.mfaSetupRequired, true);
  assert.equal(policyA.mfaVerified, false);
  assert.equal(
    await verifyWsAccessToken(
      jwt,
      process.env.JWT_SECRET,
      strategy,
      tokenA.access_token,
    ),
    null,
  );
  const policyB = await strategy.validate(jwt.decode(tokenB.access_token));
  assert.equal(policyB.mfaRequired, false);
  const freshA = await login(adminA.email);
  assert.equal(jwt.decode(freshA.access_token).mfa_setup_required, true);
  await request(server)
    .post('/api/v1/auth/mfa/disable')
    .auth(freshA.access_token, { type: 'bearer' })
    .send({ code: '123456' })
    .expect(403);
  await request(server)
    .patch('/api/v1/schools/' + schoolB._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ mfaRequiredRoles: ['SUPER_ADMIN'] })
    .expect(400);
  // Un directeur/administrateur ne peut abaisser la politique par les paramètres de son école.
  await request(server)
    .patch('/api/v1/schools/mon-ecole')
    .auth(tokenB.access_token, { type: 'bearer' })
    .send({ mfaRequiredRoles: [] })
    .expect(400);
  await request(server)
    .get('/api/v1/schools/mon-ecole')
    .auth(tokenA.access_token, { type: 'bearer' })
    .expect(403);
  await request(server)
    .get('/api/v1/schools/mon-ecole')
    .auth(tokenB.access_token, { type: 'bearer' })
    .expect(200);
  await request(server)
    .patch('/api/v1/schools/' + schoolA._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ nom: 'Clair de Lune' })
    .expect(200);
  assert.equal((await schools.findById(schoolA._id)).slug, 'mfa-a');
  await request(server)
    .patch('/api/v1/schools/' + schoolA._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ slug: 'clair-de-lune' })
    .expect(200);
  await request(server)
    .get('/api/v1/schools/public/by-slug/clair-de-lune/login-branding')
    .expect(200);
  await request(server)
    .get('/api/v1/schools/public/by-slug/mfa-a/login-branding')
    .expect(404);
  await request(server)
    .patch('/api/v1/schools/' + schoolB._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ slug: 'clair-de-lune' })
    .expect(409);
  await request(server)
    .patch('/api/v1/schools/' + schoolB._id)
    .auth(verified.body.access_token, { type: 'bearer' })
    .send({ slug: 'login' })
    .expect(400);
  await request(server)
    .patch('/api/v1/schools/mon-ecole')
    .auth(tokenB.access_token, { type: 'bearer' })
    .send({ slug: 'forged-link' })
    .expect(400);
  const slugRace = await Promise.all(
    [schoolA, schoolB].map((school) =>
      request(server)
        .patch('/api/v1/schools/' + school._id)
        .auth(verified.body.access_token, { type: 'bearer' })
        .send({ slug: 'shared-portal' }),
    ),
  );
  assert.deepEqual(
    slugRace.map((response) => response.status).sort(),
    [200, 409],
  );
  assert.equal(
    (await module.get(AuthService).getMfaStatus(String(adminA._id))).mandatory,
    true,
  );
  console.log(
    'MFA E2E réel : enrôlement stable, activation TOTP, clés chiffrées, migration, connexion, secours à usage unique et concurrence, régénération, politique par école HTTP/WebSocket, isolation et édition concurrente des slugs : OK.',
  );
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (app) {
      await delay(50);
      await app.close();
    }
    if (mongo) await mongo.stop();
  });
