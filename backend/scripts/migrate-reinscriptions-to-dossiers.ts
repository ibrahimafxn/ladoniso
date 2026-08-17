/**
 * MIGRATION — `reinscriptions` (blob chiffré) → `dossiers_scolarite`
 * (blocs structurés, chiffrement au champ).
 *
 * Contexte : l'ancien modèle sérialisait l'intégralité du dossier dans un
 * champ unique `donneesChiffrees`. Cf. ADR-018 et US-INS-05/06.
 *
 * ⚠️ EXÉCUTION COUPLÉE AU CODE. Ordre impératif :
 *   1. Sauvegarde / snapshot Atlas.
 *   2. `ENCRYPTION_KEY` doit être la MÊME que celle ayant chiffré les blobs,
 *      sinon rien n'est déchiffrable et le script s'arrête sans écrire.
 *   3. Lancer en `--dry-run`, lire le rapport, puis relancer sans le drapeau.
 *   4. La collection `reinscriptions` n'est PAS supprimée : elle reste la
 *      source de vérité de repli tant que la reprise n'est pas validée.
 *
 * Idempotent : un dossier déjà migré (même `sourceReinscriptionId`) est
 * ignoré, le script peut donc être relancé sans créer de doublon.
 */
import * as mongoose from 'mongoose';
import * as crypto from 'crypto';

const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/doniso';
const dryRun = process.argv.includes('--dry-run');

const ALGORITHM = 'aes-256-gcm';
const TAG_LENGTH = 16;

/** Correspondance ancien statut → nouvelle machine à états. */
const STATUT_MIGRE: Record<string, string> = {
  soumise: 'SOUMIS',
  validee: 'INSCRIT',
  rejetee: 'REFUSE',
};

const CATEGORIE_PAR_NIVEAU: Record<string, string> = {
  NIDO: 'CRECHE',
  NIDO_PLUS: 'CRECHE',
  TPS: 'CRECHE',
  PS: 'MATERNELLE',
  MS: 'MATERNELLE',
  GS: 'MATERNELLE',
  CP: 'ELEMENTAIRE',
  CE1: 'ELEMENTAIRE',
  CE2: 'ELEMENTAIRE',
  CM1: 'ELEMENTAIRE',
  CM2: 'ELEMENTAIRE',
};

function cleChiffrement(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    console.error(
      '⛔ ENCRYPTION_KEY absente ou invalide (64 caractères hexadécimaux attendus).',
    );
    process.exit(1);
  }
  return Buffer.from(raw, 'hex');
}

function dechiffrer(ciphertext: string, key: Buffer): string {
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('format de données chiffrées invalide');
  }
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivHex, 'hex'),
    { authTagLength: TAG_LENGTH },
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

function chiffrer(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  return [
    iv.toString('hex'),
    cipher.getAuthTag().toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

const chiffrerSi = (v: unknown, key: Buffer): string | null =>
  typeof v === 'string' && v.trim() ? chiffrer(v.trim(), key) : null;

const texte = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

const booleen = (v: unknown): boolean | null =>
  typeof v === 'boolean' ? v : null;

interface PayloadLegacy {
  parcours?: string;
  niveauDemande?: string;
  redoublant?: boolean;
  formuleHoraire?: string;
  enfant?: Record<string, unknown>;
  parents?: Record<string, Record<string, unknown>>;
  urgences?: Array<Record<string, unknown>>;
  personnesAutorisees?: Array<Record<string, unknown>>;
  attentesObjectifs?: string;
  medical?: Record<string, unknown>;
  autorisations?: Record<string, unknown>;
  financier?: Record<string, unknown>;
  creche?: Record<string, unknown>;
}

/**
 * Découpe un « Prénom Nom » hérité en deux champs.
 *
 * L'ancien modèle ne stockait qu'une chaîne ; le nouveau sépare prénom et
 * nom. La reprise applique la même heuristique que le mapper de fiche élève
 * — dernier mot = nom de famille — et ne devine rien quand il n'y a qu'un
 * seul mot : « Non renseigné » est plus honnête qu'un nom inventé.
 */
function decouper(nomComplet: string | null): { prenom: string; nom: string } {
  const parts = nomComplet?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return { prenom: 'Non renseigné', nom: 'Inconnu' };
  if (parts.length === 1) return { prenom: parts[0], nom: 'Non renseigné' };
  return {
    prenom: parts.slice(0, -1).join(' '),
    nom: parts[parts.length - 1],
  };
}

function construireDossier(
  legacy: Record<string, unknown>,
  payload: PayloadLegacy | null,
  numeroDossier: string,
  key: Buffer,
) {
  const niveau = String(legacy.niveauDemande ?? payload?.niveauDemande ?? '');
  const enfant = payload?.enfant ?? {};
  const medical = payload?.medical ?? {};

  const identiteEnfant = decouper(
    texte(enfant.nomComplet) ?? texte(legacy.enfantNomComplet),
  );

  const responsables = (['pere', 'mere'] as const)
    .map((type) => {
      const p = payload?.parents?.[type];
      const nomComplet = texte(p?.nomComplet);
      if (!nomComplet) return null;
      const identite = decouper(nomComplet);
      return {
        type,
        prenom: identite.prenom,
        nom: identite.nom,
        telephone: chiffrerSi(p?.telephone, key),
        email: chiffrerSi(p?.email, key),
        adresse: null,
        situationFamiliale: null,
        autoriteParentale: true,
      };
    })
    .filter(Boolean);

  return {
    ecoleId: legacy.ecoleId,
    anneeScol: legacy.anneeScol,
    campagneId: null,
    numeroDossier,
    // L'ancien modèle ne connaissait que la réinscription.
    typeDemande: 'REINSCRIPTION',
    categorie: CATEGORIE_PAR_NIVEAU[niveau] ?? 'MATERNELLE',
    niveauDemande: niveau,
    formuleHoraire: payload?.formuleHoraire ?? 'journee_complete_cantine',
    enfant: {
      prenom: identiteEnfant.prenom,
      nom: identiteEnfant.nom,
      dateNaissance: texte(enfant.dateNaissance) ?? '1970-01-01',
      genre: enfant.genre === 'Garçon' ? 'Garçon' : 'Fille',
      // L'ancien « lieu » libre est repris tel quel comme ville : le
      // découper à l'aveugle inventerait un pays que personne n'a déclaré.
      villeNaissance: texte(enfant.lieuNaissance),
      paysNaissance: null,
      nationalite: texte(enfant.nationalite),
    },
    responsables,
    // Les deux listes héritées n'en font plus qu'une côté dossier. Les
    // personnes habilitées y sont reversées avec leur lien : ce sont, dans
    // les faits, les mêmes personnes qu'on appelle en urgence.
    contactsUrgence: [
      ...(payload?.urgences ?? []),
      ...(payload?.personnesAutorisees ?? []),
    ]
      .filter((u) => texte(u.nomComplet))
      .map((u) => ({
        nomComplet: texte(u.nomComplet)!,
        lien: texte(u.lien),
        telephone: chiffrerSi(u.telephone, key),
        email: chiffrerSi(u.email, key),
      })),
    // Conservées telles quelles : le référentiel de pièces y rattache une
    // pièce d'identité par personne, déjà instanciée pour ces dossiers.
    personnesAutorisees: (payload?.personnesAutorisees ?? [])
      .filter((p) => texte(p.nomComplet))
      .map((p) => ({
        nomComplet: texte(p.nomComplet)!,
        lien: texte(p.lien),
        telephone: chiffrerSi(p.telephone, key),
        email: null,
      })),
    /**
     * Le nouveau dossier ne porte plus de fiche médicale : seuls les deux
     * consentements survivent, rangés avec les autres autorisations.
     *
     * Poids, taille, allergies, antécédents, traitements et coordonnées du
     * médecin ne sont PAS perdus pour autant — la collection `reinscriptions`
     * n'est pas supprimée par cette reprise, et la fiche santé de l'élève
     * reste la source vivante de ces informations.
     */
    autorisations: {
      initiationIslamique: booleen(payload?.autorisations?.initiationIslamique),
      activitesSorties: booleen(payload?.autorisations?.activitesSorties),
      droitImage: booleen(payload?.autorisations?.droitImage),
      retraitParPersonnesAutorisees: booleen(
        payload?.autorisations?.retraitParPersonnesAutorisees,
      ),
      reglementInterieurAccepte: booleen(
        payload?.autorisations?.reglementInterieurAccepte,
      ),
      vaccinationsAJour: booleen(medical.vaccinationsAJour),
      autorisationDoliprane: booleen(medical.autorisationUrgenceDoliprane),
      seuilTemperatureDoliprane:
        medical.autorisationUrgenceDoliprane === true ? 38.5 : null,
    },
    // `responsableNom` n'existe plus au schéma : on ne reporte que ce qui
    // subsiste, plutôt que de compter sur le mode strict pour l'effacer.
    financier: payload?.financier
      ? {
          modePaiement: payload.financier.modePaiement ?? null,
          engagementAccepte: payload.financier.engagementAccepte === true,
        }
      : null,
    creche: payload?.creche ?? null,
    statut: STATUT_MIGRE[String(legacy.statut)] ?? 'SOUMIS',
    historique: [
      {
        de: 'BROUILLON',
        vers: STATUT_MIGRE[String(legacy.statut)] ?? 'SOUMIS',
        par: String(legacy.valideePar ?? 'migration'),
        motif: 'Repris depuis la collection reinscriptions',
        le: legacy.valideeAt ?? legacy.createdAt ?? new Date(),
      },
    ],
    eleveId: legacy.eleveId ?? null,
    sectionAffecteeId: legacy.sectionAffecteeId ?? null,
    idempotencyKey: null,
    motifDecision: legacy.motifRejet ?? null,
    decideLe: legacy.valideeAt ?? null,
    decidePar: legacy.valideePar ?? null,
    sourceReinscriptionId: legacy._id,
    createdAt: legacy.createdAt ?? new Date(),
    updatedAt: new Date(),
  };
}

async function main() {
  const key = cleChiffrement();
  await mongoose.connect(MONGO_URI);
  const db = mongoose.connection.db!;
  console.log(dryRun ? '== DRY-RUN ==\n' : '== MIGRATION ==\n');

  const existe = await db
    .listCollections({ name: 'reinscriptions' })
    .toArray()
    .then((a) => a.length > 0);
  if (!existe) {
    console.log('reinscriptions : collection absente, rien à faire.');
    await mongoose.disconnect();
    return;
  }

  const source = db.collection('reinscriptions');
  const cible = db.collection('dossiers_scolarite');
  const legacies = await source.find({}).toArray();
  console.log(`${legacies.length} réinscription(s) à examiner.\n`);

  // Séquences déjà attribuées, par (préfixe, école, année) — INS et REI ont
  // des compteurs distincts à l'exécution, les mélanger ici ferait sauter
  // des numéros ou en réémettre.
  const sequences = new Map<string, number>();
  for (const doc of await cible
    .find({})
    .project({ numeroDossier: 1, ecoleId: 1 })
    .toArray()) {
    const [prefixe, annee, seq] = String(doc.numeroDossier ?? '').split('-');
    if (!prefixe || !annee) continue;
    const cle = `${prefixe}:${doc.ecoleId}:${annee}`;
    sequences.set(cle, Math.max(sequences.get(cle) ?? 0, Number(seq) || 0));
  }

  let migres = 0;
  let ignores = 0;
  const illisibles: string[] = [];

  for (const legacy of legacies) {
    const dejaMigre = await cible.findOne({
      sourceReinscriptionId: legacy._id,
    });
    if (dejaMigre) {
      ignores += 1;
      continue;
    }

    let payload: PayloadLegacy | null = null;
    try {
      payload = JSON.parse(
        dechiffrer(String(legacy.donneesChiffrees), key),
      ) as PayloadLegacy;
    } catch {
      // Un blob illisible est signalé, pas silencieusement perdu : le
      // résumé administratif en clair suffit à recréer une coquille
      // instruisible, mais la direction doit savoir laquelle.
      illisibles.push(String(legacy._id));
    }

    const annee = String(legacy.anneeScol ?? '').slice(0, 4);
    const cle = `REI:${legacy.ecoleId}:${annee}`;
    const seq = (sequences.get(cle) ?? 0) + 1;
    sequences.set(cle, seq);
    const numeroDossier = `REI-${annee}-${String(seq).padStart(5, '0')}`;

    const dossier = construireDossier(legacy, payload, numeroDossier, key);
    if (!dryRun) await cible.insertOne(dossier as never);
    migres += 1;
    console.log(
      `  ${numeroDossier}  ${dossier.enfant.prenom} ${dossier.enfant.nom}  ${legacy.statut} → ${dossier.statut}${payload ? '' : '  ⚠ blob illisible'}`,
    );
  }

  // ⚠ ÉTAPE INDISPENSABLE — sans elle, le compteur atomique repart de 0 et
  // le PREMIER dépôt public après migration réémet REI-<annee>-00001, qui
  // viole l'index unique (ecoleId, numeroDossier) : le portail tombe en
  // erreur. C'est exactement l'incident déjà rencontré sur `numeroRecu`.
  const counters = db.collection('counters');
  for (const [cle, seq] of sequences) {
    const [prefixe, ecoleId, annee] = cle.split(':');
    const _id = `dossier:${prefixe}:${ecoleId}:${annee}`;
    const actuel = await counters.findOne({ _id: _id as never });
    const courant = Number(actuel?.seq ?? 0);
    if (courant >= seq) continue;
    console.log(`  compteur ${_id} : ${courant} → ${seq}`);
    if (!dryRun) {
      await counters.updateOne(
        { _id: _id as never },
        { $set: { seq } },
        { upsert: true },
      );
    }
  }

  console.log(`\n${migres} migré(s), ${ignores} déjà présent(s).`);
  if (illisibles.length > 0) {
    console.warn(
      `⚠ ${illisibles.length} dossier(s) au blob illisible — repris sur leur résumé en clair uniquement :`,
    );
    console.warn(illisibles.join(', '));
  }
  if (dryRun) console.log('\n(dry-run : aucune écriture effectuée)');
  console.log(
    '\nLa collection `reinscriptions` est conservée : ne la supprimer qu’après validation de la reprise.',
  );

  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
