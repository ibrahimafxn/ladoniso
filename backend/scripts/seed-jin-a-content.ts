/**
 * Seed CONTENU chronologique — ECOLE JIN-A SCHOOL (démo présentation).
 *
 * Étape 2/2 : remplit ~2 mois de jours d'école (finissant aujourd'hui) :
 *   présences, cantine (menus + repas/humeur), évaluations (notes),
 *   acquis (maternelle/primaire) et messagerie école↔famille (chiffrée).
 *
 * Prérequis : seed:jin-a-presentation (élèves, parents, enseignants).
 * Idempotent : purge son propre périmètre (sourceDemo = MARKER) avant réinsertion.
 *
 * Usage : npm run seed:jin-a-content -- [--semaines=8] [--dry-run]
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
const ANNEE_SCOL = '2026-2027';
const MARKER = 'jin-a-content';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const nbSemaines = Number(args.find((a) => a.startsWith('--semaines='))?.split('=')[1] ?? 8);

const loose = (name: string, collection: string) =>
  mongoose.model(name, new mongoose.Schema({}, { collection, strict: false }));
type LeanDoc = Record<string, any> & { _id: Types.ObjectId };

// ── PRNG déterministe ────────────────────────────────────────────────────────
let seed = 424242;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(a: T[]): T => a[Math.floor(rand() * a.length)];
const round1 = (n: number) => Math.round(n * 10) / 10;

// ── Chiffrement compatible CryptoService (aes-256-gcm, iv:tag:data hex) ───────
function encrypt(value: string): string | null {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(raw, 'hex'), iv, { authTagLength: 16 });
  const enc = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), enc.toString('hex')].join(':');
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const atMidnight = (day: string) => new Date(`${day}T00:00:00.000Z`);
const atHour = (day: string, h: number) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00.000Z`);
const isWeekend = (day: string) => [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

/** Jours d'école (lun-ven) des `nbSemaines` dernières semaines, jusqu'à aujourd'hui. */
function schoolDays(): string[] {
  const days: string[] = [];
  const end = new Date();
  const cur = new Date(end);
  cur.setUTCDate(cur.getUTCDate() - nbSemaines * 7);
  while (cur <= end) {
    const d = iso(cur);
    if (!isWeekend(d)) days.push(d);
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

const CYCLE: Record<string, 'maternelle' | 'primaire' | 'secondaire'> = {
  TPS: 'maternelle', PS: 'maternelle', MS: 'maternelle', GS: 'maternelle',
  CP1: 'primaire', CP2: 'primaire', CE1: 'primaire', CE2: 'primaire', CM1: 'primaire', CM2: 'primaire',
  '6e': 'secondaire', '5e': 'secondaire', '4e': 'secondaire', '3e': 'secondaire', '2nde': 'secondaire', Tle: 'secondaire',
};
const MATIERES: Record<string, string[]> = {
  primaire: ['Français', 'Mathématiques', 'Éveil au milieu', 'Anglais'],
  secondaire: ['Français', 'Mathématiques', 'Anglais', 'Histoire-Géo', 'SVT', 'Physique-Chimie'],
};
const COMPETENCES = [
  { domaine: 'Langage', c: "Reconnaît les lettres de l'alphabet" },
  { domaine: 'Langage', c: 'Comprend une consigne simple' },
  { domaine: 'Mathématiques', c: "Dénombre jusqu'à 10" },
  { domaine: 'Mathématiques', c: 'Reconnaît les formes géométriques' },
  { domaine: 'Motricité', c: 'Tient correctement un crayon' },
  { domaine: 'Vivre ensemble', c: 'Respecte les règles de la classe' },
];
const MENUS = [
  { plat: 'Riz sauce graine', acc: 'Poisson braisé', dessert: 'Banane', score: 82 },
  { plat: 'Attiéké', acc: 'Poulet grillé', dessert: 'Orange', score: 78 },
  { plat: 'Foutou banane', acc: 'Sauce claire', dessert: 'Ananas', score: 83 },
  { plat: 'Riz gras', acc: 'Œuf dur', dessert: 'Papaye', score: 80 },
  { plat: 'Placali', acc: 'Sauce gombo poisson', dessert: 'Mangue', score: 79 },
];
const HUMEURS = ['heureux', 'heureux', 'neutre', 'fatigue'];
const REPAS = ['bien', 'bien', 'tout', 'peu'];
const SUJETS = [
  ['Point sur la semaine', "Bonjour, votre enfant a passé une bonne semaine. Participation en nette progression."],
  ['Sortie pédagogique', 'Une sortie est prévue vendredi prochain. Merci de signer l’autorisation.'],
  ['Absence signalée', "Nous avons noté une absence. N'hésitez pas à nous transmettre un justificatif."],
  ['Félicitations', 'Bravo à votre enfant pour ses résultats au dernier devoir de mathématiques.'],
  ['Réunion parents', 'La réunion parents-professeurs aura lieu samedi à 9h à l’école.'],
];
// Messages écrits par les familles à la direction (boîte de réception admin).
const SUJETS_PARENT = [
  ['Justificatif d’absence', "Bonjour Madame la Directrice, mon enfant était souffrant hier. Voici le justificatif."],
  ['Demande de rendez-vous', 'Bonjour, serait-il possible d’avoir un rendez-vous cette semaine ?'],
  ['Question cantine', 'Bonjour, mon enfant a une allergie. Pouvez-vous vérifier le menu de cette semaine ?'],
  ['Retard du matin', 'Bonjour, nous serons en retard demain matin pour raison médicale.'],
  ['Remerciements', "Merci à toute l'équipe pour l'accompagnement de notre enfant ce trimestre."],
  ['Autorisation de sortie', 'Bonjour, j’autorise ma sœur à venir chercher mon enfant vendredi.'],
];

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);
  const ecoleObjId = new Types.ObjectId(ECOLE_ID);
  const Section = loose('CtSection', 'sections');
  const Eleve = loose('CtEleve', 'eleves');
  const User = loose('CtUser', 'users');
  const Presence = loose('CtPresence', 'presences');
  const Vq = loose('CtVq', 'vie_quotidienne');
  const CantineMenu = loose('CtMenu', 'cantine_menus');
  const Evaluation = loose('CtEval', 'evaluations');
  const Acquis = loose('CtAcquis', 'acquis');
  const Message = loose('CtMessage', 'messages');

  const [sections, eleves, teachers, admin] = await Promise.all([
    Section.find({ ecoleId: ecoleObjId }).lean<LeanDoc[]>(),
    Eleve.find({ ecoleId: ecoleObjId, actif: true }).lean<LeanDoc[]>(),
    User.find({ ecoleId: ECOLE_ID, roles: 'ENSEIGNANT' }).lean<LeanDoc[]>(),
    User.findOne({ ecoleId: ECOLE_ID, roles: { $in: ['ADMIN', 'DIRECTEUR'] } }).lean<LeanDoc>(),
  ]);
  if (eleves.length === 0) throw new Error('Aucun élève. Lance d’abord seed:jin-a-presentation.');
  const sectionById = new Map(sections.map((s) => [String(s._id), s]));
  const teacherId = (i: number) => teachers[i % Math.max(1, teachers.length)]?._id ?? ecoleObjId;
  const days = schoolDays();

  // ── Menus cantine ──
  const menuDocs = days.map((day, i) => {
    const m = MENUS[i % MENUS.length];
    return {
      ecoleId: ecoleObjId, date: day, titre: `Menu du ${day}`, statut: 'publie',
      menuCantine: [m.plat, m.acc, m.dessert], platPrincipal: m.plat, accompagnement: m.acc,
      dessert: m.dessert, boisson: 'Eau', nutritionScore: m.score, actif: true, sourceDemo: MARKER,
    };
  });

  // ── Présences + vie quotidienne (cantine) ──
  const presenceOps: any[] = [];
  const vqOps: any[] = [];
  eleves.forEach((el, ei) => {
    const cantine = el.inscritCantine === true;
    days.forEach((day, di) => {
      const r = rand();
      let statut: string;
      if (r < 0.9) statut = cantine ? 'cantine' : 'present';
      else if (r < 0.96) statut = 'justifie';
      else statut = 'absent';
      presenceOps.push({
        updateOne: {
          filter: { eleveId: el._id, date: atMidnight(day), session: 'matin' },
          update: { $set: { ecoleId: ecoleObjId, eleveId: el._id, date: atMidnight(day), session: 'matin', statut, note: null, saisiPar: String(teacherId(ei)), sourceDemo: MARKER } },
          upsert: true,
        },
      });
      if (cantine && (statut === 'cantine' || statut === 'present')) {
        const m = MENUS[di % MENUS.length];
        vqOps.push({
          updateOne: {
            filter: { eleveId: el._id, date: day },
            update: { $set: { ecoleId: ecoleObjId, eleveId: el._id, date: day, repas: pick(REPAS), humeur: pick(HUMEURS), menuCantine: [m.plat, m.acc, m.dessert], platPrincipal: m.plat, auteurId: String(teacherId(ei)), sourceDemo: MARKER, updatedAt: atHour(day, 13) }, $setOnInsert: { createdAt: atHour(day, 13) } },
            upsert: true,
          },
        });
      }
    });
  });

  // ── Évaluations (primaire + secondaire) ──
  const evalDocs: LeanDoc[] = [];
  eleves.forEach((el, ei) => {
    const sec = el.sectionId ? sectionById.get(String(el.sectionId)) : null;
    const cycle = CYCLE[String(sec?.niveau ?? '')] ?? 'primaire';
    if (cycle === 'maternelle') return;
    const mats = MATIERES[cycle];
    // ~1 note par semaine et par matière (bornée), répartie sur la période
    const nbNotes = Math.min(days.length, 6);
    for (let k = 0; k < nbNotes; k++) {
      const matiere = mats[k % mats.length];
      const day = days[Math.floor((k / nbNotes) * (days.length - 1))];
      const base = 8 + rand() * 10; // 8→18
      evalDocs.push({
        _id: new Types.ObjectId(), ecoleId: ecoleObjId, eleveId: el._id, sectionId: el.sectionId,
        matiere, type: pick(['interrogation', 'devoir', 'composition']), note: round1(Math.min(20, base)),
        bareme: 20, coefficient: 1, trimestre: 'T3', anneeScol: ANNEE_SCOL, dateEval: atHour(day, 9),
        commentaire: null, saisiPar: teacherId(ei), sourceDemo: MARKER,
      });
    }
  });

  // ── Acquis (maternelle + primaire) ──
  const acquisDocs: LeanDoc[] = [];
  eleves.forEach((el, ei) => {
    const sec = el.sectionId ? sectionById.get(String(el.sectionId)) : null;
    const cycle = CYCLE[String(sec?.niveau ?? '')] ?? 'primaire';
    if (cycle === 'secondaire') return;
    for (const comp of COMPETENCES) {
      const r = rand();
      const niveau = r < 0.55 ? 'acquis' : r < 0.85 ? 'en_cours' : 'non_evalue';
      acquisDocs.push({
        _id: new Types.ObjectId(), ecoleId: ecoleObjId, eleveId: el._id, competence: comp.c,
        domaine: comp.domaine, niveau, commentaire: null, saisiPar: String(teacherId(ei)), periode: '2026-S2', sourceDemo: MARKER,
      });
    }
  });

  // ── Messagerie école ↔ famille (chiffrée) ──
  const msgDocs: LeanDoc[] = [];
  const expireAt = new Date(Date.now() + 365 * 24 * 3600 * 1000);
  let cryptoWarned = false;
  eleves.forEach((el, ei) => {
    if (rand() > 0.6) return; // ~60% des familles ont des messages
    const parentId = (el.parentIds ?? [])[0];
    if (!parentId) return;
    const nbMsg = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < nbMsg; k++) {
      const [sujet, texte] = pick(SUJETS);
      const corps = encrypt(texte);
      if (!corps) { cryptoWarned = true; continue; }
      const day = pick(days);
      msgDocs.push({
        _id: new Types.ObjectId(), ecoleId: ecoleObjId, expediteurId: teacherId(ei), destinataireId: parentId,
        sujet, corps, type: 'texte', lu: rand() > 0.5, createdAt: atHour(day, 16), expireAt, sourceDemo: MARKER,
      });
    }
  });

  // ── Messages impliquant la DIRECTION (pour la boîte du compte admin connecté) ──
  if (admin?._id) {
    const familles = eleves.filter((e) => (e.parentIds ?? [])[0]);
    // Reçus : parent → direction
    for (let i = 0; i < Math.min(30, familles.length); i++) {
      const parentId = (familles[i].parentIds ?? [])[0];
      const [sujet, texte] = pick(SUJETS_PARENT);
      const corps = encrypt(texte);
      if (!corps) { cryptoWarned = true; break; }
      msgDocs.push({
        _id: new Types.ObjectId(), ecoleId: ecoleObjId, expediteurId: parentId, destinataireId: admin._id,
        sujet, corps, type: 'texte', lu: rand() > 0.45, createdAt: atHour(pick(days), 8 + Math.floor(rand() * 9)), expireAt, sourceDemo: MARKER,
      });
    }
    // Envoyés : direction → parent ou enseignant
    for (let i = 0; i < 18; i++) {
      const toTeacher = rand() > 0.5 && teachers.length > 0;
      const dest = toTeacher ? pick(teachers)._id : (pick(familles).parentIds ?? [])[0];
      if (!dest) continue;
      const [sujet, texte] = pick(SUJETS);
      const corps = encrypt(texte);
      if (!corps) { cryptoWarned = true; break; }
      msgDocs.push({
        _id: new Types.ObjectId(), ecoleId: ecoleObjId, expediteurId: admin._id, destinataireId: dest,
        sujet, corps, type: 'texte', lu: rand() > 0.5, createdAt: atHour(pick(days), 9 + Math.floor(rand() * 7)), expireAt, sourceDemo: MARKER,
      });
    }
  }
  if (cryptoWarned) console.warn('⚠️  ENCRYPTION_KEY absente/invalide : messages ignorés.');

  const insertChunks = async (model: mongoose.Model<any>, docs: any[]) => {
    for (let i = 0; i < docs.length; i += 1000) await model.insertMany(docs.slice(i, i + 1000), { ordered: false });
  };
  const bulkChunks = async (model: mongoose.Model<any>, ops: any[]) => {
    for (let i = 0; i < ops.length; i += 1000) await model.bulkWrite(ops.slice(i, i + 1000), { ordered: false });
  };

  if (!dryRun) {
    await Promise.all([
      Presence.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Vq.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      CantineMenu.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Evaluation.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Acquis.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
      Message.deleteMany({ ecoleId: ecoleObjId, sourceDemo: MARKER }),
    ]);
    await insertChunks(CantineMenu, menuDocs);
    await bulkChunks(Presence, presenceOps);
    await bulkChunks(Vq, vqOps);
    await insertChunks(Evaluation, evalDocs);
    await insertChunks(Acquis, acquisDocs);
    await insertChunks(Message, msgDocs);
  }

  console.log(`Seed contenu JIN-A — ${nbSemaines} semaines (${days.length} jours d'école)${dryRun ? '  (dry-run)' : ''}`);
  console.log(`  Menus cantine : ${menuDocs.length}`);
  console.log(`  Présences     : ${presenceOps.length}`);
  console.log(`  Repas cantine : ${vqOps.length}`);
  console.log(`  Évaluations   : ${evalDocs.length}`);
  console.log(`  Acquis        : ${acquisDocs.length}`);
  console.log(`  Messages      : ${msgDocs.length}`);
  await mongoose.disconnect();
}

main().catch(async (e) => {
  console.error('Seed JIN-A contenu — échec :', e);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
