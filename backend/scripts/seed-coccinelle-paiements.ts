/**
 * Seed cible pour enrichir les frais et paiements de La Coccinelle Montessori.
 *
 * Usage:
 *   npm run seed:coccinelle-paiements -- [ecoleId|nom_ou_partie_du_nom] [--dry-run]
 */
import { loadApplicationEnv } from '../src/config/application-env';
loadApplicationEnv();
import mongoose, { Types } from 'mongoose';

if (process.env.NODE_ENV === 'production') {
  console.error('Refus d execution: NODE_ENV=production.');
  process.exit(1);
}

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const ANNEE_SCOL = '2025-2026';
const MARKER = 'coccinelle-paiements-2025-2026';

const args = process.argv.slice(2);
const selectorArg = args.find((arg) => !arg.startsWith('--')) ?? 'coccinelle montessori';
const dryRun = args.includes('--dry-run');

const School = mongoose.model('CoccinellePaySchool', new mongoose.Schema({}, { collection: 'schools', strict: false }));
const Section = mongoose.model('CoccinellePaySection', new mongoose.Schema({}, { collection: 'sections', strict: false }));
const Eleve = mongoose.model('CoccinellePayEleve', new mongoose.Schema({}, { collection: 'eleves', strict: false }));
const User = mongoose.model('CoccinellePayUser', new mongoose.Schema({}, { collection: 'users', strict: false }));
const Frais = mongoose.model('CoccinellePayFrais', new mongoose.Schema({}, { collection: 'frais', strict: false }));
const Paiement = mongoose.model('CoccinellePayPaiement', new mongoose.Schema({}, { collection: 'paiements', strict: false }));
const PaiementCinetpay = mongoose.model('CoccinellePayCinetpay', new mongoose.Schema({}, { collection: 'paiements_cinetpay', strict: false }));

type LeanDoc = Record<string, unknown>;

type SectionDoc = {
  _id: Types.ObjectId;
  nom: string;
  niveau: string;
};

type EleveDoc = {
  _id: Types.ObjectId;
  prenom: string;
  nom: string;
  sectionId: Types.ObjectId;
  inscritCantine?: boolean;
  parentIds?: Types.ObjectId[];
  responsablesLegaux?: Array<{ prenom?: string; nom?: string; telephone?: string; email?: string }>;
  vulnerabilite?: { priseEnChargeSociale?: boolean };
};

type FeePlan = {
  libelle: string;
  type: 'INSCRIPTION' | 'MENSUALITE' | 'SORTIE' | 'MATERIEL' | 'CANTINE' | 'AUTRE';
  montantDu: number;
  dateEcheance: string;
  expectedRatio: number;
};

const MONTHS = [
  ['2025-09', 'Septembre'], ['2025-10', 'Octobre'], ['2025-11', 'Novembre'],
  ['2025-12', 'Decembre'], ['2026-01', 'Janvier'], ['2026-02', 'Fevrier'],
  ['2026-03', 'Mars'], ['2026-04', 'Avril'], ['2026-05', 'Mai'],
] as const;

const RECOVERY_BY_MONTH: Record<string, number> = {
  '2025-09': 0.86,
  '2025-10': 0.82,
  '2025-11': 0.78,
  '2025-12': 0.80,
  '2026-01': 0.76,
  '2026-02': 0.73,
  '2026-03': 0.82,
  '2026-04': 0.79,
  '2026-05': 0.66,
};

function atIso(date: string, hour = 9): Date {
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00.000Z`);
}

function hashSeed(value: string): number {
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return seed >>> 0;
}

function receiptNumber(index: number): string {
  return `REC-COCCI-2026-${String(index).padStart(6, '0')}`;
}

function isPrimary(niveau: string): boolean {
  return ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'].includes(niveau);
}

function feeAmounts(niveau: string) {
  if (isPrimary(niveau)) {
    return {
      inscription: 60000,
      mensualite: 45000,
      cantine: 20000,
      materiel: 24000,
      sortie: 12000,
    };
  }
  return {
    inscription: 50000,
    mensualite: 35000,
    cantine: 18000,
    materiel: 16000,
    sortie: 9000,
  };
}

function buildFeePlan(eleve: EleveDoc, section: SectionDoc): FeePlan[] {
  const amounts = feeAmounts(section.niveau);
  const plan: FeePlan[] = [
    {
      libelle: `Inscription annuelle ${ANNEE_SCOL}`,
      type: 'INSCRIPTION',
      montantDu: amounts.inscription,
      dateEcheance: '2025-09-15',
      expectedRatio: 0.94,
    },
    {
      libelle: `Fournitures et kit pedagogique ${section.niveau}`,
      type: 'MATERIEL',
      montantDu: eleve.vulnerabilite?.priseEnChargeSociale ? Math.round(amounts.materiel * 0.55) : amounts.materiel,
      dateEcheance: '2025-10-05',
      expectedRatio: 0.86,
    },
    {
      libelle: 'Sortie pedagogique et activites culturelles',
      type: 'SORTIE',
      montantDu: amounts.sortie,
      dateEcheance: '2026-02-14',
      expectedRatio: 0.78,
    },
    {
      libelle: 'Fete et exposition de fin d annee',
      type: 'SORTIE',
      montantDu: Math.round(amounts.sortie * 0.85),
      dateEcheance: '2026-05-08',
      expectedRatio: 0.65,
    },
  ];

  for (const [month, label] of MONTHS) {
    plan.push({
      libelle: `Scolarite ${label} ${ANNEE_SCOL}`,
      type: 'MENSUALITE',
      montantDu: amounts.mensualite,
      dateEcheance: `${month}-10`,
      expectedRatio: RECOVERY_BY_MONTH[month],
    });
    if (eleve.inscritCantine) {
      plan.push({
        libelle: `Cantine ${label} ${ANNEE_SCOL}`,
        type: 'CANTINE',
        montantDu: amounts.cantine,
        dateEcheance: `${month}-18`,
        expectedRatio: Math.max(0.50, RECOVERY_BY_MONTH[month] - 0.05),
      });
    }
  }

  return plan.sort((a, b) => a.dateEcheance.localeCompare(b.dateEcheance));
}

function paidAmount(eleve: EleveDoc, section: SectionDoc, fee: FeePlan): number {
  const seed = hashSeed(`${eleve._id.toString()}|${fee.libelle}|${fee.dateEcheance}`);
  const isFatouTpsA = eleve.prenom === 'Fatou' && eleve.nom === 'Ouattara' && section.nom === 'TPS A';
  if (isFatouTpsA) {
    if (fee.libelle.includes('Mai')) return Math.round(fee.montantDu * 0.45);
    if (fee.type === 'SORTIE' && fee.dateEcheance.startsWith('2026-05')) return 0;
    if (fee.type === 'MATERIEL') return Math.round(fee.montantDu * 0.7);
    return fee.montantDu;
  }

  const supportPenalty = eleve.vulnerabilite?.priseEnChargeSociale ? 0.10 : 0;
  const ratio = fee.expectedRatio - supportPenalty + ((seed % 17) - 8) / 100;
  if (ratio >= 0.86) return fee.montantDu;
  if (ratio <= 0.50) return seed % 3 === 0 ? Math.round(fee.montantDu * 0.5) : 0;
  if (seed % 10 <= 1) return 0;
  if (seed % 10 <= 3) return Math.round(fee.montantDu * (seed % 2 === 0 ? 0.5 : 0.7));
  return fee.montantDu;
}

function paymentMode(eleve: EleveDoc, fee: FeePlan): 'ESPECES' | 'MOBILE_MONEY' | 'VIREMENT' | 'CHEQUE' {
  const seed = hashSeed(`${eleve._id.toString()}|mode|${fee.libelle}`);
  if (fee.type === 'INSCRIPTION' && seed % 10 < 3) return 'VIREMENT';
  if (seed % 10 < 7) return 'MOBILE_MONEY';
  if (seed % 10 < 9) return 'ESPECES';
  return 'CHEQUE';
}

function paymentDate(echeance: string, amountPaid: number, amountDue: number): Date {
  const date = new Date(`${echeance}T09:00:00.000Z`);
  if (amountPaid >= amountDue) date.setUTCDate(date.getUTCDate() - 2);
  else date.setUTCDate(date.getUTCDate() + 9);
  date.setUTCHours(10 + (date.getUTCDate() % 7), 15, 0, 0);
  return date;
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

async function main(): Promise<void> {
  await mongoose.connect(MONGO_URI);

  const school = await resolveSchool(selectorArg);
  if (!school?._id) throw new Error(`Ecole introuvable pour "${selectorArg}".`);
  const schoolId = school._id as Types.ObjectId;
  const schoolIdStr = schoolId.toString();

  const [sections, eleves, staff] = await Promise.all([
    Section.find({ ecoleId: schoolId, active: true }).lean().exec() as unknown as Promise<SectionDoc[]>,
    Eleve.find({ ecoleId: schoolId, actif: true }).sort({ nom: 1, prenom: 1 }).lean().exec() as unknown as Promise<EleveDoc[]>,
    User.findOne({ ecoleId: schoolIdStr, roles: { $in: ['ADMIN', 'DIRECTEUR'] } }).lean().exec() as Promise<{ _id?: Types.ObjectId | string } | null>,
  ]);
  const sectionsById = new Map(sections.map((section) => [section._id.toString(), section]));
  const saisiPar = staff?._id?.toString() ?? schoolIdStr;

  if (eleves.length === 0) throw new Error('Aucun eleve actif trouve pour cette ecole.');

  if (!dryRun) {
    await Promise.all([
      PaiementCinetpay.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Paiement.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
      Frais.deleteMany({ ecoleId: schoolId, sourceDemo: MARKER }),
    ]);
  }

  const fraisDocs: LeanDoc[] = [];
  const paiementDocs: LeanDoc[] = [];
  const cinetpayDocs: LeanDoc[] = [];
  let receipt = 0;
  let fatouRestant = 0;
  let fatouTotal = 0;
  let fatouPaye = 0;

  for (const eleve of eleves) {
    const section = sectionsById.get(eleve.sectionId?.toString());
    if (!section) continue;
    const parentId = eleve.parentIds?.[0] ?? null;
    const feePlan = buildFeePlan(eleve, section);

    for (const fee of feePlan) {
      const fraisId = new Types.ObjectId();
      const montantPaye = Math.min(fee.montantDu, Math.max(0, paidAmount(eleve, section, fee)));
      const statut = montantPaye === 0 ? 'IMPAYE' : montantPaye < fee.montantDu ? 'PARTIEL' : 'SOLDE';
      const createdAt = atIso(fee.dateEcheance, 8);
      fraisDocs.push({
        _id: fraisId,
        ecoleId: schoolId,
        eleveId: eleve._id,
        libelle: fee.libelle,
        type: fee.type,
        montantDu: fee.montantDu,
        montantPaye,
        statut,
        anneeScol: ANNEE_SCOL,
        dateEcheance: atIso(fee.dateEcheance),
        sourceDemo: MARKER,
        createdAt,
        updatedAt: createdAt,
      });

      const isFatouTpsA = eleve.prenom === 'Fatou' && eleve.nom === 'Ouattara' && section.nom === 'TPS A';
      if (isFatouTpsA) {
        fatouTotal += fee.montantDu;
        fatouPaye += montantPaye;
        fatouRestant += fee.montantDu - montantPaye;
      }

      if (montantPaye > 0) {
        receipt += 1;
        const mode = paymentMode(eleve, fee);
        const date = paymentDate(fee.dateEcheance, montantPaye, fee.montantDu);
        const numeroRecu = receiptNumber(receipt);
        const reference = mode === 'MOBILE_MONEY'
          ? `MM-COCCI-${schoolIdStr.slice(-4)}-${receipt.toString().padStart(5, '0')}`
          : `CAISSE-COCCI-${receipt.toString().padStart(5, '0')}`;
        const paiementId = new Types.ObjectId();
        paiementDocs.push({
          _id: paiementId,
          ecoleId: schoolId,
          fraisId,
          eleveId: eleve._id,
          montant: montantPaye,
          modePaiement: mode,
          reference,
          saisiPar: mode === 'MOBILE_MONEY' && parentId ? parentId.toString() : saisiPar,
          numeroRecu,
          date,
          sourceDemo: MARKER,
        });

        if (mode === 'MOBILE_MONEY' && parentId) {
          const transactionId = `DEMO-COCCI-${schoolIdStr.slice(-5)}-${receipt.toString().padStart(6, '0')}`;
          cinetpayDocs.push({
            ecoleId: schoolId,
            eleveId: eleve._id,
            parentId,
            fraisIds: [fraisId],
            montant: montantPaye,
            transactionId,
            providerToken: `demo-token-${transactionId}`,
            providerCheckoutUrl: `https://pay.demo-doniso.local/${transactionId}`,
            statut: 'success',
            mode: 'sandbox',
            providerCode: '00',
            providerMessage: 'Paiement demo accepte',
            notifyPayload: { source: MARKER, reference },
            paiementId,
            paidAt: date,
            sourceDemo: MARKER,
            createdAt: date,
            updatedAt: date,
          });
        }
      }
    }
  }

  if (!dryRun) {
    await insertManyChunked(Frais, fraisDocs);
    await insertManyChunked(Paiement, paiementDocs);
    await insertManyChunked(PaiementCinetpay, cinetpayDocs);
  }

  const totalDu = fraisDocs.reduce((sum, frais) => sum + Number(frais.montantDu), 0);
  const totalPaye = fraisDocs.reduce((sum, frais) => sum + Number(frais.montantPaye), 0);
  const byStatut = fraisDocs.reduce<Record<string, number>>((acc, frais) => {
    const statut = String(frais.statut);
    acc[statut] = (acc[statut] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`Seed paiements pret pour: ${school.nom}`);
  console.log(`Eleves couverts: ${eleves.length}${dryRun ? ' (dry-run)' : ''}`);
  console.log(`Frais crees: ${fraisDocs.length}`);
  console.log(`Paiements crees: ${paiementDocs.length}`);
  console.log(`Transactions Mobile Money: ${cinetpayDocs.length}`);
  console.log(`Total du: ${totalDu.toLocaleString('fr-FR')} FCFA`);
  console.log(`Total encaisse: ${totalPaye.toLocaleString('fr-FR')} FCFA`);
  console.log(`Taux recouvrement seed: ${Math.round((totalPaye / totalDu) * 100)} %`);
  console.log(`Statuts: ${JSON.stringify(byStatut)}`);
  if (fatouTotal > 0) {
    console.log(`Cas suivi Fatou Ouattara TPS A: du ${fatouTotal.toLocaleString('fr-FR')} FCFA, paye ${fatouPaye.toLocaleString('fr-FR')} FCFA, restant ${fatouRestant.toLocaleString('fr-FR')} FCFA`);
  }

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Seed echoue:', error);
  try { await mongoose.disconnect(); } catch {}
  process.exit(1);
});
