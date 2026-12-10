/**
 * Script de seed — crée le premier compte ADMIN
 * Usage : npx ts-node -r tsconfig-paths/register scripts/seed-admin.ts
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose from 'mongoose';
import { hash } from 'bcryptjs';
import { requireSeedPassword } from './lib/seed-credentials';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    roles: { type: [String], default: ['ADMIN'] },
    ecoleId: { type: String, required: true },
    mfaSecret: { type: String, default: null },
  },
  { timestamps: true },
);

const UserModel = mongoose.model('User', UserSchema);

async function seed() {
  await mongoose.connect(MONGO_URI);
  console.log('Connecté à MongoDB');

  const email = 'admin@ecole.ci';
  // SEC-FIX : mot de passe lu depuis l'environnement (jamais versionné).
  const password = requireSeedPassword('ADMIN_SEED_PASSWORD');
  const ecoleId = '65f0000000000000000ec01e'; // ObjectId 24 hex valide

  const exists = await UserModel.findOne({ email });
  if (exists) {
    console.log(`Compte ${email} déjà existant — rien à faire.`);
    await mongoose.disconnect();
    return;
  }

  const passwordHash = await hash(password, 12);
  await UserModel.create({
    email,
    passwordHash,
    roles: ['ADMIN'],
    ecoleId,
    mfaSecret: null,
  });

  console.log('✅ Compte admin créé :');
  console.log(`   Email    : ${email}`);
  console.log('   Mot de passe : défini via ADMIN_SEED_PASSWORD');
  console.log(`   ecoleId  : ${ecoleId}`);
  console.log('→ Changez le mot de passe après la première connexion.');

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
