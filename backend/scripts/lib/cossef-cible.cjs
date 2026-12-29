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

// La direction métier accepte les deux rôles de l’école, jamais un administrateur global.
function choisirDirection(comptes, ecoleId, rolandId) {
  const locaux = comptes.filter(u => String(u.ecoleId) === String(ecoleId) &&
    String(u._id) !== String(rolandId) && Array.isArray(u.roles) && !u.roles.includes('SUPER_ADMIN'));
  for (const role of ['DIRECTEUR', 'ADMIN']) {
    const compte = locaux.find(u => u.roles.includes(role));
    if (compte) return { _id: compte._id, role };
  }
  throw new Error('COSSEF : aucun DIRECTEUR ou ADMIN local distinct de Roland. Vérifier le rattachement du compte de direction à cette école.');
}
module.exports = { choisirUri, verifierCible, choisirDirection };

// La campagne du scénario ne doit jamais ouvrir le formulaire public.
function planCampagne(campagne, idDemo, sourceDemo) {
  if (!campagne) return { campagneId:idDemo, piecesRequises:{}, campagneDemo:true };
  const campagneDemo = campagne.sourceDemo === sourceDemo;
  if (campagneDemo) {
    assert.equal(String(campagne._id),String(idDemo),'Campagne de démo inattendue');
    assert(campagne.isSynthetic && campagne.ouverte === false,'Campagne de démo modifiée');
  }
  return { campagneId:campagne._id, piecesRequises:campagne.piecesRequises ?? {}, campagneDemo };
}
module.exports.planCampagne = planCampagne;
