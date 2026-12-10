// Les utilitaires CommonJS utilisent la meme source que le backend TypeScript.
const { resolve } = require('node:path');
require('ts-node').register({
  transpileOnly: true,
  project: resolve(__dirname, '../tsconfig.json'),
});
require('../src/config/application-env').loadApplicationEnv(resolve(__dirname, '..'));
