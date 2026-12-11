/**
 * Seed des comptes fonctionnels institutionnels MENANET.
 *
 * Usage :
 *   INSTITUTIONAL_DEMO_PASSWORD='...' npx ts-node -r tsconfig-paths/register scripts/seed-institutional-users.ts
 *
 * Si INSTITUTIONAL_DEMO_PASSWORD est absent, un mot de passe temporaire est
 * généré et affiché. À ne pas utiliser pour des comptes officiels nominatifs.
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { hash } from 'bcryptjs';
import {
  INSTITUTIONAL_PROFILES,
  InstitutionalProfile,
} from '../src/institutionnel/institutional-profiles.const';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const password =
  process.env.INSTITUTIONAL_DEMO_PASSWORD ??
  `Doniso-${randomUUID().slice(0, 12)}!`;

if (process.env.NODE_ENV === 'production') {
  console.error(
    '⛔ Refus d’exécution : seed institutionnel interdit en production.',
  );
  process.exit(1);
}

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, lowercase: true, trim: true },
    passwordHash: String,
    roles: [String],
    ecoleId: { type: String, default: null },
    nom: String,
    prenom: String,
    mfaSecret: { type: String, default: null },
    telephone: { type: String, default: null },
    smsOptIn: { type: Boolean, default: false },
    scopeIepp: { type: String, default: null },
    scopeRegion: { type: String, default: null },
    institutionalProfileCode: { type: String, default: null },
    isDemo: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'users' },
);

const User = mongoose.model('SeedInstitutionalUser', UserSchema);

function slug(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function demoAccounts(profile: InstitutionalProfile) {
  if (profile.code !== 'DREN') {
    return [
      {
        email: profile.emailDemo,
        role: profile.role,
        profileCode: profile.code,
        scopeRegion: null,
        nom: profile.code,
        prenom: 'Compte demo',
      },
    ];
  }
  return ['Abidjan 1', 'Bouaké 1', 'Yamoussoukro'].map((region) => ({
    email: `dren.${slug(region)}@doniso.demo`,
    role: profile.role,
    profileCode: profile.code,
    scopeRegion: region,
    nom: `DREN ${region}`,
    prenom: 'Compte demo',
  }));
}

async function main() {
  await mongoose.connect(MONGO_URI);
  const passwordHash = await hash(password, 12);
  const accounts = INSTITUTIONAL_PROFILES.flatMap(demoAccounts);

  for (const account of accounts) {
    await User.updateOne(
      { email: account.email, ecoleId: null },
      {
        $set: {
          passwordHash,
          roles: [account.role],
          ecoleId: null,
          nom: account.nom,
          prenom: account.prenom,
          telephone: null,
          smsOptIn: false,
          scopeIepp: null,
          scopeRegion: account.scopeRegion,
          institutionalProfileCode: account.profileCode,
          isDemo: true,
        },
      },
      { upsert: true },
    );
  }

  console.log(
    `✅ ${accounts.length} comptes institutionnels demo synchronisés.`,
  );
  console.log(`🔑 Mot de passe demo: ${password}`);
  console.log(
    accounts.map((a) => `   - ${a.email} (${a.profileCode})`).join('\n'),
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
