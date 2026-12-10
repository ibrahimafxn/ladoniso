/**
 * Seed SANTÉ / PAI — ECOLE JIN-A SCHOOL (démo présentation).
 *
 * Complète les fiches élèves avec des données de santé (allergies, pathologies,
 * traitements — chiffrées AES-256) et des marqueurs de vulnérabilité / PAI
 * (aménagements pédagogiques, handicap, risque de décrochage, prise en charge).
 * Met à jour un sous-ensemble déterministe des élèves démo ; rejouable.
 *
 * Prérequis : seed:jin-a-presentation. Usage : npm run seed:jin-a-sante -- [--dry-run]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import * as crypto from 'crypto';

if (process.env.NODE_ENV === 'production') {
  console.error('⛔  Refus : NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ECOLE_ID = '3910186be57d405a3ee757b3';
const dryRun = process.argv.includes('--dry-run');

let seed = 777001;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(a: T[]): T => a[Math.floor(rand() * a.length)];

function encrypt(value: string): string | null {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(raw, 'hex'), iv, { authTagLength: 16 });
  const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), enc.toString('hex')].join(':');
}

const ALLERGIES = ['Arachides et fruits à coque', 'Lait de vache', 'Œufs', 'Gluten', 'Pollen / rhinite'];
const PATHOS = ['Asthme léger', 'Drépanocytose (suivi)', 'Épilepsie stabilisée', 'Diabète type 1'];
const TRAITEMENTS = ['Ventoline en cas de crise', 'Suivi médical trimestriel', 'Régime sans allergène strict', 'Traitement quotidien matin'];
const MEDECINS = ['Dr Koné — +225 07 07 12 34 56', 'Dr Traoré — +225 01 02 03 04 05', 'Cabinet Angré — +225 27 22 44 55 66'];
const TYPES_HANDICAP = ['moteur', 'visuel', 'auditif', 'langage'];

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const ecoleObjId = new Types.ObjectId(ECOLE_ID);
  const Eleve = mongoose.model('SanteEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));

  const eleves = await Eleve.find({ ecoleId: ecoleObjId, actif: true }).select({ _id: 1 }).lean<any[]>();
  if (eleves.length === 0) throw new Error('Aucun élève. Lance d’abord seed:jin-a-presentation.');

  const now = new Date();
  const ops: any[] = [];
  const stats = { sante: 0, pai: 0, handicap: 0, decrochage: 0, social: 0 };

  for (const el of eleves) {
    const set: Record<string, any> = {};
    const r = rand();

    // ~14 % : dossier santé (allergie/patho/traitement, chiffré)
    if (r < 0.14) {
      set.sante = {
        allergies: encrypt(pick(ALLERGIES)),
        pathologies: rand() < 0.5 ? encrypt(pick(PATHOS)) : null,
        traitements: encrypt(pick(TRAITEMENTS)),
        medecinContact: encrypt(pick(MEDECINS)),
        updatedAt: now,
      };
      stats.sante++;
    }

    const vuln: Record<string, any> = {
      situationHandicap: false, typeHandicap: null, amenagementRequis: false,
      orphelin: 'non', deplaceInterne: false, enfantRefugie: false,
      risqueDecrochage: 'aucun', priseEnChargeSociale: false, observations: null, miseAJour: now,
    };
    let touched = false;

    if (r < 0.08) { // PAI (aménagements) — souvent lié au dossier santé
      vuln.amenagementRequis = true;
      vuln.observations = 'PAI : aménagements (temps majoré, trousse de secours en classe).';
      stats.pai++; touched = true;
    }
    if (rand() < 0.05) { // handicap
      vuln.situationHandicap = true;
      vuln.typeHandicap = pick(TYPES_HANDICAP);
      vuln.amenagementRequis = true;
      stats.handicap++; touched = true;
    }
    const rd = rand();
    if (rd < 0.05) { vuln.risqueDecrochage = 'eleve'; stats.decrochage++; touched = true; }
    else if (rd < 0.18) { vuln.risqueDecrochage = 'surveille'; stats.decrochage++; touched = true; }
    if (rand() < 0.2) { vuln.priseEnChargeSociale = true; stats.social++; touched = true; }
    if (rand() < 0.06) { vuln.orphelin = rand() < 0.3 ? 'total' : 'partiel'; touched = true; }

    if (touched) set.vulnerabilite = vuln;

    if (Object.keys(set).length > 0) {
      ops.push({ updateOne: { filter: { _id: el._id }, update: { $set: set } } });
    }
  }

  if (!dryRun && ops.length > 0) {
    for (let i = 0; i < ops.length; i += 1000) await (Eleve as any).bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  }

  console.log(`Seed santé/PAI JIN-A${dryRun ? '  (dry-run)' : ''}`);
  console.log(`  Élèves mis à jour : ${ops.length} / ${eleves.length}`);
  console.log(`  Dossiers santé    : ${stats.sante}`);
  console.log(`  PAI (aménagements): ${stats.pai}`);
  console.log(`  Situation handicap: ${stats.handicap}`);
  console.log(`  Risque décrochage : ${stats.decrochage}`);
  console.log(`  Prise en charge   : ${stats.social}`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('Seed JIN-A santé — échec :', e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
