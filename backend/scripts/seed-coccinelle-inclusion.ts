/**
 * Seed inclusion / sante / besoins particuliers pour La Coccinelle Montessori.
 *
 * Usage:
 *   npm run seed:coccinelle-inclusion -- [ecoleId|nom_ou_partie_du_nom] [--dry-run]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';
import * as crypto from 'crypto';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const MARKER = 'coccinelle-inclusion-2025-2026';
const ANNEE_SCOL = '2025-2026';
const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--')) ?? 'coccinelle montessori';
const dryRun = args.includes('--dry-run');

const School = mongoose.model('CocciInclSchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Section = mongoose.model('CocciInclSection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const Eleve = mongoose.model('CocciInclEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const User = mongoose.model('CocciInclUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const Message = mongoose.model('CocciInclMessage', new mongoose.Schema({}, { collection: 'messages', strict: false }));
const Notification = mongoose.model('CocciInclNotification', new mongoose.Schema({}, { collection: 'notifications', strict: false }));
const Frais = mongoose.model('CocciInclFrais', new mongoose.Schema({}, { collection: 'frais', strict: false }));
const Paiement = mongoose.model('CocciInclPaiement', new mongoose.Schema({}, { collection: 'paiements', strict: false }));
const VieQuotidienne = mongoose.model('CocciInclVie', new mongoose.Schema({}, { collection: 'vie_quotidienne', strict: false }));
const Appreciation = mongoose.model('CocciInclAppreciation', new mongoose.Schema({}, { collection: 'appreciations', strict: false }));

type LeanDoc = Record<string, unknown>;

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
  enseignantId?: Types.ObjectId;
};

type EleveDoc = {
  _id: Types.ObjectId;
  prenom: string;
  nom: string;
  sectionId: Types.ObjectId;
  parentIds?: Types.ObjectId[];
  responsablesLegaux?: Array<{ prenom?: string; nom?: string; telephone?: string; email?: string }>;
};

type CaseDef = {
  niveau: string;
  typeHandicap: 'moteur' | 'visuel' | 'auditif' | 'intellectuel' | 'langage' | 'multiple' | 'autre';
  titre: string;
  allergies: string | null;
  pathologies: string;
  traitements: string;
  medecin: string;
  observations: string;
  risque: 'surveille' | 'eleve';
  priseEnChargeSociale: boolean;
  orphelin?: 'non' | 'partiel' | 'total';
  deplaceInterne?: boolean;
  enfantRefugie?: boolean;
  amenagements: string[];
};

const CASES: CaseDef[] = [
  {
    niveau: 'TPS',
    typeHandicap: 'langage',
    titre: 'Trouble du langage oral',
    allergies: null,
    pathologies: 'Retard de langage expressif, suivi orthophonique hebdomadaire.',
    traitements: 'Aucun traitement medicamenteux. Consignes: parler lentement, utiliser pictogrammes et reformulation.',
    medecin: 'Dr Akissi N Guessan - Orthophonie Abidjan - +225 07 00 00 10 01',
    observations: 'Supports visuels, consignes courtes, temps de reponse allonge.',
    risque: 'surveille',
    priseEnChargeSociale: false,
    amenagements: ['Pictogrammes routines', 'Consignes une par une', 'Reformulation par l adulte'],
  },
  {
    niveau: 'PS',
    typeHandicap: 'auditif',
    titre: 'Deficience auditive appareillee',
    allergies: null,
    pathologies: 'Hypoacousie bilaterale legere a moyenne, appareillage auditif porte en classe.',
    traitements: 'Verifier le port des appareils le matin. Placer l enfant face a l enseignant.',
    medecin: 'Service ORL CHU Treichville - +225 07 00 00 10 02',
    observations: 'Placement au premier rang, articulation visible, reduction du bruit.',
    risque: 'surveille',
    priseEnChargeSociale: true,
    amenagements: ['Premier rang', 'Consignes visuelles', 'Verification appareillage'],
  },
  {
    niveau: 'MS',
    typeHandicap: 'moteur',
    titre: 'Mobilite reduite',
    allergies: null,
    pathologies: 'Trouble moteur du membre inferieur droit, fatigabilite a la marche.',
    traitements: 'Pause motrice autorisee. Eviter les parcours longs sans accompagnement.',
    medecin: 'Dr Kouadio Yao - Reeducation fonctionnelle - +225 07 00 00 10 03',
    observations: 'Acces prioritaire, parcours adapte, chaise stable pendant les ateliers.',
    risque: 'surveille',
    priseEnChargeSociale: true,
    amenagements: ['Parcours moteur adapte', 'Temps de transition allonge', 'Place proche sortie'],
  },
  {
    niveau: 'GS',
    typeHandicap: 'visuel',
    titre: 'Basse vision',
    allergies: null,
    pathologies: 'Basse vision corrigee partiellement, fatigue visuelle en fin de matinee.',
    traitements: 'Documents agrandis, contraste fort, pause visuelle toutes les 25 minutes.',
    medecin: 'Cabinet ophtalmologie Plateau - +225 07 00 00 10 04',
    observations: 'Supports grands formats, eviter contre-jour, binome lecteur.',
    risque: 'surveille',
    priseEnChargeSociale: false,
    amenagements: ['Supports agrandis', 'Contraste renforce', 'Binome de lecture'],
  },
  {
    niveau: 'CP1',
    typeHandicap: 'intellectuel',
    titre: 'Trouble des apprentissages',
    allergies: 'Arachides: eviter partage de collation.',
    pathologies: 'Difficulte cognitive legere, lenteur dans l entree dans l ecrit.',
    traitements: 'Plan de travail simplifie, objectifs courts et evaluation orale possible.',
    medecin: 'Psychologue scolaire - +225 07 00 00 10 05',
    observations: 'Differenciation, exercices fractionnes, valorisation des reussites.',
    risque: 'eleve',
    priseEnChargeSociale: true,
    orphelin: 'partiel',
    amenagements: ['Objectifs fractionnes', 'Evaluation orale', 'Temps supplementaire'],
  },
  {
    niveau: 'CE1',
    typeHandicap: 'multiple',
    titre: 'Basse vision et trouble moteur fin',
    allergies: null,
    pathologies: 'Basse vision associee a une difficulte de motricite fine.',
    traitements: 'Police agrandie, crayon grip, reduction de copie au tableau.',
    medecin: 'Equipe mobile inclusion scolaire - +225 07 00 00 10 06',
    observations: 'Photocopies adaptees, dictée a l adulte si fatigue.',
    risque: 'surveille',
    priseEnChargeSociale: true,
    enfantRefugie: true,
    amenagements: ['Crayon adapte', 'Copie reduite', 'Supports numerises'],
  },
  {
    niveau: 'CM1',
    typeHandicap: 'auditif',
    titre: 'Deficience auditive avec lecture labiale',
    allergies: null,
    pathologies: 'Deficience auditive moyenne, lecture labiale efficace avec placement adapte.',
    traitements: 'S assurer que l eleve voit le visage de l enseignant, repeter les consignes cles.',
    medecin: 'Centre ORL Cocody - +225 07 00 00 10 07',
    observations: 'Consignes ecrites, binome de prise de notes, pas de dictée dos au tableau.',
    risque: 'surveille',
    priseEnChargeSociale: false,
    amenagements: ['Consignes ecrites', 'Lecture labiale facilitee', 'Binome notes'],
  },
  {
    niveau: 'CM2',
    typeHandicap: 'moteur',
    titre: 'Trouble moteur et fatigabilite',
    allergies: 'Penicilline signalee par la famille.',
    pathologies: 'Fatigabilite motrice, besoin de pauses et d amenagement EPS.',
    traitements: 'Dispense partielle EPS intense. Autoriser pause et hydratation.',
    medecin: 'Dr Soro Mariam - Pediatrie - +225 07 00 00 10 08',
    observations: 'Projet de passage en 6e avec dossier d amenagement a transmettre.',
    risque: 'surveille',
    priseEnChargeSociale: true,
    deplaceInterne: true,
    amenagements: ['EPS adaptee', 'Pause fatigue', 'Transmission dossier college'],
  },
];

const MESSAGE_DATES = ['2025-09-17', '2025-10-09', '2025-11-21', '2026-01-16', '2026-03-12', '2026-05-06'];

function atIso(date: string, hour = 9, minute = 0): Date {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`);
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function encrypt(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('ENCRYPTION_KEY doit etre defini pour chiffrer les donnees de sante.');
  }
  const key = Buffer.from(raw, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join(':');
}

async function resolveSchool(selector: string): Promise<any | null> {
  if (Types.ObjectId.isValid(selector)) {
    const byId = await School.findById(selector).lean().exec();
    if (byId) return byId;
  }
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return School.findOne({ nom: new RegExp(escaped, 'i') }).lean().exec();
}

async function insertManyChunked(model: mongoose.Model<any>, docs: LeanDoc[], chunkSize = 500): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    await model.insertMany(docs.slice(index, index + chunkSize), { ordered: false });
  }
}

async function upsertVieQuotidienne(docs: LeanDoc[], chunkSize = 200): Promise<void> {
  for (let index = 0; index < docs.length; index += chunkSize) {
    const operations = docs.slice(index, index + chunkSize).map((doc) => ({
      updateOne: {
        filter: { eleveId: doc.eleveId, date: doc.date },
        update: { $set: doc },
        upsert: true,
      },
    }));
    if (operations.length > 0) await VieQuotidienne.bulkWrite(operations, { ordered: false });
  }
}

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school?._id) throw new Error(`Ecole introuvable pour "${selectorArg}".`);
  const schoolId = school._id as Types.ObjectId;
  const schoolIdStr = schoolId.toString();

  const sections = await Section.find({ ecoleId: schoolId, active: true }).lean().exec() as unknown as SectionDoc[];
  const sectionsByNiveau = new Map<string, SectionDoc>();
  for (const section of sections) {
    if (!sectionsByNiveau.has(section.niveau)) sectionsByNiveau.set(section.niveau, section);
  }

  const staff = await User.findOne({
    ecoleId: schoolIdStr,
    roles: { $in: ['DIRECTEUR', 'ADMIN', 'ENSEIGNANT'] },
  }).sort({ createdAt: 1 }).lean().exec() as { _id?: Types.ObjectId | string } | null;
  const staffId = staff?._id ? new Types.ObjectId(staff._id.toString()) : schoolId;

  const selected: Array<{ eleve: EleveDoc; section: SectionDoc; def: CaseDef }> = [];
  const used = new Set<string>();
  for (const def of CASES) {
    const section = sectionsByNiveau.get(def.niveau);
    if (!section) continue;
    const eleve = await Eleve.findOne({
      ecoleId: schoolId,
      sectionId: section._id,
      actif: true,
      _id: { $nin: [...used].map((id) => new Types.ObjectId(id)) },
    }).sort({ prenom: 1, nom: 1 }).lean().exec() as unknown as EleveDoc | null;
    if (!eleve) continue;
    selected.push({ eleve, section, def });
    used.add(eleve._id.toString());
  }

  if (selected.length === 0) throw new Error('Aucun eleve selectionnable pour le seed inclusion.');

  if (!dryRun) {
    await Promise.all([
      Message.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Notification.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Frais.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Paiement.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      VieQuotidienne.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Appreciation.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
    ]);
  }

  const messages: LeanDoc[] = [];
  const notifications: LeanDoc[] = [];
  const frais: LeanDoc[] = [];
  const paiements: LeanDoc[] = [];
  const vies: LeanDoc[] = [];
  const appreciations: LeanDoc[] = [];
  const expireAt = addDays(atIso('2026-05-23'), 365);
  const notifExpireAt = addDays(atIso('2026-05-23'), 90);
  let receipt = 0;

  for (const { eleve, section, def } of selected) {
    const parentId = eleve.parentIds?.[0] ?? null;
    const teacherId = section.enseignantId ?? staffId;

    const vulnerabilite = {
      situationHandicap: true,
      typeHandicap: def.typeHandicap,
      amenagementRequis: true,
      orphelin: def.orphelin ?? 'non',
      deplaceInterne: def.deplaceInterne ?? false,
      enfantRefugie: def.enfantRefugie ?? false,
      risqueDecrochage: def.risque,
      priseEnChargeSociale: def.priseEnChargeSociale,
      observations: `${def.titre}. ${def.observations}`,
      miseAJour: atIso('2026-05-15', 11),
    };
    const sante = {
      allergies: encrypt(def.allergies),
      pathologies: encrypt(def.pathologies),
      traitements: encrypt(def.traitements),
      medecinContact: encrypt(def.medecin),
      updatedAt: atIso('2026-05-15', 11),
    };

    if (!dryRun) {
      const eleveSet: Record<string, unknown> = {
        vulnerabilite,
        sante,
        inclusionSourceDemo: MARKER,
      };
      if (def.priseEnChargeSociale) eleveSet.inscritCantine = true;
      await Eleve.updateOne({ _id: eleve._id, ecoleId: schoolId }, {
        $set: eleveSet,
      });
    }

    const messageBodies = [
      `Bonjour, le PAI de ${eleve.prenom} a ete mis a jour. Amenagements retenus: ${def.amenagements.join(', ')}.`,
      `Point de suivi inclusion: ${eleve.prenom} progresse avec les adaptations en classe. Nous maintenons les routines convenues.`,
      `Merci de verifier le dossier sante de ${eleve.prenom}. Les consignes equipe sont disponibles dans la fiche PAI.`,
    ];
    if (parentId) {
      for (let index = 0; index < messageBodies.length; index++) {
        const date = MESSAGE_DATES[index * 2] ?? MESSAGE_DATES[0];
        const messageId = new Types.ObjectId();
        messages.push({
          _id: messageId,
          ecoleId: schoolId,
          expediteurId: teacherId,
          destinataireId: parentId,
          sujet: `PAI / inclusion - ${eleve.prenom} ${eleve.nom}`,
          corps: encrypt(messageBodies[index]),
          lu: index < 2,
          expireAt,
          createdAt: atIso(date, 17, 10 + index),
          sourceDemo: MARKER,
        });
        notifications.push({
          ecoleId: schoolId,
          destinataireId: parentId,
          type: 'NOUVEAU_MESSAGE',
          priorite: index === 0 ? 'IMPORTANTE' : 'NORMALE',
          titre: `Suivi inclusion - ${eleve.prenom}`,
          corps: 'Une information PAI / inclusion est disponible.',
          ressourceId: messageId,
          dedupeKey: `${MARKER}:message:${messageId.toString()}`,
          lue: index < 2,
          expireAt: notifExpireAt,
          createdAt: atIso(date, 17, 20 + index),
          sourceDemo: MARKER,
        });
      }
    }

    const aidFees = [
      { libelle: `Aide kit inclusion - ${def.titre}`, type: 'MATERIEL', montantDu: 18000, paye: def.priseEnChargeSociale ? 18000 : 9000, date: '2025-10-18' },
      { libelle: `Amenagement pedagogique PAI - ${section.nom}`, type: 'AUTRE', montantDu: 12000, paye: def.priseEnChargeSociale ? 12000 : 6000, date: '2026-01-22' },
      { libelle: `Transport / accompagnement adapte - ${def.typeHandicap}`, type: 'AUTRE', montantDu: 15000, paye: def.priseEnChargeSociale ? 15000 : 0, date: '2026-04-18' },
    ];
    for (const item of aidFees) {
      const fraisId = new Types.ObjectId();
      const statut = item.paye === 0 ? 'IMPAYE' : item.paye < item.montantDu ? 'PARTIEL' : 'SOLDE';
      frais.push({
        _id: fraisId,
        ecoleId: schoolId,
        eleveId: eleve._id,
        libelle: item.libelle,
        type: item.type,
        montantDu: item.montantDu,
        montantPaye: item.paye,
        statut,
        anneeScol: ANNEE_SCOL,
        dateEcheance: atIso(item.date),
        sourceDemo: MARKER,
        createdAt: atIso(item.date, 8),
        updatedAt: atIso(item.date, 8),
      });
      if (item.paye > 0) {
        receipt += 1;
        paiements.push({
          ecoleId: schoolId,
          fraisId,
          eleveId: eleve._id,
          montant: item.paye,
          modePaiement: def.priseEnChargeSociale ? 'VIREMENT' : 'MOBILE_MONEY',
          reference: `INCL-COCCI-${receipt.toString().padStart(5, '0')}`,
          saisiPar: staffId.toString(),
          numeroRecu: `REC-INCL-2026-${receipt.toString().padStart(5, '0')}`,
          date: atIso(item.date, 10),
          sourceDemo: MARKER,
        });
      }
    }

    const followDates = ['2025-09-19', '2025-11-14', '2026-01-23', '2026-03-20', '2026-05-10'];
    for (let index = 0; index < followDates.length; index++) {
      const date = followDates[index];
      vies.push({
        ecoleId: schoolId,
        eleveId: eleve._id,
        date,
        repas: def.priseEnChargeSociale ? 'bien' : index % 2 === 0 ? 'bien' : null,
        menuCantine: def.priseEnChargeSociale ? ['Menu adapte', 'Fruit', 'Eau'] : [],
        platPrincipal: def.priseEnChargeSociale ? 'Menu adapte' : null,
        accompagnement: null,
        dessert: def.priseEnChargeSociale ? 'Fruit' : null,
        boisson: 'Eau',
        sieste: ['TPS', 'PS', 'MS'].includes(section.niveau) ? 'bonne' : null,
        humeur: index % 2 === 0 ? 'heureux' : 'concentre',
        activites: ['Suivi PAI', ...def.amenagements.slice(0, 2)],
        commentaire: `${def.titre}: ${def.amenagements[index % def.amenagements.length]} applique. Bonne cooperation de ${eleve.prenom}.`,
        medicamentAdministre: false,
        noteMedicament: null,
        auteurId: teacherId.toString(),
        sourceDemo: MARKER,
        createdAt: atIso(date, 15, 30),
        updatedAt: atIso(date, 15, 30),
      });
    }

    appreciations.push({
      ecoleId: schoolId,
      eleveId: eleve._id,
      periode: ANNEE_SCOL,
      auteurId: teacherId.toString(),
      texte: `${eleve.prenom} beneficie d un accompagnement adapte (${def.titre}). Les amenagements mis en place depuis septembre permettent une participation plus reguliere aux activites de ${section.nom}.`,
      sourceDemo: MARKER,
      createdAt: atIso('2026-05-16', 12),
      updatedAt: atIso('2026-05-16', 12),
    });
  }

  if (!dryRun) {
    await insertManyChunked(Message, messages);
    await insertManyChunked(Notification, notifications);
    await insertManyChunked(Frais, frais);
    await insertManyChunked(Paiement, paiements);
    await upsertVieQuotidienne(vies);
    await insertManyChunked(Appreciation, appreciations);
  }

  const byType = selected.reduce<Record<string, number>>((acc, row) => {
    acc[row.def.typeHandicap] = (acc[row.def.typeHandicap] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`Seed inclusion pret pour: ${school.nom}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Eleves PAI / handicap enrichis: ${selected.length}`);
  console.log(`Types: ${JSON.stringify(byType)}`);
  console.log(`Messages PAI: ${messages.length}`);
  console.log(`Notifications: ${notifications.length}`);
  console.log(`Frais inclusion: ${frais.length}`);
  console.log(`Paiements inclusion: ${paiements.length}`);
  console.log(`Suivis journal de vie: ${vies.length}`);
  console.log(`Appreciations: ${appreciations.length}`);
  console.table(selected.map((row) => ({
    eleve: `${row.eleve.prenom} ${row.eleve.nom}`,
    classe: row.section.nom,
    handicap: row.def.typeHandicap,
    pai: row.def.titre,
  })));

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
