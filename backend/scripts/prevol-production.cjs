'use strict';
// Réutilise les règles Nest sans démarrer le serveur ni ouvrir de connexion.
const { productionConfigErrors } = require('../dist/config/production-config');
const errors = productionConfigErrors({ ...process.env, NODE_ENV: 'production' });
if (errors.length) {
  console.error('Configuration refusée :');
  for (const error of errors) console.error('- ' + error);
  process.exitCode = 1;
} else {
  console.log('Configuration conforme aux contrôles statiques. Aucun service externe contacté.');
}
