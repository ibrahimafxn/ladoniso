'use strict';
const assert = require('node:assert/strict');

function choisirUri(env) {
  assert.notEqual(env.NODE_ENV, 'production', 'Refus en production');
  if (env.COSSEF_DEMO_URI) return env.COSSEF_DEMO_URI;
  assert.equal(env.NODE_ENV, 'development', 'MONGO_URI réservé au développement');
  assert(env.MONGO_URI, 'MONGO_URI absent du backend');
  return env.MONGO_URI;
}

function verifierCible(env, base, catalogue) {
  if (base === 'ladoniso') {
    assert.equal(env.NODE_ENV, 'development', 'Base partagée réservée au développement');
    assert.equal(catalogue.ecoleId, '6b314d1b4635749e1c726f3b', 'Identifiant COSSEF inattendu');
    assert.equal(catalogue.slug, 'cossef');
    assert.equal(catalogue.pays, 'ML');
    assert.equal(env.MINIO_BUCKET_PHOTOS, 'ent-photos', 'Bucket de développement inattendu');
    return;
  }
  assert(env.COSSEF_DEMO_URI && /(^|[_-])(demo|test|sandbox)([_-]|$)/i.test(base),
    'Base inattendue. MONGO_URI doit cibler ladoniso ou utiliser COSSEF_DEMO_URI pour une copie dédiée.');
}
module.exports = { choisirUri, verifierCible };
